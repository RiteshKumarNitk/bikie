import { z } from "zod";

// --- Bikes ---

export const createBikeSchema = z.object({
  name: z.string().min(1).max(150),
  slug: z.string().min(1).max(150),
  brand: z.string().min(1).max(100),
  categoryId: z.string().min(1),
  city: z.string().min(1).max(100),
  pricePerDay: z.coerce.number().min(0),
  imageUrl: z.string().url(),
  // Uploaded via the existing POST /api/upload (Cloudinary) — this just carries the resulting
  // URLs, same shape as Trip.gallery.
  gallery: z.array(z.string().url()).max(8).optional(),
  ownerId: z.string().min(1).optional(),
  description: z.string().max(3000).optional(),
});

export type CreateBikeInput = z.infer<typeof createBikeSchema>;

export const updateBikeSchema = z.object({
  name: z.string().min(1).max(150).optional(),
  slug: z.string().min(1).max(150).optional(),
  brand: z.string().min(1).max(100).optional(),
  categoryId: z.string().min(1).optional(),
  city: z.string().min(1).max(100).optional(),
  pricePerDay: z.coerce.number().min(0).optional(),
  imageUrl: z.string().url().optional(),
  gallery: z.array(z.string().url()).max(8).optional(),
  description: z.string().max(3000).optional(),
});

export type UpdateBikeInput = z.infer<typeof updateBikeSchema>;

// --- Bookings ---

export const updateBookingStatusSchema = z.object({
  status: z.enum(["PENDING", "CONFIRMED", "ACTIVE", "COMPLETED", "CANCELLED"]),
});

export type UpdateBookingStatusInput = z.infer<typeof updateBookingStatusSchema>;

// --- Users ---

export const updateUserRoleSchema = z.object({
  role: z.enum(["RENTER", "PARTNER", "ADMIN"]),
});

export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;

// Admin panel: role and/or accountType in one PATCH. `role` is the account-tier field
// (RENTER/PARTNER/ADMIN — ADR-046b, PARTNER no longer grants capability); `accountType`
// is the Rider-vs-Service-Provider selector (ADR-053). At least one must be provided.
export const updateUserAdminSchema = z
  .object({
    role: z.enum(["RENTER", "PARTNER", "ADMIN"]).optional(),
    accountType: z.enum(["RIDER", "SERVICE_PROVIDER"]).optional(),
  })
  .refine((d) => d.role !== undefined || d.accountType !== undefined, {
    message: "Provide role and/or accountType",
  });

export type UpdateUserAdminInput = z.infer<typeof updateUserAdminSchema>;

// --- Testimonials ---

export const createTestimonialSchema = z.object({
  authorName: z.string().min(1).max(150),
  authorLocation: z.string().max(150).optional(),
  authorAvatarUrl: z.string().url().optional(),
  rating: z.coerce.number().int().min(1).max(5),
  quote: z.string().min(1).max(2000),
});

export type CreateTestimonialInput = z.infer<typeof createTestimonialSchema>;

export const updateTestimonialSchema = z.object({
  authorName: z.string().min(1).max(150).optional(),
  authorLocation: z.string().max(150).optional(),
  authorAvatarUrl: z.string().url().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  quote: z.string().min(1).max(2000).optional(),
  isFeatured: z.boolean().optional(),
});

export type UpdateTestimonialInput = z.infer<typeof updateTestimonialSchema>;

// --- Bike categories (admin) ---

export const BIKE_CATEGORY_TYPES = [
  "ADVENTURE",
  "CRUISER",
  "ROYAL_ENFIELD",
  "SPORTS",
  "SCOOTER",
  "ELECTRIC",
  "TOURING",
  "LUXURY",
  "OFF_ROAD",
  // ADR-120 — everyday motorcycles (Splendor, Shine, Pulsar 150…).
  "COMMUTER",
] as const;

const categorySlug = z
  .string()
  .min(2)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens only");

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: categorySlug,
  type: z.enum(BIKE_CATEGORY_TYPES),
  iconUrl: z.string().url().max(500).nullable().optional(),
  imageUrl: z.union([z.string().url().max(500), z.literal("")]).optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema
  .partial()
  .refine((d) => Object.keys(d).length > 0, { message: "Nothing to update" });

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

// --- CSV export ---

export const adminExportQuerySchema = z.object({
  type: z.enum(["users", "bookings", "partners"]).default("users"),
});

export type AdminExportQuery = z.infer<typeof adminExportQuerySchema>;

// --- Transactions + revenue reports (ADR-076) ---

// URL params arrive as empty strings from unfilled fields (`?from=&status=`) — treat as absent.
const blankToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

export const adminTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.preprocess(blankToUndefined, z.enum(["newest", "oldest"]).default("newest")),
  accountType: z.preprocess(blankToUndefined, z.enum(["RIDER", "SERVICE_PROVIDER"]).optional()),
  status: z.preprocess(blankToUndefined, z.enum(["PAID", "REFUNDED"]).optional()),
  planId: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  from: z.preprocess(blankToUndefined, z.coerce.date().optional()),
  to: z.preprocess(blankToUndefined, z.coerce.date().optional()),
  search: z.preprocess(blankToUndefined, z.string().trim().min(1).max(120).optional()),
});

export type AdminTransactionsQuery = z.infer<typeof adminTransactionsQuerySchema>;

export const REVENUE_RANGE_KEYS = [
  "today",
  "yesterday",
  "last7",
  "last30",
  "thisMonth",
  "lastMonth",
  "thisYear",
  "custom",
] as const;

export const adminRevenueReportQuerySchema = z.object({
  range: z.preprocess(blankToUndefined, z.enum(REVENUE_RANGE_KEYS).default("last30")),
  from: z.preprocess(blankToUndefined, z.coerce.date().optional()),
  to: z.preprocess(blankToUndefined, z.coerce.date().optional()),
});

export type AdminRevenueReportQuery = z.infer<typeof adminRevenueReportQuerySchema>;

// --- Admin → Notifications broadcast ---

export const sendAdminNotificationSchema = z
  .object({
    audience: z.enum(["ALL", "RIDER", "SERVICE_PROVIDER", "USER"]),
    userId: z.string().min(1).optional(),
    title: z.string().min(1).max(120),
    body: z.string().min(1).max(500),
  })
  .superRefine((data, ctx) => {
    if (data.audience === "USER" && !data.userId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["userId"],
        message: "userId is required when audience is USER",
      });
    }
  });

export type SendAdminNotificationInput = z.infer<typeof sendAdminNotificationSchema>;
