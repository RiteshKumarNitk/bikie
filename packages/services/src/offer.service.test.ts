import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@bikie/database", () => ({
  offerRepository: {
    getUserOfferState: vi.fn(),
    listOpenAutoOffers: vi.fn(async () => []),
    findOfferById: vi.fn(),
    findOfferByCode: vi.fn(),
    claimOffer: vi.fn(),
    createOffer: vi.fn(async (d: Record<string, unknown>) => ({ id: "new", ...d })),
    updateOffer: vi.fn(async (id: string, d: Record<string, unknown>) => ({ id, ...d })),
    findUserBasic: vi.fn(),
    grantComplimentary: vi.fn(),
    findDueExpiryReminders: vi.fn(async () => []),
    claimExpiryReminder: vi.fn(async () => true),
  },
}));

vi.mock("./notification.service", () => ({
  NotificationService: { notify: vi.fn(async () => undefined) },
}));

import { offerRepository } from "@bikie/database";
import { NotificationService } from "./notification.service";
import { OfferService } from "./offer.service";

const repo = vi.mocked(offerRepository);
const now = new Date("2026-12-14T10:00:00.000Z");

const baseOffer = {
  id: "offer-1",
  kind: "PROMO_CODE" as const,
  name: "Jaipur Launch Camp",
  description: null,
  code: "JAIPUR3",
  audience: "BOTH" as const,
  userEligibility: "ANY" as const,
  durationValue: 3,
  durationUnit: "MONTHS" as const,
  maxRedemptions: 100,
  redeemedCount: 10,
  startsAt: null,
  endsAt: null,
  isActive: true,
  location: null,
  bannerUrl: null,
  terms: null,
  scanCount: 0,
  storeClickCount: 0,
  createdById: "admin-1",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const eligibleUser = {
  userId: "user-1",
  accountType: "SERVICE_PROVIDER" as const,
  hasPhone: true,
  createdAt: new Date("2026-12-10T00:00:00.000Z"),
  hasActiveMembership: false,
  redeemedOfferIds: [],
  hasUsedTrial: false,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("OfferService.redeemCode", () => {
  it("claims with a server-computed end date and never trusts client input for it", async () => {
    repo.findOfferByCode.mockResolvedValue(baseOffer);
    repo.getUserOfferState.mockResolvedValue(eligibleUser);
    repo.claimOffer.mockResolvedValue({ ok: true, membershipId: "m-1", endDate: "2027-03-14T10:00:00.000Z" });

    const result = await OfferService.redeemCode("user-1", " jaipur3 ", now);

    expect(repo.findOfferByCode).toHaveBeenCalledWith("JAIPUR3");
    expect(repo.claimOffer).toHaveBeenCalledWith({
      offerId: "offer-1",
      offerKind: "PROMO_CODE",
      userId: "user-1",
      accountType: "SERVICE_PROVIDER",
      startDate: now,
      endDate: new Date("2027-03-14T10:00:00.000Z"),
    });
    expect(result).toMatchObject({ ok: true, durationLabel: "3 months" });
  });

  it("rejects unknown and malformed codes without touching the DB claim", async () => {
    repo.findOfferByCode.mockResolvedValue(null);
    expect(await OfferService.redeemCode("user-1", "NOPE1", now)).toMatchObject({ ok: false, reason: "CODE_NOT_FOUND" });
    expect(await OfferService.redeemCode("user-1", "x", now)).toMatchObject({ ok: false, reason: "CODE_NOT_FOUND" });
    expect(repo.claimOffer).not.toHaveBeenCalled();
  });

  it("does not let a trial / launch offer be claimed by typing its id as a code", async () => {
    repo.findOfferByCode.mockResolvedValue({ ...baseOffer, kind: "TRIAL" });
    expect(await OfferService.redeemCode("user-1", "JAIPUR3", now)).toMatchObject({ ok: false, reason: "CODE_NOT_FOUND" });
  });

  it("refuses stacking on an active membership before claiming", async () => {
    repo.findOfferByCode.mockResolvedValue(baseOffer);
    repo.getUserOfferState.mockResolvedValue({ ...eligibleUser, hasActiveMembership: true });
    expect(await OfferService.redeemCode("user-1", "JAIPUR3", now)).toMatchObject({ ok: false, reason: "ALREADY_ACTIVE" });
    expect(repo.claimOffer).not.toHaveBeenCalled();
  });

  it("passes through the atomic DB refusal (e.g. limit reached by a concurrent claim)", async () => {
    repo.findOfferByCode.mockResolvedValue(baseOffer);
    repo.getUserOfferState.mockResolvedValue(eligibleUser);
    repo.claimOffer.mockResolvedValue({ ok: false, reason: "OFFER_UNAVAILABLE" });
    expect(await OfferService.redeemCode("user-1", "JAIPUR3", now)).toMatchObject({
      ok: false,
      reason: "OFFER_UNAVAILABLE",
      message: "This offer is no longer available.",
    });
  });
});

describe("OfferService.claimAutoOffer", () => {
  it("refuses code-based offers by id", async () => {
    repo.findOfferById.mockResolvedValue(baseOffer);
    expect(await OfferService.claimAutoOffer("user-1", "offer-1", now)).toMatchObject({ ok: false });
    expect(repo.claimOffer).not.toHaveBeenCalled();
  });
});

describe("OfferService.createOffer / updateOffer validation", () => {
  const input = {
    kind: "PROMO_CODE" as const,
    name: "BIKIE50",
    code: "bikie50",
    audience: "BOTH" as const,
    durationValue: 1,
    durationUnit: "MONTHS" as const,
  };

  it("uppercases the code and stores the creator", async () => {
    repo.findOfferByCode.mockResolvedValue(null);
    const res = await OfferService.createOffer(input, "admin-1");
    expect(res.ok).toBe(true);
    expect(repo.createOffer).toHaveBeenCalledWith(expect.objectContaining({ code: "BIKIE50", createdById: "admin-1" }));
  });

  it.each([
    [{ code: null }, "CODE_REQUIRED"],
    [{ code: "a b" }, "INVALID_CODE"],
    [{ kind: "TRIAL", code: "TRIAL1" }, "CODE_NOT_ALLOWED"],
    [{ durationValue: 0 }, "INVALID_DURATION"],
    [{ startsAt: new Date("2027-01-02"), endsAt: new Date("2027-01-01") }, "INVALID_DATES"],
  ] as const)("rejects %j with %s", async (patch, error) => {
    repo.findOfferByCode.mockResolvedValue(null);
    expect(await OfferService.createOffer({ ...input, ...(patch as object) } as never, "admin-1")).toEqual({ ok: false, error });
  });

  it("rejects a duplicate code", async () => {
    repo.findOfferByCode.mockResolvedValue(baseOffer);
    expect(await OfferService.createOffer(input, "admin-1")).toEqual({ ok: false, error: "CODE_TAKEN" });
  });

  it("won't lower the participant limit below what is already claimed", async () => {
    repo.findOfferById.mockResolvedValue(baseOffer);
    expect(await OfferService.updateOffer("offer-1", { maxRedemptions: 5 })).toEqual({ ok: false, error: "LIMIT_BELOW_CLAIMED" });
  });
});

describe("OfferService.grantComplimentary", () => {
  it("computes the end date server-side and notifies the user", async () => {
    repo.findUserBasic.mockResolvedValue({ id: "user-1", name: "Ravi", accountType: "RIDER" });
    repo.grantComplimentary.mockResolvedValue({ ok: true, membershipId: "m-9" });
    const res = await OfferService.grantComplimentary({
      userId: "user-1",
      reason: "Camp volunteer",
      grantedById: "admin-1",
      durationValue: 15,
      durationUnit: "DAYS",
      now,
    });
    expect(res).toEqual({ ok: true, membershipId: "m-9", accountType: "RIDER", endDate: "2026-12-29T10:00:00.000Z" });
    expect(repo.grantComplimentary).toHaveBeenCalledWith(
      expect.objectContaining({ accountType: "RIDER", reason: "Camp volunteer", grantedById: "admin-1" }),
    );
    expect(NotificationService.notify).toHaveBeenCalled();
  });

  it("rejects an end date in the past", async () => {
    repo.findUserBasic.mockResolvedValue({ id: "user-1", name: "Ravi", accountType: "RIDER" });
    const res = await OfferService.grantComplimentary({
      userId: "user-1",
      reason: "x",
      grantedById: "admin-1",
      endDate: new Date("2026-12-01T00:00:00.000Z"),
      now,
    });
    expect(res).toEqual({ ok: false, error: "INVALID_DURATION" });
    expect(repo.grantComplimentary).not.toHaveBeenCalled();
  });
});

describe("OfferService.sendExpiryReminders", () => {
  it("sends only for reminders it successfully claims", async () => {
    repo.findDueExpiryReminders.mockResolvedValue([
      { id: "a", userId: "u1", endDate: new Date("2026-12-16T00:00:00.000Z"), accountType: "RIDER" },
      { id: "b", userId: "u2", endDate: new Date("2026-12-16T00:00:00.000Z"), accountType: "SERVICE_PROVIDER" },
    ]);
    repo.claimExpiryReminder.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await OfferService.sendExpiryReminders(now)).toEqual({ sent: 1 });
    expect(NotificationService.notify).toHaveBeenCalledTimes(1);
  });
});
