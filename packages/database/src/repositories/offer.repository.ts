import { prisma } from "../client";
import { isUniqueViolation } from "../lib/prisma-errors";

/**
 * ADR-103 — Membership offers & campaigns (M1). One engine for free trials, launch offers, promo
 * codes and campaigns, plus Super-Admin complimentary grants. Every path here only ever creates a
 * FREE membership row (hidden zero-price plan, `source` != PAID): no Razorpay object, no mandate,
 * no invoice. PAID rows are never extended, revoked or otherwise modified from this file.
 *
 * Concurrency: every write that creates a membership takes a per-user Postgres advisory lock inside
 * its transaction, so two concurrent claims/grants for the same user serialize and the
 * "no active membership" check can't be raced. The participant limit is enforced by one atomic
 * conditional UPDATE (plus a DB CHECK constraint as a backstop).
 */

export type OfferKind = "TRIAL" | "LAUNCH_OFFER" | "PROMO_CODE" | "CAMPAIGN";
export type OfferAudience = "RIDER" | "SERVICE_PROVIDER" | "BOTH";
export type OfferUserEligibility = "ANY" | "NEW_USERS" | "EXISTING_USERS";
export type OfferDurationUnit = "DAYS" | "MONTHS";
export type MembershipAccountType = "RIDER" | "SERVICE_PROVIDER";
export type FreeMembershipSource = "TRIAL" | "LAUNCH_OFFER" | "PROMO_CODE" | "CAMPAIGN" | "COMPLIMENTARY";

export const FREE_RIDER_PLAN_ID = "free-offer-rider-plan";
export const FREE_PARTNER_PLAN_ID = "free-offer-partner-plan";

export type OfferInput = {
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

type OfferRow = Awaited<ReturnType<typeof prisma.offer.findUniqueOrThrow>>;

function toOfferDTO(o: OfferRow) {
  return {
    id: o.id,
    kind: o.kind as OfferKind,
    name: o.name,
    description: o.description,
    code: o.code,
    audience: o.audience as OfferAudience,
    userEligibility: o.userEligibility as OfferUserEligibility,
    durationValue: o.durationValue,
    durationUnit: o.durationUnit as OfferDurationUnit,
    maxRedemptions: o.maxRedemptions,
    redeemedCount: o.redeemedCount,
    startsAt: o.startsAt ? o.startsAt.toISOString() : null,
    endsAt: o.endsAt ? o.endsAt.toISOString() : null,
    isActive: o.isActive,
    location: o.location,
    bannerUrl: o.bannerUrl,
    terms: o.terms,
    scanCount: o.scanCount,
    storeClickCount: o.storeClickCount,
    createdById: o.createdById,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  };
}

export type OfferDTO = ReturnType<typeof toOfferDTO>;

// --- Offer admin CRUD ---

export async function listOffers(): Promise<OfferDTO[]> {
  const offers = await prisma.offer.findMany({ orderBy: { createdAt: "desc" } });
  return offers.map(toOfferDTO);
}

export async function findOfferById(id: string): Promise<OfferDTO | null> {
  const o = await prisma.offer.findUnique({ where: { id } });
  return o ? toOfferDTO(o) : null;
}

export async function findOfferByCode(code: string): Promise<OfferDTO | null> {
  const o = await prisma.offer.findUnique({ where: { code } });
  return o ? toOfferDTO(o) : null;
}

export async function createOffer(data: OfferInput & { createdById: string }): Promise<OfferDTO> {
  const o = await prisma.offer.create({ data });
  return toOfferDTO(o);
}

/** `redeemedCount`, `kind` and the funnel counters are never editable here. */
export async function updateOffer(id: string, data: Partial<Omit<OfferInput, "kind">>): Promise<OfferDTO> {
  const o = await prisma.offer.update({ where: { id }, data });
  return toOfferDTO(o);
}

/** Active TRIAL / LAUNCH_OFFER offers inside their date window and not sold out. */
export async function listOpenAutoOffers(now: Date = new Date()): Promise<OfferDTO[]> {
  const offers = await prisma.offer.findMany({
    where: {
      kind: { in: ["TRIAL", "LAUNCH_OFFER"] },
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
    },
    orderBy: { createdAt: "asc" },
  });
  return offers.filter((o) => o.maxRedemptions === null || o.redeemedCount < o.maxRedemptions).map(toOfferDTO);
}

export async function incrementCampaignCounter(code: string, counter: "scanCount" | "storeClickCount") {
  await prisma.offer.updateMany({
    where: { code, kind: "CAMPAIGN", isActive: true },
    data: { [counter]: { increment: 1 } },
  });
}

// --- User state used for eligibility ---

export async function getUserOfferState(userId: string, now: Date = new Date()) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, accountType: true, phoneNumber: true, createdAt: true },
  });
  if (!user) return null;
  const [riderActive, partnerActive, redemptions] = await Promise.all([
    prisma.userMembership.findFirst({ where: { userId, status: "ACTIVE", endDate: { gte: now } }, select: { id: true } }),
    prisma.partnerMembership.findFirst({ where: { userId, status: "ACTIVE", endDate: { gte: now } }, select: { id: true } }),
    prisma.offerRedemption.findMany({ where: { userId }, select: { offerId: true, offerKind: true, accountType: true } }),
  ]);
  const accountType = user.accountType as MembershipAccountType;
  return {
    userId: user.id,
    accountType,
    hasPhone: !!user.phoneNumber,
    createdAt: user.createdAt,
    hasActiveMembership: accountType === "SERVICE_PROVIDER" ? !!partnerActive : !!riderActive,
    redeemedOfferIds: redemptions.map((r) => r.offerId),
    hasUsedTrial: redemptions.some((r) => r.offerKind === "TRIAL" && r.accountType === accountType),
  };
}

export type UserOfferState = NonNullable<Awaited<ReturnType<typeof getUserOfferState>>>;

// --- Claiming ---

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function lockUser(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${"membership:" + userId}))`;
}

async function hasActiveMembershipTx(tx: Tx, userId: string, accountType: MembershipAccountType, now: Date) {
  const where = { userId, status: "ACTIVE" as const, endDate: { gte: now } };
  const row =
    accountType === "SERVICE_PROVIDER"
      ? await tx.partnerMembership.findFirst({ where, select: { id: true } })
      : await tx.userMembership.findFirst({ where, select: { id: true } });
  return !!row;
}

async function createFreeMembershipTx(
  tx: Tx,
  input: {
    userId: string;
    accountType: MembershipAccountType;
    source: FreeMembershipSource;
    startDate: Date;
    endDate: Date;
    offerId?: string | null;
    grantReason?: string | null;
    grantedById?: string | null;
  },
) {
  const data = {
    userId: input.userId,
    startDate: input.startDate,
    endDate: input.endDate,
    source: input.source,
    offerId: input.offerId ?? null,
    grantReason: input.grantReason ?? null,
    grantedById: input.grantedById ?? null,
  };
  if (input.accountType === "SERVICE_PROVIDER") {
    const m = await tx.partnerMembership.create({ data: { ...data, planId: FREE_PARTNER_PLAN_ID }, select: { id: true } });
    return { userMembershipId: null, partnerMembershipId: m.id, membershipId: m.id };
  }
  const m = await tx.userMembership.create({ data: { ...data, planId: FREE_RIDER_PLAN_ID }, select: { id: true } });
  return { userMembershipId: m.id, partnerMembershipId: null, membershipId: m.id };
}

export type ClaimRefusal = "ALREADY_ACTIVE" | "ALREADY_CLAIMED" | "TRIAL_ALREADY_USED" | "OFFER_UNAVAILABLE";

/**
 * Atomically: lock the user, re-check "no active membership" / "not claimed before" / "trial not
 * used", take one slot from the offer (conditional UPDATE — fails if inactive, outside its window
 * or full), create the free membership and the redemption row. Any refusal rolls everything back.
 * `startDate`/`endDate` are computed by the caller (service layer owns the calendar rules) and are
 * snapshotted on both rows.
 */
export async function claimOffer(input: {
  offerId: string;
  offerKind: OfferKind;
  userId: string;
  accountType: MembershipAccountType;
  startDate: Date;
  endDate: Date;
}): Promise<{ ok: true; membershipId: string; endDate: string } | { ok: false; reason: ClaimRefusal }> {
  const now = input.startDate;
  try {
    return await prisma.$transaction(async (tx) => {
      await lockUser(tx, input.userId);

      if (await hasActiveMembershipTx(tx, input.userId, input.accountType, now)) {
        return { ok: false as const, reason: "ALREADY_ACTIVE" as const };
      }
      const previous = await tx.offerRedemption.findFirst({
        where: {
          userId: input.userId,
          OR: [
            { offerId: input.offerId },
            ...(input.offerKind === "TRIAL" ? [{ offerKind: "TRIAL" as const, accountType: input.accountType }] : []),
          ],
        },
        select: { offerId: true },
      });
      if (previous) {
        return {
          ok: false as const,
          reason: previous.offerId === input.offerId ? ("ALREADY_CLAIMED" as const) : ("TRIAL_ALREADY_USED" as const),
        };
      }

      const taken = await tx.$executeRaw`
        UPDATE "offer"
        SET "redeemedCount" = "redeemedCount" + 1, "updatedAt" = NOW()
        WHERE "id" = ${input.offerId}
          AND "isActive" = true
          AND ("maxRedemptions" IS NULL OR "redeemedCount" < "maxRedemptions")
          AND ("startsAt" IS NULL OR "startsAt" <= ${now})
          AND ("endsAt" IS NULL OR "endsAt" >= ${now})`;
      if (taken !== 1) {
        // Throw (not return) so nothing above is committed; mapped back below.
        throw new OfferUnavailableError();
      }

      const created = await createFreeMembershipTx(tx, {
        userId: input.userId,
        accountType: input.accountType,
        source: input.offerKind,
        startDate: input.startDate,
        endDate: input.endDate,
        offerId: input.offerId,
      });
      await tx.offerRedemption.create({
        data: {
          offerId: input.offerId,
          userId: input.userId,
          accountType: input.accountType,
          offerKind: input.offerKind,
          userMembershipId: created.userMembershipId,
          partnerMembershipId: created.partnerMembershipId,
          membershipStartDate: input.startDate,
          membershipEndDate: input.endDate,
        },
      });
      return { ok: true as const, membershipId: created.membershipId, endDate: input.endDate.toISOString() };
    });
  } catch (err) {
    if (err instanceof OfferUnavailableError) return { ok: false, reason: "OFFER_UNAVAILABLE" };
    if (isUniqueViolation(err)) return { ok: false, reason: "ALREADY_CLAIMED" };
    throw err;
  }
}

class OfferUnavailableError extends Error {
  constructor() {
    super("OFFER_UNAVAILABLE");
  }
}

// --- Super Admin complimentary memberships ---

export async function grantComplimentary(input: {
  userId: string;
  accountType: MembershipAccountType;
  startDate: Date;
  endDate: Date;
  reason: string;
  grantedById: string;
}): Promise<{ ok: true; membershipId: string } | { ok: false; reason: "ALREADY_ACTIVE" }> {
  return prisma.$transaction(async (tx) => {
    await lockUser(tx, input.userId);
    if (await hasActiveMembershipTx(tx, input.userId, input.accountType, new Date())) {
      return { ok: false as const, reason: "ALREADY_ACTIVE" as const };
    }
    const created = await createFreeMembershipTx(tx, {
      userId: input.userId,
      accountType: input.accountType,
      source: "COMPLIMENTARY",
      startDate: input.startDate,
      endDate: input.endDate,
      grantReason: input.reason,
      grantedById: input.grantedById,
    });
    return { ok: true as const, membershipId: created.membershipId };
  });
}

type FreeRowRef = { id: string; accountType: MembershipAccountType };

async function findFreeRow(ref: FreeRowRef) {
  const select = { id: true, userId: true, source: true, status: true, endDate: true } as const;
  return ref.accountType === "SERVICE_PROVIDER"
    ? prisma.partnerMembership.findUnique({ where: { id: ref.id }, select })
    : prisma.userMembership.findUnique({ where: { id: ref.id }, select });
}

/**
 * Moves the end date of an ACTIVE free membership later. Conditional update (`source != PAID`,
 * `status ACTIVE`, unchanged `endDate`) so a PAID row can never be touched and two concurrent
 * extensions can't both apply.
 */
export async function extendFreeMembership(
  ref: FreeRowRef,
  newEndDate: Date,
): Promise<{ ok: true; previousEndDate: string } | { ok: false; reason: "NOT_FOUND" | "NOT_FREE" | "NOT_ACTIVE" | "NOT_LATER" }> {
  const row = await findFreeRow(ref);
  if (!row) return { ok: false, reason: "NOT_FOUND" };
  if (row.source === "PAID") return { ok: false, reason: "NOT_FREE" };
  if (row.status !== "ACTIVE") return { ok: false, reason: "NOT_ACTIVE" };
  if (newEndDate.getTime() <= row.endDate.getTime()) return { ok: false, reason: "NOT_LATER" };

  const where = { id: ref.id, source: { not: "PAID" as const }, status: "ACTIVE" as const, endDate: row.endDate };
  const data = { endDate: newEndDate, expiryReminderSentAt: null };
  const res =
    ref.accountType === "SERVICE_PROVIDER"
      ? await prisma.partnerMembership.updateMany({ where, data })
      : await prisma.userMembership.updateMany({ where, data });
  if (res.count !== 1) return { ok: false, reason: "NOT_ACTIVE" };
  return { ok: true, previousEndDate: row.endDate.toISOString() };
}

/** Ends a free membership now (status CANCELLED). Never applies to PAID rows. */
export async function revokeFreeMembership(
  ref: FreeRowRef,
  input: { revokedById: string; reason: string },
): Promise<{ ok: true; userId: string } | { ok: false; reason: "NOT_FOUND" | "NOT_FREE" | "NOT_ACTIVE" }> {
  const row = await findFreeRow(ref);
  if (!row) return { ok: false, reason: "NOT_FOUND" };
  if (row.source === "PAID") return { ok: false, reason: "NOT_FREE" };
  if (row.status !== "ACTIVE") return { ok: false, reason: "NOT_ACTIVE" };

  const where = { id: ref.id, source: { not: "PAID" as const }, status: "ACTIVE" as const };
  const data = {
    status: "CANCELLED" as const,
    revokedAt: new Date(),
    revokedById: input.revokedById,
    revokeReason: input.reason,
  };
  const res =
    ref.accountType === "SERVICE_PROVIDER"
      ? await prisma.partnerMembership.updateMany({ where, data })
      : await prisma.userMembership.updateMany({ where, data });
  if (res.count !== 1) return { ok: false, reason: "NOT_ACTIVE" };
  return { ok: true, userId: row.userId };
}

// --- Admin listings ---

const freeRowInclude = {
  user: { select: { id: true, name: true, phoneNumber: true, email: true } },
} as const;

/**
 * Free (non-PAID) memberships of both account types, newest first. `activeOnly` hides expired /
 * revoked rows; `expiringWithinDays` keeps only active rows ending inside that window.
 */
export async function listFreeMemberships(opts: { activeOnly?: boolean; expiringWithinDays?: number; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const where: Record<string, unknown> = { source: { not: "PAID" } };
  if (opts.activeOnly || opts.expiringWithinDays !== undefined) {
    where.status = "ACTIVE";
    where.endDate =
      opts.expiringWithinDays !== undefined
        ? { gte: now, lte: new Date(now.getTime() + opts.expiringWithinDays * 86_400_000) }
        : { gte: now };
  }
  const [riders, partners] = await Promise.all([
    prisma.userMembership.findMany({ where, include: freeRowInclude, orderBy: { createdAt: "desc" }, take: 500 }),
    prisma.partnerMembership.findMany({ where, include: freeRowInclude, orderBy: { createdAt: "desc" }, take: 500 }),
  ]);
  const offerIds = [...new Set([...riders, ...partners].map((r) => r.offerId).filter((x): x is string => !!x))];
  const offers = offerIds.length
    ? await prisma.offer.findMany({ where: { id: { in: offerIds } }, select: { id: true, name: true } })
    : [];
  const offerName = new Map(offers.map((o) => [o.id, o.name]));
  const map = (accountType: MembershipAccountType) => (r: (typeof riders)[number] | (typeof partners)[number]) => ({
    id: r.id,
    accountType,
    source: r.source as FreeMembershipSource,
    status: r.status as string,
    startDate: r.startDate.toISOString(),
    endDate: r.endDate.toISOString(),
    isActive: r.status === "ACTIVE" && r.endDate.getTime() >= now.getTime(),
    offerId: r.offerId,
    offerName: r.offerId ? (offerName.get(r.offerId) ?? null) : null,
    grantReason: r.grantReason,
    grantedById: r.grantedById,
    revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
    revokeReason: r.revokeReason,
    user: { id: r.user.id, name: r.user.name, phone: r.user.phoneNumber, email: r.user.email },
    createdAt: r.createdAt.toISOString(),
  });
  const rows = [...riders.map(map("RIDER")), ...partners.map(map("SERVICE_PROVIDER"))];
  return opts.expiringWithinDays !== undefined
    ? rows.sort((a, b) => a.endDate.localeCompare(b.endDate))
    : rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listRedemptions(offerId: string) {
  const rows = await prisma.offerRedemption.findMany({
    where: { offerId },
    orderBy: { createdAt: "desc" },
    take: 1000,
    include: { user: { select: { id: true, name: true, phoneNumber: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    accountType: r.accountType as MembershipAccountType,
    membershipStartDate: r.membershipStartDate.toISOString(),
    membershipEndDate: r.membershipEndDate.toISOString(),
    createdAt: r.createdAt.toISOString(),
    user: { id: r.user.id, name: r.user.name, phone: r.user.phoneNumber },
  }));
}

/** Users who claimed this offer and later bought a PAID membership (any time after the claim). */
export async function countPaidConversions(offerId: string): Promise<number> {
  const rows = await prisma.offerRedemption.findMany({ where: { offerId }, select: { userId: true, createdAt: true, accountType: true } });
  if (rows.length === 0) return 0;
  let count = 0;
  for (const r of rows) {
    const where = { userId: r.userId, source: "PAID" as const, createdAt: { gt: r.createdAt } };
    const paid =
      r.accountType === "SERVICE_PROVIDER"
        ? await prisma.partnerMembership.findFirst({ where, select: { id: true } })
        : await prisma.userMembership.findFirst({ where, select: { id: true } });
    if (paid) count++;
  }
  return count;
}

/** Admin user lookup for grants — by exact phone (with or without +91) or email, or name prefix. */
export async function searchUsersForGrant(query: string) {
  const q = query.trim();
  if (q.length < 3) return [];
  const digits = q.replace(/\D/g, "");
  const phoneVariants = digits.length >= 10 ? [`+91${digits.slice(-10)}`, digits.slice(-10), `91${digits.slice(-10)}`] : [];
  const users = await prisma.user.findMany({
    where: {
      OR: [
        ...(phoneVariants.length ? [{ phoneNumber: { in: phoneVariants } }] : []),
        { email: { equals: q, mode: "insensitive" as const } },
        { name: { startsWith: q, mode: "insensitive" as const } },
      ],
    },
    select: { id: true, name: true, phoneNumber: true, email: true, accountType: true, createdAt: true },
    take: 20,
  });
  return users.map((u) => ({
    id: u.id,
    name: u.name,
    phone: u.phoneNumber,
    email: u.email,
    accountType: u.accountType as MembershipAccountType,
    createdAt: u.createdAt.toISOString(),
  }));
}

export async function findUserBasic(userId: string) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, accountType: true },
  });
  return u ? { id: u.id, name: u.name, accountType: u.accountType as MembershipAccountType } : null;
}

// --- Expiry reminders ---

/** Active free memberships ending inside `[now, now + withinDays]` that haven't been reminded. */
export async function findDueExpiryReminders(now: Date, withinDays: number) {
  const where = {
    source: { not: "PAID" as const },
    status: "ACTIVE" as const,
    endDate: { gte: now, lte: new Date(now.getTime() + withinDays * 86_400_000) },
    expiryReminderSentAt: null,
  };
  const select = { id: true, userId: true, endDate: true } as const;
  const [riders, partners] = await Promise.all([
    prisma.userMembership.findMany({ where, select, take: 500 }),
    prisma.partnerMembership.findMany({ where, select, take: 500 }),
  ]);
  return [
    ...riders.map((r) => ({ ...r, accountType: "RIDER" as const })),
    ...partners.map((r) => ({ ...r, accountType: "SERVICE_PROVIDER" as const })),
  ];
}

/** Claim-before-send: returns true only for the one caller that flips the flag. */
export async function claimExpiryReminder(ref: FreeRowRef): Promise<boolean> {
  const where = { id: ref.id, expiryReminderSentAt: null };
  const data = { expiryReminderSentAt: new Date() };
  const res =
    ref.accountType === "SERVICE_PROVIDER"
      ? await prisma.partnerMembership.updateMany({ where, data })
      : await prisma.userMembership.updateMany({ where, data });
  return res.count === 1;
}
