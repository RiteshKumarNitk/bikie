/**
 * ADR-119 (revised by ADR-120) — Rental Phase 3: pickup code, handover, return with one extra cost,
 * admin detail and earnings. No photos anywhere. Every port is a fake; the conditional updates
 * themselves are checked against a real Postgres separately.
 */
import { describe, expect, it, vi } from "vitest";
import { createBookingApplication } from "./application/booking.application";
import { createFleetApplication } from "./application/fleet.application";
import { PICKUP_OTP_MAX_ATTEMPTS, generatePickupOtp, istMonth, istMonthRange, pickupOtpMatches } from "./domain/handover";
import type { BikeForBooking, BookingNotice, OwnerActionBooking, RentalsBookingsPorts } from "./ports";

const NOW = new Date("2027-01-07T13:00:00Z"); // 7 Jan 2027, 6:30 pm IST
const at = (iso: string) => new Date(iso);
const rules = { kmLimitPerDay: 150, extraKmRate: 5, lateChargePerHour: 100 };

function confirmed(overrides: Partial<OwnerActionBooking> = {}): OwnerActionBooking {
  return {
    id: "bk-1",
    status: "CONFIRMED",
    renterId: "rider-1",
    bikeName: "Classic 350",
    startDate: at("2027-01-05T04:30:00Z"), // 5 Jan 10:00 am IST
    endDate: at("2027-01-07T12:30:00Z"), // 7 Jan 6:00 pm IST
    totalPrice: 3000,
    securityDeposit: 2000,
    pickupOtp: "0427",
    pickupOtpLockedUntil: null,
    depositCollected: null,
    handoverOdometerKm: null,
    ...overrides,
  };
}

const active = (overrides: Partial<OwnerActionBooking> = {}) =>
  confirmed({ status: "ACTIVE", pickupOtp: null, depositCollected: 2000, handoverOdometerKm: 12000, ...overrides });

const notice: BookingNotice = {
  id: "bk-1",
  status: "ACTIVE",
  renterId: "rider-1",
  renterName: "Asha",
  ownerId: "owner-1",
  bikeName: "Classic 350",
  startDate: at("2027-01-05T04:30:00Z"),
  endDate: at("2027-01-07T12:30:00Z"),
  acceptBy: null,
  cancelNote: null,
};

function makePorts(booking: OwnerActionBooking | null = confirmed()): RentalsBookingsPorts {
  return {
    bikes: { findForBooking: vi.fn(), findPublicIdBySlug: vi.fn(async () => null) },
    bookings: {
      createIfAvailable: vi.fn(async () => ({ id: "bk-new" }) as never),
      findById: vi.fn(),
      findByUser: vi.fn(async () => []),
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
      hideByAdmin: vi.fn(async () => null),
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
    privateFiles: { upload: vi.fn(), downloadUrl: vi.fn(), remove: vi.fn() },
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
      findForOwnerAction: vi.fn(async () => booking),
      claimOtpAttempt: vi.fn(async () => 1),
      completeHandover: vi.fn(async () => true),
      completeReturn: vi.fn(async () => true),
      findAdminDetail: vi.fn(async () => null),
      findCompletedForOwnerBetween: vi.fn(async () => []),
    },
    bikeModels: { list: vi.fn(async () => []), find: vi.fn(async () => null), create: vi.fn(), update: vi.fn(), categoryIdFor: vi.fn() },
  };
}

const handoverInput = (overrides: Record<string, unknown> = {}) => ({
  otp: "0427",
  licenceNumber: "RJ14 20190012345",
  odometerKm: 12000,
  fuelLevel: "FULL" as const,
  ...overrides,
});

const returnInput = (overrides: Record<string, unknown> = {}) => ({
  odometerKm: 12400,
  fuelLevel: "HALF" as const,
  ...overrides,
});

describe("ADR-119 pickup code", () => {
  it("is always four digits and compares exactly", () => {
    for (let i = 0; i < 200; i++) expect(generatePickupOtp()).toMatch(/^\d{4}$/);
    expect(pickupOtpMatches("0427", "0427")).toBe(true);
    expect(pickupOtpMatches("0427", "427")).toBe(false);
    expect(pickupOtpMatches("0427", "0428")).toBe(false);
  });

  it("works out India-time months", () => {
    expect(istMonth(at("2027-01-31T19:00:00Z"))).toBe("2027-02"); // 1 Feb 00:30 IST
    expect(istMonthRange("2027-01")).toEqual({ from: at("2026-12-31T18:30:00Z"), to: at("2027-01-31T18:30:00Z") });
    expect(istMonthRange("2027-13")).toBeNull();
    expect(istMonthRange("Jan")).toBeNull();
  });
});

describe("ADR-119 handover", () => {
  it("hands over with the right code: licence, odometer, fuel, deposit defaulting to the agreed one, rider told", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(await app.handOver("owner-1", "bk-1", handoverInput({ note: " small scratch left mirror " }), NOW)).toEqual({ ok: true });
    expect(ports.handovers.completeHandover).toHaveBeenCalledWith({
      bookingId: "bk-1",
      ownerId: "owner-1",
      otp: "0427",
      now: NOW,
      licenceNumber: "RJ14 20190012345",
      depositCollected: 2000,
      inspection: { odometerKm: 12000, fuelLevel: "FULL", note: "small scratch left mirror", createdById: "owner-1" },
    });
    expect(ports.privateFiles.upload).not.toHaveBeenCalled();
    expect(ports.notifier.notify).toHaveBeenCalledWith(
      "rider-1",
      "BOOKING_STARTED",
      "Ride started",
      expect.stringContaining("return it by 7 Jan"),
      "booking",
      "bk-1",
    );
  });

  it("records the deposit the shop actually took", async () => {
    const ports = makePorts();
    await createFleetApplication(ports).handOver("owner-1", "bk-1", handoverInput({ depositCollected: 1500 }), NOW);
    expect(ports.handovers.completeHandover).toHaveBeenCalledWith(expect.objectContaining({ depositCollected: 1500 }));
  });

  it("counts wrong codes and locks on the fifth", async () => {
    const ports = makePorts();
    const app = createFleetApplication(ports);
    expect(await app.handOver("owner-1", "bk-1", handoverInput({ otp: "1111" }), NOW)).toEqual({
      ok: false,
      reason: "WRONG_OTP",
      attemptsLeft: PICKUP_OTP_MAX_ATTEMPTS - 1,
    });
    (ports.handovers.claimOtpAttempt as ReturnType<typeof vi.fn>).mockResolvedValueOnce(5);
    expect(await app.handOver("owner-1", "bk-1", handoverInput({ otp: "1111" }), NOW)).toEqual({
      ok: false,
      reason: "OTP_LOCKED",
      lockedUntil: "2027-01-07T13:15:00.000Z",
    });
    expect(ports.handovers.claimOtpAttempt).toHaveBeenCalledWith({
      bookingId: "bk-1",
      ownerId: "owner-1",
      now: NOW,
      lockUntil: at("2027-01-07T13:15:00Z"),
      maxAttempts: 5,
    });
    expect(ports.handovers.completeHandover).not.toHaveBeenCalled();
    expect(ports.notifier.notify).not.toHaveBeenCalled();
  });

  it("refuses while locked, before using up a try", async () => {
    const ports = makePorts(confirmed({ pickupOtpLockedUntil: at("2027-01-07T13:10:00Z") }));
    expect(await createFleetApplication(ports).handOver("owner-1", "bk-1", handoverInput(), NOW)).toEqual({
      ok: false,
      reason: "OTP_LOCKED",
      lockedUntil: "2027-01-07T13:10:00.000Z",
    });
    expect(ports.handovers.claimOtpAttempt).not.toHaveBeenCalled();
  });

  it("reports a lock that started between the read and the try", async () => {
    const ports = makePorts();
    const find = ports.handovers.findForOwnerAction as ReturnType<typeof vi.fn>;
    find.mockResolvedValueOnce(confirmed()).mockResolvedValueOnce(confirmed({ pickupOtpLockedUntil: at("2027-01-07T13:14:00Z") }));
    (ports.handovers.claimOtpAttempt as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    expect(await createFleetApplication(ports).handOver("owner-1", "bk-1", handoverInput(), NOW)).toEqual({
      ok: false,
      reason: "OTP_LOCKED",
      lockedUntil: "2027-01-07T13:14:00.000Z",
    });
  });

  it("rejects a missing/foreign booking, a non-confirmed one, a booking with no code yet, and a booking that moved", async () => {
    expect(await createFleetApplication(makePorts(null)).handOver("x", "bk-1", handoverInput(), NOW)).toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });
    expect(await createFleetApplication(makePorts(active())).handOver("owner-1", "bk-1", handoverInput(), NOW)).toEqual({
      ok: false,
      reason: "NOT_CONFIRMED",
    });
    expect(await createFleetApplication(makePorts(confirmed({ pickupOtp: null }))).handOver("owner-1", "bk-1", handoverInput(), NOW)).toEqual({
      ok: false,
      reason: "OTP_NOT_READY",
    });
    const ports = makePorts();
    (ports.handovers.completeHandover as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    expect(await createFleetApplication(ports).handOver("owner-1", "bk-1", handoverInput(), NOW)).toEqual({ ok: false, reason: "STALE" });
    expect(ports.notifier.notify).not.toHaveBeenCalled();
  });
});

describe("ADR-119 return", () => {
  it("with no extra cost: bill = rent, the whole deposit back, rider gets the bill", async () => {
    const ports = makePorts(active());
    const result = await createFleetApplication(ports).returnBike("owner-1", "bk-1", returnInput(), NOW);
    expect(result).toEqual({ ok: true, finalAmount: 3000, depositReturned: 2000, extraCharge: null });
    expect(ports.handovers.completeReturn).toHaveBeenCalledWith({
      bookingId: "bk-1",
      ownerId: "owner-1",
      now: NOW,
      depositReturned: 2000,
      extraCharge: null,
      extraChargeNote: null,
      finalAmount: 3000,
      inspection: { odometerKm: 12400, fuelLevel: "HALF", note: null, createdById: "owner-1" },
    });
    expect(ports.notifier.notify).toHaveBeenCalledWith(
      "rider-1",
      "BOOKING_COMPLETED",
      "Ride complete",
      expect.stringMatching(/Final bill ₹3,000\. Deposit returned: ₹2,000\. Rate your ride/),
      "booking",
      "bk-1",
    );
  });

  it("adds the shop's extra cost to the bill and takes it out of the deposit by default", async () => {
    const ports = makePorts(active());
    const result = await createFleetApplication(ports).returnBike(
      "owner-1",
      "bk-1",
      returnInput({ extraCharge: 550, extraChargeNote: " 2 hours late, 70 km extra " }),
      NOW,
    );
    expect(result).toEqual({ ok: true, finalAmount: 3550, depositReturned: 1450, extraCharge: 550 });
    expect(ports.handovers.completeReturn).toHaveBeenCalledWith(
      expect.objectContaining({ extraCharge: 550, extraChargeNote: "2 hours late, 70 km extra", finalAmount: 3550, depositReturned: 1450 }),
    );
    expect(ports.notifier.notify).toHaveBeenCalledWith(
      "rider-1",
      "BOOKING_COMPLETED",
      "Ride complete",
      expect.stringContaining("Final bill ₹3,550 (rent ₹3,000 + extra ₹550: 2 hours late, 70 km extra). Deposit returned: ₹1,450."),
      "booking",
      "bk-1",
    );
  });

  it("lets the shop choose the deposit returned, never below zero by default", async () => {
    const ports = makePorts(active());
    const app = createFleetApplication(ports);
    expect(await app.returnBike("owner-1", "bk-1", returnInput({ extraCharge: 500, extraChargeNote: "Broken indicator", depositReturned: 2000 }), NOW)).toMatchObject({
      ok: true,
      finalAmount: 3500,
      depositReturned: 2000,
    });
    expect(await app.returnBike("owner-1", "bk-1", returnInput({ extraCharge: 2600, extraChargeNote: "Crash damage" }), NOW)).toMatchObject({
      ok: true,
      depositReturned: 0,
    });
  });

  it("rejects bad returns before saving anything", async () => {
    const cases: [Record<string, unknown>, string, OwnerActionBooking?][] = [
      [{ odometerKm: 11999 }, "ODOMETER_BELOW_HANDOVER"],
      [{ extraCharge: 200 }, "EXTRA_CHARGE_NOTE_REQUIRED"],
      [{ extraCharge: 200, extraChargeNote: "   " }, "EXTRA_CHARGE_NOTE_REQUIRED"],
      [{ depositReturned: 2001 }, "DEPOSIT_RETURN_TOO_HIGH"],
      [{}, "NOT_ACTIVE", confirmed()],
    ];
    for (const [input, reason, b] of cases) {
      const ports = makePorts(b ?? active());
      expect(await createFleetApplication(ports).returnBike("owner-1", "bk-1", returnInput(input), NOW)).toEqual({ ok: false, reason });
      expect(ports.handovers.completeReturn).not.toHaveBeenCalled();
    }
    expect(await createFleetApplication(makePorts(null)).returnBike("x", "bk-1", returnInput(), NOW)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });

  it("uses the agreed deposit for rides handed over before ADR-119, and reports a booking that moved", async () => {
    const ports = makePorts(active({ depositCollected: null, handoverOdometerKm: null }));
    (ports.handovers.completeReturn as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);
    expect(await createFleetApplication(ports).returnBike("owner-1", "bk-1", returnInput({ odometerKm: 5 }), NOW)).toEqual({ ok: false, reason: "STALE" });
    expect(ports.handovers.completeReturn).toHaveBeenCalledWith(expect.objectContaining({ depositReturned: 2000, finalAmount: 3000 }));
    expect(ports.notifier.notify).not.toHaveBeenCalled();
  });
});

describe("ADR-119 admin detail and earnings", () => {
  it("returns the admin booking detail as stored", async () => {
    const ports = makePorts();
    (ports.handovers.findAdminDetail as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "bk-1", licenceNumber: "RJ14" });
    expect(await createFleetApplication(ports).adminBookingDetail("bk-1")).toEqual({ id: "bk-1", licenceNumber: "RJ14" });
    (ports.handovers.findAdminDetail as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    expect(await createFleetApplication(ports).adminBookingDetail("nope")).toBeNull();
  });

  it("totals a month of completed rides, per bike, with unpaid shown separately", async () => {
    const ports = makePorts();
    (ports.handovers.findCompletedForOwnerBetween as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: "a", rentalTotal: 3000, finalAmount: 3550, paid: true, bikeId: "b1", bikeName: "Classic 350" },
      { id: "b", rentalTotal: 1000, finalAmount: null, paid: false, bikeId: "b2", bikeName: "Activa" },
      { id: "c", rentalTotal: 2000, finalAmount: 2000, paid: true, bikeId: "b1", bikeName: "Classic 350" },
    ]);
    const app = createFleetApplication(ports);
    expect(await app.earnings("owner-1", null, NOW)).toEqual({
      ok: true,
      earnings: {
        month: "2027-01",
        completedCount: 3,
        rentalTotal: 6000,
        chargesTotal: 550,
        total: 6550,
        unpaidTotal: 1000,
        byBike: [
          { bikeId: "b1", bikeName: "Classic 350", count: 2, total: 5550 },
          { bikeId: "b2", bikeName: "Activa", count: 1, total: 1000 },
        ],
      },
    });
    expect(ports.handovers.findCompletedForOwnerBetween).toHaveBeenCalledWith("owner-1", at("2026-12-31T18:30:00Z"), at("2027-01-31T18:30:00Z"));
    expect(await app.earnings("owner-1", "2027-1", NOW)).toEqual({ ok: false, reason: "INVALID_MONTH" });
  });
});

describe("ADR-119 pickup code issue", () => {
  const instantBike: BikeForBooking = {
    id: "bike-1",
    name: "Classic 350",
    ownerId: "owner-1",
    pricePerDay: 1000,
    instantBooking: true,
    minRentalDays: 1,
    maxRentalDays: null,
    securityDeposit: 2000,
    rules: { ...rules, helmetCount: 2 },
  };
  const input = {
    bikeId: "bike-1",
    startDate: "2027-01-10T04:30:00.000Z",
    endDate: "2027-01-11T04:30:00.000Z",
    pickupCity: "Jaipur",
    licenceConfirmed: true,
  };

  it("gives an instant booking its code at once, and a request none until it is accepted", async () => {
    const ports = makePorts();
    (ports.bikes.findForBooking as ReturnType<typeof vi.fn>).mockResolvedValue(instantBike);
    const app = createBookingApplication(ports);
    await app.create("rider-1", input, at("2027-01-04T06:30:00Z"));
    expect(ports.bookings.createIfAvailable).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "CONFIRMED", pickupOtp: expect.stringMatching(/^\d{4}$/) }),
    );
    (ports.bikes.findForBooking as ReturnType<typeof vi.fn>).mockResolvedValue({ ...instantBike, instantBooking: false });
    await app.create("rider-1", input, at("2027-01-04T06:30:00Z"));
    expect(ports.bookings.createIfAvailable).toHaveBeenLastCalledWith(expect.objectContaining({ status: "PENDING", pickupOtp: null }));
  });

  it("fills in a missing code when the rider opens their bookings, and still lists them if that fails", async () => {
    const ports = makePorts();
    const app = createBookingApplication(ports);
    await app.getForUser("rider-1");
    expect(ports.handovers.ensurePickupOtps).toHaveBeenCalledWith("rider-1", generatePickupOtp);
    (ports.handovers.ensurePickupOtps as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("db"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await app.getForUser("rider-1")).toEqual([]);
    errors.mockRestore();
  });
});
