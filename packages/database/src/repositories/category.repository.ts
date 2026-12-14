import { prisma } from "../client";

export async function findAllCategories() {
  const categories = await prisma.category.findMany({
    orderBy: { sortOrder: "asc" },
  });

  return categories.map((category) => ({
    id: category.id,
    slug: category.slug,
    name: category.name,
    type: category.type,
    iconUrl: category.iconUrl,
    imageUrl: category.imageUrl,
  }));
}

// --- Admin category management ---
// `Category.type` is a unique `BikeCategory` enum value, so there is at most one row per type.
// Admin can rename, re-image and reorder a category; deleting is refused while any bike uses it
// (a `Bike.categoryId` FK would otherwise fail, and silently re-homing bikes is not our call).

export type AdminCategoryInput = {
  name: string;
  slug: string;
  type: string;
  iconUrl?: string | null;
  imageUrl?: string;
  sortOrder?: number;
};

export async function findAllCategoriesAdmin() {
  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { bikes: true } } },
  });
  return categories.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    type: c.type,
    iconUrl: c.iconUrl,
    imageUrl: c.imageUrl,
    sortOrder: c.sortOrder,
    bikeCount: c._count.bikes,
    createdAt: c.createdAt.toISOString(),
  }));
}

export async function createCategory(data: AdminCategoryInput) {
  return prisma.category.create({
    data: {
      name: data.name,
      slug: data.slug,
      type: data.type as never,
      iconUrl: data.iconUrl ?? null,
      imageUrl: data.imageUrl ?? "",
      sortOrder: data.sortOrder ?? 0,
    },
  });
}

export async function updateCategory(id: string, data: Partial<AdminCategoryInput>) {
  const { type, ...rest } = data;
  return prisma.category.update({
    where: { id },
    data: { ...rest, ...(type ? { type: type as never } : {}) },
  });
}

/** Returns `"IN_USE"` (and deletes nothing) while any bike still points at this category. */
export async function deleteCategory(id: string): Promise<"DELETED" | "IN_USE" | "NOT_FOUND"> {
  const category = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { bikes: true } } },
  });
  if (!category) return "NOT_FOUND";
  if (category._count.bikes > 0) return "IN_USE";
  await prisma.category.delete({ where: { id } });
  return "DELETED";
}
