import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { partnerBookingStatusSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";

/** The bike owner moving a booking on their own bike: PENDING → CONFIRMED, CONFIRMED → ACTIVE
 * (bike handed over), ACTIVE → COMPLETED (bike returned), PENDING/CONFIRMED → CANCELLED.
 * One atomic conditional UPDATE (ADR-052); 409 when the booking isn't in a state that allows the
 * move (already moved by a double tap, or cancelled by the renter meanwhile). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const parsed = partnerBookingStatusSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.changeBookingStatus(
    "OWNER",
    session.user.id,
    id,
    parsed.data.status,
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason, message: "This booking can't be changed to that status anymore. Refresh and try again." },
      { status: 409 },
    );
  }
  return NextResponse.json({ success: true, status: parsed.data.status });
}
