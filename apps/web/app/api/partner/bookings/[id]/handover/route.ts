import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { handoverFieldsSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";

/**
 * ADR-119 — the shop hands the bike over (CONFIRMED → ACTIVE). JSON body: `otp` (the rider's
 * 4-digit pickup code), `licenceNumber`, `odometerKm`, `fuelLevel`, optional `depositCollected`
 * and `note`. No photos. Five wrong codes lock the form for 15 minutes.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const body = await request.json().catch(() => null);
  const fields = handoverFieldsSchema.safeParse(body ?? {});
  if (!fields.success) return NextResponse.json({ error: fields.error.flatten() }, { status: 400 });

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.handOver(session.user.id, id, fields.data);
  if (result.ok) return NextResponse.json({ success: true, status: "ACTIVE" });
  switch (result.reason) {
    case "WRONG_OTP":
      return NextResponse.json(
        {
          error: "WRONG_OTP",
          message: `That code is wrong. Ask the rider to open the booking in their app. ${result.attemptsLeft} ${result.attemptsLeft === 1 ? "try" : "tries"} left.`,
          attemptsLeft: result.attemptsLeft,
        },
        { status: 422 },
      );
    case "OTP_LOCKED":
      return NextResponse.json(
        {
          error: "OTP_LOCKED",
          message: "Too many wrong codes. Try again in 15 minutes.",
          lockedUntil: result.lockedUntil,
        },
        { status: 429 },
      );
    case "OTP_NOT_READY":
      return NextResponse.json(
        { error: "OTP_NOT_READY", message: "Ask the rider to open this booking in the BIKIE app to get their pickup code, then try again." },
        { status: 409 },
      );
    case "NOT_FOUND":
      return NextResponse.json({ error: "NOT_FOUND", message: "Booking not found." }, { status: 404 });
    default:
      return NextResponse.json(
        { error: result.reason, message: "This booking isn't waiting for pickup anymore. Refresh and try again." },
        { status: 409 },
      );
  }
}
