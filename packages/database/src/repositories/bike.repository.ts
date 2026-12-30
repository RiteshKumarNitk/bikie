import { prisma } from "../client";
import type { Prisma } from "../generated/prisma/client";

/** ADR-120 — add to a bike `include`/`select` so `listingImageUrl` can fall back to the model photo. */
export const MODEL_PHOTO = { model: { select: { imageUrl: true } } } as const;

/**
 * ADR-120 — the one photo riders see for a listing: the bike's own (listings made before
 * ADR-120 had photos), else its model's common photo (an admin uploads one per model), else ""
 * — the apps then show the category icon. Read-time, so a model photo added or changed later
 * shows on every listing of that model at once; nothing is copied onto the bike.
 */
export function listingImageUrl(bike: { imageUrl: string; model?: { imageUrl: string | null } | null }): string {
  return bike.imageUrl || bike.model?.imageUrl || "";
}

function toSummary(bike: {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: { name: string; slug: string };
  pricePerDay: Prisma.Decimal;
  city: string;
  imageUrl: string;
  model: { imageUrl: string | null } | null;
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
    imageUrl: listingImageUrl(bike),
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
/** ADR-116 — papers that stop new bookings once `expiresAt` has passed. RC has no such rule. */
export const EXPIRING_DOCUMENT_TYPES = ["INSURANCE", "PUC", "PERMIT"] as const;

/** ADR-116 — a bike also has to be LIVE (not a draft, not paused by its owner, not hidden by an
 * admin) and have no expired insurance/PUC/permit on file. Bikes with no papers uploaded are not
 * affected: the expiry rule only applies to a paper the owner has added. */
export function publicBikeWhere(now: Date = new Date()): Prisma.BikeWhereInput {
  return {
    listingStatus: "LIVE",
    documents: { none: { type: { in: [...EXPIRING_DOCUMENT_TYPES] }, expiresAt: { lt: now } } },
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
    include: { category: true, ...MODEL_PHOTO },
  });
  return bikes.map(toSummary);
}

export interface BikeSearchFilters {
  /** ADR-117 — only bikes free for the whole [pickupAt, returnAt) window. */
  pickupAt?: string;
  returnAt?: string;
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

/** ADR-117 — free for the whole window: no live booking and no owner block overlaps it, and the
 * window's length (24-hour days, rounded up) fits the owner's min/max rental days. */
export function freeForWindowWhere(pickupAt: Date, returnAt: Date): Prisma.BikeWhereInput {
  const days = Math.max(1, Math.ceil((returnAt.getTime() - pickupAt.getTime()) / 86_400_000));
  return {
    bookings: { none: { status: { not: "CANCELLED" }, startDate: { lt: returnAt }, endDate: { gt: pickupAt } } },
    blocks: { none: { startDate: { lt: returnAt }, endDate: { gt: pickupAt } } },
    minRentalDays: { lte: days },
    OR: [{ maxRentalDays: null }, { maxRentalDays: { gte: days } }],
  };
}

export async function searchBikes(filters: BikeSearchFilters) {
  const window =
    filters.pickupAt && filters.returnAt ? freeForWindowWhere(new Date(filters.pickupAt), new Date(filters.returnAt)) : null;
  const where: Prisma.BikeWhereInput = {
    AND: [publicBikeWhere(), ...(window ? [window] : [])],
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
      include: { category: true, ...MODEL_PHOTO },
    }),
    prisma.bike.count({ where }),
  ]);

  return { bikes: bikes.map(toSummary), total };
}

export async function findBikeBySlug(slug: string) {
  const bike = await prisma.bike.findFirst({
    where: { slug, ...publicBikeWhere() },
    include: { category: true, destination: true, ...MODEL_PHOTO },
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
    modelYear: bike.modelYear,
    fuelType: bike.fuelType,
    transmission: bike.transmission,
    color: bike.color,
    kmLimitPerDay: bike.kmLimitPerDay,
    extraKmRate: decimalOrNull(bike.extraKmRate),
    lateChargePerHour: decimalOrNull(bike.lateChargePerHour),
    minRentalDays: bike.minRentalDays,
    maxRentalDays: bike.maxRentalDays,
    helmetCount: bike.helmetCount,
    deliveryCharge: decimalOrNull(bike.deliveryCharge),
  };
}

function decimalOrNull(value: Prisma.Decimal | null): number | null {
  return value === null ? null : value.toNumber();
}

export async function findBikeForBooking(id: string) {
  const bike = await prisma.bike.findFirst({
    where: { id, ...publicBikeWhere() },
    select: {
      id: true,
      name: true,
      ownerId: true,
      pricePerDay: true,
      instantBooking: true,
      minRentalDays: true,
      maxRentalDays: true,
      // --- ADR-117: copied onto the booking and shown in the quote ---
      securityDeposit: true,
      deliveryAvailable: true,
      deliveryCharge: true,
      kmLimitPerDay: true,
      extraKmRate: true,
      lateChargePerHour: true,
      helmetCount: true,
    },
  });
  if (!bike) return null;
  return {
    id: bike.id,
    name: bike.name,
    ownerId: bike.ownerId,
    pricePerDay: bike.pricePerDay.toNumber(),
    instantBooking: bike.instantBooking,
    minRentalDays: bike.minRentalDays,
    maxRentalDays: bike.maxRentalDays,
    securityDeposit: bike.securityDeposit.toNumber(),
    deliveryCharge: bike.deliveryAvailable ? decimalOrNull(bike.deliveryCharge) : null,
    rules: {
      kmLimitPerDay: bike.kmLimitPerDay,
      extraKmRate: decimalOrNull(bike.extraKmRate),
      lateChargePerHour: decimalOrNull(bike.lateChargePerHour),
      helmetCount: bike.helmetCount,
    },
  };
}

/** ADR-117 — a public bike's id by slug (the availability calendar is slug-addressed). */
export async function findPublicBikeIdBySlug(slug: string): Promise<string | null> {
  const bike = await prisma.bike.findFirst({ where: { slug, ...publicBikeWhere() }, select: { id: true } });
  return bike?.id ?? null;
}

/** The owner's own fleet — every status, never filtered by `publicBikeWhere`. ADR-116 adds the
 * listing status, an admin's hide note, and whether an expired paper is keeping it off the app. */
export async function findBikesByOwner(ownerId: string, now: Date = new Date()) {
  const bikes = await prisma.bike.findMany({
    where: { ownerId },
    orderBy: { createdAt: "desc" },
    include: {
      category: true,
      ...MODEL_PHOTO,
      documents: { where: { type: { in: [...EXPIRING_DOCUMENT_TYPES] }, expiresAt: { lt: now } }, select: { type: true } },
    },
  });
  return bikes.map((bike) => ({
    ...toSummary(bike),
    listingStatus: bike.listingStatus,
    hiddenReason: bike.hiddenReason,
    expiredDocuments: bike.documents.map((d) => d.type),
  }));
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
  /** ADR-120 — the catalog model, or null for a model the owner typed in. */
  modelId?: string | null;
  city: string;
  pricePerDay: number;
  /** ADR-120 — "" for new listings (no photos; the app shows the category icon). */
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
  // --- ADR-116 ---
  listingStatus?: "DRAFT" | "LIVE" | "PAUSED";
  registrationNumber?: string | null;
  modelYear?: number | null;
  fuelType?: string | null;
  transmission?: string | null;
  color?: string | null;
  kmLimitPerDay?: number | null;
  extraKmRate?: number | null;
  lateChargePerHour?: number | null;
  minRentalDays?: number;
  maxRentalDays?: number | null;
  pricePerWeek?: number | null;
  pricePerMonth?: number | null;
  helmetCount?: number | null;
  deliveryCharge?: number | null;
};

function toOwnerBikeDetail(bike: Prisma.BikeGetPayload<{ include: { category: true; model: { select: { imageUrl: true } } } }>) {
  return {
    ...toSummary(bike),
    categoryId: bike.categoryId,
    modelId: bike.modelId,
    gallery: bike.gallery,
    description: bike.description,
    securityDeposit: bike.securityDeposit.toNumber(),
    engineCc: bike.engineCc,
    mileageKmpl: bike.mileageKmpl,
    fuelTankLitres: bike.fuelTankLitres,
    hasAbs: bike.hasAbs,
    helmetIncluded: bike.helmetIncluded,
    deliveryAvailable: bike.deliveryAvailable,
    listingStatus: bike.listingStatus,
    hiddenReason: bike.hiddenReason,
    registrationNumber: bike.registrationNumber,
    modelYear: bike.modelYear,
    fuelType: bike.fuelType,
    transmission: bike.transmission,
    color: bike.color,
    kmLimitPerDay: bike.kmLimitPerDay,
    extraKmRate: decimalOrNull(bike.extraKmRate),
    lateChargePerHour: decimalOrNull(bike.lateChargePerHour),
    minRentalDays: bike.minRentalDays,
    maxRentalDays: bike.maxRentalDays,
    pricePerWeek: decimalOrNull(bike.pricePerWeek),
    pricePerMonth: decimalOrNull(bike.pricePerMonth),
    helmetCount: bike.helmetCount,
    deliveryCharge: decimalOrNull(bike.deliveryCharge),
  };
}

export async function findOwnBike(bikeId: string, ownerId: string) {
  const bike = await prisma.bike.findFirst({ where: { id: bikeId, ownerId }, include: { category: true, ...MODEL_PHOTO } });
  return bike ? toOwnerBikeDetail(bike) : null;
}

export async function createOwnBike(ownerId: string, slug: string, data: PartnerBikeFields) {
  const bike = await prisma.bike.create({ data: { ...data, slug, ownerId }, include: { category: true, ...MODEL_PHOTO } });
  return toOwnerBikeDetail(bike);
}

/** Ownership is part of the WHERE clause itself (claim-before-act, ADR-052) — a bike that isn't
 * the caller's is indistinguishable from one that doesn't exist. Returns null in both cases. */
export async function updateOwnBike(bikeId: string, ownerId: string, data: Partial<PartnerBikeFields>) {
  const { count } = await prisma.bike.updateMany({ where: { id: bikeId, ownerId }, data });
  if (count === 0) return null;
  return findOwnBike(bikeId, ownerId);
}

/** ADR-116 — the owner's DRAFT/LIVE/PAUSED switch, as one conditional update (ADR-052): it only
 * applies while the bike is still in one of `from`, so it can never undo an admin's HIDDEN that
 * landed in between. Returns false when nothing matched. */
export async function setOwnBikeListingStatus(
  bikeId: string,
  ownerId: string,
  from: Array<"DRAFT" | "LIVE" | "PAUSED">,
  to: "DRAFT" | "LIVE" | "PAUSED",
): Promise<boolean> {
  const { count } = await prisma.bike.updateMany({
    where: { id: bikeId, ownerId, listingStatus: { in: from } },
    data: { listingStatus: to },
  });
  return count > 0;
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
export type AdminBikeVisibility =
  | "VISIBLE"
  | "HIDDEN_SUSPENDED"
  | "HIDDEN_NO_MEMBERSHIP"
  | "HIDDEN_BY_ADMIN"
  | "PAUSED"
  | "DRAFT"
  | "HIDDEN_DOCUMENT_EXPIRED";

export function adminBikeVisibility(
  owner: { role: string; partnerSuspended: boolean; hasActiveMembership: boolean } | null,
  bike: { listingStatus: string; hasExpiredDocument: boolean } = { listingStatus: "LIVE", hasExpiredDocument: false },
): AdminBikeVisibility {
  if (bike.listingStatus === "HIDDEN") return "HIDDEN_BY_ADMIN";
  if (bike.listingStatus === "PAUSED") return "PAUSED";
  if (bike.listingStatus === "DRAFT") return "DRAFT";
  if (bike.hasExpiredDocument) return "HIDDEN_DOCUMENT_EXPIRED";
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
      ...MODEL_PHOTO,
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
      documents: { where: { type: { in: [...EXPIRING_DOCUMENT_TYPES] }, expiresAt: { lt: now } }, select: { type: true } },
    },
  });

  return bikes.map((b) => ({
    id: b.id,
    slug: b.slug,
    name: b.name,
    brand: b.brand,
    city: b.city,
    imageUrl: listingImageUrl(b),
    pricePerDay: b.pricePerDay.toNumber(),
    category: { name: b.category.name, slug: b.category.slug },
    bookingCount: b._count.bookings,
    createdAt: b.createdAt.toISOString(),
    listingStatus: b.listingStatus,
    hiddenReason: b.hiddenReason,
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
      { listingStatus: b.listingStatus, hasExpiredDocument: b.documents.length > 0 },
    ),
  }));
}

/** ADR-116 — admin takes a bike off the app (a complaint, a wrong listing). Only an admin can set
 * or clear HIDDEN; the owner's own status switch can't touch it. */
export async function hideBikeByAdmin(
  bikeId: string,
  adminUserId: string,
  reason: string,
): Promise<{ ownerId: string | null; name: string } | null> {
  const { count } = await prisma.bike.updateMany({
    where: { id: bikeId },
    data: { listingStatus: "HIDDEN", hiddenAt: new Date(), hiddenReason: reason, hiddenByUserId: adminUserId },
  });
  if (count === 0) return null;
  // ADR-117: the caller tells the owner, so it needs who that is.
  return prisma.bike.findUnique({ where: { id: bikeId }, select: { ownerId: true, name: true } });
}

/** ADR-116 — undoes `hideBikeByAdmin`: the bike goes back to LIVE. A bike that isn't HIDDEN is
 * left alone (returns false), so this can't publish an owner's draft or paused bike. */
export async function unhideBikeByAdmin(bikeId: string): Promise<boolean> {
  const { count } = await prisma.bike.updateMany({
    where: { id: bikeId, listingStatus: "HIDDEN" },
    data: { listingStatus: "LIVE", hiddenAt: null, hiddenReason: null, hiddenByUserId: null },
  });
  return count > 0;
}
