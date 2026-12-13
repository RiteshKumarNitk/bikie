import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { requirePartnerCapability } from "@/lib/require-role";

/** Bookings on the caller's own bikes, newest start date first. Same fields as before plus
 * `bikeId` and `renter: { id, name }` (additive — existing readers ignore the extra keys). */
export async function GET() {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const bookings = await getRentalsBookingsModule().fleet.getBookings(session.user.id);
  return NextResponse.json({ bookings });
}
