import { prisma } from "../client";

/** ADR-116 — dates a bike's owner closed for bookings (servicing, an offline customer). */
export type BikeBlockDTO = { id: string; startDate: string; endDate: string; reason: string | null };

function toDTO(block: { id: string; startDate: Date; endDate: Date; reason: string | null }): BikeBlockDTO {
  return {
    id: block.id,
    startDate: block.startDate.toISOString(),
    endDate: block.endDate.toISOString(),
    reason: block.reason,
  };
}

/** The owner's blocks on one of their own bikes, oldest first. `null` when the bike isn't theirs. */
export async function listBlocksForOwnBike(bikeId: string, ownerId: string): Promise<BikeBlockDTO[] | null> {
  const bike = await prisma.bike.findFirst({
    where: { id: bikeId, ownerId },
    select: { blocks: { orderBy: { startDate: "asc" } } },
  });
  return bike ? bike.blocks.map(toDTO) : null;
}

/**
 * Closes `[startDate, endDate)` on the owner's bike. Runs with the Bike row locked — the same lock
 * `createBookingIfAvailable` takes — so a booking can't land in the range between the check and
 * the insert. A range that overlaps an existing non-cancelled booking is refused rather than
 * silently double-booking the bike: the owner has to cancel that booking first.
 */
export async function createBlockIfFree(params: {
  bikeId: string;
  ownerId: string;
  startDate: Date;
  endDate: Date;
  reason: string | null;
}): Promise<{ outcome: "CREATED"; block: BikeBlockDTO } | { outcome: "NOT_FOUND" | "OVERLAPS_BOOKING" }> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Bike" WHERE id = ${params.bikeId} AND "ownerId" = ${params.ownerId} FOR UPDATE`;
    if (locked.length === 0) return { outcome: "NOT_FOUND" as const };

    const booking = await tx.booking.findFirst({
      where: {
        bikeId: params.bikeId,
        status: { not: "CANCELLED" },
        startDate: { lt: params.endDate },
        endDate: { gt: params.startDate },
      },
      select: { id: true },
    });
    if (booking) return { outcome: "OVERLAPS_BOOKING" as const };

    const block = await tx.bikeBlock.create({
      data: {
        bikeId: params.bikeId,
        startDate: params.startDate,
        endDate: params.endDate,
        reason: params.reason,
      },
    });
    return { outcome: "CREATED" as const, block: toDTO(block) };
  });
}

/** Removes one block, scoped to the owner's bike. Returns false when nothing matched. */
export async function deleteBlockForOwnBike(blockId: string, bikeId: string, ownerId: string): Promise<boolean> {
  const { count } = await prisma.bikeBlock.deleteMany({
    where: { id: blockId, bikeId, bike: { ownerId } },
  });
  return count > 0;
}
