import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../client";
import { listingImageUrl } from "./bike.repository";

type Decimalish = { toNumber: () => number } | null;

const num = (value: Decimalish): number | null => (value === null ? null : value.toNumber());

/** ADR-117 — what a booking row carries for the rider/owner lists. */
const bookingInclude = {
  review: { select: { id: true } },
  // ADR-119 — the odometer/fuel readings at handover and return.
  inspections: {
    select: { kind: true, odometerKm: true, fuelLevel: true, note: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  },
  bike: {
    select: {
      slug: true,
      name: true,
      imageUrl: true,
      // ADR-120 — a listing without its own photo shows its model's common one.
      model: { select: { imageUrl: true } },
      brand: true,
      owner: {
        select: {
          phone: true,
          phoneNumber: true,
          partner: {
            select: {
              businessName: true,
              addressLine: true,
              area: true,
              city: true,
              pincode: true,
              businessMobile: true,
              latitude: true,
              longitude: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.BookingInclude;

type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

/** The shop is only shared once the owner has accepted (CONFIRMED) or the ride is on (ACTIVE). */
const SHOP_VISIBLE_STATUSES = new Set(["CONFIRMED", "ACTIVE"]);

function shopFor(row: BookingRow) {
  const owner = row.bike.owner;
  const partner = owner?.partner;
  if (!owner || !partner || !SHOP_VISIBLE_STATUSES.has(row.status)) return null;
  const address = [partner.addressLine, partner.area, partner.pincode].filter((p) => p && p.trim()).join(", ");
  return {
    name: partner.businessName,
    address: address || null,
    city: partner.city,
    phone: partner.businessMobile ?? owner.phoneNumber ?? owner.phone ?? null,
    latitude: partner.latitude,
    longitude: partner.longitude,
  };
}

function toDTO(row: BookingRow) {
  const rules = row.rulesSnapshot as
    | { kmLimitPerDay: number | null; extraKmRate: number | null; lateChargePerHour: number | null; helmetCount: number | null }
    | null;
  return {
    id: row.id,
    status: row.status,
    startDate: row.startDate.toISOString(),
    endDate: row.endDate.toISOString(),
    totalPrice: row.totalPrice.toNumber(),
    pickupCity: row.pickupCity,
    createdAt: row.createdAt.toISOString(),
    bike: { slug: row.bike.slug, name: row.bike.name, imageUrl: listingImageUrl(row.bike), brand: row.bike.brand },
    hasReview: Boolean(row.review),
    // --- ADR-117 ---
    dailyRate: num(row.dailyRate),
    rentalDays: row.rentalDays,
    securityDeposit: num(row.securityDeposit),
    rules: rules ?? null,
    acceptBy: row.acceptBy?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    cancelNote: row.cancelNote,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    shop: shopFor(row),
    // --- ADR-119 ---
    /** Only the rider's own view carries the code, and only while the bike is waiting for pickup;
     * owner and admin lists blank it (`withoutPickupOtp`). */
    pickupOtp: row.status === "CONFIRMED" ? row.pickupOtp : null,
    handedOverAt: row.handedOverAt?.toISOString() ?? null,
    returnedAt: row.returnedAt?.toISOString() ?? null,
    depositCollected: num(row.depositCollected),
    depositReturned: num(row.depositReturned),
    finalAmount: num(row.finalAmount),
    extraCharge: num(row.extraCharge),
    extraChargeNote: row.extraChargeNote,
    inspections: row.inspections.map((i) => ({
      kind: i.kind,
      odometerKm: i.odometerKm,
      fuelLevel: i.fuelLevel,
      note: i.note,
      createdAt: i.createdAt.toISOString(),
    })),
  };
}

/** ADR-119 — the pickup code is the rider's to give; the shop never reads it from the server. */
function withoutPickupOtp<T extends { pickupOtp: string | null }>(dto: T): T {
  return { ...dto, pickupOtp: null };
}

/**
 * Creates a booking only if the bike has no overlapping non-cancelled booking, and no
 * owner-blocked dates (ADR-116), for the requested date range. Locks the Bike row for the duration of the transaction so two
 * concurrent requests for the same bike are serialized instead of racing past the
 * overlap check together. Returns null (no booking created) if the bike is unavailable.
 */
export async function createBookingIfAvailable(data: {
  userId: string;
  bikeId: string;
  startDate: Date;
  endDate: Date;
  pickupCity: string;
  totalPrice: number;
  status: "PENDING" | "CONFIRMED";
  // --- ADR-117 (optional so older callers/tests keep compiling) ---
  dailyRate?: number;
  rentalDays?: number;
  securityDeposit?: number;
  rulesSnapshot?: Record<string, number | null>;
  acceptBy?: Date | null;
  licenceConfirmedAt?: Date | null;
  /** ADR-119 — set when the booking is created CONFIRMED (instant booking). */
  pickupOtp?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Bike" WHERE id = ${data.bikeId} FOR UPDATE`;

    const overlapping = await tx.booking.findFirst({
      where: {
        bikeId: data.bikeId,
        status: { not: "CANCELLED" },
        startDate: { lt: data.endDate },
        endDate: { gt: data.startDate },
      },
      select: { id: true },
    });
    if (overlapping) return null;

    // ADR-116: dates the owner blocked are checked under the same lock as bookings, so a block and
    // a booking can never both win the same days.
    const blocked = await tx.bikeBlock.findFirst({
      where: { bikeId: data.bikeId, startDate: { lt: data.endDate }, endDate: { gt: data.startDate } },
      select: { id: true },
    });
    if (blocked) return null;

    const booking = await tx.booking.create({
      data: {
        userId: data.userId,
        bikeId: data.bikeId,
        startDate: data.startDate,
        endDate: data.endDate,
        pickupCity: data.pickupCity,
        totalPrice: data.totalPrice,
        status: data.status,
        dailyRate: data.dailyRate,
        rentalDays: data.rentalDays,
        securityDeposit: data.securityDeposit,
        rulesSnapshot: data.rulesSnapshot,
        acceptBy: data.acceptBy ?? null,
        licenceConfirmedAt: data.licenceConfirmedAt ?? null,
        pickupOtp: data.status === "CONFIRMED" ? (data.pickupOtp ?? null) : null,
      },
      include: bookingInclude,
    });
    return toDTO(booking);
  });
}

export async function findBookingById(id: string) {
  return prisma.booking.findUnique({ where: { id } });
}

export async function findBookingsByUser(userId: string, status?: string) {
  const bookings = await prisma.booking.findMany({
    where: { userId, ...(status && { status: status as never }) },
    orderBy: { startDate: "desc" },
    include: bookingInclude,
  });
  return bookings.map(toDTO);
}

export async function findBookingsForPartnerBikes(ownerId: string) {
  const bookings = await prisma.booking.findMany({
    where: { bike: { ownerId } },
    orderBy: { startDate: "desc" },
    include: bookingInclude,
  });
  return bookings.map((b) => ({ ...withoutPickupOtp(toDTO(b)), shop: null }));
}

export async function countBookings() {
  return prisma.booking.count();
}

export async function sumCompletedBookingRevenue(ownerId?: string) {
  const result = await prisma.booking.aggregate({
    where: { status: "COMPLETED", ...(ownerId && { bike: { ownerId } }) },
    _sum: { totalPrice: true },
  });
  return result._sum.totalPrice?.toNumber() ?? 0;
}

export async function countBookingsByStatus(ownerId: string, status: "ACTIVE" | "CONFIRMED" | "COMPLETED") {
  return prisma.booking.count({ where: { bike: { ownerId }, status } });
}

type BookingStatusValue = "PENDING" | "CONFIRMED" | "ACTIVE" | "COMPLETED" | "CANCELLED";
type CancelReasonValue = "RIDER_CANCELLED" | "OWNER_DECLINED" | "OWNER_CANCELLED" | "NO_SHOW" | "TIMEOUT";

/** Atomic conditional status change (claim-before-act, ADR-052): the row only moves if it is
 * still in one of `from` AND belongs to the given bike owner / renter, all in one UPDATE. A
 * double-tap, a stale screen, or a renter cancelling at the same moment the owner confirms can
 * never produce an illegal transition — the loser just gets `false`.
 *
 * ADR-117 adds three conditions to the same UPDATE: `acceptOpenAt` (a PENDING request can only be
 * accepted while its accept deadline hasn't passed), `pickupPassedAt` (no-show only once pickup
 * time has come) and `cancel` (the reason/note recorded with a CANCELLED move). */
export async function transitionBookingStatus(params: {
  bookingId: string;
  from: BookingStatusValue[];
  to: BookingStatusValue;
  ownerId?: string;
  userId?: string;
  acceptOpenAt?: Date;
  pickupPassedAt?: Date;
  cancel?: { reason: CancelReasonValue; note: string | null; at: Date };
  /** ADR-119 — the pickup code issued with a move to CONFIRMED. */
  pickupOtp?: string;
}): Promise<boolean> {
  if (!params.ownerId && !params.userId) return false;
  const and: Prisma.BookingWhereInput[] = [];
  if (params.acceptOpenAt) and.push({ OR: [{ acceptBy: null }, { acceptBy: { gt: params.acceptOpenAt } }] });
  if (params.pickupPassedAt) and.push({ startDate: { lte: params.pickupPassedAt } });
  const { count } = await prisma.booking.updateMany({
    where: {
      id: params.bookingId,
      status: { in: params.from },
      ...(params.ownerId && { bike: { ownerId: params.ownerId } }),
      ...(params.userId && { userId: params.userId }),
      ...(and.length > 0 && { AND: and }),
    },
    data: {
      status: params.to,
      ...(params.to === "CONFIRMED" && params.pickupOtp && { pickupOtp: params.pickupOtp }),
      ...(params.cancel && {
        cancelReason: params.cancel.reason,
        cancelNote: params.cancel.note,
        cancelledAt: params.cancel.at,
      }),
    },
  });
  return count === 1;
}

/** Same list as `findBookingsForPartnerBikes`, plus the renter's display name — a Service
 * Provider needs to know who is picking the bike up. Name only; contact goes through Messages. */
export async function findBookingsForPartnerBikesWithRenter(ownerId: string) {
  const bookings = await prisma.booking.findMany({
    where: { bike: { ownerId } },
    orderBy: { startDate: "desc" },
    include: { ...bookingInclude, user: { select: { id: true, name: true } } },
  });
  return bookings.map((b) => ({
    ...withoutPickupOtp(toDTO(b)),
    shop: null,
    bikeId: b.bikeId,
    renter: { id: b.user.id, name: b.user.name },
    // ADR-119 — the licence the shop checked at handover; never in the rider's or public views.
    licenceNumber: b.licenceNumber,
  }));
}

// --- ADR-117: notices, payment record, reminders, availability ---

/** Who to tell about a booking, and what to say. */
export async function findBookingNotice(id: string) {
  const b = await prisma.booking.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      userId: true,
      startDate: true,
      endDate: true,
      acceptBy: true,
      cancelNote: true,
      user: { select: { name: true } },
      bike: { select: { name: true, ownerId: true } },
    },
  });
  if (!b) return null;
  return {
    id: b.id,
    status: b.status,
    renterId: b.userId,
    renterName: b.user.name,
    ownerId: b.bike.ownerId,
    bikeName: b.bike.name,
    startDate: b.startDate,
    endDate: b.endDate,
    acceptBy: b.acceptBy,
    cancelNote: b.cancelNote,
  };
}

/** The owner records that the rider paid at the shop. Conditional: only their own bike, only
 * once, and not on a cancelled or still-pending booking. */
export async function markBookingPaid(bookingId: string, ownerId: string): Promise<boolean> {
  const { count } = await prisma.booking.updateMany({
    where: {
      id: bookingId,
      bike: { ownerId },
      status: { in: ["CONFIRMED", "ACTIVE", "COMPLETED"] },
      paymentStatus: "UNPAID",
    },
    data: { paymentStatus: "PAID" },
  });
  return count === 1;
}

/** PENDING requests whose accept deadline has passed. */
export async function findExpiredPendingBookingIds(now: Date, limit = 200): Promise<string[]> {
  const rows = await prisma.booking.findMany({
    where: { status: "PENDING", acceptBy: { lte: now } },
    select: { id: true },
    orderBy: { acceptBy: "asc" },
    take: limit,
  });
  return rows.map((r) => r.id);
}

/** Cancels one timed-out request. Conditional, so an owner accepting at the same moment wins
 * cleanly one way or the other — never both. */
export async function expirePendingBooking(id: string, now: Date): Promise<boolean> {
  const { count } = await prisma.booking.updateMany({
    where: { id, status: "PENDING", acceptBy: { lte: now } },
    data: { status: "CANCELLED", cancelReason: "TIMEOUT", cancelledAt: now },
  });
  return count === 1;
}

export type BookingReminderKind = "PICKUP" | "RETURN" | "LATE";

const REMINDER_FIELD: Record<BookingReminderKind, "pickupReminderAt" | "returnReminderAt" | "lateNoticeAt"> = {
  PICKUP: "pickupReminderAt",
  RETURN: "returnReminderAt",
  LATE: "lateNoticeAt",
};

/** Bookings due a reminder of `kind` at `now`, not yet sent:
 * - PICKUP: CONFIRMED, pickup within the next 24 hours.
 * - RETURN: ACTIVE, return within the next 2 hours.
 * - LATE: ACTIVE, return time passed more than 30 minutes ago. */
export async function findDueBookingReminders(kind: BookingReminderKind, now: Date, limit = 200) {
  const hour = 3_600_000;
  const where: Prisma.BookingWhereInput =
    kind === "PICKUP"
      ? { status: "CONFIRMED", startDate: { gt: now, lte: new Date(now.getTime() + 24 * hour) }, pickupReminderAt: null }
      : kind === "RETURN"
        ? { status: "ACTIVE", endDate: { gt: now, lte: new Date(now.getTime() + 2 * hour) }, returnReminderAt: null }
        : { status: "ACTIVE", endDate: { lte: new Date(now.getTime() - 30 * 60_000) }, lateNoticeAt: null };
  const rows = await prisma.booking.findMany({
    where,
    take: limit,
    select: {
      id: true,
      userId: true,
      startDate: true,
      endDate: true,
      createdAt: true,
      bike: { select: { name: true, ownerId: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    renterId: r.userId,
    ownerId: r.bike.ownerId,
    bikeName: r.bike.name,
    startDate: r.startDate,
    endDate: r.endDate,
    createdAt: r.createdAt,
  }));
}

/** Marks a reminder sent; false if another run already sent it. Also records skipped ones, so a
 * booking that doesn't qualify isn't looked at every five minutes. */
export async function claimBookingReminder(id: string, kind: BookingReminderKind, now: Date): Promise<boolean> {
  const field = REMINDER_FIELD[kind];
  const { count } = await prisma.booking.updateMany({
    where: { id, [field]: null },
    data: { [field]: now },
  });
  return count === 1;
}

/** Times this bike can't be booked within [from, to): live bookings and owner blocks, as raw
 * ranges (the service merges them). Never says who booked. */
export async function findBusyRanges(bikeId: string, from: Date, to: Date) {
  const [bookings, blocks] = await Promise.all([
    prisma.booking.findMany({
      where: { bikeId, status: { not: "CANCELLED" }, startDate: { lt: to }, endDate: { gt: from } },
      select: { startDate: true, endDate: true },
    }),
    prisma.bikeBlock.findMany({
      where: { bikeId, startDate: { lt: to }, endDate: { gt: from } },
      select: { startDate: true, endDate: true },
    }),
  ]);
  return [...bookings, ...blocks].map((r) => ({ start: r.startDate, end: r.endDate }));
}

// --- ADR-119 (rental Phase 3): pickup code, handover, return, earnings ---

type FuelLevelValue = "EMPTY" | "QUARTER" | "HALF" | "THREE_QUARTERS" | "FULL";
export type InspectionInput = {
  odometerKm: number;
  fuelLevel: FuelLevelValue;
  note: string | null;
  createdById: string;
};

/** Gives a pickup code to any of this rider's CONFIRMED bookings that has none (a booking an admin
 * confirmed by hand, or one confirmed in the moment before this release). Per row and conditional,
 * so a code is never overwritten once the rider may have seen it. */
export async function ensurePickupOtps(userId: string, generate: () => string): Promise<number> {
  const rows = await prisma.booking.findMany({
    where: { userId, status: "CONFIRMED", pickupOtp: null },
    select: { id: true },
  });
  let set = 0;
  for (const row of rows) {
    const { count } = await prisma.booking.updateMany({
      where: { id: row.id, status: "CONFIRMED", pickupOtp: null },
      data: { pickupOtp: generate() },
    });
    set += count;
  }
  return set;
}

/** What the owner's handover and return forms check against. Ownership is part of the lookup. */
export async function findBookingForOwnerAction(bookingId: string, ownerId: string) {
  const b = await prisma.booking.findFirst({
    where: { id: bookingId, bike: { ownerId } },
    select: {
      id: true,
      status: true,
      userId: true,
      startDate: true,
      endDate: true,
      totalPrice: true,
      securityDeposit: true,
      pickupOtp: true,
      pickupOtpLockedUntil: true,
      depositCollected: true,
      bike: { select: { name: true } },
      inspections: { where: { kind: "HANDOVER" }, select: { odometerKm: true } },
    },
  });
  if (!b) return null;
  return {
    id: b.id,
    status: b.status,
    renterId: b.userId,
    bikeName: b.bike.name,
    startDate: b.startDate,
    endDate: b.endDate,
    totalPrice: b.totalPrice.toNumber(),
    securityDeposit: num(b.securityDeposit),
    pickupOtp: b.pickupOtp,
    pickupOtpLockedUntil: b.pickupOtpLockedUntil,
    depositCollected: num(b.depositCollected),
    handoverOdometerKm: b.inspections[0]?.odometerKm ?? null,
  };
}

/**
 * Uses up one pickup-code try before the code is compared, in one UPDATE, so parallel requests
 * can't get more than `maxAttempts` guesses. The try that reaches the limit sets the lock itself;
 * a correct code on that try clears it again in `completeHandover`. Once a lock has passed, the
 * count starts over. Returns the try number, or null when locked (or not this owner's CONFIRMED
 * booking). The casts are needed: a bare parameter inside CASE reaches Postgres as text.
 */
export async function claimPickupOtpAttempt(params: {
  bookingId: string;
  ownerId: string;
  now: Date;
  lockUntil: Date;
  maxAttempts: number;
}): Promise<number | null> {
  const rows = await prisma.$queryRaw<{ attempts: number }[]>`
    UPDATE "Booking" AS b
    SET "pickupOtpAttempts" = CASE WHEN b."pickupOtpLockedUntil" IS NOT NULL THEN 1 ELSE b."pickupOtpAttempts" + 1 END,
        "pickupOtpLockedUntil" = CASE
          WHEN (CASE WHEN b."pickupOtpLockedUntil" IS NOT NULL THEN 1 ELSE b."pickupOtpAttempts" + 1 END) >= ${params.maxAttempts}
          THEN ${params.lockUntil}::timestamp(3)
          ELSE NULL
        END
    FROM "Bike" AS k
    WHERE b.id = ${params.bookingId}
      AND b.status = 'CONFIRMED'
      AND k.id = b."bikeId"
      AND k."ownerId" = ${params.ownerId}
      AND (b."pickupOtpLockedUntil" IS NULL OR b."pickupOtpLockedUntil" <= ${params.now}::timestamp(3))
    RETURNING b."pickupOtpAttempts" AS attempts`;
  return rows[0]?.attempts ?? null;
}

/** CONFIRMED → ACTIVE, only for this owner and only with the right code (checked again inside the
 * UPDATE), plus the handover inspection, in one transaction. False if anything moved meanwhile. */
export async function completeHandover(params: {
  bookingId: string;
  ownerId: string;
  otp: string;
  now: Date;
  licenceNumber: string;
  depositCollected: number;
  inspection: InspectionInput;
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.booking.updateMany({
      where: { id: params.bookingId, status: "CONFIRMED", bike: { ownerId: params.ownerId }, pickupOtp: params.otp },
      data: {
        status: "ACTIVE",
        handedOverAt: params.now,
        licenceNumber: params.licenceNumber,
        depositCollected: params.depositCollected,
        pickupOtpAttempts: 0,
        pickupOtpLockedUntil: null,
      },
    });
    if (count !== 1) return false;
    const data = {
      odometerKm: params.inspection.odometerKm,
      fuelLevel: params.inspection.fuelLevel,
      note: params.inspection.note,
      createdById: params.inspection.createdById,
    };
    await tx.bookingInspection.upsert({
      where: { bookingId_kind: { bookingId: params.bookingId, kind: "HANDOVER" } },
      create: { bookingId: params.bookingId, kind: "HANDOVER", ...data },
      update: data,
    });
    return true;
  });
}

/** ACTIVE → COMPLETED for this owner, with the return inspection and the extra charge, in one
 * transaction. False if the booking isn't this owner's ACTIVE booking any more. */
export async function completeReturn(params: {
  bookingId: string;
  ownerId: string;
  now: Date;
  depositReturned: number;
  extraCharge: number | null;
  extraChargeNote: string | null;
  finalAmount: number;
  inspection: InspectionInput;
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.booking.updateMany({
      where: { id: params.bookingId, status: "ACTIVE", bike: { ownerId: params.ownerId } },
      data: {
        status: "COMPLETED",
        returnedAt: params.now,
        depositReturned: params.depositReturned,
        extraCharge: params.extraCharge,
        extraChargeNote: params.extraChargeNote,
        finalAmount: params.finalAmount,
      },
    });
    if (count !== 1) return false;
    const data = {
      odometerKm: params.inspection.odometerKm,
      fuelLevel: params.inspection.fuelLevel,
      note: params.inspection.note,
      createdById: params.inspection.createdById,
    };
    await tx.bookingInspection.upsert({
      where: { bookingId_kind: { bookingId: params.bookingId, kind: "RETURN" } },
      create: { bookingId: params.bookingId, kind: "RETURN", ...data },
      update: data,
    });
    return true;
  });
}

/** Admin: one booking with both parties, the timeline, the money and the inspections. */
export async function findAdminBookingDetail(bookingId: string) {
  const b = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      ...bookingInclude,
      user: { select: { id: true, name: true, email: true, phone: true, phoneNumber: true } },
      bike: {
        select: {
          id: true,
          slug: true,
          name: true,
          imageUrl: true,
          model: { select: { imageUrl: true } },
          brand: true,
          owner: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              phoneNumber: true,
              partner: {
                select: {
                  businessName: true,
                  addressLine: true,
                  area: true,
                  city: true,
                  pincode: true,
                  businessMobile: true,
                  latitude: true,
                  longitude: true,
                },
              },
            },
          },
        },
      },
    },
  });
  if (!b) return null;
  return {
    ...withoutPickupOtp(toDTO(b)),
    bikeId: b.bike.id,
    licenceNumber: b.licenceNumber,
    licenceConfirmedAt: b.licenceConfirmedAt?.toISOString() ?? null,
    cancelledAt: b.cancelledAt?.toISOString() ?? null,
    renter: { id: b.user.id, name: b.user.name, email: b.user.email, phone: b.user.phoneNumber ?? b.user.phone ?? null },
    owner: b.bike.owner
      ? {
          id: b.bike.owner.id,
          name: b.bike.owner.name,
          email: b.bike.owner.email,
          phone: b.bike.owner.partner?.businessMobile ?? b.bike.owner.phoneNumber ?? b.bike.owner.phone ?? null,
          businessName: b.bike.owner.partner?.businessName ?? null,
        }
      : null,
  };
}

/** Completed bookings on this owner's bikes whose return falls in [from, to) — the returned time
 * when recorded, else the booked end (rides completed before ADR-119 have no returned time). */
export async function findCompletedBookingsForOwnerBetween(ownerId: string, from: Date, to: Date) {
  const rows = await prisma.booking.findMany({
    where: {
      status: "COMPLETED",
      bike: { ownerId },
      OR: [{ returnedAt: { gte: from, lt: to } }, { returnedAt: null, endDate: { gte: from, lt: to } }],
    },
    select: {
      id: true,
      totalPrice: true,
      finalAmount: true,
      paymentStatus: true,
      bike: { select: { id: true, name: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    rentalTotal: r.totalPrice.toNumber(),
    finalAmount: num(r.finalAmount),
    paid: r.paymentStatus === "PAID",
    bikeId: r.bike.id,
    bikeName: r.bike.name,
  }));
}
