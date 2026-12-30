import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { returnFieldsSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";

const MESSAGES: Record<string, { status: number; message: string }> = {
  NOT_FOUND: { status: 404, message: "Booking not found." },
  NOT_ACTIVE: { status: 409, message: "This bike isn't out on a ride anymore. Refresh and try again." },
  STALE: { status: 409, message: "This booking changed in the meantime. Refresh and try again." },
  ODOMETER_BELOW_HANDOVER: { status: 400, message: "The odometer reading can't be lower than at handover." },
  EXTRA_CHARGE_NOTE_REQUIRED: { status: 400, message: "Say what the extra cost is for (late return, extra km, damage…)." },
  DEPOSIT_RETURN_TOO_HIGH: { status: 400, message: "You can't return more deposit than you collected." },
};

/**
 * ADR-119 — the bike comes back (ACTIVE → COMPLETED). JSON body: `odometerKm`, `fuelLevel`,
 * optional `note`, optional `extraCharge` with `extraChargeNote` (required when above zero), and
 * optional `depositReturned` (defaults to deposit minus extra charge). No photos, no automatic
 * charges: the shop decides any extra cost.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const body = await request.json().catch(() => null);
  const fields = returnFieldsSchema.safeParse(body ?? {});
  if (!fields.success) return NextResponse.json({ error: fields.error.flatten() }, { status: 400 });

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.returnBike(session.user.id, id, fields.data);
  if (result.ok) {
    return NextResponse.json({
      success: true,
      status: "COMPLETED",
      finalAmount: result.finalAmount,
      depositReturned: result.depositReturned,
      extraCharge: result.extraCharge,
    });
  }
  const m = MESSAGES[result.reason] ?? MESSAGES.STALE;
  return NextResponse.json({ error: result.reason, message: m.message }, { status: m.status });
}
