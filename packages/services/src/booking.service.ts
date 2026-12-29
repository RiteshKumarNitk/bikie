import {
  getRentalsBookingsModule,
  type CreateBookingResult,
  type QuoteResult,
} from "./modules/rentals-bookings/public";
import type { BikeAvailabilityDTO, BookingDTO } from "@bikie/types";
import type { BookingQuoteInput, CreateBookingInput } from "@bikie/validation";

export type { CreateBookingResult, QuoteResult };

/** Compatibility facade — routes keep importing BookingService. */
export const BookingService = {
  async getForUser(userId: string, status?: string): Promise<BookingDTO[]> {
    return getRentalsBookingsModule().bookings.getForUser(userId, status);
  },

  async getForPartner(ownerId: string): Promise<BookingDTO[]> {
    return getRentalsBookingsModule().bookings.getForPartner(ownerId);
  },

  async create(userId: string, input: CreateBookingInput): Promise<CreateBookingResult> {
    return getRentalsBookingsModule().bookings.create(userId, input);
  },

  /** ADR-117 */
  async quote(input: BookingQuoteInput, userId: string | null): Promise<QuoteResult> {
    return getRentalsBookingsModule().bookings.quote(input, userId);
  },

  async availability(slug: string): Promise<BikeAvailabilityDTO | null> {
    return getRentalsBookingsModule().bookings.availability(slug);
  },

  async runScheduledTasks() {
    return getRentalsBookingsModule().bookings.runScheduledTasks();
  },
};
