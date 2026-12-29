import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { partnerBookingStatusSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";

/** The bike owner moving a booking on their own bike: PENDING → CONFIRMED, CONFIRMED → ACTIVE
 * (bike handed over), ACTIVE → COMPLETED (bike returned), PENDING/CONFIRMED → CANCELLED.
 * One atomic conditional UPDATE (ADR-052); 409 when the booking isn't in a state that allows the
 * move (already moved by a double tap, or cancelled by the renter meanwhile).
 *
 * ADR-117: accepting fails once the 2-hour accept deadline has passed; a cancel may carry
 * `reason: "NO_SHOW"` (confirmed bookings, after pickup time) and a `note` the rider sees. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const parsed = partnerBookingStatusSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.changeBookingStatus(
    "OWNER",
    session.user.id,
    id,
    parsed.data.status,
    { reason: parsed.data.reason, note: parsed.data.note },
  );
  if (!result.ok) {
    const message =
      parsed.data.reason === "NO_SHOW"
        ? "A no-show can only be marked on a confirmed booking after its pickup time."
        : parsed.data.status === "CONFIRMED"
          ? "This request can't be accepted anymore: it was cancelled, or the 2-hour accept time ran out."
          : "This booking can't be changed to that status anymore. Refresh and try again.";
    return NextResponse.json({ error: result.reason, message }, { status: 409 });
  }
  return NextResponse.json({ success: true, status: parsed.data.status });
}
