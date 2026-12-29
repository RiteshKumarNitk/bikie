import { blockRangeFromDays } from "../domain/block-dates";
import { formatBookingWindow } from "../domain/booking-window";
import { allowedFromStatuses, type BookingActor, type BookingStatusValue } from "../domain/booking-transitions";
import { missingForPublish, type PublishField } from "../domain/listing-rules";
import { canListBikes } from "../domain/partner-features";
import type {
  BikeBlock,
  BikeDocumentRecord,
  BikeDocumentType,
  OwnerBikeDetail,
  OwnerListingStatus,
  PartnerBikeFields,
  PartnerBookingDTO,
  RentalsBookingsPorts,
} from "../ports";
import { createBookingTeller } from "./notify";

export type FleetFailureReason = "NOT_A_PARTNER" | "WRONG_PARTNER_TYPE" | "NOT_FOUND" | "HAS_BOOKINGS";
export type BookingTransitionFailureReason = "INVALID_TRANSITION" | "NOT_FOUND_OR_STALE";
/** ADR-117 — options on an owner's move: a no-show reason and a note the rider sees. */
export type BookingChangeOptions = { reason?: "NO_SHOW"; note?: string | null; now?: Date };
/** ADR-116 */
export type ListingFailureReason =
  | "NOT_FOUND"
  | "HIDDEN_BY_ADMIN"
  | "STALE"
  | "INVALID_RENTAL_DAYS"
  | "INVALID_STATUS_CHANGE";
export type BlockFailureReason = "NOT_FOUND" | "INVALID_DATES" | "IN_THE_PAST" | "TOO_LONG" | "OVERLAPS_BOOKING";
export type DocumentFailureReason = "NOT_FOUND" | "EXPIRY_REQUIRED";

type Result<T, R extends string> = ({ ok: true } & T) | { ok: false; reason: R };
/** ADR-116 — publishing failed because required fields are missing; `missing` names them. */
type Incomplete = { ok: false; reason: "LISTING_INCOMPLETE"; missing: PublishField[] };

/** ADR-116 — a bike paper as its owner (or an admin) sees it: never the raw file id, only a link
 * that expires in a few minutes. */
export type OwnerBikeDocument = {
  type: BikeDocumentType;
  expiresAt: string | null;
  expired: boolean;
  updatedAt: string;
  viewUrl: string;
};

const EXPIRY_REQUIRED_TYPES: ReadonlySet<BikeDocumentType> = new Set(["INSURANCE", "PUC", "PERMIT"]);

function rentalDaysValid(min: number | undefined, max: number | null | undefined): boolean {
  if (min === undefined || max === undefined || max === null) return true;
  return min <= max;
}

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
  const app = {
    /**
     * ADR-116: a client that asks for `listingStatus: "LIVE"` must send everything
     * `missingForPublish` needs. A client that sends no `listingStatus` at all (every app version
     * before this change, and the web Fleet page) gets LIVE exactly as before, unchecked, so old
     * apps keep working. `DRAFT` saves without any check.
     */
    async createBike(
      userId: string,
      input: PartnerBikeFields,
    ): Promise<Result<{ bike: OwnerBikeDetail }, FleetFailureReason | "INVALID_RENTAL_DAYS"> | Incomplete> {
      const partner = await ports.fleetPartners.findPartnerByUserId(userId);
      if (!partner) return { ok: false, reason: "NOT_A_PARTNER" };
      if (!canListBikes(partner.type)) return { ok: false, reason: "WRONG_PARTNER_TYPE" };
      if (!rentalDaysValid(input.minRentalDays ?? 1, input.maxRentalDays)) {
        return { ok: false, reason: "INVALID_RENTAL_DAYS" };
      }
      if (input.listingStatus === "LIVE") {
        const missing = missingForPublish(input);
        if (missing.length > 0) return { ok: false, reason: "LISTING_INCOMPLETE", missing };
      }
      const listingStatus: OwnerListingStatus = input.listingStatus === "DRAFT" ? "DRAFT" : "LIVE";
      const bike = await ports.fleetBikes.create(userId, slugify(input.name), { ...input, listingStatus });
      return { ok: true, bike };
    },

    async getOwnBike(userId: string, bikeId: string): Promise<Result<{ bike: OwnerBikeDetail }, FleetFailureReason>> {
      const bike = await ports.fleetBikes.findOwn(bikeId, userId);
      return bike ? { ok: true, bike } : { ok: false, reason: "NOT_FOUND" };
    },

    /**
     * Edits fields, and (ADR-116) optionally moves the listing status in the same call. Fields are
     * saved first; if the status move then fails (e.g. publishing a draft that is still missing
     * photos), the edits stay saved and the failure says what's missing.
     */
    async updateOwnBike(
      userId: string,
      bikeId: string,
      data: Partial<PartnerBikeFields>,
    ): Promise<Result<{ bike: OwnerBikeDetail }, FleetFailureReason | ListingFailureReason> | Incomplete> {
      const { listingStatus, ...fields } = data;
      const current = await ports.fleetBikes.findOwn(bikeId, userId);
      if (!current) return { ok: false, reason: "NOT_FOUND" };
      const min = fields.minRentalDays ?? current.minRentalDays;
      const max = fields.maxRentalDays === undefined ? current.maxRentalDays : fields.maxRentalDays;
      if (!rentalDaysValid(min, max)) return { ok: false, reason: "INVALID_RENTAL_DAYS" };

      let bike: OwnerBikeDetail = current;
      if (Object.keys(fields).length > 0) {
        const updated = await ports.fleetBikes.updateOwn(bikeId, userId, fields);
        if (!updated) return { ok: false, reason: "NOT_FOUND" };
        bike = updated;
      }
      if (listingStatus !== undefined && listingStatus !== bike.listingStatus) {
        return app.setListingStatus(userId, bikeId, listingStatus);
      }
      return { ok: true, bike };
    },

    /**
     * ADR-116 — the owner's Publish / Pause / Resume / back-to-draft switch. Publishing a DRAFT
     * checks `missingForPublish`; resuming a PAUSED bike does not (it was live before, and bikes
     * listed before the publish rule must not get stuck). A draft can only be published, never
     * paused: otherwise DRAFT → PAUSED → LIVE would skip the publish check. A bike an admin HIDDEN
     * can't be moved by its owner at all.
     */
    async setListingStatus(
      userId: string,
      bikeId: string,
      to: OwnerListingStatus,
    ): Promise<Result<{ bike: OwnerBikeDetail }, ListingFailureReason> | Incomplete> {
      const bike = await ports.fleetBikes.findOwn(bikeId, userId);
      if (!bike) return { ok: false, reason: "NOT_FOUND" };
      if (bike.listingStatus === "HIDDEN") return { ok: false, reason: "HIDDEN_BY_ADMIN" };
      if (bike.listingStatus === to) return { ok: true, bike };
      if (bike.listingStatus === "DRAFT" && to === "PAUSED") return { ok: false, reason: "INVALID_STATUS_CHANGE" };
      if (to === "LIVE" && bike.listingStatus === "DRAFT") {
        const missing = missingForPublish(bike);
        if (missing.length > 0) return { ok: false, reason: "LISTING_INCOMPLETE", missing };
      }
      const moved = await ports.fleetBikes.setListingStatus(bikeId, userId, [bike.listingStatus], to);
      if (!moved) return { ok: false, reason: "STALE" };
      const fresh = await ports.fleetBikes.findOwn(bikeId, userId);
      return fresh ? { ok: true, bike: fresh } : { ok: false, reason: "NOT_FOUND" };
    },

    async deleteOwnBike(userId: string, bikeId: string): Promise<Result<object, FleetFailureReason>> {
      const outcome = await ports.fleetBikes.deleteOwnIfUnbooked(bikeId, userId);
      if (outcome === "DELETED") return { ok: true };
      return { ok: false, reason: outcome };
    },

    // --- ADR-116: owner-blocked dates ---

    async listBlocks(userId: string, bikeId: string): Promise<Result<{ blocks: BikeBlock[] }, "NOT_FOUND">> {
      const blocks = await ports.bikeBlocks.listForOwnBike(bikeId, userId);
      return blocks ? { ok: true, blocks } : { ok: false, reason: "NOT_FOUND" };
    },

    /** `startDay`/`endDay` are calendar days in India time, both inclusive. */
    async addBlock(
      userId: string,
      bikeId: string,
      input: { startDay: string; endDay: string; reason?: string | null },
      now: Date = new Date(),
    ): Promise<Result<{ block: BikeBlock }, BlockFailureReason>> {
      const range = blockRangeFromDays(input.startDay, input.endDay, now);
      if (!range.ok) return { ok: false, reason: range.reason };
      const result = await ports.bikeBlocks.createIfFree({
        bikeId,
        ownerId: userId,
        startDate: range.startDate,
        endDate: range.endDate,
        reason: input.reason?.trim() || null,
      });
      if (result.outcome === "CREATED") return { ok: true, block: result.block };
      return { ok: false, reason: result.outcome };
    },

    async removeBlock(userId: string, bikeId: string, blockId: string): Promise<Result<object, "NOT_FOUND">> {
      const removed = await ports.bikeBlocks.deleteForOwnBike(blockId, bikeId, userId);
      return removed ? { ok: true } : { ok: false, reason: "NOT_FOUND" };
    },

    // --- ADR-116: bike papers (private) ---

    async listDocuments(userId: string, bikeId: string, now: Date = new Date()): Promise<Result<{ documents: OwnerBikeDocument[] }, "NOT_FOUND">> {
      const bike = await ports.fleetBikes.findOwn(bikeId, userId);
      if (!bike) return { ok: false, reason: "NOT_FOUND" };
      const records = await ports.bikeDocuments.listForBike(bikeId);
      return { ok: true, documents: records.map((r) => toOwnerDocument(r, ports, now)) };
    },

    /** Uploads (or replaces) one paper. Insurance, PUC and permit need an expiry date, because
     * an expired one is what stops new bookings. The replaced file is deleted best-effort. */
    async uploadDocument(
      userId: string,
      bikeId: string,
      input: { type: BikeDocumentType; expiresAt: Date | null; file: Buffer; mimeType: string },
      now: Date = new Date(),
    ): Promise<Result<{ document: OwnerBikeDocument }, DocumentFailureReason>> {
      if (EXPIRY_REQUIRED_TYPES.has(input.type) && !input.expiresAt) return { ok: false, reason: "EXPIRY_REQUIRED" };
      const bike = await ports.fleetBikes.findOwn(bikeId, userId);
      if (!bike) return { ok: false, reason: "NOT_FOUND" };
      const stored = await ports.privateFiles.upload(input.file, input.mimeType);
      const { document, replacedPublicId } = await ports.bikeDocuments.upsert({
        bikeId,
        type: input.type,
        filePublicId: stored.publicId,
        fileFormat: stored.format,
        expiresAt: input.expiresAt,
      });
      if (replacedPublicId) {
        await ports.privateFiles.remove(replacedPublicId).catch((err) =>
          console.error(`BIKE_DOCUMENT_OLD_FILE_DELETE_FAILED bikeId=${bikeId} type=${input.type} error=${String(err).slice(0, 200)}`),
        );
      }
      return { ok: true, document: toOwnerDocument(document, ports, now) };
    },

    async deleteDocument(userId: string, bikeId: string, type: BikeDocumentType): Promise<Result<object, "NOT_FOUND">> {
      const bike = await ports.fleetBikes.findOwn(bikeId, userId);
      if (!bike) return { ok: false, reason: "NOT_FOUND" };
      const publicId = await ports.bikeDocuments.delete(bikeId, type);
      if (!publicId) return { ok: false, reason: "NOT_FOUND" };
      await ports.privateFiles.remove(publicId).catch((err) =>
        console.error(`BIKE_DOCUMENT_FILE_DELETE_FAILED bikeId=${bikeId} type=${type} error=${String(err).slice(0, 200)}`),
      );
      return { ok: true };
    },

    // --- ADR-116: admin ---

    /** Admins read any bike's papers (complaints, disputes); no ownership check by design. */
    async adminListDocuments(bikeId: string, now: Date = new Date()): Promise<OwnerBikeDocument[]> {
      const records = await ports.bikeDocuments.listForBike(bikeId);
      return records.map((r) => toOwnerDocument(r, ports, now));
    },

    async adminHideBike(adminUserId: string, bikeId: string, reason: string): Promise<Result<object, "NOT_FOUND">> {
      const hidden = await ports.fleetBikes.hideByAdmin(bikeId, adminUserId, reason.trim());
      if (!hidden) return { ok: false, reason: "NOT_FOUND" };
      // ADR-117: the owner hears it from us, with the reason, instead of finding out later.
      await tell(
        hidden.ownerId,
        "BIKE_HIDDEN",
        "Bike hidden by BIKIE",
        `${hidden.name} is hidden from riders: ${reason.trim()}. Fix this or contact BIKIE support to show it again.`,
        "partner_bike",
        bikeId,
      );
      return { ok: true };
    },

    async adminUnhideBike(bikeId: string): Promise<Result<object, "NOT_HIDDEN">> {
      const shown = await ports.fleetBikes.unhideByAdmin(bikeId);
      return shown ? { ok: true } : { ok: false, reason: "NOT_HIDDEN" };
    },

    getBookings(userId: string): Promise<PartnerBookingDTO[]> {
      return ports.bookingStatus.findForPartnerWithRenter(userId);
    },

    /** OWNER moves a booking on their own bike; RENTER cancels their own booking.
     *
     * ADR-117: accepting only works while the accept deadline is open; a cancel records why
     * (rider cancelled, owner declined a request, owner cancelled a confirmed booking, or no-show
     * once pickup time has passed); the other side is notified. Each attempt is one conditional
     * UPDATE, so a double tap or a race with the timeout job can't apply two outcomes. */
    async changeBookingStatus(
      actor: BookingActor,
      userId: string,
      bookingId: string,
      to: BookingStatusValue,
      options: BookingChangeOptions = {},
    ): Promise<Result<object, BookingTransitionFailureReason>> {
      const from = allowedFromStatuses(actor, to);
      if (from.length === 0) return { ok: false, reason: "INVALID_TRANSITION" };
      if (options.reason === "NO_SHOW" && (actor !== "OWNER" || to !== "CANCELLED")) {
        return { ok: false, reason: "INVALID_TRANSITION" };
      }
      const now = options.now ?? new Date();
      const note = options.note?.trim() ? options.note.trim() : null;
      const who = actor === "OWNER" ? { ownerId: userId } : { userId };

      let outcome: "CONFIRMED" | "ACTIVE" | "COMPLETED" | "RIDER_CANCELLED" | "OWNER_DECLINED" | "OWNER_CANCELLED" | "NO_SHOW" | null =
        null;
      if (to !== "CANCELLED") {
        const moved = await ports.bookingStatus.transition({
          bookingId,
          from,
          to,
          ...who,
          ...(to === "CONFIRMED" && { acceptOpenAt: now }),
        });
        if (moved) outcome = to as "CONFIRMED" | "ACTIVE" | "COMPLETED";
      } else if (actor === "RENTER") {
        const moved = await ports.bookingStatus.transition({
          bookingId,
          from,
          to,
          ...who,
          cancel: { reason: "RIDER_CANCELLED", note: null, at: now },
        });
        if (moved) outcome = "RIDER_CANCELLED";
      } else if (options.reason === "NO_SHOW") {
        const moved = await ports.bookingStatus.transition({
          bookingId,
          from: ["CONFIRMED"],
          to,
          ...who,
          pickupPassedAt: now,
          cancel: { reason: "NO_SHOW", note, at: now },
        });
        if (moved) outcome = "NO_SHOW";
      } else {
        // A request is "declined", a confirmed booking is "cancelled" — try each conditionally.
        if (
          await ports.bookingStatus.transition({
            bookingId,
            from: ["PENDING"],
            to,
            ...who,
            cancel: { reason: "OWNER_DECLINED", note, at: now },
          })
        ) {
          outcome = "OWNER_DECLINED";
        } else if (
          await ports.bookingStatus.transition({
            bookingId,
            from: ["CONFIRMED"],
            to,
            ...who,
            cancel: { reason: "OWNER_CANCELLED", note, at: now },
          })
        ) {
          outcome = "OWNER_CANCELLED";
        }
      }
      if (!outcome) return { ok: false, reason: "NOT_FOUND_OR_STALE" };
      await notifyBookingChange(bookingId, outcome);
      return { ok: true };
    },

    /** ADR-117 — the owner records that the rider paid at the shop (launch: pay at shop only). */
    async markBookingPaid(userId: string, bookingId: string): Promise<Result<object, "NOT_FOUND_OR_STALE">> {
      const marked = await ports.bookingStatus.markPaid(bookingId, userId);
      return marked ? { ok: true } : { ok: false, reason: "NOT_FOUND_OR_STALE" };
    },
  };

  const tell = createBookingTeller(ports);

  async function notifyBookingChange(
    bookingId: string,
    outcome: "CONFIRMED" | "ACTIVE" | "COMPLETED" | "RIDER_CANCELLED" | "OWNER_DECLINED" | "OWNER_CANCELLED" | "NO_SHOW",
  ): Promise<void> {
    // Hand-over and return happen face to face at the shop: no notification for those.
    if (outcome === "ACTIVE" || outcome === "COMPLETED") return;
    const n = await ports.bookingStatus.findNotice(bookingId).catch(() => null);
    if (!n) return;
    const window = formatBookingWindow(n.startDate, n.endDate);
    const withNote = (text: string) => (n.cancelNote ? `${text} Note from the shop: "${n.cancelNote}"` : text);
    switch (outcome) {
      case "CONFIRMED":
        return tell(
          n.renterId,
          "BOOKING_CONFIRMED",
          "Booking confirmed",
          `${n.bikeName} is booked for ${window}. Open the booking for the shop's address and phone. Pay at the shop at pickup.`,
          "booking",
          bookingId,
        );
      case "OWNER_DECLINED":
        return tell(
          n.renterId,
          "BOOKING_DECLINED",
          "Booking request declined",
          withNote(`The shop can't give you ${n.bikeName} for ${window}. Nothing was charged.`),
          "booking",
          bookingId,
        );
      case "OWNER_CANCELLED":
        return tell(
          n.renterId,
          "BOOKING_CANCELLED",
          "Booking cancelled by the shop",
          withNote(`Your booking of ${n.bikeName} for ${window} was cancelled by the shop. Nothing was charged.`),
          "booking",
          bookingId,
        );
      case "NO_SHOW":
        return tell(
          n.renterId,
          "BOOKING_CANCELLED",
          "Booking marked as no-show",
          withNote(`The shop marked your ${n.bikeName} booking (${window}) as a no-show, so it was cancelled.`),
          "booking",
          bookingId,
        );
      case "RIDER_CANCELLED":
        return tell(
          n.ownerId,
          "BOOKING_CANCELLED",
          "Booking cancelled",
          `${n.renterName} cancelled ${n.bikeName} for ${window}. Those dates are free again.`,
          "partner_booking",
          bookingId,
        );
    }
  }

  return app;
}

function toOwnerDocument(record: BikeDocumentRecord, ports: RentalsBookingsPorts, now: Date): OwnerBikeDocument {
  return {
    type: record.type,
    expiresAt: record.expiresAt,
    expired: record.expiresAt !== null && new Date(record.expiresAt).getTime() < now.getTime(),
    updatedAt: record.updatedAt,
    viewUrl: ports.privateFiles.downloadUrl(record.filePublicId, record.fileFormat),
  };
}

export type FleetApplication = ReturnType<typeof createFleetApplication>;
