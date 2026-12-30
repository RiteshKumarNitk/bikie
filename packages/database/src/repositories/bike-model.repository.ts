import { prisma } from "../client";

/**
 * ADR-120 — the shared list of two-wheeler makes and models. Every Service Provider picks a bike
 * from it; admins add and correct entries, and can give a model one common photo (`imageUrl`)
 * that every listing of it shows. Providers never upload photos.
 */

type BikeCategoryValue =
  | "ADVENTURE"
  | "CRUISER"
  | "ROYAL_ENFIELD"
  | "SPORTS"
  | "SCOOTER"
  | "ELECTRIC"
  | "TOURING"
  | "LUXURY"
  | "OFF_ROAD"
  | "COMMUTER";

export type BikeModelRecord = {
  id: string;
  brand: string;
  name: string;
  category: BikeCategoryValue;
  engineCc: number | null;
  fuelType: string | null;
  transmission: string | null;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
};

export type BikeModelWrite = {
  brand: string;
  name: string;
  category: BikeCategoryValue;
  engineCc?: number | null;
  fuelType?: string | null;
  transmission?: string | null;
  imageUrl?: string | null;
  isActive?: boolean;
  sortOrder?: number;
};

const select = {
  id: true,
  brand: true,
  name: true,
  category: true,
  engineCc: true,
  fuelType: true,
  transmission: true,
  imageUrl: true,
  isActive: true,
  sortOrder: true,
} as const;

/** Ordered as seeded (popular makes first); models an admin added later go to the end. */
export async function listBikeModels(includeInactive = false): Promise<BikeModelRecord[]> {
  return prisma.bikeModel.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { brand: "asc" }, { name: "asc" }],
    select,
  });
}

export async function findBikeModel(id: string): Promise<BikeModelRecord | null> {
  return prisma.bikeModel.findUnique({ where: { id }, select });
}

/** null when the same make + model already exists. */
export async function createBikeModel(data: BikeModelWrite): Promise<BikeModelRecord | null> {
  const last = await prisma.bikeModel.aggregate({ _max: { sortOrder: true } });
  try {
    return await prisma.bikeModel.create({
      data: { ...data, sortOrder: data.sortOrder ?? (last._max.sortOrder ?? 0) + 1 },
      select,
    });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") return null;
    throw err;
  }
}

/** "NOT_FOUND", "DUPLICATE" (another entry has that make + model), or the updated entry. */
export async function updateBikeModel(
  id: string,
  data: Partial<BikeModelWrite>,
): Promise<BikeModelRecord | "NOT_FOUND" | "DUPLICATE"> {
  try {
    return await prisma.bikeModel.update({ where: { id }, data, select });
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "P2025") return "NOT_FOUND";
    if (code === "P2002") return "DUPLICATE";
    throw err;
  }
}

/** The category row for a catalog category, which a listed bike points at. */
export async function findCategoryIdByType(type: BikeCategoryValue): Promise<string | null> {
  const row = await prisma.category.findUnique({ where: { type }, select: { id: true } });
  return row?.id ?? null;
}
