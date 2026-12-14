/**
 * ADR-103 — pure rules for membership offers (no I/O, fully unit-tested).
 *
 * Calendar rule (client requirement 7): durations are either DAYS (exact 24h multiples from the
 * start instant) or MONTHS (calendar months in India Standard Time, UTC+05:30, no DST). A month
 * step keeps the same IST wall-clock time and day-of-month, clamped to the last day of a shorter
 * month (31 Jan + 1 month = 28/29 Feb). The resulting instant is stored on the membership row at
 * grant time; changing an offer later never moves an existing row's end date.
 */

export type OfferKind = "TRIAL" | "LAUNCH_OFFER" | "PROMO_CODE" | "CAMPAIGN";
export type OfferAudience = "RIDER" | "SERVICE_PROVIDER" | "BOTH";
export type OfferUserEligibility = "ANY" | "NEW_USERS" | "EXISTING_USERS";
export type OfferDurationUnit = "DAYS" | "MONTHS";
export type MembershipAccountType = "RIDER" | "SERVICE_PROVIDER";

/** Hidden zero-price plans every free/offer membership points at (created by the ADR-103
 * migration). Admin plan screens must never edit or delete them: activating one would let anyone
 * "buy" a ₹0 plan. */
export const RESERVED_FREE_PLAN_IDS = ["free-offer-rider-plan", "free-offer-partner-plan"] as const;

export function isReservedFreePlanId(id: string): boolean {
  return (RESERVED_FREE_PLAN_IDS as readonly string[]).includes(id);
}

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 86_400_000;

/** Hard upper bounds so a typo can't grant decades of free membership. */
export const MAX_DURATION_DAYS = 3 * 366;
export const MAX_DURATION_MONTHS = 36;

export function isValidDuration(value: number, unit: OfferDurationUnit): boolean {
  if (!Number.isInteger(value) || value < 1) return false;
  return unit === "DAYS" ? value <= MAX_DURATION_DAYS : value <= MAX_DURATION_MONTHS;
}

export function addDuration(start: Date, value: number, unit: OfferDurationUnit): Date {
  if (unit === "DAYS") return new Date(start.getTime() + value * DAY_MS);

  // Shift into IST "wall clock" (as a UTC-based Date), do calendar math there, shift back.
  const ist = new Date(start.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth() + value;
  const targetYear = y + Math.floor(m / 12);
  const targetMonth = ((m % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(ist.getUTCDate(), lastDay);
  const shifted = Date.UTC(
    targetYear,
    targetMonth,
    day,
    ist.getUTCHours(),
    ist.getUTCMinutes(),
    ist.getUTCSeconds(),
    ist.getUTCMilliseconds(),
  );
  return new Date(shifted - IST_OFFSET_MS);
}

export function describeDuration(value: number, unit: OfferDurationUnit): string {
  if (unit === "MONTHS") {
    if (value % 12 === 0) return value === 12 ? "1 year" : `${value / 12} years`;
    return value === 1 ? "1 month" : `${value} months`;
  }
  return value === 1 ? "1 day" : `${value} days`;
}

export function audienceIncludes(audience: OfferAudience, accountType: MembershipAccountType): boolean {
  return audience === "BOTH" || audience === accountType;
}

/** Promo / campaign codes: uppercase letters, digits, hyphen; 4–32 chars. */
export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,30}[A-Z0-9]$/;

export type OfferForEligibility = {
  id: string;
  kind: OfferKind;
  audience: OfferAudience;
  userEligibility: OfferUserEligibility;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  maxRedemptions: number | null;
  redeemedCount: number;
  createdAt: string;
};

export type UserForEligibility = {
  accountType: MembershipAccountType;
  hasPhone: boolean;
  createdAt: Date;
  hasActiveMembership: boolean;
  redeemedOfferIds: string[];
  hasUsedTrial: boolean;
};

export type IneligibleReason =
  | "OFFER_INACTIVE"
  | "OFFER_NOT_STARTED"
  | "OFFER_ENDED"
  | "OFFER_FULL"
  | "WRONG_ACCOUNT_TYPE"
  | "NEW_USERS_ONLY"
  | "EXISTING_USERS_ONLY"
  | "PHONE_NOT_VERIFIED"
  | "ALREADY_ACTIVE"
  | "ALREADY_CLAIMED"
  | "TRIAL_ALREADY_USED";

/**
 * "New user" = account created on/after the offer's start (or its creation, if it has no start
 * date); "existing user" = created before that. The DB re-checks the limit, window, duplicate
 * claim and active membership atomically when claiming — this function is the fast, explainable
 * pre-check that gives the user a clear message.
 */
export function checkEligibility(
  offer: OfferForEligibility,
  user: UserForEligibility,
  now: Date = new Date(),
): { ok: true } | { ok: false; reason: IneligibleReason } {
  if (!offer.isActive) return { ok: false, reason: "OFFER_INACTIVE" };
  if (offer.startsAt && new Date(offer.startsAt).getTime() > now.getTime()) return { ok: false, reason: "OFFER_NOT_STARTED" };
  if (offer.endsAt && new Date(offer.endsAt).getTime() < now.getTime()) return { ok: false, reason: "OFFER_ENDED" };
  if (offer.maxRedemptions !== null && offer.redeemedCount >= offer.maxRedemptions) return { ok: false, reason: "OFFER_FULL" };
  if (!audienceIncludes(offer.audience, user.accountType)) return { ok: false, reason: "WRONG_ACCOUNT_TYPE" };
  if (!user.hasPhone) return { ok: false, reason: "PHONE_NOT_VERIFIED" };

  const cutoff = new Date(offer.startsAt ?? offer.createdAt).getTime();
  if (offer.userEligibility === "NEW_USERS" && user.createdAt.getTime() < cutoff) return { ok: false, reason: "NEW_USERS_ONLY" };
  if (offer.userEligibility === "EXISTING_USERS" && user.createdAt.getTime() >= cutoff) {
    return { ok: false, reason: "EXISTING_USERS_ONLY" };
  }

  if (user.redeemedOfferIds.includes(offer.id)) return { ok: false, reason: "ALREADY_CLAIMED" };
  if (offer.kind === "TRIAL" && user.hasUsedTrial) return { ok: false, reason: "TRIAL_ALREADY_USED" };
  if (user.hasActiveMembership) return { ok: false, reason: "ALREADY_ACTIVE" };
  return { ok: true };
}

/** User-facing English text for every refusal (shown as-is in the app and web). */
export const INELIGIBLE_MESSAGE: Record<IneligibleReason | "CODE_NOT_FOUND" | "OFFER_UNAVAILABLE", string> = {
  CODE_NOT_FOUND: "This code is not valid. Please check it and try again.",
  OFFER_INACTIVE: "This offer is not active right now.",
  OFFER_NOT_STARTED: "This offer has not started yet.",
  OFFER_ENDED: "This offer has ended.",
  OFFER_FULL: "This offer is fully claimed.",
  OFFER_UNAVAILABLE: "This offer is no longer available.",
  WRONG_ACCOUNT_TYPE: "This offer is not available for your account type.",
  NEW_USERS_ONLY: "This offer is for new BIKIE users only.",
  EXISTING_USERS_ONLY: "This offer is for existing BIKIE users only.",
  PHONE_NOT_VERIFIED: "Please verify your mobile number to claim this offer.",
  ALREADY_ACTIVE: "You already have an active membership. You can use an offer after it ends.",
  ALREADY_CLAIMED: "You have already claimed this offer.",
  TRIAL_ALREADY_USED: "You have already used your free trial.",
};

/**
 * Picks the in-app offer to show a user: the eligible LAUNCH_OFFER with the longest duration,
 * otherwise the eligible TRIAL with the longest duration. Never both (no stacking).
 */
export function pickAutoOffer<T extends OfferForEligibility & { durationValue: number; durationUnit: OfferDurationUnit }>(
  offers: T[],
  user: UserForEligibility,
  now: Date = new Date(),
): T | null {
  const eligible = offers.filter((o) => (o.kind === "TRIAL" || o.kind === "LAUNCH_OFFER") && checkEligibility(o, user, now).ok);
  const length = (o: T) => addDuration(now, o.durationValue, o.durationUnit).getTime();
  const best = (kind: OfferKind) =>
    eligible.filter((o) => o.kind === kind).sort((a, b) => length(b) - length(a))[0] ?? null;
  return best("LAUNCH_OFFER") ?? best("TRIAL");
}

/**
 * Super Admin = an ADMIN whose email is listed in `SUPER_ADMIN_EMAILS` (comma separated,
 * case-insensitive). Fails closed: unset/empty list means nobody is Super Admin.
 */
export function isSuperAdminEmail(email: string | null | undefined, allowlist: string | undefined): boolean {
  if (!email || !allowlist) return false;
  const wanted = email.trim().toLowerCase();
  return allowlist
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(wanted);
}
