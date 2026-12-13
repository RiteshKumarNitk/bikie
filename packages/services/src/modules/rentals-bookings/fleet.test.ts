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
    bikes: { findForBooking: vi.fn() },
    bookings: { createIfAvailable: vi.fn(), findById: vi.fn(), findByUser: vi.fn(), findForPartner: vi.fn() },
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
    },
    bookingStatus: { transition: vi.fn(async () => true), findForPartnerWithRenter: vi.fn(async () => []) },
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
    expect(ports.fleetBikes.create).toHaveBeenCalledWith("user-1", "fixed-slug", bikeInput);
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

    expect(await app.changeBookingStatus("OWNER", "owner-1", "bk1", "CONFIRMED")).toEqual({ ok: true });
    expect(ports.bookingStatus.transition).toHaveBeenLastCalledWith({
      bookingId: "bk1",
      from: ["PENDING"],
      to: "CONFIRMED",
      ownerId: "owner-1",
    });

    expect(await app.changeBookingStatus("RENTER", "rider-1", "bk1", "CANCELLED")).toEqual({ ok: true });
    expect(ports.bookingStatus.transition).toHaveBeenLastCalledWith({
      bookingId: "bk1",
      from: ["PENDING", "CONFIRMED"],
      to: "CANCELLED",
      userId: "rider-1",
    });
  });

  it("rejects illegal moves without touching the database and reports stale ones", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(await app.changeBookingStatus("RENTER", "r", "bk", "COMPLETED")).toEqual({ ok: false, reason: "INVALID_TRANSITION" });
    expect(ports.bookingStatus.transition).not.toHaveBeenCalled();

    (ports.bookingStatus.transition as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    expect(await app.changeBookingStatus("OWNER", "o", "bk", "COMPLETED")).toEqual({ ok: false, reason: "NOT_FOUND_OR_STALE" });
  });
});
