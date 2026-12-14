import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";
import { updateOfferSchema } from "@bikie/validation";
import { requireRole, requireSuperAdmin } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";
import { OFFER_WRITE_ERRORS } from "../errors";

export const dynamic = "force-dynamic";

/** Offer detail + redemption history + paid conversions. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireRole("ADMIN");
  if (error) return error;
  const { id } = await params;
  const detail = await OfferService.getOfferDetail(id);
  if (!detail) return NextResponse.json({ error: "Offer not found." }, { status: 404 });
  return NextResponse.json(detail);
}

/** Edit / enable / disable. Only affects future claims; granted memberships keep their dates. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSuperAdmin();
  if (error) return error;

  const limited = await enforceRateLimit("admin-offer-write", session.user.id, { requests: 30, windowSeconds: 60 });
  if (limited) return limited;

  const parsed = updateOfferSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { id } = await params;
  const result = await OfferService.updateOffer(id, parsed.data);
  if (!result.ok) {
    const e = OFFER_WRITE_ERRORS[result.error];
    return NextResponse.json({ error: e.message, reason: result.error }, { status: e.status });
  }

  await logAdminAction({
    userId: session.user.id,
    action: parsed.data.isActive === false ? "DISABLE_OFFER" : parsed.data.isActive === true ? "ENABLE_OFFER" : "UPDATE_OFFER",
    entity: "Offer",
    entityId: id,
    metadata: { changes: parsed.data, before: result.before },
  });
  return NextResponse.json({ offer: result.offer });
}
