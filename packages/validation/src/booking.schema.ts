import { z } from "zod";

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
  name: z.string().trim().min(1).max(150),
  brand: z.string().trim().min(1).max(100),
  categoryId: z.string().min(1),
  city: z.string().trim().min(1).max(100),
  pricePerDay: z.coerce.number().positive().max(100000),
  imageUrl: z.string().url(),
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
export const createPartnerBikeSchema = z.object({
  ...partnerBikeFields,
  // ADR-116: DRAFT saves without the publish check; LIVE needs every required field; leaving it
  // out (older apps) lists the bike LIVE exactly as before.
  listingStatus: z.enum(["DRAFT", "LIVE"]).optional(),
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
