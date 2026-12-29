import { NextRequest, NextResponse } from "next/server";
import { BookingService } from "@bikie/services";
import { bookingQuoteSchema } from "@bikie/validation";
import { getServerSession } from "@/lib/get-session";

export const dynamic = "force-dynamic";

/** ADR-117 — the price and availability the rider sees before booking, computed by the same code
 * that prices the real booking. Public (the website shows prices before login); with a session it
 * also flags the caller's own bike. Never says who booked clashing dates. */
export async function POST(req: NextRequest) {
  const parsed = bookingQuoteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const session = await getServerSession().catch(() => null);
  const result = await BookingService.quote(parsed.data, session?.user.id ?? null);
  if (!result.ok) {
    return NextResponse.json({ error: "Bike not found" }, { status: 404 });
  }
  return NextResponse.json({ quote: result.quote });
}
