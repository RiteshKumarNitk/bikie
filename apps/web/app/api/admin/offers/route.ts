import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";
import { createOfferSchema } from "@bikie/validation";
import { requireRole, requireSuperAdmin } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";
import { OFFER_WRITE_ERRORS } from "./errors";

export const dynamic = "force-dynamic";

/** ADR-103 — any admin can view offers; only a Super Admin can create one. */
export async function GET() {
  const { error } = await requireRole("ADMIN");
  if (error) return error;
  const offers = await OfferService.listOffers();
  return NextResponse.json({ offers });
}

export async function POST(request: Request) {
  const { session, error } = await requireSuperAdmin();
  if (error) return error;

  const limited = await enforceRateLimit("admin-offer-write", session.user.id, { requests: 30, windowSeconds: 60 });
  if (limited) return limited;

  const parsed = createOfferSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const result = await OfferService.createOffer(parsed.data, session.user.id);
  if (!result.ok) {
    const e = OFFER_WRITE_ERRORS[result.error];
    return NextResponse.json({ error: e.message, reason: result.error }, { status: e.status });
  }

  await logAdminAction({
    userId: session.user.id,
    action: "CREATE_OFFER",
    entity: "Offer",
    entityId: result.offer.id,
    metadata: { offer: result.offer },
  });
  return NextResponse.json({ offer: result.offer }, { status: 201 });
}
