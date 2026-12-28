import type { BookingDTO } from "@bikie/types";
import type { CreateBookingInput } from "@bikie/validation";
import { isWithinRentalDays } from "../domain/listing-rules";
import {
  computeBookingTotal,
  initialBookingStatus,
  isValidBookingDateRange,
  rentalDaysBetween,
} from "../domain/pricing";
import type { RentalsBookingsPorts } from "../ports";

export type CreateBookingResult =
  | { ok: true; booking: BookingDTO }
  | { ok: false; reason: "BIKE_NOT_FOUND" | "INVALID_DATES" | "BIKE_UNAVAILABLE" }
  | { ok: false; reason: "RENTAL_DAYS_OUT_OF_RANGE"; minRentalDays: number; maxRentalDays: number | null };

export function createBookingApplication(ports: RentalsBookingsPorts) {
  return {
    getForUser(userId: string, status?: string) {
      return ports.bookings.findByUser(userId, status);
    },

    getForPartner(ownerId: string) {
      return ports.bookings.findForPartner(ownerId);
    },

    async create(userId: string, input: CreateBookingInput): Promise<CreateBookingResult> {
      const bike = await ports.bikes.findForBooking(input.bikeId);
      if (!bike) return { ok: false, reason: "BIKE_NOT_FOUND" };

      const startDate = new Date(input.startDate);
      const endDate = new Date(input.endDate);
      if (!isValidBookingDateRange(startDate, endDate)) {
        return { ok: false, reason: "INVALID_DATES" };
      }
      // ADR-116: the owner's min/max rental length. Older bikes have 1 and no max, so nothing changes for them.
      const minRentalDays = bike.minRentalDays ?? 1;
      const maxRentalDays = bike.maxRentalDays ?? null;
      if (!isWithinRentalDays(rentalDaysBetween(startDate, endDate), minRentalDays, maxRentalDays)) {
        return { ok: false, reason: "RENTAL_DAYS_OUT_OF_RANGE", minRentalDays, maxRentalDays };
      }

      const totalPrice = computeBookingTotal(bike.pricePerDay, startDate, endDate);
      const status = initialBookingStatus(bike.instantBooking);

      const booking = await ports.bookings.createIfAvailable({
        userId,
        bikeId: input.bikeId,
        startDate,
        endDate,
        pickupCity: input.pickupCity,
        totalPrice,
        status,
      });
      if (!booking) return { ok: false, reason: "BIKE_UNAVAILABLE" };
      return { ok: true, booking };
    },
  };
}

export type BookingApplication = ReturnType<typeof createBookingApplication>;
