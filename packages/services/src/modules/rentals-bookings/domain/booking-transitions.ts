export type BookingStatusValue = "PENDING" | "CONFIRMED" | "ACTIVE" | "COMPLETED" | "CANCELLED";

export type BookingActor = "OWNER" | "RENTER";

/** Allowed booking lifecycle moves, keyed by the target status → the statuses it may come from.
 * OWNER = the Service Provider who owns the bike; RENTER = the rider who made the booking.
 * Admin keeps its own unrestricted override (`PATCH /api/admin/bookings/:id`), untouched. */
const TRANSITIONS: Record<BookingActor, Partial<Record<BookingStatusValue, BookingStatusValue[]>>> = {
  OWNER: {
    CONFIRMED: ["PENDING"],
    ACTIVE: ["CONFIRMED"],
    COMPLETED: ["ACTIVE"],
    CANCELLED: ["PENDING", "CONFIRMED"],
  },
  RENTER: {
    CANCELLED: ["PENDING", "CONFIRMED"],
  },
};

/** The statuses a booking must currently be in for `actor` to move it to `to`; empty when the
 * move is never allowed for that actor. */
export function allowedFromStatuses(actor: BookingActor, to: BookingStatusValue): BookingStatusValue[] {
  return TRANSITIONS[actor][to] ?? [];
}
