import { z } from "zod";
import { BIKE_CATEGORY_TYPES } from "./admin.schema";

export const createBookingSchema = z.object({
  bikeId: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  pickupCity: z.string().min(1),
  /** ADR-117 — the rider ticked "I have a valid driving licence". New clients always send it;
   * older app versions don't, and still book. `false` is refused. */
  licenceConfirmed: z.boolean().optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

/** ADR-117 — `POST /api/bookings/quote`: price and availability for a date-time range. */
export const bookingQuoteSchema = z.object({
  bikeId: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
});
export type BookingQuoteInput = z.infer<typeof bookingQuoteSchema>;

// --- Partner fleet (Service Provider's own bikes) ---

export const BIKE_FUEL_TYPES = ["PETROL", "ELECTRIC", "DIESEL", "CNG"] as const;
export const BIKE_TRANSMISSIONS = ["GEARED", "GEARLESS"] as const;
export const BIKE_DOCUMENT_TYPES = ["RC", "INSURANCE", "PUC", "PERMIT"] as const;

const partnerBikeFields = {
  // ADR-120: with `modelId` the server fills name, brand and category from the shared model list;
  // without it ("Other") all three must be sent. Older apps always send all three.
  modelId: z.string().min(1).nullable().optional(),
  name: z.string().trim().min(1).max(150).optional(),
  brand: z.string().trim().min(1).max(100).optional(),
  categoryId: z.string().min(1).optional(),
  city: z.string().trim().min(1).max(100),
  pricePerDay: z.coerce.number().positive().max(100000),
  // ADR-120: new listings have no photos; older apps still send an uploaded image.
  imageUrl: z.string().url().optional(),
  // Uploaded via POST /api/upload first; this carries the resulting URLs (same as Trip.gallery).
  gallery: z.array(z.string().url()).max(8).optional(),
  description: z.string().max(3000).nullable().optional(),
  securityDeposit: z.coerce.number().min(0).max(100000).optional(),
  engineCc: z.coerce.number().int().min(50).max(3000).nullable().optional(),
  mileageKmpl: z.coerce.number().int().min(1).max(200).nullable().optional(),
  fuelTankLitres: z.coerce.number().int().min(1).max(50).nullable().optional(),
  hasAbs: z.boolean().optional(),
  instantBooking: z.boolean().optional(),
  helmetIncluded: z.boolean().optional(),
  deliveryAvailable: z.boolean().optional(),
  // ADR-116 (rental Phase 1). All optional so older apps and the web Fleet page keep working;
  // `null` clears a value on PATCH.
  registrationNumber: z
    .string()
    .trim()
    .toUpperCase()
    .min(4)
    .max(15)
    .regex(/^[A-Z0-9 -]+$/, "Use letters, numbers, spaces or hyphens")
    .nullable()
    .optional(),
  modelYear: z.coerce.number().int().min(1990).max(new Date().getFullYear() + 1).nullable().optional(),
  fuelType: z.enum(BIKE_FUEL_TYPES).nullable().optional(),
  transmission: z.enum(BIKE_TRANSMISSIONS).nullable().optional(),
  color: z.string().trim().max(40).nullable().optional(),
  kmLimitPerDay: z.coerce.number().int().min(10).max(2000).nullable().optional(),
  extraKmRate: z.coerce.number().min(0).max(1000).nullable().optional(),
  lateChargePerHour: z.coerce.number().min(0).max(5000).nullable().optional(),
  minRentalDays: z.coerce.number().int().min(1).max(90).optional(),
  maxRentalDays: z.coerce.number().int().min(1).max(365).nullable().optional(),
  pricePerWeek: z.coerce.number().positive().max(500000).nullable().optional(),
  pricePerMonth: z.coerce.number().positive().max(2000000).nullable().optional(),
  helmetCount: z.coerce.number().int().min(0).max(4).nullable().optional(),
  deliveryCharge: z.coerce.number().min(0).max(10000).nullable().optional(),
};


/** `POST /api/partner/bikes`. No `slug`/`ownerId`: the server generates the slug and the owner is
 * always the caller (unknown keys such as a legacy `slug` from the web Fleet page are stripped). */
export const createPartnerBikeSchema = z
  .object({
    ...partnerBikeFields,
    // ADR-116: DRAFT saves without the publish check; LIVE needs every required field; leaving it
    // out (older apps) lists the bike LIVE exactly as before.
    listingStatus: z.enum(["DRAFT", "LIVE"]).optional(),
  })
  .refine((v) => Boolean(v.modelId) || (Boolean(v.name) && Boolean(v.brand) && Boolean(v.categoryId)), {
    message: "Pick a model from the list, or enter the make, model and category",
    path: ["modelId"],
  });
export type CreatePartnerBikeInput = z.infer<typeof createPartnerBikeSchema>;

/** `PATCH /api/partner/bikes/:id` — any subset of the create fields, at least one. `listingStatus`
 * lets the owner publish a draft, pause or resume; HIDDEN is admin-only and can't be sent. */
export const updatePartnerBikeSchema = z
  .object({ ...partnerBikeFields, listingStatus: z.enum(["DRAFT", "LIVE", "PAUSED"]).optional() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });
export type UpdatePartnerBikeInput = z.infer<typeof updatePartnerBikeSchema>;

/** `PATCH /api/partner/bookings/:id` — the bike owner moving a booking along its lifecycle.
 * Which moves are legal from the current status is decided server-side (booking-transitions.ts). */
export const partnerBookingStatusSchema = z.object({
  status: z.enum(["CONFIRMED", "ACTIVE", "COMPLETED", "CANCELLED"]),
  /** ADR-117 — only with CANCELLED on a CONFIRMED booking whose pickup time has passed. */
  reason: z.enum(["NO_SHOW"]).optional(),
  /** ADR-117 — optional note the rider sees with a decline or cancel. */
  note: z.string().trim().max(200).optional(),
});
export type PartnerBookingStatusInput = z.infer<typeof partnerBookingStatusSchema>;

/** `POST /api/partner/bikes/:id/blocks` — whole days in India time, both inclusive (YYYY-MM-DD).
 * The service checks the calendar rules (past days, length, overlap with a booking). */
export const bikeBlockSchema = z.object({
  startDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().max(200).nullable().optional(),
});
export type BikeBlockInput = z.infer<typeof bikeBlockSchema>;

/** Form fields of `POST /api/partner/bikes/:id/documents` (the file itself is checked separately). */
export const bikeDocumentFieldsSchema = z.object({
  type: z.enum(BIKE_DOCUMENT_TYPES),
  // YYYY-MM-DD, the last day the paper is valid (India time).
  expiresOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

/** `PATCH /api/admin/bikes/:id/visibility` — hide needs a reason the owner will see. */
export const adminBikeVisibilitySchema = z.discriminatedUnion("hidden", [
  z.object({ hidden: z.literal(true), reason: z.string().trim().min(3).max(300) }),
  z.object({ hidden: z.literal(false) }),
]);
export type AdminBikeVisibilityInput = z.infer<typeof adminBikeVisibilitySchema>;

// --- ADR-119 (rental Phase 3): handover and return ---

export const FUEL_LEVELS = ["EMPTY", "QUARTER", "HALF", "THREE_QUARTERS", "FULL"] as const;

const odometerKm = z.coerce.number().int().min(0).max(999_999);
const money = z.coerce.number().min(0).max(100_000);
const inspectionNote = z.string().trim().max(300).optional();

/** Body of `POST /api/partner/bookings/:id/handover` (JSON; no photos). */
export const handoverFieldsSchema = z.object({
  otp: z.string().trim().regex(/^\d{4}$/, "Enter the rider's 4-digit pickup code"),
  licenceNumber: z
    .string()
    .trim()
    .toUpperCase()
    .min(5)
    .max(20)
    .regex(/^[A-Z0-9 -]+$/, "Use letters, numbers, spaces or hyphens"),
  odometerKm,
  fuelLevel: z.enum(FUEL_LEVELS),
  /** Leave out to record the deposit agreed at booking. */
  depositCollected: money.optional(),
  note: inspectionNote,
});
export type HandoverFieldsInput = z.infer<typeof handoverFieldsSchema>;

/** Body of `POST /api/partner/bookings/:id/return` (JSON; no photos). No automatic charges: the
 * shop enters any extra cost itself, and `extraChargeNote` is required when it is above zero
 * (checked by the service). */
export const returnFieldsSchema = z.object({
  odometerKm,
  fuelLevel: z.enum(FUEL_LEVELS),
  note: inspectionNote,
  extraCharge: money.optional(),
  extraChargeNote: inspectionNote,
  depositReturned: money.optional(),
});
export type ReturnFieldsInput = z.infer<typeof returnFieldsSchema>;

/** `GET /api/partner/earnings?month=YYYY-MM` (India time; defaults to this month). */
export const partnerEarningsQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM")
    .optional(),
});

// --- ADR-120: the shared bike model list (admin) ---

const bikeModelFields = {
  brand: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(80),
  category: z.enum(BIKE_CATEGORY_TYPES),
  engineCc: z.coerce.number().int().min(50).max(3000).nullable().optional(),
  fuelType: z.enum(BIKE_FUEL_TYPES).nullable().optional(),
  transmission: z.enum(BIKE_TRANSMISSIONS).nullable().optional(),
  /** The model's one common photo (from `POST /api/upload`); "" or null removes it. https only. */
  imageUrl: z
    .union([
      z
        .string()
        .trim()
        .url()
        .max(500)
        .refine((u) => u.startsWith("https://"), { message: "Use an https image link" }),
      z.literal(""),
    ])
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
};

/** `POST /api/admin/bike-models` */
export const createBikeModelSchema = z.object(bikeModelFields);
export type CreateBikeModelInput = z.infer<typeof createBikeModelSchema>;

/** `PATCH /api/admin/bike-models/:id` — any subset, at least one. */
export const updateBikeModelSchema = z
  .object(bikeModelFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });
export type UpdateBikeModelInput = z.infer<typeof updateBikeModelSchema>;
