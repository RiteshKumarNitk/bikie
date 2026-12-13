import { z } from "zod";

export const createBookingSchema = z.object({
  bikeId: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  pickupCity: z.string().min(1),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

// --- Partner fleet (Service Provider's own bikes) ---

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
};

/** `POST /api/partner/bikes`. No `slug`/`ownerId`: the server generates the slug and the owner is
 * always the caller (unknown keys such as a legacy `slug` from the web Fleet page are stripped). */
export const createPartnerBikeSchema = z.object(partnerBikeFields);
export type CreatePartnerBikeInput = z.infer<typeof createPartnerBikeSchema>;

/** `PATCH /api/partner/bikes/:id` — any subset of the create fields, at least one. */
export const updatePartnerBikeSchema = z
  .object(partnerBikeFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });
export type UpdatePartnerBikeInput = z.infer<typeof updatePartnerBikeSchema>;

/** `PATCH /api/partner/bookings/:id` — the bike owner moving a booking along its lifecycle.
 * Which moves are legal from the current status is decided server-side (booking-transitions.ts). */
export const partnerBookingStatusSchema = z.object({
  status: z.enum(["CONFIRMED", "ACTIVE", "COMPLETED", "CANCELLED"]),
});
export type PartnerBookingStatusInput = z.infer<typeof partnerBookingStatusSchema>;
