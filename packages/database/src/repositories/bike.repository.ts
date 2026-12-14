import { prisma } from "../client";
import type { Prisma } from "../generated/prisma/client";

function toSummary(bike: {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: { name: string; slug: string };
  pricePerDay: Prisma.Decimal;
  city: string;
  imageUrl: string;
  ratingAvg: Prisma.Decimal;
  ratingCount: number;
  instantBooking: boolean;
}) {
  return {
    id: bike.id,
    slug: bike.slug,
    name: bike.name,
    brand: bike.brand,
    category: { name: bike.category.name, slug: bike.category.slug },
    pricePerDay: bike.pricePerDay.toNumber(),
    city: bike.city,
    imageUrl: bike.imageUrl,
    ratingAvg: bike.ratingAvg.toNumber(),
    ratingCount: bike.ratingCount,
    instantBooking: bike.instantBooking,
  };
}

/**
 * Which bikes riders can see and book. A bike is public when it has no owner (platform/seed
 * bikes), its owner is an admin, or its owner is a Service Provider who is not suspended and has an
 * active Service Provider membership (same `status ACTIVE && endDate >= now` rule as
 * `getActiveMembership`, which gates every `/api/partner/**` route — a provider who couldn't
 * answer a booking request shouldn't be getting one). Renewing the plan or lifting the
 * suspension makes the bikes visible again; nothing about the bike itself changes.
 * The owner's own fleet list (`findBikesByOwner`) is deliberately NOT filtered.
 */
export function publicBikeWhere(now: Date = new Date()): Prisma.BikeWhereInput {
  return {
    OR: [
      { ownerId: null },
      { owner: { role: "ADMIN" } },
      {
        owner: {
          NOT: { partner: { is: { verificationStatus: "SUSPENDED" } } },
          partnerMembership: { some: { status: "ACTIVE", endDate: { gte: now } } },
        },
      },
    ],
  };
}

export async function findFeaturedBikes(limit: number) {
  const bikes = await prisma.bike.findMany({
    where: { isFeatured: true, ...publicBikeWhere() },
    take: limit,
    orderBy: { createdAt: "desc" },
    include: { category: true },
  });
  return bikes.map(toSummary);
}

export interface BikeSearchFilters {
  location?: string;
  city?: string;
  category?: string;
  priceMin?: number;
  priceMax?: number;
  brand?: string;
  instantBooking?: boolean;
  sort?: "price_asc" | "price_desc" | "rating";
  page: number;
  pageSize: number;
}

/** Raw per-city bike counts. City is free text typed by each provider, so the caller merges
 * spelling/casing variants ("Goa" vs "goa") — see catalog `mergeBikeCities`. */
export async function countBikesByCity() {
  const rows = await prisma.bike.groupBy({ by: ["city"], where: publicBikeWhere(), _count: { _all: true } });
  return rows.map((r) => ({ city: r.city, count: r._count._all }));
}

export async function searchBikes(filters: BikeSearchFilters) {
  const where: Prisma.BikeWhereInput = {
    AND: [publicBikeWhere()],
    ...(filters.location && {
      OR: [
        { city: { contains: filters.location, mode: "insensitive" } },
        { destination: { name: { contains: filters.location, mode: "insensitive" } } },
      ],
    }),
    ...(filters.city && { city: { equals: filters.city, mode: "insensitive" } }),
    ...(filters.category && { category: { slug: filters.category } }),
    ...(filters.brand && { brand: { equals: filters.brand, mode: "insensitive" } }),
    ...(filters.instantBooking !== undefined && { instantBooking: filters.instantBooking }),
    ...((filters.priceMin !== undefined || filters.priceMax !== undefined) && {
      pricePerDay: {
        ...(filters.priceMin !== undefined && { gte: filters.priceMin }),
        ...(filters.priceMax !== undefined && { lte: filters.priceMax }),
      },
    }),
  };

  const orderBy: Prisma.BikeOrderByWithRelationInput =
    filters.sort === "price_asc"
      ? { pricePerDay: "asc" }
      : filters.sort === "price_desc"
        ? { pricePerDay: "desc" }
        : filters.sort === "rating"
          ? { ratingAvg: "desc" }
          : { createdAt: "desc" };

  const [bikes, total] = await Promise.all([
    prisma.bike.findMany({
      where,
      orderBy,
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
      include: { category: true },
    }),
    prisma.bike.count({ where }),
  ]);

  return { bikes: bikes.map(toSummary), total };
}

export async function findBikeBySlug(slug: string) {
  const bike = await prisma.bike.findFirst({
    where: { slug, ...publicBikeWhere() },
    include: { category: true, destination: true },
  });
  if (!bike) return null;

  return {
    ...toSummary(bike),
    gallery: bike.gallery,
    description: bike.description,
    securityDeposit: bike.securityDeposit.toNumber(),
    engineCc: bike.engineCc,
    mileageKmpl: bike.mileageKmpl,
    fuelTankLitres: bike.fuelTankLitres,
    hasAbs: bike.hasAbs,
    seatHeightMm: bike.seatHeightMm,
    luggageCapacityL: bike.luggageCapacityL,
    helmetIncluded: bike.helmetIncluded,
    deliveryAvailable: bike.deliveryAvailable,
    destination: bike.destination ? { name: bike.destination.name, slug: bike.destination.slug } : null,
  };
}

export async function findBikeForBooking(id: string) {
  const bike = await prisma.bike.findFirst({
    where: { id, ...publicBikeWhere() },
    select: { id: true, pricePerDay: true, instantBooking: true },
  });
  if (!bike) return null;
  return {
    id: bike.id,
    pricePerDay: bike.pricePerDay.toNumber(),
    instantBooking: bike.instantBooking,
  };
}

export async function findBikesByOwner(ownerId: string) {
  const bikes = await prisma.bike.findMany({
    where: { ownerId },
    orderBy: { createdAt: "desc" },
    include: { category: true },
  });
  return bikes.map(toSummary);
}

export async function countBikes() {
  return prisma.bike.count();
}

// --- Partner fleet (Service Provider managing their own bikes) ---

/** Every field a Service Provider can set on their own bike. `slug`/`ownerId` are never taken
 * from the client — the slug is generated server-side and the owner is always the caller. */
export type PartnerBikeFields = {
  name: string;
  brand: string;
  categoryId: string;
  city: string;
  pricePerDay: number;
  imageUrl: string;
  gallery?: string[];
  description?: string | null;
  securityDeposit?: number;
  engineCc?: number | null;
  mileageKmpl?: number | null;
  fuelTankLitres?: number | null;
  hasAbs?: boolean;
  instantBooking?: boolean;
  helmetIncluded?: boolean;
  deliveryAvailable?: boolean;
};

function toOwnerBikeDetail(bike: Prisma.BikeGetPayload<{ include: { category: true } }>) {
  return {
    ...toSummary(bike),
    categoryId: bike.categoryId,
    gallery: bike.gallery,
    description: bike.description,
    securityDeposit: bike.securityDeposit.toNumber(),
    engineCc: bike.engineCc,
    mileageKmpl: bike.mileageKmpl,
    fuelTankLitres: bike.fuelTankLitres,
    hasAbs: bike.hasAbs,
    helmetIncluded: bike.helmetIncluded,
    deliveryAvailable: bike.deliveryAvailable,
  };
}

export async function findOwnBike(bikeId: string, ownerId: string) {
  const bike = await prisma.bike.findFirst({ where: { id: bikeId, ownerId }, include: { category: true } });
  return bike ? toOwnerBikeDetail(bike) : null;
}

export async function createOwnBike(ownerId: string, slug: string, data: PartnerBikeFields) {
  const bike = await prisma.bike.create({ data: { ...data, slug, ownerId }, include: { category: true } });
  return toOwnerBikeDetail(bike);
}

/** Ownership is part of the WHERE clause itself (claim-before-act, ADR-052) — a bike that isn't
 * the caller's is indistinguishable from one that doesn't exist. Returns null in both cases. */
export async function updateOwnBike(bikeId: string, ownerId: string, data: Partial<PartnerBikeFields>) {
  const { count } = await prisma.bike.updateMany({ where: { id: bikeId, ownerId }, data });
  if (count === 0) return null;
  return findOwnBike(bikeId, ownerId);
}

/** Booking rows reference Bike with no cascade, so a bike with any booking history can't be
 * hard-deleted (Prisma would throw a foreign-key error → 500). Checked and deleted inside one
 * transaction with the Bike row locked, the same lock `createBookingIfAvailable` takes, so a
 * booking can't slip in between the check and the delete. */
export async function deleteOwnBikeIfUnbooked(
  bikeId: string,
  ownerId: string,
): Promise<"DELETED" | "NOT_FOUND" | "HAS_BOOKINGS"> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Bike" WHERE id = ${bikeId} AND "ownerId" = ${ownerId} FOR UPDATE`;
    if (locked.length === 0) return "NOT_FOUND";
    const bookings = await tx.booking.count({ where: { bikeId } });
    if (bookings > 0) return "HAS_BOOKINGS";
    await tx.bike.delete({ where: { id: bikeId } });
    return "DELETED";
  });
}

/**
 * Admin-only fleet view: EVERY bike, including the ones `publicBikeWhere` hides from riders,
 * each with its owner and the reason it is hidden (if it is). Mirrors `publicBikeWhere`'s rule
 * exactly — keep the two in step.
 */
export type AdminBikeVisibility = "VISIBLE" | "HIDDEN_SUSPENDED" | "HIDDEN_NO_MEMBERSHIP";

export function adminBikeVisibility(
  owner: { role: string; partnerSuspended: boolean; hasActiveMembership: boolean } | null,
): AdminBikeVisibility {
  if (!owner || owner.role === "ADMIN") return "VISIBLE";
  if (owner.partnerSuspended) return "HIDDEN_SUSPENDED";
  if (!owner.hasActiveMembership) return "HIDDEN_NO_MEMBERSHIP";
  return "VISIBLE";
}

export async function findAllBikesAdmin(now: Date = new Date()) {
  const bikes = await prisma.bike.findMany({
    orderBy: { createdAt: "desc" },
    take: 500,
    include: {
      category: true,
      owner: {
        select: {
          id: true,
          name: true,
          phoneNumber: true,
          role: true,
          partner: { select: { id: true, businessName: true, verificationStatus: true } },
          partnerMembership: {
            where: { status: "ACTIVE", endDate: { gte: now } },
            select: { id: true },
            take: 1,
          },
        },
      },
      _count: { select: { bookings: true } },
    },
  });

  return bikes.map((b) => ({
    id: b.id,
    slug: b.slug,
    name: b.name,
    brand: b.brand,
    city: b.city,
    imageUrl: b.imageUrl,
    pricePerDay: b.pricePerDay.toNumber(),
    category: { name: b.category.name, slug: b.category.slug },
    bookingCount: b._count.bookings,
    createdAt: b.createdAt.toISOString(),
    owner: b.owner
      ? {
          id: b.owner.id,
          name: b.owner.name,
          phone: b.owner.phoneNumber,
          partnerId: b.owner.partner?.id ?? null,
          businessName: b.owner.partner?.businessName ?? null,
        }
      : null,
    visibility: adminBikeVisibility(
      b.owner
        ? {
            role: b.owner.role,
            partnerSuspended: b.owner.partner?.verificationStatus === "SUSPENDED",
            hasActiveMembership: b.owner.partnerMembership.length > 0,
          }
        : null,
    ),
  }));
}
