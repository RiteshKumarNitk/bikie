/**
 * ADR-117 — Rental Phase 2: quote, booking guards, accept deadline, cancel reasons, notifications
 * and the five-minute rental job. Database-backed behaviour (the locked insert, conditional
 * updates) is covered against a real Postgres separately; here every port is a fake.
 */
import { describe, expect, it, vi } from "vitest";
import { createBookingApplication } from "./application/booking.application";
import { createFleetApplication } from "./application/fleet.application";
import {
  acceptDeadline,
  checkBookingWindow,
  formatBookingWindow,
  isWholeDayRange,
  mergeRanges,
  priceFor,
} from "./domain/booking-window";
import type { BikeForBooking, BookingNotice, RentalsBookingsPorts } from "./ports";

const NOW = new Date("2027-01-04T06:30:00Z"); // 4 Jan 2027, 12:00 noon IST
const at = (iso: string) => new Date(iso);

const bike: BikeForBooking = {
  id: "bike-1",
  name: "Classic 350",
  ownerId: "owner-1",
  pricePerDay: 1000,
  instantBooking: false,
  minRentalDays: 1,
  maxRentalDays: null,
  securityDeposit: 2000,
  deliveryCharge: 150,
  rules: { kmLimitPerDay: 150, extraKmRate: 5, lateChargePerHour: 100, helmetCount: 2 },
};

const notice: BookingNotice = {
  id: "bk-1",
  status: "PENDING",
  renterId: "rider-1",
  renterName: "Asha",
  ownerId: "owner-1",
  bikeName: "Classic 350",
  startDate: at("2027-01-05T04:30:00Z"),
  endDate: at("2027-01-07T12:30:00Z"),
  acceptBy: null,
  cancelNote: null,
};

function makePorts(overrides: Partial<RentalsBookingsPorts> = {}): RentalsBookingsPorts {
  return {
    bikes: { findForBooking: vi.fn(async (id: string) => (id === bike.id ? bike : null)), findPublicIdBySlug: vi.fn(async () => "bike-1") },
    bookings: {
      createIfAvailable: vi.fn(async () => ({ id: "bk-1" }) as never),
      findById: vi.fn(),
      findByUser: vi.fn(),
      findForPartner: vi.fn(),
      findBusyRanges: vi.fn(async () => []),
    },
    reviews: { findByBookingId: vi.fn(), create: vi.fn(), findForBike: vi.fn(), findForUser: vi.fn(), findForOwner: vi.fn() },
    wishlist: { findByUser: vi.fn(), add: vi.fn(), remove: vi.fn() },
    fleetPartners: { findPartnerByUserId: vi.fn(async () => ({ id: "p1", type: "RENTAL" })) },
    fleetBikes: {
      findOwn: vi.fn(async () => null),
      create: vi.fn(),
      updateOwn: vi.fn(async () => null),
      deleteOwnIfUnbooked: vi.fn(async () => "DELETED" as const),
      setListingStatus: vi.fn(async () => true),
      hideByAdmin: vi.fn(async () => ({ ownerId: "owner-1", name: "Classic 350" })),
      unhideByAdmin: vi.fn(async () => true),
    },
    bookingStatus: {
      transition: vi.fn(async () => true),
      findForPartnerWithRenter: vi.fn(async () => []),
      findNotice: vi.fn(async () => notice),
      markPaid: vi.fn(async () => true),
    },
    bikeBlocks: { listForOwnBike: vi.fn(), createIfFree: vi.fn(), deleteForOwnBike: vi.fn() },
    bikeDocuments: { listForBike: vi.fn(async () => []), upsert: vi.fn(), delete: vi.fn() },
    privateFiles: { upload: vi.fn(), downloadUrl: vi.fn(() => "u"), remove: vi.fn() },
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
    bikeModels: { list: vi.fn(async () => []), find: vi.fn(async () => null), create: vi.fn(), update: vi.fn(), categoryIdFor: vi.fn() },
    ...overrides,
  };
}

const notifyCalls = (ports: RentalsBookingsPorts) =>
  (ports.notifier.notify as ReturnType<typeof vi.fn>).mock.calls.map((c) => ({ user: c[0], type: c[1], entity: c[4] }));

describe("ADR-117 booking window rules", () => {
  it("gives the owner 2 hours to accept, never past the pickup time", () => {
    expect(acceptDeadline(NOW, at("2027-01-06T04:30:00Z"))).toEqual(at("2027-01-04T08:30:00Z"));
    expect(acceptDeadline(NOW, at("2027-01-04T07:00:00Z"))).toEqual(at("2027-01-04T07:00:00Z"));
    // An older app's "today" arrives as today's midnight (already past): full 2 hours.
    expect(acceptDeadline(NOW, at("2027-01-03T18:30:00Z"))).toEqual(at("2027-01-04T08:30:00Z"));
  });

  it("refuses pickups before today and more than a year ahead, but allows an older app's today-at-midnight", () => {
    expect(checkBookingWindow(at("2027-01-02T18:30:00Z"), at("2027-01-04T18:30:00Z"), NOW)).toBe("IN_THE_PAST");
    expect(checkBookingWindow(at("2027-01-03T18:30:00Z"), at("2027-01-05T18:30:00Z"), NOW)).toBeNull();
    expect(checkBookingWindow(at("2028-01-10T04:30:00Z"), at("2028-01-11T04:30:00Z"), NOW)).toBe("TOO_FAR_AHEAD");
    expect(checkBookingWindow(at("2027-01-06T04:30:00Z"), at("2027-01-06T04:30:00Z"), NOW)).toBe("INVALID_DATES");
    expect(checkBookingWindow(new Date("nope"), at("2027-01-06T04:30:00Z"), NOW)).toBe("INVALID_DATES");
  });

  it("charges each started 24 hours as a day and adds the refundable deposit at pickup", () => {
    expect(priceFor(1000, 2000, at("2027-01-05T04:30:00Z"), at("2027-01-06T05:30:00Z"))).toEqual({
      rentalDays: 2,
      dailyRate: 1000,
      rentalTotal: 2000,
      securityDeposit: 2000,
      payableAtPickup: 4000,
    });
  });

  it("recognises an older app's whole-day booking and prints the dates the rider picked", () => {
    const start = at("2027-01-04T18:30:00Z"); // 5 Jan 00:00 IST
    const end = at("2027-01-06T18:30:00Z"); // 7 Jan 00:00 IST
    expect(isWholeDayRange(start, end)).toBe(true);
    expect(formatBookingWindow(start, end)).toBe("5 Jan → 7 Jan");
    expect(isWholeDayRange(at("2027-01-05T04:30:00Z"), end)).toBe(false);
    expect(formatBookingWindow(at("2027-01-05T04:30:00Z"), at("2027-01-07T12:30:00Z"))).toBe(
      "5 Jan, 10:00 am → 7 Jan, 6:00 pm",
    );
  });

  it("merges overlapping and touching busy ranges", () => {
    const merged = mergeRanges([
      { start: at("2027-01-10T00:00:00Z"), end: at("2027-01-12T00:00:00Z") },
      { start: at("2027-01-05T00:00:00Z"), end: at("2027-01-07T00:00:00Z") },
      { start: at("2027-01-07T00:00:00Z"), end: at("2027-01-08T00:00:00Z") },
      { start: at("2027-01-11T00:00:00Z"), end: at("2027-01-11T12:00:00Z") },
    ]);
    expect(merged).toEqual([
      { start: at("2027-01-05T00:00:00Z"), end: at("2027-01-08T00:00:00Z") },
      { start: at("2027-01-10T00:00:00Z"), end: at("2027-01-12T00:00:00Z") },
    ]);
  });
});

describe("ADR-117 quote", () => {
  const window = { bikeId: "bike-1", startDate: "2027-01-05T04:30:00Z", endDate: "2027-01-07T12:30:00Z" };

  it("prices from the server: rent, deposit, delivery as info, the rule text", async () => {
    const app = createBookingApplication(makePorts());
    const result = await app.quote(window, "rider-1", NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.quote).toMatchObject({
      available: true,
      unavailableReason: null,
      rentalDays: 3,
      rentalTotal: 3000,
      securityDeposit: 2000,
      payableAtPickup: 5000,
      deliveryCharge: 150,
      instantBooking: false,
      rules: { kmLimitPerDay: 150, helmetCount: 2 },
    });
    expect(result.quote.cancellationRule).toMatch(/Pay at the shop/);
  });

  it("says why the dates don't work: busy, own bike, length limits", async () => {
    const busy = makePorts();
    (busy.bookings.findBusyRanges as ReturnType<typeof vi.fn>).mockResolvedValueOnce([{ start: NOW, end: NOW }]);
    expect((await createBookingApplication(busy).quote(window, "rider-1", NOW)) as unknown).toMatchObject({
      quote: { available: false, unavailableReason: "BIKE_UNAVAILABLE" },
    });

    const own = createBookingApplication(makePorts());
    expect(await own.quote(window, "owner-1", NOW)).toMatchObject({ quote: { available: false, unavailableReason: "OWN_BIKE" } });

    const limited = makePorts({
      bikes: { findForBooking: vi.fn(async () => ({ ...bike, minRentalDays: 5 })), findPublicIdBySlug: vi.fn() },
    });
    expect(await createBookingApplication(limited).quote(window, null, NOW)).toMatchObject({
      quote: { available: false, unavailableReason: "RENTAL_DAYS_OUT_OF_RANGE", minRentalDays: 5 },
    });
    expect(await createBookingApplication(makePorts()).quote({ ...window, bikeId: "gone" }, null, NOW)).toEqual({
      ok: false,
      reason: "BIKE_NOT_FOUND",
    });
  });
});

describe("ADR-117 create booking", () => {
  const input = {
    bikeId: "bike-1",
    startDate: "2027-01-05T04:30:00Z",
    endDate: "2027-01-07T12:30:00Z",
    pickupCity: "Jaipur",
    licenceConfirmed: true,
  };

  it("stores the quoted price, rules, accept deadline and licence tick, and tells the owner", async () => {
    const ports = makePorts();
    const app = createBookingApplication(ports);
    expect(await app.create("rider-1", input, NOW)).toEqual({ ok: true, booking: { id: "bk-1" } });
    expect(ports.bookings.createIfAvailable).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "PENDING",
        totalPrice: 3000,
        dailyRate: 1000,
        rentalDays: 3,
        securityDeposit: 2000,
        rulesSnapshot: bike.rules,
        acceptBy: at("2027-01-04T08:30:00Z"),
        licenceConfirmedAt: NOW,
      }),
    );
    expect(notifyCalls(ports)).toEqual([{ user: "owner-1", type: "BOOKING_REQUESTED", entity: "partner_booking" }]);
  });

  it("confirms instant-booking bikes with no deadline, and older apps book without the tick", async () => {
    const ports = makePorts({
      bikes: { findForBooking: vi.fn(async () => ({ ...bike, instantBooking: true })), findPublicIdBySlug: vi.fn() },
    });
    const { licenceConfirmed: _omit, ...oldAppInput } = input;
    await createBookingApplication(ports).create("rider-1", oldAppInput, NOW);
    expect(ports.bookings.createIfAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ status: "CONFIRMED", acceptBy: null, licenceConfirmedAt: null }),
    );
  });

  it("refuses its own bike, an unticked licence and past dates before touching the database", async () => {
    const ports = makePorts();
    const app = createBookingApplication(ports);
    expect(await app.create("owner-1", input, NOW)).toEqual({ ok: false, reason: "OWN_BIKE" });
    expect(await app.create("rider-1", { ...input, licenceConfirmed: false }, NOW)).toEqual({
      ok: false,
      reason: "LICENCE_NOT_CONFIRMED",
    });
    expect(await app.create("rider-1", { ...input, startDate: "2027-01-01T04:30:00Z" }, NOW)).toEqual({
      ok: false,
      reason: "IN_THE_PAST",
    });
    expect(ports.bookings.createIfAvailable).not.toHaveBeenCalled();
  });

  it("still books when the owner notification fails", async () => {
    const ports = makePorts({ notifier: { notify: vi.fn(async () => Promise.reject(new Error("push down"))) } });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await createBookingApplication(ports).create("rider-1", input, NOW)).toEqual({ ok: true, booking: { id: "bk-1" } });
    spy.mockRestore();
  });
});

describe("ADR-117 availability", () => {
  it("returns merged busy spans for a public bike and null otherwise", async () => {
    const ports = makePorts();
    (ports.bookings.findBusyRanges as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { start: at("2027-01-05T00:00:00Z"), end: at("2027-01-06T00:00:00Z") },
      { start: at("2027-01-06T00:00:00Z"), end: at("2027-01-07T00:00:00Z") },
    ]);
    const result = await createBookingApplication(ports).availability("classic-350", NOW);
    expect(result).toMatchObject({
      bikeId: "bike-1",
      from: "2027-01-03T18:30:00.000Z",
      busy: [{ start: "2027-01-05T00:00:00.000Z", end: "2027-01-07T00:00:00.000Z" }],
    });

    const hidden = makePorts({ bikes: { findForBooking: vi.fn(), findPublicIdBySlug: vi.fn(async () => null) } });
    expect(await createBookingApplication(hidden).availability("x", NOW)).toBeNull();
  });
});

describe("ADR-117 owner and rider booking moves", () => {
  it("records a decline with the owner's note and tells the rider", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(
      await app.changeBookingStatus("OWNER", "owner-1", "bk-1", "CANCELLED", { note: "  Bike in service  ", now: NOW }),
    ).toEqual({ ok: true });
    expect(ports.bookingStatus.transition).toHaveBeenCalledTimes(1);
    expect(ports.bookingStatus.transition).toHaveBeenCalledWith({
      bookingId: "bk-1",
      from: ["PENDING"],
      to: "CANCELLED",
      ownerId: "owner-1",
      cancel: { reason: "OWNER_DECLINED", note: "Bike in service", at: NOW },
    });
    expect(notifyCalls(ports)).toEqual([{ user: "rider-1", type: "BOOKING_DECLINED", entity: "booking" }]);
  });

  it("calls it a cancellation when the booking was already confirmed", async () => {
    const ports = makePorts();
    (ports.bookingStatus.transition as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await createFleetApplication(ports).changeBookingStatus("OWNER", "owner-1", "bk-1", "CANCELLED", { now: NOW })).toEqual({
      ok: true,
    });
    expect(ports.bookingStatus.transition).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: ["CONFIRMED"], cancel: { reason: "OWNER_CANCELLED", note: null, at: NOW } }),
    );
    expect(notifyCalls(ports)).toEqual([{ user: "rider-1", type: "BOOKING_CANCELLED", entity: "booking" }]);
  });

  it("allows a no-show only on a confirmed booking whose pickup time has passed, and only for the owner", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    await app.changeBookingStatus("OWNER", "owner-1", "bk-1", "CANCELLED", { reason: "NO_SHOW", now: NOW });
    expect(ports.bookingStatus.transition).toHaveBeenCalledWith(
      expect.objectContaining({ from: ["CONFIRMED"], pickupPassedAt: NOW, cancel: { reason: "NO_SHOW", note: null, at: NOW } }),
    );
    expect(await app.changeBookingStatus("RENTER", "rider-1", "bk-1", "CANCELLED", { reason: "NO_SHOW" })).toEqual({
      ok: false,
      reason: "INVALID_TRANSITION",
    });
    expect(await app.changeBookingStatus("OWNER", "owner-1", "bk-1", "ACTIVE", { reason: "NO_SHOW" })).toEqual({
      ok: false,
      reason: "INVALID_TRANSITION",
    });
  });

  it("tells the rider on accept and the owner on a rider cancel; a bare hand-over is refused and silent", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    await app.changeBookingStatus("OWNER", "owner-1", "bk-1", "CONFIRMED", { now: NOW });
    await app.changeBookingStatus("RENTER", "rider-1", "bk-1", "CANCELLED", { now: NOW });
    await app.changeBookingStatus("OWNER", "owner-1", "bk-1", "ACTIVE", { now: NOW });
    expect(notifyCalls(ports)).toEqual([
      { user: "rider-1", type: "BOOKING_CONFIRMED", entity: "booking" },
      { user: "owner-1", type: "BOOKING_CANCELLED", entity: "partner_booking" },
    ]);
  });

  it("sends nothing when the move lost the race", async () => {
    const ports = makePorts();
    (ports.bookingStatus.transition as ReturnType<typeof vi.fn>).mockResolvedValue(false);
    expect(await createFleetApplication(ports).changeBookingStatus("OWNER", "owner-1", "bk-1", "CONFIRMED")).toEqual({
      ok: false,
      reason: "NOT_FOUND_OR_STALE",
    });
    expect(ports.notifier.notify).not.toHaveBeenCalled();
  });

  it("records payment at the shop for the owner's own booking only", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(await app.markBookingPaid("owner-1", "bk-1")).toEqual({ ok: true });
    expect(ports.bookingStatus.markPaid).toHaveBeenCalledWith("bk-1", "owner-1");
    (ports.bookingStatus.markPaid as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    expect(await app.markBookingPaid("owner-1", "bk-1")).toEqual({ ok: false, reason: "NOT_FOUND_OR_STALE" });
  });

  it("tells the owner when an admin hides their bike", async () => {
    const ports = makePorts();
    expect(await createFleetApplication(ports).adminHideBike("admin-1", "bike-1", "Fake photos")).toEqual({ ok: true });
    expect(notifyCalls(ports)).toEqual([{ user: "owner-1", type: "BIKE_HIDDEN", entity: "partner_bike" }]);
  });
});

describe("ADR-117 five-minute rental job", () => {
  it("times out unanswered requests and tells both sides; a lost claim sends nothing", async () => {
    const ports = makePorts();
    (ports.bookingTasks.findExpiredPendingIds as ReturnType<typeof vi.fn>).mockResolvedValueOnce(["bk-1", "bk-2"]);
    (ports.bookingTasks.expirePending as ReturnType<typeof vi.fn>).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const counts = await createBookingApplication(ports).runScheduledTasks(NOW);
    expect(counts.expired).toBe(1);
    expect(notifyCalls(ports)).toEqual([
      { user: "rider-1", type: "BOOKING_EXPIRED", entity: "booking" },
      { user: "owner-1", type: "BOOKING_EXPIRED", entity: "partner_booking" },
    ]);
  });

  it("reminds about pickup, skips it for last-minute bookings, and skips time-of-day notices for whole-day bookings", async () => {
    const ports = makePorts();
    const timed = { renterId: "rider-1", ownerId: "owner-1", bikeName: "Classic 350" };
    (ports.bookingTasks.findDueReminders as ReturnType<typeof vi.fn>).mockImplementation(async (kind: string) => {
      if (kind === "PICKUP")
        return [
          { ...timed, id: "early", startDate: at("2027-01-05T04:30:00Z"), endDate: at("2027-01-06T04:30:00Z"), createdAt: at("2027-01-01T00:00:00Z") },
          { ...timed, id: "late", startDate: at("2027-01-05T04:30:00Z"), endDate: at("2027-01-06T04:30:00Z"), createdAt: at("2027-01-04T06:00:00Z") },
        ];
      if (kind === "RETURN")
        return [
          { ...timed, id: "whole", startDate: at("2027-01-02T18:30:00Z"), endDate: at("2027-01-04T18:30:00Z"), createdAt: NOW },
          { ...timed, id: "timed", startDate: at("2027-01-02T04:30:00Z"), endDate: at("2027-01-04T08:00:00Z"), createdAt: NOW },
        ];
      return [{ ...timed, id: "overdue", startDate: at("2027-01-02T04:30:00Z"), endDate: at("2027-01-04T05:00:00Z"), createdAt: NOW }];
    });
    const counts = await createBookingApplication(ports).runScheduledTasks(NOW);
    expect(counts).toMatchObject({ pickupReminders: 1, returnReminders: 1, lateNotices: 1 });
    expect(ports.bookingTasks.claimReminder).toHaveBeenCalledWith("late", "PICKUP", NOW);
    expect(ports.bookingTasks.claimReminder).toHaveBeenCalledWith("whole", "RETURN", NOW);
    expect(notifyCalls(ports)).toEqual([
      { user: "rider-1", type: "BOOKING_REMINDER", entity: "booking" },
      { user: "owner-1", type: "BOOKING_REMINDER", entity: "partner_booking" },
      { user: "rider-1", type: "BOOKING_REMINDER", entity: "booking" },
      { user: "rider-1", type: "BOOKING_LATE_RETURN", entity: "booking" },
      { user: "owner-1", type: "BOOKING_LATE_RETURN", entity: "partner_booking" },
    ]);
  });

  it("warns owners about papers expiring within 15 days, once", async () => {
    const ports = makePorts();
    (ports.bookingTasks.findDuePaperReminders as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { id: "d1", type: "INSURANCE", expiresAt: at("2027-01-14T18:30:00Z"), bikeId: "bike-1", bikeName: "Classic 350", ownerId: "owner-1" },
      { id: "d2", type: "PUC", expiresAt: at("2027-01-10T18:30:00Z"), bikeId: "bike-1", bikeName: "Classic 350", ownerId: "owner-1" },
    ]);
    (ports.bookingTasks.claimPaperReminder as ReturnType<typeof vi.fn>).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const counts = await createBookingApplication(ports).runScheduledTasks(NOW);
    expect(counts.paperReminders).toBe(1);
    const [call] = (ports.notifier.notify as ReturnType<typeof vi.fn>).mock.calls;
    expect(call[1]).toBe("BIKE_DOCUMENT_EXPIRING");
    expect(call[3]).toContain("insurance is valid till 14 Jan");
    expect(ports.bookingTasks.findDuePaperReminders).toHaveBeenCalledWith(NOW, at("2027-01-19T06:30:00Z"));
  });
});
