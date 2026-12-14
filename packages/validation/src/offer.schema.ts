import { z } from "zod";

// ADR-103 — Membership offers & campaigns (M1). Client never sends a price or an end date for
// offers it claims; only ids/codes. Admin input is bounded here and re-validated in OfferService.

const optionalDate = z
  .union([z.coerce.date(), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v === "" ? null : v));

const durationUnit = z.enum(["DAYS", "MONTHS"]);

const offerFields = {
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).nullable().optional(),
  code: z.string().trim().max(32).nullable().optional(),
  audience: z.enum(["RIDER", "SERVICE_PROVIDER", "BOTH"]),
  userEligibility: z.enum(["ANY", "NEW_USERS", "EXISTING_USERS"]).optional(),
  durationValue: z.coerce.number().int().min(1).max(1098),
  durationUnit,
  maxRedemptions: z.coerce.number().int().min(1).max(1_000_000).nullable().optional(),
  startsAt: optionalDate,
  endsAt: optionalDate,
  isActive: z.boolean().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  bannerUrl: z.string().url().max(500).nullable().optional(),
  terms: z.string().trim().max(4000).nullable().optional(),
};

export const createOfferSchema = z.object({
  kind: z.enum(["TRIAL", "LAUNCH_OFFER", "PROMO_CODE", "CAMPAIGN"]),
  ...offerFields,
});
export type CreateOfferInput = z.infer<typeof createOfferSchema>;

export const updateOfferSchema = z
  .object(offerFields)
  .partial()
  .refine((d) => Object.keys(d).length > 0, { message: "Nothing to update" });
export type UpdateOfferInput = z.infer<typeof updateOfferSchema>;

export const claimOfferSchema = z.object({ offerId: z.string().min(1).max(64) });
export const redeemCodeSchema = z.object({ code: z.string().trim().min(3).max(40) });

export const campaignTrackSchema = z.object({ event: z.enum(["scan", "store"]) });

/** Duration XOR custom end date. A reason is mandatory for every manual grant. */
export const grantMembershipSchema = z
  .object({
    userId: z.string().min(1).max(64),
    reason: z.string().trim().min(3).max(300),
    durationValue: z.coerce.number().int().min(1).max(1098).optional(),
    durationUnit: durationUnit.optional(),
    endDate: z.coerce.date().optional(),
  })
  .refine((d) => (d.endDate ? !d.durationValue : !!d.durationValue && !!d.durationUnit), {
    message: "Give either a duration or an end date",
  });
export type GrantMembershipInput = z.infer<typeof grantMembershipSchema>;

export const freeMembershipActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("EXTEND"),
    accountType: z.enum(["RIDER", "SERVICE_PROVIDER"]),
    reason: z.string().trim().min(3).max(300),
    durationValue: z.coerce.number().int().min(1).max(1098).optional(),
    durationUnit: durationUnit.optional(),
    endDate: z.coerce.date().optional(),
  }),
  z.object({
    action: z.literal("REVOKE"),
    accountType: z.enum(["RIDER", "SERVICE_PROVIDER"]),
    reason: z.string().trim().min(3).max(300),
  }),
]);
export type FreeMembershipActionInput = z.infer<typeof freeMembershipActionSchema>;
