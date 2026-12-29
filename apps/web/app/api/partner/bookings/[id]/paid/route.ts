import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { requirePartnerCapability } from "@/lib/require-role";

/** ADR-117 — the bike owner records that the rider paid at the shop (launch: pay at the shop
 * only; no money moves through the app). One conditional UPDATE: only the caller's own bike, only
 * a CONFIRMED/ACTIVE/COMPLETED booking, only once — anything else is 409 with no change. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.markBookingPaid(session.user.id, id);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason, message: "This booking can't be marked paid. Refresh and try again." },
      { status: 409 },
    );
  }
  return NextResponse.json({ success: true, paymentStatus: "PAID" });
}
