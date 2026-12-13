import { allowedFromStatuses, type BookingActor, type BookingStatusValue } from "../domain/booking-transitions";
import { canListBikes } from "../domain/partner-features";
import type { OwnerBikeDetail, PartnerBikeFields, PartnerBookingDTO, RentalsBookingsPorts } from "../ports";

export type FleetFailureReason = "NOT_A_PARTNER" | "WRONG_PARTNER_TYPE" | "NOT_FOUND" | "HAS_BOOKINGS";
export type BookingTransitionFailureReason = "INVALID_TRANSITION" | "NOT_FOUND_OR_STALE";

type Result<T, R extends string> = ({ ok: true } & T) | { ok: false; reason: R };

/** URL-safe slug from the bike name plus a short random suffix — the client never chooses a slug,
 * so two providers listing "Royal Enfield Classic 350" can't collide or overwrite each other. */
export function generateBikeSlug(name: string, random: () => string = defaultSuffix): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "bike"}-${random()}`;
}

function defaultSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

/** A Service Provider's own bikes and the bookings on them. Every method re-derives ownership
 * from the caller's own `userId` — a `bikeId`/`bookingId` from the client is only ever a lookup
 * key, never trusted on its own.
 *
 * Only NEW listings require a RENTAL-type provider. Reading, editing and removing bikes the
 * caller already owns stays open to any provider type, so a provider who listed bikes before this
 * gate existed (or whose type an admin later changed) is never locked out of their own fleet. */
export function createFleetApplication(ports: RentalsBookingsPorts, slugify = generateBikeSlug) {
  return {
    async createBike(userId: string, input: PartnerBikeFields): Promise<Result<{ bike: OwnerBikeDetail }, FleetFailureReason>> {
      const partner = await ports.fleetPartners.findPartnerByUserId(userId);
      if (!partner) return { ok: false, reason: "NOT_A_PARTNER" };
      if (!canListBikes(partner.type)) return { ok: false, reason: "WRONG_PARTNER_TYPE" };
      const bike = await ports.fleetBikes.create(userId, slugify(input.name), input);
      return { ok: true, bike };
    },

    async getOwnBike(userId: string, bikeId: string): Promise<Result<{ bike: OwnerBikeDetail }, FleetFailureReason>> {
      const bike = await ports.fleetBikes.findOwn(bikeId, userId);
      return bike ? { ok: true, bike } : { ok: false, reason: "NOT_FOUND" };
    },

    async updateOwnBike(
      userId: string,
      bikeId: string,
      data: Partial<PartnerBikeFields>,
    ): Promise<Result<{ bike: OwnerBikeDetail }, FleetFailureReason>> {
      const bike = await ports.fleetBikes.updateOwn(bikeId, userId, data);
      return bike ? { ok: true, bike } : { ok: false, reason: "NOT_FOUND" };
    },

    async deleteOwnBike(userId: string, bikeId: string): Promise<Result<object, FleetFailureReason>> {
      const outcome = await ports.fleetBikes.deleteOwnIfUnbooked(bikeId, userId);
      if (outcome === "DELETED") return { ok: true };
      return { ok: false, reason: outcome };
    },

    getBookings(userId: string): Promise<PartnerBookingDTO[]> {
      return ports.bookingStatus.findForPartnerWithRenter(userId);
    },

    /** OWNER moves a booking on their own bike; RENTER cancels their own booking. */
    async changeBookingStatus(
      actor: BookingActor,
      userId: string,
      bookingId: string,
      to: BookingStatusValue,
    ): Promise<Result<object, BookingTransitionFailureReason>> {
      const from = allowedFromStatuses(actor, to);
      if (from.length === 0) return { ok: false, reason: "INVALID_TRANSITION" };
      const moved = await ports.bookingStatus.transition({
        bookingId,
        from,
        to,
        ...(actor === "OWNER" ? { ownerId: userId } : { userId }),
      });
      return moved ? { ok: true } : { ok: false, reason: "NOT_FOUND_OR_STALE" };
    },
  };
}

export type FleetApplication = ReturnType<typeof createFleetApplication>;
