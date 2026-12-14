import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";
import { redeemCodeSchema } from "@bikie/validation";
import { requireSession } from "@/lib/require-role";
import { enforceRateLimit } from "@/lib/rate-limit";

/**
 * ADR-103 — redeem a promo / campaign code. Tight per-user rate limit so codes can't be
 * brute-forced; the code is validated and the benefit computed entirely on the server.
 */
export async function POST(request: Request) {
  const { session, error } = await requireSession();
  if (error) return error;

  const limited = await enforceRateLimit("offer-redeem", session.user.id, { requests: 10, windowSeconds: 600 });
  if (limited) return limited;

  const parsed = redeemCodeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "CODE_NOT_FOUND", message: "Please enter a valid code." }, { status: 400 });
  }

  const result = await OfferService.redeemCode(session.user.id, parsed.data.code);
  if (!result.ok) {
    const status = result.reason === "CODE_NOT_FOUND" ? 404 : 409;
    return NextResponse.json({ error: result.reason, message: result.message }, { status });
  }
  return NextResponse.json(result, { status: 201 });
}
