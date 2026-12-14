import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";
import { grantMembershipSchema } from "@bikie/validation";
import { requireRole, requireSuperAdmin } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * ADR-103 — list free (trial / offer / promo / campaign / complimentary) memberships.
 * `?view=expiring` → active ones ending within 7 days; `?view=active`; default = all.
 */
export async function GET(request: Request) {
  const { error } = await requireRole("ADMIN");
  if (error) return error;
  const view = new URL(request.url).searchParams.get("view");
  const memberships = await OfferService.listFreeMemberships(
    view === "expiring" ? { expiringWithinDays: 7 } : view === "active" ? { activeOnly: true } : {},
  );
  return NextResponse.json({ memberships });
}

const GRANT_ERRORS = {
  USER_NOT_FOUND: { status: 404, message: "User not found." },
  INVALID_DURATION: { status: 400, message: "Pick a duration, or an end date in the future (max 3 years)." },
  ALREADY_ACTIVE: { status: 409, message: "This user already has an active membership. Extend it instead." },
} as const;

/** Super Admin grants a complimentary membership to one user. Reason is mandatory and audited. */
export async function POST(request: Request) {
  const { session, error } = await requireSuperAdmin();
  if (error) return error;

  const limited = await enforceRateLimit("admin-grant-membership", session.user.id, { requests: 30, windowSeconds: 60 });
  if (limited) return limited;

  const parsed = grantMembershipSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const result = await OfferService.grantComplimentary({ ...parsed.data, grantedById: session.user.id });
  if (!result.ok) {
    const e = GRANT_ERRORS[result.error];
    return NextResponse.json({ error: e.message, reason: result.error }, { status: e.status });
  }

  await logAdminAction({
    userId: session.user.id,
    action: "GRANT_FREE_MEMBERSHIP",
    entity: result.accountType === "SERVICE_PROVIDER" ? "PartnerMembership" : "UserMembership",
    entityId: result.membershipId,
    metadata: {
      targetUserId: parsed.data.userId,
      accountType: result.accountType,
      reason: parsed.data.reason,
      durationValue: parsed.data.durationValue ?? null,
      durationUnit: parsed.data.durationUnit ?? null,
      endDate: result.endDate,
    },
  });
  return NextResponse.json(result, { status: 201 });
}
