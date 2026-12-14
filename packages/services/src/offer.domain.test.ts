import { describe, expect, it } from "vitest";
import {
  addDuration,
  checkEligibility,
  describeDuration,
  isSuperAdminEmail,
  isValidDuration,
  normalizeCode,
  CODE_PATTERN,
  pickAutoOffer,
  type OfferForEligibility,
  type UserForEligibility,
} from "./offer.domain";

const now = new Date("2026-12-14T10:00:00.000Z"); // 15:30 IST

function offer(overrides: Partial<OfferForEligibility & { durationValue: number; durationUnit: "DAYS" | "MONTHS" }> = {}) {
  return {
    id: "offer-1",
    kind: "TRIAL" as const,
    audience: "BOTH" as const,
    userEligibility: "ANY" as const,
    isActive: true,
    startsAt: null,
    endsAt: null,
    maxRedemptions: null,
    redeemedCount: 0,
    createdAt: "2026-12-01T00:00:00.000Z",
    durationValue: 1,
    durationUnit: "MONTHS" as const,
    ...overrides,
  };
}

function user(overrides: Partial<UserForEligibility> = {}): UserForEligibility {
  return {
    accountType: "RIDER",
    hasPhone: true,
    createdAt: new Date("2026-12-10T00:00:00.000Z"),
    hasActiveMembership: false,
    redeemedOfferIds: [],
    hasUsedTrial: false,
    ...overrides,
  };
}

describe("addDuration — calendar months in IST, days as exact 24h", () => {
  it("adds exact days", () => {
    expect(addDuration(now, 7, "DAYS").toISOString()).toBe("2026-12-21T10:00:00.000Z");
  });

  it("adds calendar months keeping the IST wall-clock time", () => {
    expect(addDuration(now, 3, "MONTHS").toISOString()).toBe("2027-03-14T10:00:00.000Z");
    expect(addDuration(now, 12, "MONTHS").toISOString()).toBe("2027-12-14T10:00:00.000Z");
  });

  it("clamps to the last day of a shorter month", () => {
    const jan31 = new Date("2027-01-31T06:30:00.000Z"); // 12:00 IST, 31 Jan
    expect(addDuration(jan31, 1, "MONTHS").toISOString()).toBe("2027-02-28T06:30:00.000Z");
    const leap = new Date("2028-01-31T06:30:00.000Z");
    expect(addDuration(leap, 1, "MONTHS").toISOString()).toBe("2028-02-29T06:30:00.000Z");
  });

  it("uses the IST calendar date, not the UTC one, near midnight", () => {
    // 31 Jan 20:00 UTC = 1 Feb 01:30 IST → +1 month = 1 Mar 01:30 IST = 28 Feb 20:00 UTC
    const lateUtc = new Date("2027-01-31T20:00:00.000Z");
    expect(addDuration(lateUtc, 1, "MONTHS").toISOString()).toBe("2027-02-28T20:00:00.000Z");
  });

  it("validates bounds", () => {
    expect(isValidDuration(1, "DAYS")).toBe(true);
    expect(isValidDuration(0, "DAYS")).toBe(false);
    expect(isValidDuration(1.5, "MONTHS")).toBe(false);
    expect(isValidDuration(36, "MONTHS")).toBe(true);
    expect(isValidDuration(37, "MONTHS")).toBe(false);
  });

  it("describes durations in English", () => {
    expect(describeDuration(1, "MONTHS")).toBe("1 month");
    expect(describeDuration(3, "MONTHS")).toBe("3 months");
    expect(describeDuration(12, "MONTHS")).toBe("1 year");
    expect(describeDuration(15, "DAYS")).toBe("15 days");
  });
});

describe("checkEligibility", () => {
  it("accepts a plain eligible user", () => {
    expect(checkEligibility(offer(), user(), now)).toEqual({ ok: true });
  });

  it.each([
    [{ isActive: false }, {}, "OFFER_INACTIVE"],
    [{ startsAt: "2026-12-20T00:00:00.000Z" }, {}, "OFFER_NOT_STARTED"],
    [{ endsAt: "2026-12-13T00:00:00.000Z" }, {}, "OFFER_ENDED"],
    [{ maxRedemptions: 100, redeemedCount: 100 }, {}, "OFFER_FULL"],
    [{ audience: "SERVICE_PROVIDER" }, {}, "WRONG_ACCOUNT_TYPE"],
    [{}, { hasPhone: false }, "PHONE_NOT_VERIFIED"],
    [{ userEligibility: "NEW_USERS", startsAt: "2026-12-12T00:00:00.000Z" }, {}, "NEW_USERS_ONLY"],
    [{ userEligibility: "EXISTING_USERS" }, {}, "EXISTING_USERS_ONLY"],
    [{}, { redeemedOfferIds: ["offer-1"] }, "ALREADY_CLAIMED"],
    [{}, { hasUsedTrial: true }, "TRIAL_ALREADY_USED"],
    [{}, { hasActiveMembership: true }, "ALREADY_ACTIVE"],
  ] as const)("refuses %j / %j with %s", (o, u, reason) => {
    expect(checkEligibility(offer(o as never), user(u as never), now)).toEqual({ ok: false, reason });
  });

  it("does not apply the one-trial rule to non-trial offers", () => {
    expect(checkEligibility(offer({ kind: "PROMO_CODE" }), user({ hasUsedTrial: true }), now)).toEqual({ ok: true });
  });
});

describe("pickAutoOffer — one offer, launch offer first, never stacked", () => {
  it("prefers the longest eligible launch offer over a trial", () => {
    const trial = offer({ id: "t", kind: "TRIAL", durationValue: 1 });
    const launch3 = offer({ id: "l3", kind: "LAUNCH_OFFER", durationValue: 3 });
    const launch6 = offer({ id: "l6", kind: "LAUNCH_OFFER", durationValue: 6 });
    expect(pickAutoOffer([trial, launch3, launch6], user(), now)?.id).toBe("l6");
  });

  it("falls back to the trial when the launch offer is full", () => {
    const trial = offer({ id: "t", kind: "TRIAL" });
    const full = offer({ id: "l", kind: "LAUNCH_OFFER", maxRedemptions: 1, redeemedCount: 1 });
    expect(pickAutoOffer([trial, full], user(), now)?.id).toBe("t");
  });

  it("ignores code-based offers and returns null when nothing fits", () => {
    expect(pickAutoOffer([offer({ kind: "PROMO_CODE" })], user(), now)).toBeNull();
    expect(pickAutoOffer([offer()], user({ hasActiveMembership: true }), now)).toBeNull();
  });
});

describe("codes and Super Admin", () => {
  it("normalizes and validates codes", () => {
    expect(normalizeCode(" bikie 50 ")).toBe("BIKIE50");
    expect(CODE_PATTERN.test("BIKIE50")).toBe(true);
    expect(CODE_PATTERN.test("JAIPUR-CAMP-1")).toBe(true);
    expect(CODE_PATTERN.test("AB")).toBe(false);
    expect(CODE_PATTERN.test("BAD CODE")).toBe(false);
  });

  it("is fail-closed and case-insensitive", () => {
    expect(isSuperAdminEmail("admin@bikie.app", undefined)).toBe(false);
    expect(isSuperAdminEmail("admin@bikie.app", "")).toBe(false);
    expect(isSuperAdminEmail(null, "admin@bikie.app")).toBe(false);
    expect(isSuperAdminEmail("Admin@Bikie.app", " other@x.com, admin@bikie.app ")).toBe(true);
    expect(isSuperAdminEmail("staff@bikie.app", "admin@bikie.app")).toBe(false);
  });
});

describe("reserved free plans", () => {
  it("flags only the two built-in free plan ids", async () => {
    const { isReservedFreePlanId } = await import("./offer.domain");
    expect(isReservedFreePlanId("free-offer-rider-plan")).toBe(true);
    expect(isReservedFreePlanId("free-offer-partner-plan")).toBe(true);
    expect(isReservedFreePlanId("legacy-free-partner-plan")).toBe(false);
  });
});
