import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { partnerBookingStatusSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";

/** The bike owner moving a booking on their own bike: PENDING → CONFIRMED and PENDING/CONFIRMED →
 * CANCELLED. ADR-119: hand-over (→ ACTIVE) and return (→ COMPLETED) go through
 * `POST …/handover` and `POST …/return`; asking for them here gets 409 "update the app".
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
    // ADR-119: older app versions mark hand-over/return with a bare status change; that now needs
    // the pickup code, photos and readings, which only the updated app sends.
    if (result.reason === "HANDOVER_FORM_REQUIRED" || result.reason === "RETURN_FORM_REQUIRED") {
      return NextResponse.json(
        {
          error: result.reason,
          message:
            "Update the BIKIE app to hand over or take back bikes. The new version checks the rider's pickup code and saves photos of the bike.",
        },
        { status: 409 },
      );
    }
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
