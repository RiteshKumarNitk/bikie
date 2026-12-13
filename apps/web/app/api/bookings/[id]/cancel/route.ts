import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { requireSession } from "@/lib/require-role";

/** The renter cancelling their own booking while it is still PENDING or CONFIRMED. Atomic
 * conditional UPDATE scoped to the caller's own booking (ADR-052) — someone else's booking id,
 * or one already ACTIVE/COMPLETED/CANCELLED, gets 409 with no change. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession();
  if (error) return error;

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.changeBookingStatus(
    "RENTER",
    session.user.id,
    id,
    "CANCELLED",
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason, message: "This booking can no longer be cancelled." },
      { status: 409 },
    );
  }
  return NextResponse.json({ success: true, status: "CANCELLED" });
}
