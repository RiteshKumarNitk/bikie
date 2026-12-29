import { NextResponse } from "next/server";
import { BookingService } from "@bikie/services";

// Changes with every booking — never cached or prerendered.
export const dynamic = "force-dynamic";

/** ADR-117 — when this bike can't be booked (bookings and owner-blocked days merged), from today
 * (India time) for about a year. Half-open `[start, end)` ranges; never who booked. Public, so the
 * bike page calendar works before login. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const availability = await BookingService.availability(slug);
  if (!availability) {
    return NextResponse.json({ error: "Bike not found" }, { status: 404 });
  }
  return NextResponse.json({ availability });
}
