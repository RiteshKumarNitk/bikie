import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";
import { claimOfferSchema } from "@bikie/validation";
import { requireSession } from "@/lib/require-role";
import { enforceRateLimit } from "@/lib/rate-limit";

/** ADR-103 — claim an in-app free trial / launch offer. Server computes everything. */
export async function POST(request: Request) {
  const { session, error } = await requireSession();
  if (error) return error;

  const limited = await enforceRateLimit("offer-claim", session.user.id, { requests: 10, windowSeconds: 600 });
  if (limited) return limited;

  const parsed = claimOfferSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });

  const result = await OfferService.claimAutoOffer(session.user.id, parsed.data.offerId);
  if (!result.ok) return NextResponse.json({ error: result.reason, message: result.message }, { status: 409 });
  return NextResponse.json(result, { status: 201 });
}
