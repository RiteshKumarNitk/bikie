import { describe, expect, it, vi } from "vitest";

vi.mock("@bikie/database", () => ({
  bikeRepository: {},
  bookingRepository: {},
  partnerRepository: {},
  reviewRepository: {},
  wishlistRepository: {},
}));

import { createFleetApplication, generateBikeSlug } from "./application/fleet.application";
import { allowedFromStatuses } from "./domain/booking-transitions";
import { canListBikes, partnerFeaturesForType } from "./domain/partner-features";
import { blockRangeFromDays, istToday } from "./domain/block-dates";
import { missingForPublish } from "./domain/listing-rules";
import { createBookingApplication } from "./application/booking.application";
import type { BikeModelDTO } from "@bikie/types";
import type { OwnerBikeDetail, RentalsBookingsPorts } from "./ports";

const bikeInput = {
  name: "Royal Enfield Classic 350",
  brand: "Royal Enfield",
  categoryId: "cat-1",
  city: "Jaipur",
  pricePerDay: 1200,
  imageUrl: "https://example.com/bike.jpg",
};

function makePorts(overrides: Partial<RentalsBookingsPorts> = {}): RentalsBookingsPorts {
  return {
    bikes: { findForBooking: vi.fn(), findPublicIdBySlug: vi.fn(async () => null) },
    bookings: {
      createIfAvailable: vi.fn(),
      findById: vi.fn(),
      findByUser: vi.fn(),
      findForPartner: vi.fn(),
      findBusyRanges: vi.fn(async () => []),
    },
    reviews: {
      findByBookingId: vi.fn(),
      create: vi.fn(),
      findForBike: vi.fn(),
      findForUser: vi.fn(),
      findForOwner: vi.fn(),
    },
    wishlist: { findByUser: vi.fn(), add: vi.fn(), remove: vi.fn() },
    fleetPartners: { findPartnerByUserId: vi.fn(async () => ({ id: "p1", type: "RENTAL" })) },
    fleetBikes: {
      findOwn: vi.fn(async () => null),
      create: vi.fn(async (_owner, slug) => ({ id: "b1", slug }) as unknown as OwnerBikeDetail),
      updateOwn: vi.fn(async () => null),
      deleteOwnIfUnbooked: vi.fn(async () => "DELETED" as const),
      setListingStatus: vi.fn(async () => true),
      hideByAdmin: vi.fn(async () => ({ ownerId: "owner-1", name: "Bike" })),
      unhideByAdmin: vi.fn(async () => true),
    },
    bookingStatus: {
      transition: vi.fn(async () => true),
      findForPartnerWithRenter: vi.fn(async () => []),
      findNotice: vi.fn(async () => null),
      markPaid: vi.fn(async () => true),
    },
    bikeBlocks: {
      listForOwnBike: vi.fn(async () => []),
      createIfFree: vi.fn(),
      deleteForOwnBike: vi.fn(async () => true),
    },
    bikeDocuments: { listForBike: vi.fn(async () => []), upsert: vi.fn(), delete: vi.fn(async () => null) },
    privateFiles: {
      upload: vi.fn(async () => ({ publicId: "bikie/private/doc-1", format: "jpg" })),
      downloadUrl: vi.fn((id: string) => `https://signed.example/${id}`),
      remove: vi.fn(async () => undefined),
    },
    bookingTasks: {
      findExpiredPendingIds: vi.fn(async () => []),
      expirePending: vi.fn(async () => true),
      findDueReminders: vi.fn(async () => []),
      claimReminder: vi.fn(async () => true),
      findDuePaperReminders: vi.fn(async () => []),
      claimPaperReminder: vi.fn(async () => true),
    },
    notifier: { notify: vi.fn(async () => undefined) },
    handovers: {
      ensurePickupOtps: vi.fn(async () => 0),
      findForOwnerAction: vi.fn(async () => null),
      claimOtpAttempt: vi.fn(async () => 1),
      completeHandover: vi.fn(async () => true),
      completeReturn: vi.fn(async () => true),
      findAdminDetail: vi.fn(async () => null),
      findCompletedForOwnerBetween: vi.fn(async () => []),
    },
    bikeModels: {
      list: vi.fn(async () => []),
      find: vi.fn(async () => null),
      create: vi.fn(async () => null),
      update: vi.fn(async () => "NOT_FOUND" as const),
      categoryIdFor: vi.fn(async () => "cat-scooter"),
    },
    ...overrides,
  };
}

describe("partner features by service type", () => {
  it("gives FLEET only to rental providers and SOS to every provider", () => {
    expect(partnerFeaturesForType("RENTAL")).toEqual(["SOS", "FLEET"]);
    expect(partnerFeaturesForType("MECHANIC")).toEqual(["SOS", "MECHANIC_LISTINGS"]);
    expect(partnerFeaturesForType("HOTEL")).toEqual(["SOS"]);
    expect(partnerFeaturesForType(null)).toEqual([]);
    expect(canListBikes("RENTAL")).toBe(true);
    expect(canListBikes("MECHANIC")).toBe(false);
  });
});

describe("booking transitions", () => {
  it("lets the owner walk the lifecycle and the renter only cancel early", () => {
    expect(allowedFromStatuses("OWNER", "CONFIRMED")).toEqual(["PENDING"]);
    expect(allowedFromStatuses("OWNER", "ACTIVE")).toEqual(["CONFIRMED"]);
    expect(allowedFromStatuses("OWNER", "COMPLETED")).toEqual(["ACTIVE"]);
    expect(allowedFromStatuses("OWNER", "CANCELLED")).toEqual(["PENDING", "CONFIRMED"]);
    expect(allowedFromStatuses("OWNER", "PENDING")).toEqual([]);
    expect(allowedFromStatuses("RENTER", "CANCELLED")).toEqual(["PENDING", "CONFIRMED"]);
    expect(allowedFromStatuses("RENTER", "CONFIRMED")).toEqual([]);
    expect(allowedFromStatuses("RENTER", "COMPLETED")).toEqual([]);
  });
});

describe("generateBikeSlug", () => {
  it("builds a url-safe slug with a suffix", () => {
    expect(generateBikeSlug("Royal Enfield Classic 350!", () => "abc123")).toBe("royal-enfield-classic-350-abc123");
    expect(generateBikeSlug("  ###  ", () => "x")).toBe("bike-x");
  });
});

describe("fleet application", () => {
  it("creates a bike for a rental provider with a server-generated slug and the caller as owner", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports, () => "fixed-slug");
    const result = await app.createBike("user-1", bikeInput);
    expect(result).toEqual({ ok: true, bike: { id: "b1", slug: "fixed-slug" } });
    // ADR-116: a client that sends no listingStatus (every older app) still gets a LIVE bike.
    expect(ports.fleetBikes.create).toHaveBeenCalledWith("user-1", "fixed-slug", { ...bikeInput, listingStatus: "LIVE" });
  });

  it("refuses new listings from non-rental providers and accounts without a profile", async () => {
    const mechanic = makePorts({ fleetPartners: { findPartnerByUserId: vi.fn(async () => ({ id: "p", type: "MECHANIC" })) } });
    expect(await createFleetApplication(mechanic).createBike("u", bikeInput)).toEqual({ ok: false, reason: "WRONG_PARTNER_TYPE" });
    expect(mechanic.fleetBikes.create).not.toHaveBeenCalled();

    const none = makePorts({ fleetPartners: { findPartnerByUserId: vi.fn(async () => null) } });
    expect(await createFleetApplication(none).createBike("u", bikeInput)).toEqual({ ok: false, reason: "NOT_A_PARTNER" });
  });

  it("still lets any provider type edit and delete bikes they already own", async () => {
    const owned = { id: "b1" } as OwnerBikeDetail;
    const ports = makePorts({
      fleetPartners: { findPartnerByUserId: vi.fn(async () => ({ id: "p", type: "MECHANIC" })) },
      fleetBikes: {
        findOwn: vi.fn(async () => owned),
        create: vi.fn(),
        updateOwn: vi.fn(async () => owned),
        deleteOwnIfUnbooked: vi.fn(async () => "DELETED" as const),
        setListingStatus: vi.fn(async () => true),
        hideByAdmin: vi.fn(async () => ({ ownerId: "owner-1", name: "Bike" })),
        unhideByAdmin: vi.fn(async () => true),
      },
    });
    const app = createFleetApplication(ports);
    expect(await app.updateOwnBike("u", "b1", { pricePerDay: 900 })).toEqual({ ok: true, bike: owned });
    expect(ports.fleetBikes.updateOwn).toHaveBeenCalledWith("b1", "u", { pricePerDay: 900 });
    expect(await app.deleteOwnBike("u", "b1")).toEqual({ ok: true });
  });

  it("maps a missing/foreign bike to NOT_FOUND and a booked bike to HAS_BOOKINGS", async () => {
    const ports = makePorts();
    (ports.fleetBikes.deleteOwnIfUnbooked as ReturnType<typeof vi.fn>).mockResolvedValueOnce("HAS_BOOKINGS");
    const app = createFleetApplication(ports);
    expect(await app.getOwnBike("u", "x")).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(await app.updateOwnBike("u", "x", { city: "Pune" })).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(await app.deleteOwnBike("u", "b1")).toEqual({ ok: false, reason: "HAS_BOOKINGS" });
  });

  it("scopes owner transitions by bike owner and renter cancels by booking user", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);

    const now = new Date("2027-01-04T06:00:00Z");
    expect(await app.changeBookingStatus("OWNER", "owner-1", "bk1", "CONFIRMED", { now })).toEqual({ ok: true });
    expect(ports.bookingStatus.transition).toHaveBeenLastCalledWith({
      bookingId: "bk1",
      from: ["PENDING"],
      to: "CONFIRMED",
      ownerId: "owner-1",
      // ADR-117: accepting only works while the accept deadline is still open.
      acceptOpenAt: now,
      // ADR-119: accepting issues the rider's 4-digit pickup code.
      pickupOtp: expect.stringMatching(/^\d{4}$/),
    });

    expect(await app.changeBookingStatus("RENTER", "rider-1", "bk1", "CANCELLED", { now })).toEqual({ ok: true });
    expect(ports.bookingStatus.transition).toHaveBeenLastCalledWith({
      bookingId: "bk1",
      from: ["PENDING", "CONFIRMED"],
      to: "CANCELLED",
      userId: "rider-1",
      cancel: { reason: "RIDER_CANCELLED", note: null, at: now },
    });
  });

  it("rejects illegal moves without touching the database and reports stale ones", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(await app.changeBookingStatus("RENTER", "r", "bk", "COMPLETED")).toEqual({ ok: false, reason: "INVALID_TRANSITION" });
    expect(ports.bookingStatus.transition).not.toHaveBeenCalled();

    (ports.bookingStatus.transition as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    expect(await app.changeBookingStatus("OWNER", "o", "bk", "CONFIRMED")).toEqual({ ok: false, reason: "NOT_FOUND_OR_STALE" });
  });

  it("ADR-119: refuses a bare hand-over or return from older apps without touching the database", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(await app.changeBookingStatus("OWNER", "o", "bk", "ACTIVE")).toEqual({ ok: false, reason: "HANDOVER_FORM_REQUIRED" });
    expect(await app.changeBookingStatus("OWNER", "o", "bk", "COMPLETED")).toEqual({ ok: false, reason: "RETURN_FORM_REQUIRED" });
    // A rider still can't do either.
    expect(await app.changeBookingStatus("RENTER", "r", "bk", "ACTIVE")).toEqual({ ok: false, reason: "INVALID_TRANSITION" });
    expect(ports.bookingStatus.transition).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------
// ADR-116 — rental Phase 1: listing status, publish rule, blocked dates, private papers, admin hide
// ---------------------------------------------------------------------------------------------

const completeBike = {
  ...bikeInput,
  registrationNumber: "RJ14 AB 1234",
};

function ownBike(overrides: Partial<OwnerBikeDetail> = {}): OwnerBikeDetail {
  return {
    id: "b1",
    slug: "b1",
    category: { name: "Scooter", slug: "scooter" },
    ratingAvg: 0,
    ratingCount: 0,
    instantBooking: true,
    description: null,
    securityDeposit: 2000,
    engineCc: null,
    mileageKmpl: null,
    fuelTankLitres: null,
    hasAbs: false,
    helmetIncluded: true,
    deliveryAvailable: false,
    listingStatus: "LIVE",
    hiddenReason: null,
    modelYear: null,
    fuelType: null,
    transmission: null,
    color: null,
    kmLimitPerDay: null,
    extraKmRate: null,
    lateChargePerHour: null,
    minRentalDays: 1,
    maxRentalDays: null,
    pricePerWeek: null,
    pricePerMonth: null,
    helmetCount: null,
    deliveryCharge: null,
    modelId: null,
    ...completeBike,
    ...overrides,
  } as OwnerBikeDetail;
}

describe("publish rule (ADR-116, ADR-120: no photos needed)", () => {
  it("names every missing field, and needs no photo", () => {
    expect(missingForPublish(completeBike)).toEqual([]);
    expect(missingForPublish({ ...completeBike, imageUrl: "", registrationNumber: "  " } as never)).toEqual(["registrationNumber"]);
    expect(missingForPublish({})).toEqual(["name", "brand", "categoryId", "city", "pricePerDay", "registrationNumber"]);
  });
});

describe("blocked dates in India time (ADR-116)", () => {
  const now = new Date("2027-01-10T20:00:00Z"); // 11 Jan, 01:30 in India

  it("stores inclusive days as [midnight IST, next midnight IST)", () => {
    const r = blockRangeFromDays("2027-01-11", "2027-01-12", now);
    expect(r).toEqual({
      ok: true,
      startDate: new Date("2027-01-10T18:30:00Z"),
      endDate: new Date("2027-01-12T18:30:00Z"),
    });
    expect(istToday(now)).toBe("2027-01-11");
  });

  it("refuses past days, reversed or impossible dates, and very long ranges", () => {
    expect(blockRangeFromDays("2027-01-10", "2027-01-12", now)).toEqual({ ok: false, reason: "IN_THE_PAST" });
    expect(blockRangeFromDays("2027-01-13", "2027-01-12", now)).toEqual({ ok: false, reason: "INVALID_DATES" });
    expect(blockRangeFromDays("2027-02-30", "2027-03-01", now)).toEqual({ ok: false, reason: "INVALID_DATES" });
    expect(blockRangeFromDays("11-01-2027", "2027-01-12", now)).toEqual({ ok: false, reason: "INVALID_DATES" });
    expect(blockRangeFromDays("2027-01-11", "2028-01-12", now)).toEqual({ ok: false, reason: "TOO_LONG" });
  });
});

describe("listing status (ADR-116)", () => {
  it("creating with LIVE checks the publish rule; DRAFT skips it; no status (old apps) stays LIVE", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports, () => "s");

    expect(await app.createBike("u", { ...bikeInput, listingStatus: "LIVE" })).toEqual({
      ok: false,
      reason: "LISTING_INCOMPLETE",
      missing: ["registrationNumber"],
    });
    expect(ports.fleetBikes.create).not.toHaveBeenCalled();

    await app.createBike("u", { ...bikeInput, listingStatus: "DRAFT" });
    expect(ports.fleetBikes.create).toHaveBeenLastCalledWith("u", "s", { ...bikeInput, listingStatus: "DRAFT" });

    await app.createBike("u", { ...completeBike, listingStatus: "LIVE" });
    expect(ports.fleetBikes.create).toHaveBeenLastCalledWith("u", "s", { ...completeBike, listingStatus: "LIVE" });
  });

  it("refuses a minimum rental length above the maximum", async () => {
    const app = createFleetApplication(makePorts());
    expect(await app.createBike("u", { ...bikeInput, minRentalDays: 5, maxRentalDays: 2 })).toEqual({
      ok: false,
      reason: "INVALID_RENTAL_DAYS",
    });
  });

  it("publishing a draft needs the required fields; resuming a paused bike does not", async () => {
    const draft = ownBike({ listingStatus: "DRAFT", registrationNumber: null });
    const ports = makePorts();
    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(draft);
    const app = createFleetApplication(ports);
    expect(await app.setListingStatus("u", "b1", "LIVE")).toEqual({ ok: false, reason: "LISTING_INCOMPLETE", missing: ["registrationNumber"] });
    expect(ports.fleetBikes.setListingStatus).not.toHaveBeenCalled();

    // An older bike with no registration number can still be paused and resumed.
    const legacyPaused = ownBike({ listingStatus: "PAUSED", registrationNumber: null });
    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(legacyPaused);
    const resumed = await app.setListingStatus("u", "b1", "LIVE");
    expect(resumed.ok).toBe(true);
    expect(ports.fleetBikes.setListingStatus).toHaveBeenCalledWith("b1", "u", ["PAUSED"], "LIVE");
  });

  it("a draft can't be paused, so DRAFT → PAUSED → LIVE can't skip the publish check", async () => {
    const ports = makePorts();
    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(ownBike({ listingStatus: "DRAFT", registrationNumber: null }));
    const app = createFleetApplication(ports);
    expect(await app.setListingStatus("u", "b1", "PAUSED")).toEqual({ ok: false, reason: "INVALID_STATUS_CHANGE" });
    expect(ports.fleetBikes.setListingStatus).not.toHaveBeenCalled();
  });

  it("an owner can't move a bike an admin hid, and a lost race reports STALE", async () => {
    const ports = makePorts();
    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(ownBike({ listingStatus: "HIDDEN" }));
    const app = createFleetApplication(ports);
    expect(await app.setListingStatus("u", "b1", "PAUSED")).toEqual({ ok: false, reason: "HIDDEN_BY_ADMIN" });

    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(ownBike({ listingStatus: "LIVE" }));
    (ports.fleetBikes.setListingStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    expect(await app.setListingStatus("u", "b1", "PAUSED")).toEqual({ ok: false, reason: "STALE" });
  });

  it("PATCH saves fields, then moves the status; a status-only PATCH doesn't touch fields", async () => {
    const ports = makePorts();
    const live = ownBike();
    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(live);
    (ports.fleetBikes.updateOwn as ReturnType<typeof vi.fn>).mockResolvedValue(live);
    const app = createFleetApplication(ports);

    const paused = await app.updateOwnBike("u", "b1", { listingStatus: "PAUSED" });
    expect(paused.ok).toBe(true);
    expect(ports.fleetBikes.updateOwn).not.toHaveBeenCalled();
    expect(ports.fleetBikes.setListingStatus).toHaveBeenCalledWith("b1", "u", ["LIVE"], "PAUSED");

    await app.updateOwnBike("u", "b1", { kmLimitPerDay: 150 });
    expect(ports.fleetBikes.updateOwn).toHaveBeenCalledWith("b1", "u", { kmLimitPerDay: 150 });
  });
});

describe("blocked dates (ADR-116)", () => {
  const now = new Date("2027-01-10T20:00:00Z");

  it("passes India-midnight instants to the locked insert and maps its outcomes", async () => {
    const ports = makePorts();
    const create = ports.bikeBlocks.createIfFree as ReturnType<typeof vi.fn>;
    const app = createFleetApplication(ports);

    create.mockResolvedValueOnce({ outcome: "CREATED", block: { id: "k1", startDate: "a", endDate: "b", reason: "Service" } });
    expect(await app.addBlock("u", "b1", { startDay: "2027-01-11", endDay: "2027-01-11", reason: " Service " }, now)).toEqual({
      ok: true,
      block: { id: "k1", startDate: "a", endDate: "b", reason: "Service" },
    });
    expect(create).toHaveBeenCalledWith({
      bikeId: "b1",
      ownerId: "u",
      startDate: new Date("2027-01-10T18:30:00Z"),
      endDate: new Date("2027-01-11T18:30:00Z"),
      reason: "Service",
    });

    create.mockResolvedValueOnce({ outcome: "OVERLAPS_BOOKING" });
    expect(await app.addBlock("u", "b1", { startDay: "2027-01-11", endDay: "2027-01-12" }, now)).toEqual({
      ok: false,
      reason: "OVERLAPS_BOOKING",
    });

    expect(await app.addBlock("u", "b1", { startDay: "2027-01-01", endDay: "2027-01-02" }, now)).toEqual({
      ok: false,
      reason: "IN_THE_PAST",
    });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("listing or removing blocks on someone else's bike is NOT_FOUND", async () => {
    const ports = makePorts();
    (ports.bikeBlocks.listForOwnBike as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    (ports.bikeBlocks.deleteForOwnBike as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    const app = createFleetApplication(ports);
    expect(await app.listBlocks("u", "other")).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(await app.removeBlock("u", "other", "k1")).toEqual({ ok: false, reason: "NOT_FOUND" });
  });
});

describe("private bike papers (ADR-116)", () => {
  const now = new Date("2027-01-10T00:00:00Z");
  const file = Buffer.from("x");

  it("insurance, PUC and permit need an expiry date; RC doesn't", async () => {
    const ports = makePorts();
    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(ownBike());
    (ports.bikeDocuments.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      document: { id: "d", type: "RC", filePublicId: "p", fileFormat: "jpg", expiresAt: null, updatedAt: "t" },
      replacedPublicId: null,
    });
    const app = createFleetApplication(ports);
    for (const type of ["INSURANCE", "PUC", "PERMIT"] as const) {
      expect(await app.uploadDocument("u", "b1", { type, expiresAt: null, file, mimeType: "image/jpeg" }, now)).toEqual({
        ok: false,
        reason: "EXPIRY_REQUIRED",
      });
    }
    expect(ports.privateFiles.upload).not.toHaveBeenCalled();
    const rc = await app.uploadDocument("u", "b1", { type: "RC", expiresAt: null, file, mimeType: "image/jpeg" }, now);
    expect(rc.ok).toBe(true);
  });

  it("never uploads to someone else's bike, and deletes the replaced file", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(
      await app.uploadDocument("u", "x", { type: "RC", expiresAt: null, file, mimeType: "image/jpeg" }, now),
    ).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(ports.privateFiles.upload).not.toHaveBeenCalled();

    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(ownBike());
    (ports.bikeDocuments.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      document: { id: "d", type: "INSURANCE", filePublicId: "new", fileFormat: "pdf", expiresAt: "2026-12-31T18:30:00.000Z", updatedAt: "t" },
      replacedPublicId: "old",
    });
    const result = await app.uploadDocument(
      "u",
      "b1",
      { type: "INSURANCE", expiresAt: new Date("2026-12-31T18:30:00Z"), file, mimeType: "application/pdf" },
      now,
    );
    expect(ports.privateFiles.remove).toHaveBeenCalledWith("old");
    // Already past `now`: shown to the owner as expired (and it keeps the bike off the app).
    expect(result).toEqual({
      ok: true,
      document: {
        type: "INSURANCE",
        expiresAt: "2026-12-31T18:30:00.000Z",
        expired: true,
        updatedAt: "t",
        viewUrl: "https://signed.example/new",
      },
    });
  });

  it("lists papers with short-lived links only, never the stored file id", async () => {
    const ports = makePorts();
    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(ownBike());
    (ports.bikeDocuments.listForBike as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: "d", type: "RC", filePublicId: "secret-id", fileFormat: "jpg", expiresAt: null, updatedAt: "t" },
    ]);
    const result = await createFleetApplication(ports).listDocuments("u", "b1", now);
    expect(result).toEqual({
      ok: true,
      documents: [{ type: "RC", expiresAt: null, expired: false, updatedAt: "t", viewUrl: "https://signed.example/secret-id" }],
    });
    expect(JSON.stringify(result)).not.toContain('"filePublicId"');
  });
});

describe("admin hide (ADR-116)", () => {
  it("hides with a reason and only unhides a hidden bike", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(await app.adminHideBike("admin-1", "b1", "  Fake listing ")).toEqual({ ok: true });
    expect(ports.fleetBikes.hideByAdmin).toHaveBeenCalledWith("b1", "admin-1", "Fake listing");

    (ports.fleetBikes.unhideByAdmin as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    expect(await app.adminUnhideBike("b1")).toEqual({ ok: false, reason: "NOT_HIDDEN" });
  });
});

describe("booking respects the owner's rental length (ADR-116)", () => {
  it("refuses a booking shorter than minRentalDays or longer than maxRentalDays", async () => {
    const ports = makePorts();
    (ports.bikes.findForBooking as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "b1",
      pricePerDay: 500,
      instantBooking: true,
      minRentalDays: 2,
      maxRentalDays: 5,
    });
    const app = createBookingApplication(ports);
    const input = (start: string, end: string) => ({ bikeId: "b1", startDate: start, endDate: end, pickupCity: "Jaipur" });

    expect(await app.create("u", input("2027-01-10T00:00:00Z", "2027-01-11T00:00:00Z"))).toEqual({
      ok: false,
      reason: "RENTAL_DAYS_OUT_OF_RANGE",
      minRentalDays: 2,
      maxRentalDays: 5,
    });
    expect((await app.create("u", input("2027-01-10T00:00:00Z", "2027-01-20T00:00:00Z"))).ok).toBe(false);
    expect(ports.bookings.createIfAvailable).not.toHaveBeenCalled();

    (ports.bookings.createIfAvailable as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ id: "bk" });
    expect((await app.create("u", input("2027-01-10T00:00:00Z", "2027-01-13T00:00:00Z"))).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// ADR-120 — the shared bike model list
// ---------------------------------------------------------------------------------------------

describe("bike model list (ADR-120)", () => {
  const activa: BikeModelDTO = {
    id: "bm-activa",
    brand: "Honda",
    name: "Activa 6G",
    category: "SCOOTER",
    engineCc: 110,
    fuelType: "PETROL",
    transmission: "GEARLESS",
    imageUrl: null,
    isActive: true,
  };
  const catalogPorts = (model: BikeModelDTO | null = activa) => {
    const ports = makePorts();
    (ports.bikeModels.find as ReturnType<typeof vi.fn>).mockResolvedValue(model);
    return ports;
  };
  const listing = { city: "Jaipur", pricePerDay: 400, registrationNumber: "RJ14 AB 1234" };

  it("picking a model fills make, name, category and specs, with no photo", async () => {
    const ports = catalogPorts();
    const result = await createFleetApplication(ports, () => "s").createBike("u", { ...listing, modelId: "bm-activa", listingStatus: "LIVE" });
    expect(result.ok).toBe(true);
    expect(ports.bikeModels.categoryIdFor).toHaveBeenCalledWith("SCOOTER");
    expect(ports.fleetBikes.create).toHaveBeenCalledWith("u", "s", {
      ...listing,
      modelId: "bm-activa",
      brand: "Honda",
      name: "Activa 6G",
      categoryId: "cat-scooter",
      engineCc: 110,
      fuelType: "PETROL",
      transmission: "GEARLESS",
      imageUrl: "",
      listingStatus: "LIVE",
    });
  });

  it("keeps specs the owner typed over the model's", async () => {
    const ports = catalogPorts();
    await createFleetApplication(ports, () => "s").createBike("u", { ...listing, modelId: "bm-activa", engineCc: 125 });
    expect(ports.fleetBikes.create).toHaveBeenCalledWith("u", "s", expect.objectContaining({ engineCc: 125, fuelType: "PETROL" }));
  });

  it("'Other' keeps the typed make, model and category; nothing typed and no model is MODEL_REQUIRED", async () => {
    const ports = catalogPorts();
    const app = createFleetApplication(ports, () => "s");
    await app.createBike("u", { ...listing, modelId: null, brand: " Kinetic ", name: " Luna ", categoryId: "cat-1" });
    expect(ports.bikeModels.find).not.toHaveBeenCalled();
    expect(ports.fleetBikes.create).toHaveBeenLastCalledWith("u", "s", expect.objectContaining({ brand: "Kinetic", name: "Luna", categoryId: "cat-1", modelId: null }));
    expect(await app.createBike("u", { ...listing })).toEqual({ ok: false, reason: "MODEL_REQUIRED" });
    expect(await app.createBike("u", { ...listing, brand: "Kinetic", name: "Luna" })).toEqual({ ok: false, reason: "MODEL_REQUIRED" });
  });

  it("refuses an unknown model, a model switched off, or one whose category row is missing", async () => {
    expect(await createFleetApplication(catalogPorts(null)).createBike("u", { ...listing, modelId: "nope" })).toEqual({
      ok: false,
      reason: "MODEL_NOT_FOUND",
    });
    expect(await createFleetApplication(catalogPorts({ ...activa, isActive: false })).createBike("u", { ...listing, modelId: "bm-activa" })).toEqual({
      ok: false,
      reason: "MODEL_NOT_FOUND",
    });
    const noCategory = catalogPorts();
    (noCategory.bikeModels.categoryIdFor as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    expect(await createFleetApplication(noCategory).createBike("u", { ...listing, modelId: "bm-activa" })).toEqual({
      ok: false,
      reason: "MODEL_NOT_FOUND",
    });
  });

  it("a bike can keep a model that was later switched off, but can't move to one", async () => {
    const ports = catalogPorts({ ...activa, isActive: false });
    const bike = ownBike({ modelId: "bm-activa" });
    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(bike);
    (ports.fleetBikes.updateOwn as ReturnType<typeof vi.fn>).mockResolvedValue(bike);
    const app = createFleetApplication(ports);
    expect((await app.updateOwnBike("u", "b1", { modelId: "bm-activa", pricePerDay: 450 })).ok).toBe(true);
    expect(ports.fleetBikes.updateOwn).toHaveBeenCalledWith("b1", "u", expect.objectContaining({ modelId: "bm-activa", pricePerDay: 450 }));

    (ports.fleetBikes.findOwn as ReturnType<typeof vi.fn>).mockResolvedValue(ownBike({ modelId: null }));
    expect(await app.updateOwnBike("u", "b1", { modelId: "bm-activa" })).toEqual({ ok: false, reason: "MODEL_NOT_FOUND" });
  });

  it("admins list all, add (trimmed, duplicates refused) and edit models", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    await app.listBikeModels(true);
    expect(ports.bikeModels.list).toHaveBeenCalledWith(true);

    expect(await app.addBikeModel({ brand: " Honda ", name: " Activa 6G ", category: "SCOOTER" })).toEqual({ ok: false, reason: "DUPLICATE" });
    expect(ports.bikeModels.create).toHaveBeenCalledWith({ brand: "Honda", name: "Activa 6G", category: "SCOOTER" });
    (ports.bikeModels.create as ReturnType<typeof vi.fn>).mockResolvedValueOnce(activa);
    expect(await app.addBikeModel({ brand: "Honda", name: "Activa 6G", category: "SCOOTER" })).toEqual({ ok: true, model: activa });

    expect(await app.updateBikeModel("x", { isActive: false })).toEqual({ ok: false, reason: "NOT_FOUND" });
    (ports.bikeModels.update as ReturnType<typeof vi.fn>).mockResolvedValueOnce("DUPLICATE");
    expect(await app.updateBikeModel("bm-activa", { name: "Dio" })).toEqual({ ok: false, reason: "DUPLICATE" });
    (ports.bikeModels.update as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...activa, isActive: false });
    expect(await app.updateBikeModel("bm-activa", { isActive: false })).toEqual({ ok: true, model: { ...activa, isActive: false } });
  });

  it("stores the model's one common photo, and an empty link as no photo", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    const photo = "https://res.cloudinary.com/demo/image/upload/activa.jpg";
    (ports.bikeModels.update as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...activa, imageUrl: photo });
    expect(await app.updateBikeModel("bm-activa", { imageUrl: photo })).toEqual({ ok: true, model: { ...activa, imageUrl: photo } });
    expect(ports.bikeModels.update).toHaveBeenLastCalledWith("bm-activa", { imageUrl: photo });

    await app.updateBikeModel("bm-activa", { imageUrl: "" });
    expect(ports.bikeModels.update).toHaveBeenLastCalledWith("bm-activa", { imageUrl: null });
    await app.addBikeModel({ brand: "Honda", name: "Dio", category: "SCOOTER", imageUrl: photo });
    expect(ports.bikeModels.create).toHaveBeenLastCalledWith({ brand: "Honda", name: "Dio", category: "SCOOTER", imageUrl: photo });
  });
});
