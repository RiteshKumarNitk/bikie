import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";
import { freeMembershipActionSchema } from "@bikie/validation";
import { requireSuperAdmin } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";

const MESSAGES: Record<string, { status: number; message: string }> = {
  NOT_FOUND: { status: 404, message: "Membership not found." },
  NOT_FREE: { status: 409, message: "Paid memberships can't be changed here." },
  NOT_ACTIVE: { status: 409, message: "This membership is no longer active." },
  NOT_LATER: { status: 400, message: "The new end date must be after the current one." },
  INVALID_DURATION: { status: 400, message: "Pick a valid duration or end date (max 3 years ahead)." },
};

/** ADR-103 — Super Admin extends or revokes a FREE membership. Paid rows are refused. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSuperAdmin();
  if (error) return error;

  const limited = await enforceRateLimit("admin-grant-membership", session.user.id, { requests: 30, windowSeconds: 60 });
  if (limited) return limited;

  const parsed = freeMembershipActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { id } = await params;
  const input = parsed.data;
  const entity = input.accountType === "SERVICE_PROVIDER" ? "PartnerMembership" : "UserMembership";

  if (input.action === "EXTEND") {
    const result = await OfferService.extendFreeMembership({
      membershipId: id,
      accountType: input.accountType,
      durationValue: input.durationValue,
      durationUnit: input.durationUnit,
      endDate: input.endDate,
    });
    if (!result.ok) {
      const e = MESSAGES[result.reason];
      return NextResponse.json({ error: e.message, reason: result.reason }, { status: e.status });
    }
    await logAdminAction({
      userId: session.user.id,
      action: "EXTEND_FREE_MEMBERSHIP",
      entity,
      entityId: id,
      metadata: { reason: input.reason, previousEndDate: result.previousEndDate, newEndDate: result.newEndDate },
    });
    return NextResponse.json({ ok: true, endDate: result.newEndDate });
  }

  const result = await OfferService.revokeFreeMembership(
    { membershipId: id, accountType: input.accountType },
    { revokedById: session.user.id, reason: input.reason },
  );
  if (!result.ok) {
    const e = MESSAGES[result.reason];
    return NextResponse.json({ error: e.message, reason: result.reason }, { status: e.status });
  }
  await logAdminAction({
    userId: session.user.id,
    action: "REVOKE_FREE_MEMBERSHIP",
    entity,
    entityId: id,
    metadata: { reason: input.reason, targetUserId: result.userId },
  });
  return NextResponse.json({ ok: true });
}
