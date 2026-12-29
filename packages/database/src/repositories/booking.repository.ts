import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../client";

type Decimalish = { toNumber: () => number } | null;

const num = (value: Decimalish): number | null => (value === null ? null : value.toNumber());

/** ADR-117 — what a booking row carries for the rider/owner lists. */
const bookingInclude = {
  review: { select: { id: true } },
  bike: {
    select: {
      slug: true,
      name: true,
      imageUrl: true,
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
    bike: { slug: row.bike.slug, name: row.bike.name, imageUrl: row.bike.imageUrl, brand: row.bike.brand },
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
  };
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
  return bookings.map((b) => ({ ...toDTO(b), shop: null }));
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
    ...toDTO(b),
    shop: null,
    bikeId: b.bikeId,
    renter: { id: b.user.id, name: b.user.name },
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
