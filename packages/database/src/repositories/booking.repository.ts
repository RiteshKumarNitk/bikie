import { prisma } from "../client";

function toDTO(booking: {
  id: string;
  status: string;
  startDate: Date;
  endDate: Date;
  totalPrice: { toNumber: () => number };
  pickupCity: string;
  createdAt: Date;
  bike: { slug: string; name: string; imageUrl: string; brand: string };
  review: { id: string } | null;
}) {
  return {
    id: booking.id,
    status: booking.status,
    startDate: booking.startDate.toISOString(),
    endDate: booking.endDate.toISOString(),
    totalPrice: booking.totalPrice.toNumber(),
    pickupCity: booking.pickupCity,
    createdAt: booking.createdAt.toISOString(),
    bike: booking.bike,
    hasReview: Boolean(booking.review),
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
      },
      include: { bike: true, review: true },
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
    include: { bike: true, review: true },
  });
  return bookings.map(toDTO);
}

export async function findBookingsForPartnerBikes(ownerId: string) {
  const bookings = await prisma.booking.findMany({
    where: { bike: { ownerId } },
    orderBy: { startDate: "desc" },
    include: { bike: true, review: true },
  });
  return bookings.map(toDTO);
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

/** Atomic conditional status change (claim-before-act, ADR-052): the row only moves if it is
 * still in one of `from` AND belongs to the given bike owner / renter, all in one UPDATE. A
 * double-tap, a stale screen, or a renter cancelling at the same moment the owner confirms can
 * never produce an illegal transition — the loser just gets `false`. */
export async function transitionBookingStatus(params: {
  bookingId: string;
  from: BookingStatusValue[];
  to: BookingStatusValue;
  ownerId?: string;
  userId?: string;
}): Promise<boolean> {
  if (!params.ownerId && !params.userId) return false;
  const { count } = await prisma.booking.updateMany({
    where: {
      id: params.bookingId,
      status: { in: params.from },
      ...(params.ownerId && { bike: { ownerId: params.ownerId } }),
      ...(params.userId && { userId: params.userId }),
    },
    data: { status: params.to },
  });
  return count === 1;
}

/** Same list as `findBookingsForPartnerBikes`, plus the renter's display name — a Service
 * Provider needs to know who is picking the bike up. Name only; contact goes through Messages. */
export async function findBookingsForPartnerBikesWithRenter(ownerId: string) {
  const bookings = await prisma.booking.findMany({
    where: { bike: { ownerId } },
    orderBy: { startDate: "desc" },
    include: { bike: true, review: true, user: { select: { id: true, name: true } } },
  });
  return bookings.map((b) => ({ ...toDTO(b), bikeId: b.bikeId, renter: { id: b.user.id, name: b.user.name } }));
}
