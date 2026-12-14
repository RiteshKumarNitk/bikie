import { offerRepository } from "@bikie/database";
import {
  CODE_PATTERN,
  INELIGIBLE_MESSAGE,
  addDuration,
  checkEligibility,
  describeDuration,
  isValidDuration,
  normalizeCode,
  pickAutoOffer,
  type MembershipAccountType,
  type OfferAudience,
  type OfferDurationUnit,
  type OfferKind,
  type OfferUserEligibility,
} from "./offer.domain";
import { NotificationService } from "./notification.service";

/**
 * ADR-103 — Membership offers & campaigns (M1). Free-membership offers only: every successful
 * claim or grant creates a membership row with `source` != PAID against a hidden zero-price plan.
 * Nothing here calls Razorpay, creates an invoice, or reads/writes a PAID membership.
 * Route handlers own authentication, Super-Admin checks, rate limits and audit-log entries.
 */

export type OfferDTO = offerRepository.OfferDTO;

export type OfferWriteInput = {
  kind: OfferKind;
  name: string;
  description?: string | null;
  code?: string | null;
  audience: OfferAudience;
  userEligibility?: OfferUserEligibility;
  durationValue: number;
  durationUnit: OfferDurationUnit;
  maxRedemptions?: number | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  isActive?: boolean;
  location?: string | null;
  bannerUrl?: string | null;
  terms?: string | null;
};

export type OfferWriteError =
  | "INVALID_DURATION"
  | "CODE_REQUIRED"
  | "CODE_NOT_ALLOWED"
  | "INVALID_CODE"
  | "CODE_TAKEN"
  | "INVALID_DATES"
  | "LIMIT_BELOW_CLAIMED"
  | "NOT_FOUND";

export type ClaimResult =
  | { ok: true; membershipId: string; endDate: string; offerName: string; durationLabel: string }
  | { ok: false; reason: string; message: string };

const CODE_KINDS: OfferKind[] = ["PROMO_CODE", "CAMPAIGN"];

function validateOfferShape(input: Partial<OfferWriteInput> & { kind: OfferKind }): OfferWriteError | null {
  if (input.durationValue !== undefined && input.durationUnit !== undefined) {
    if (!isValidDuration(input.durationValue, input.durationUnit)) return "INVALID_DURATION";
  }
  if (input.code !== undefined) {
    if (CODE_KINDS.includes(input.kind)) {
      if (!input.code) return "CODE_REQUIRED";
      if (!CODE_PATTERN.test(input.code)) return "INVALID_CODE";
    } else if (input.code) {
      return "CODE_NOT_ALLOWED";
    }
  }
  if (input.startsAt && input.endsAt && input.endsAt.getTime() <= input.startsAt.getTime()) return "INVALID_DATES";
  return null;
}

function refusal(reason: keyof typeof INELIGIBLE_MESSAGE): ClaimResult {
  return { ok: false, reason, message: INELIGIBLE_MESSAGE[reason] };
}

async function claim(userId: string, offer: OfferDTO, now: Date): Promise<ClaimResult> {
  const user = await offerRepository.getUserOfferState(userId, now);
  if (!user) return refusal("CODE_NOT_FOUND");
  const eligibility = checkEligibility(offer, user, now);
  if (!eligibility.ok) return refusal(eligibility.reason);

  const endDate = addDuration(now, offer.durationValue, offer.durationUnit);
  const result = await offerRepository.claimOffer({
    offerId: offer.id,
    offerKind: offer.kind,
    userId,
    accountType: user.accountType,
    startDate: now,
    endDate,
  });
  if (!result.ok) return refusal(result.reason);
  return {
    ok: true,
    membershipId: result.membershipId,
    endDate: result.endDate,
    offerName: offer.name,
    durationLabel: describeDuration(offer.durationValue, offer.durationUnit),
  };
}

function publicOffer(o: OfferDTO) {
  return {
    id: o.id,
    kind: o.kind,
    name: o.name,
    description: o.description,
    durationValue: o.durationValue,
    durationUnit: o.durationUnit,
    durationLabel: describeDuration(o.durationValue, o.durationUnit),
    endsAt: o.endsAt,
    terms: o.terms,
    spotsLeft: o.maxRedemptions === null ? null : Math.max(0, o.maxRedemptions - o.redeemedCount),
  };
}

export const OfferService = {
  // --- User-facing ---

  /** The one free trial / launch offer this user can claim right now (or null). */
  async getAvailableOffer(userId: string, now: Date = new Date()) {
    const user = await offerRepository.getUserOfferState(userId, now);
    if (!user) return null;
    const offers = await offerRepository.listOpenAutoOffers(now);
    const offer = pickAutoOffer(offers, user, now);
    return offer ? publicOffer(offer) : null;
  },

  /** Claim an in-app TRIAL / LAUNCH_OFFER by id. Code-based offers can only be claimed by code. */
  async claimAutoOffer(userId: string, offerId: string, now: Date = new Date()): Promise<ClaimResult> {
    const offer = await offerRepository.findOfferById(offerId);
    if (!offer || CODE_KINDS.includes(offer.kind)) return refusal("OFFER_UNAVAILABLE");
    return claim(userId, offer, now);
  },

  /** Redeem a promo / campaign code. */
  async redeemCode(userId: string, rawCode: string, now: Date = new Date()): Promise<ClaimResult> {
    const code = normalizeCode(rawCode);
    if (!CODE_PATTERN.test(code)) return refusal("CODE_NOT_FOUND");
    const offer = await offerRepository.findOfferByCode(code);
    if (!offer || !CODE_KINDS.includes(offer.kind)) return refusal("CODE_NOT_FOUND");
    return claim(userId, offer, now);
  },

  /** Public campaign landing page data (CAMPAIGN kind only; inactive campaigns return null). */
  async getPublicCampaign(rawCode: string) {
    const code = normalizeCode(rawCode);
    if (!CODE_PATTERN.test(code)) return null;
    const offer = await offerRepository.findOfferByCode(code);
    if (!offer || offer.kind !== "CAMPAIGN" || !offer.isActive) return null;
    return {
      ...publicOffer(offer),
      code: offer.code!,
      audience: offer.audience,
      location: offer.location,
      bannerUrl: offer.bannerUrl,
      startsAt: offer.startsAt,
    };
  },

  async trackCampaign(rawCode: string, event: "scan" | "store") {
    const code = normalizeCode(rawCode);
    if (!CODE_PATTERN.test(code)) return;
    await offerRepository.incrementCampaignCounter(code, event === "scan" ? "scanCount" : "storeClickCount");
  },

  // --- Admin: offers ---

  listOffers: () => offerRepository.listOffers(),

  async getOfferDetail(id: string) {
    const offer = await offerRepository.findOfferById(id);
    if (!offer) return null;
    const [redemptions, paidConversions] = await Promise.all([
      offerRepository.listRedemptions(id),
      offerRepository.countPaidConversions(id),
    ]);
    return { offer, redemptions, paidConversions };
  },

  async createOffer(input: OfferWriteInput, createdById: string): Promise<{ ok: true; offer: OfferDTO } | { ok: false; error: OfferWriteError }> {
    const code = input.code ? normalizeCode(input.code) : null;
    const shaped = { ...input, code: CODE_KINDS.includes(input.kind) ? code : (code ?? null) };
    const error = validateOfferShape(shaped);
    if (error) return { ok: false, error };
    if (shaped.code && (await offerRepository.findOfferByCode(shaped.code))) return { ok: false, error: "CODE_TAKEN" };
    try {
      const offer = await offerRepository.createOffer({ ...shaped, createdById });
      return { ok: true, offer };
    } catch (err) {
      if ((err as { code?: string })?.code === "P2002") return { ok: false, error: "CODE_TAKEN" };
      throw err;
    }
  },

  /**
   * Editing an offer only affects FUTURE claims: every existing membership already carries its own
   * snapshotted end date. `kind` and the claimed count can't change.
   */
  async updateOffer(
    id: string,
    patch: Partial<Omit<OfferWriteInput, "kind">>,
  ): Promise<{ ok: true; offer: OfferDTO; before: OfferDTO } | { ok: false; error: OfferWriteError }> {
    const before = await offerRepository.findOfferById(id);
    if (!before) return { ok: false, error: "NOT_FOUND" };
    const next = {
      kind: before.kind,
      durationValue: patch.durationValue ?? before.durationValue,
      durationUnit: patch.durationUnit ?? before.durationUnit,
      code: patch.code !== undefined ? (patch.code ? normalizeCode(patch.code) : null) : before.code,
      startsAt: patch.startsAt !== undefined ? patch.startsAt : before.startsAt ? new Date(before.startsAt) : null,
      endsAt: patch.endsAt !== undefined ? patch.endsAt : before.endsAt ? new Date(before.endsAt) : null,
    };
    const error = validateOfferShape(next);
    if (error) return { ok: false, error };
    if (patch.maxRedemptions !== undefined && patch.maxRedemptions !== null && patch.maxRedemptions < before.redeemedCount) {
      return { ok: false, error: "LIMIT_BELOW_CLAIMED" };
    }
    if (next.code && next.code !== before.code && (await offerRepository.findOfferByCode(next.code))) {
      return { ok: false, error: "CODE_TAKEN" };
    }
    try {
      const offer = await offerRepository.updateOffer(id, {
        ...patch,
        ...(patch.code !== undefined ? { code: next.code } : {}),
      });
      return { ok: true, offer, before };
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "P2002") return { ok: false, error: "CODE_TAKEN" };
      if (code === "P2025") return { ok: false, error: "NOT_FOUND" };
      throw err;
    }
  },

  // --- Admin: complimentary memberships (Super Admin only — enforced by the route) ---

  searchUsers: (query: string) => offerRepository.searchUsersForGrant(query),

  listFreeMemberships: (opts: { activeOnly?: boolean; expiringWithinDays?: number }) =>
    offerRepository.listFreeMemberships(opts),

  /**
   * Grant a free membership to one user, for a duration OR up to a custom end date. Refused when
   * the user already has an active membership (paid or free) — no stacking; extend instead.
   */
  async grantComplimentary(input: {
    userId: string;
    reason: string;
    grantedById: string;
    durationValue?: number;
    durationUnit?: OfferDurationUnit;
    endDate?: Date;
    now?: Date;
  }): Promise<
    | { ok: true; membershipId: string; accountType: MembershipAccountType; endDate: string }
    | { ok: false; error: "USER_NOT_FOUND" | "INVALID_DURATION" | "ALREADY_ACTIVE" }
  > {
    const now = input.now ?? new Date();
    const user = await offerRepository.findUserBasic(input.userId);
    if (!user) return { ok: false, error: "USER_NOT_FOUND" };
    const endDate = resolveEndDate(now, input);
    if (!endDate) return { ok: false, error: "INVALID_DURATION" };
    const result = await offerRepository.grantComplimentary({
      userId: user.id,
      accountType: user.accountType,
      startDate: now,
      endDate,
      reason: input.reason,
      grantedById: input.grantedById,
    });
    if (!result.ok) return { ok: false, error: result.reason };
    NotificationService.notify(
      user.id,
      "SYSTEM",
      "Free membership activated",
      `The BIKIE team has given you a free membership until ${formatIstDate(endDate)}.`,
    ).catch(console.error);
    return { ok: true, membershipId: result.membershipId, accountType: user.accountType, endDate: endDate.toISOString() };
  },

  async extendFreeMembership(input: {
    membershipId: string;
    accountType: MembershipAccountType;
    durationValue?: number;
    durationUnit?: OfferDurationUnit;
    endDate?: Date;
  }) {
    // Extensions add to the CURRENT end date, not to today.
    const ref = { id: input.membershipId, accountType: input.accountType };
    if (input.endDate) {
      if (input.endDate.getTime() > addDuration(new Date(), 36, "MONTHS").getTime()) {
        return { ok: false as const, reason: "INVALID_DURATION" as const };
      }
      return { ...(await offerRepository.extendFreeMembership(ref, input.endDate)), newEndDate: input.endDate.toISOString() };
    }
    if (!input.durationValue || !input.durationUnit || !isValidDuration(input.durationValue, input.durationUnit)) {
      return { ok: false as const, reason: "INVALID_DURATION" as const };
    }
    const current = (await offerRepository.listFreeMemberships({ activeOnly: true })).find(
      (m) => m.id === input.membershipId && m.accountType === input.accountType,
    );
    if (!current) return { ok: false as const, reason: "NOT_ACTIVE" as const };
    const newEnd = addDuration(new Date(current.endDate), input.durationValue, input.durationUnit);
    return { ...(await offerRepository.extendFreeMembership(ref, newEnd)), newEndDate: newEnd.toISOString() };
  },

  revokeFreeMembership: (
    input: { membershipId: string; accountType: MembershipAccountType },
    by: { revokedById: string; reason: string },
  ) => offerRepository.revokeFreeMembership({ id: input.membershipId, accountType: input.accountType }, by),

  // --- Expiry reminders (cron) ---

  /** Sends one reminder per free membership ending within `withinDays` (default 3). */
  async sendExpiryReminders(now: Date = new Date(), withinDays = 3): Promise<{ sent: number }> {
    const due = await offerRepository.findDueExpiryReminders(now, withinDays);
    let sent = 0;
    for (const row of due) {
      if (!(await offerRepository.claimExpiryReminder({ id: row.id, accountType: row.accountType }))) continue;
      await NotificationService.notify(
        row.userId,
        "SYSTEM",
        "Your free membership ends soon",
        `Your free BIKIE membership ends on ${formatIstDate(row.endDate)}. Renew from the Membership screen to keep your benefits.`,
      ).catch(console.error);
      sent++;
    }
    return { sent };
  },
};

function resolveEndDate(
  now: Date,
  input: { durationValue?: number; durationUnit?: OfferDurationUnit; endDate?: Date },
): Date | null {
  if (input.endDate) {
    const max = addDuration(now, 36, "MONTHS");
    if (input.endDate.getTime() <= now.getTime() || input.endDate.getTime() > max.getTime()) return null;
    return input.endDate;
  }
  if (!input.durationValue || !input.durationUnit || !isValidDuration(input.durationValue, input.durationUnit)) return null;
  return addDuration(now, input.durationValue, input.durationUnit);
}

export function formatIstDate(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export { INELIGIBLE_MESSAGE, isSuperAdminEmail, isReservedFreePlanId } from "./offer.domain";
