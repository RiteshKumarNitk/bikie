import { NextRequest, NextResponse } from "next/server";
import { BookingService } from "@bikie/services";
import { createBookingSchema } from "@bikie/validation";
import { requireSession } from "@/lib/require-role";

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const status = req.nextUrl.searchParams.get("status") ?? undefined;
  const bookings = await BookingService.getForUser(session.user.id, status);
  return NextResponse.json({ bookings });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = createBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const result = await BookingService.create(session.user.id, parsed.data);
  if (!result.ok) {
    if (result.reason === "BIKE_NOT_FOUND") {
      return NextResponse.json({ error: "Bike not found" }, { status: 404 });
    }
    if (result.reason === "BIKE_UNAVAILABLE") {
      // ADR-116: also covers days the owner blocked.
      return NextResponse.json(
        { error: "This bike isn't available for the selected dates" },
        { status: 409 },
      );
    }
    if (result.reason === "RENTAL_DAYS_OUT_OF_RANGE") {
      const { minRentalDays: min, maxRentalDays: max } = result;
      const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
      return NextResponse.json(
        {
          error:
            max === null
              ? `This bike must be booked for at least ${days(min)}`
              : `This bike can be booked for ${days(min)} to ${days(max)}`,
          code: "RENTAL_DAYS_OUT_OF_RANGE",
          minRentalDays: min,
          maxRentalDays: max,
        },
        { status: 400 },
      );
    }
    // --- ADR-117 ---
    if (result.reason === "IN_THE_PAST") {
      return NextResponse.json({ error: "Pickup can't be in the past", code: "IN_THE_PAST" }, { status: 400 });
    }
    if (result.reason === "TOO_FAR_AHEAD") {
      return NextResponse.json({ error: "Bookings open up to a year ahead", code: "TOO_FAR_AHEAD" }, { status: 400 });
    }
    if (result.reason === "OWN_BIKE") {
      return NextResponse.json({ error: "You can't book your own bike", code: "OWN_BIKE" }, { status: 409 });
    }
    if (result.reason === "LICENCE_NOT_CONFIRMED") {
      return NextResponse.json(
        { error: "Please confirm you have a valid driving licence", code: "LICENCE_NOT_CONFIRMED" },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "Invalid date range" }, { status: 400 });
  }

  return NextResponse.json({ booking: result.booking }, { status: 201 });
}
