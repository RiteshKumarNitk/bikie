import type {
  AdminRevenueReportDTO,
  AdminTransactionDTO,
  InvoiceDetailDTO,
  InvoicePaymentTypeDTO,
  InvoiceSubscriptionStateDTO,
  InvoiceSummaryDTO,
} from "@bikie/types";
import { prisma } from "../client";
import { Prisma } from "../generated/prisma/client.js";
import { isUniqueViolation } from "../lib/prisma-errors";

/** ADR-070 — one immutable receipt per membership activation. Snapshot fields are written once
 * and never re-derived from the plan, so an admin changing a plan's price/duration later leaves
 * every historic invoice (and membership) untouched. */

type CreateInvoiceInput = {
  userId: string;
  accountType: "RIDER" | "SERVICE_PROVIDER";
  userMembershipId?: string | null;
  partnerMembershipId?: string | null;
  planId: string;
  planName: string;
  amount: number;
  currency?: string;
  durationDays: number;
  membershipStartDate: Date;
  membershipEndDate: Date;
  customerName: string;
  customerPhone?: string | null;
  paymentId?: string | null;
  razorpayPaymentId?: string | null;
  razorpayOrderId?: string | null;
  paidAt: Date;
};

type InvoiceRow = Awaited<ReturnType<typeof prisma.membershipInvoice.findFirstOrThrow>>;

// Generic across both account types — an invoice has exactly one of `userMembership` /
// `partnerMembership` set, never both. Rider (`UserMembership`, ₹149/year) and Service Provider
// (`PartnerMembership`, ₹99/month) subscription fields are identical in shape by design.
const membershipPaymentTypeInclude = {
  userMembership: { select: { razorpaySubscriptionId: true, subscriptionStatus: true, currentPeriodEnd: true, cancelledAt: true } },
  partnerMembership: { select: { razorpaySubscriptionId: true, subscriptionStatus: true, currentPeriodEnd: true, cancelledAt: true } },
} satisfies Prisma.MembershipInvoiceInclude;

type InvoiceRowWithSubscription = Prisma.MembershipInvoiceGetPayload<{ include: typeof membershipPaymentTypeInclude }>;

/** Resolves which membership (Rider or Service Provider) this invoice belongs to, if either is
 * subscription-backed — a single place that knows "check userMembership, else partnerMembership"
 * so `paymentTypeFor`/`subscriptionStateFor`/`paymentTypesFor` never duplicate that branch. */
function subscriptionLinkFor(inv: InvoiceRowWithSubscription): {
  membershipId: string;
  razorpaySubscriptionId: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: Date | null;
  cancelledAt: Date | null;
} | null {
  if (inv.partnerMembershipId && inv.partnerMembership) {
    return { membershipId: inv.partnerMembershipId, ...inv.partnerMembership };
  }
  if (inv.userMembershipId && inv.userMembership) {
    return { membershipId: inv.userMembershipId, ...inv.userMembership };
  }
  return null;
}

function toSummary(inv: InvoiceRow, paymentType: InvoicePaymentTypeDTO): InvoiceSummaryDTO {
  return {
    id: inv.id,
    receiptNo: inv.receiptNo,
    accountType: inv.accountType as InvoiceSummaryDTO["accountType"],
    planName: inv.planName,
    amount: inv.amount.toNumber(),
    currency: inv.currency,
    status: inv.status as InvoiceSummaryDTO["status"],
    paidAt: inv.paidAt.toISOString(),
    membershipStartDate: inv.membershipStartDate.toISOString(),
    membershipEndDate: inv.membershipEndDate.toISOString(),
    paymentType,
  };
}

function toDetail(
  inv: InvoiceRow,
  paymentType: InvoicePaymentTypeDTO,
  subscription: InvoiceSubscriptionStateDTO | null,
): InvoiceDetailDTO {
  return {
    ...toSummary(inv, paymentType),
    userId: inv.userId,
    customerName: inv.customerName,
    customerPhone: inv.customerPhone,
    planId: inv.planId,
    durationDays: inv.durationDays,
    razorpayPaymentId: inv.razorpayPaymentId,
    razorpayOrderId: inv.razorpayOrderId,
    paymentId: inv.paymentId,
    confirmationSmsSentAt: inv.confirmationSmsSentAt ? inv.confirmationSmsSentAt.toISOString() : null,
    createdAt: inv.createdAt.toISOString(),
    subscription,
  };
}

/** `ONE_TIME` unless the invoice's membership is itself subscription-backed
 * (`razorpaySubscriptionId` set) — a one-time purchase also stamps `userMembershipId`/
 * `partnerMembershipId`, so that alone isn't enough to tell recurring from one-time. Among a
 * subscription's own invoices, the earliest `paidAt` is the authorization charge; every later
 * one is a renewal. Works identically for Rider (₹149/year) and Service Provider (₹99/month) —
 * see `subscriptionLinkFor`. */
function paymentTypeFor(inv: InvoiceRowWithSubscription, isEarliestForSubscription: boolean): InvoicePaymentTypeDTO {
  if (!subscriptionLinkFor(inv)?.razorpaySubscriptionId) return "ONE_TIME";
  return isEarliestForSubscription ? "INITIAL_SUBSCRIPTION" : "AUTO_RENEWAL";
}

function subscriptionStateFor(inv: InvoiceRowWithSubscription, totalInvoiceCount: number): InvoiceSubscriptionStateDTO | null {
  const sub = subscriptionLinkFor(inv);
  if (!sub?.razorpaySubscriptionId) return null;
  const nextPeriodEnd =
    !sub.cancelledAt && sub.currentPeriodEnd
      ? new Date(sub.currentPeriodEnd.getTime() + inv.durationDays * 24 * 60 * 60 * 1000)
      : null;
  return {
    razorpaySubscriptionId: sub.razorpaySubscriptionId,
    status: sub.subscriptionStatus,
    nextPeriodEnd: nextPeriodEnd ? nextPeriodEnd.toISOString() : null,
    currentPeriodEnd: sub.currentPeriodEnd ? sub.currentPeriodEnd.toISOString() : null,
    cancelledAt: sub.cancelledAt ? sub.cancelledAt.toISOString() : null,
    renewalCount: Math.max(0, totalInvoiceCount - 1),
  };
}

/** Shared by `listForUser`, `detailForRow`, and every admin transaction reader — a single bulk
 * `groupBy` PER membership column (Rider's `userMembershipId`, Service Provider's
 * `partnerMembershipId` — Prisma can't `groupBy` across two columns in one call, but the
 * resulting membership ids are globally unique cuids, so both sets merge safely into one Map)
 * finds each referenced subscription's globally earliest `paidAt` (the authorization charge) AND
 * its total invoice count, regardless of how many of its invoices are actually present in `rows`
 * (a paginated admin page, a single invoice via `detailForRow`, or a user's full history all take
 * this same path). Critical for pagination correctness: a renewal must never be mislabeled as the
 * initial charge just because its own authorization charge happens to live outside the current
 * page/row set. */
async function paymentTypesFor(
  rows: InvoiceRowWithSubscription[],
): Promise<Map<string, { paymentType: InvoicePaymentTypeDTO; subscription: InvoiceSubscriptionStateDTO | null }>> {
  const partnerMembershipIds = [
    ...new Set(
      rows
        .filter((r) => r.partnerMembershipId && r.partnerMembership?.razorpaySubscriptionId)
        .map((r) => r.partnerMembershipId as string),
    ),
  ];
  const userMembershipIds = [
    ...new Set(
      rows.filter((r) => r.userMembershipId && r.userMembership?.razorpaySubscriptionId).map((r) => r.userMembershipId as string),
    ),
  ];

  const earliestByMembership = new Map<string, number>();
  const countByMembership = new Map<string, number>();
  if (partnerMembershipIds.length > 0) {
    const grouped = await prisma.membershipInvoice.groupBy({
      by: ["partnerMembershipId"],
      where: { partnerMembershipId: { in: partnerMembershipIds } },
      _min: { paidAt: true },
      _count: { _all: true },
    });
    for (const row of grouped) {
      if (!row.partnerMembershipId) continue;
      if (row._min.paidAt) earliestByMembership.set(row.partnerMembershipId, row._min.paidAt.getTime());
      countByMembership.set(row.partnerMembershipId, row._count._all);
    }
  }
  if (userMembershipIds.length > 0) {
    const grouped = await prisma.membershipInvoice.groupBy({
      by: ["userMembershipId"],
      where: { userMembershipId: { in: userMembershipIds } },
      _min: { paidAt: true },
      _count: { _all: true },
    });
    for (const row of grouped) {
      if (!row.userMembershipId) continue;
      if (row._min.paidAt) earliestByMembership.set(row.userMembershipId, row._min.paidAt.getTime());
      countByMembership.set(row.userMembershipId, row._count._all);
    }
  }

  const result = new Map<string, { paymentType: InvoicePaymentTypeDTO; subscription: InvoiceSubscriptionStateDTO | null }>();
  for (const row of rows) {
    const membershipId = subscriptionLinkFor(row)?.membershipId;
    const isEarliest = !!membershipId && earliestByMembership.get(membershipId) === row.paidAt.getTime();
    const totalCount = (membershipId && countByMembership.get(membershipId)) || 0;
    result.set(row.id, {
      paymentType: paymentTypeFor(row, isEarliest),
      subscription: subscriptionStateFor(row, totalCount),
    });
  }
  return result;
}

/** `BIKIE-<year>-<6-digit sequence>`. The sequence is derived from the highest existing suffix
 * for the year, not a row count — `count + 1` used to collide deterministically (never recovering
 * across all 6 of `createInvoice`'s retries) the moment a user whose invoice wasn't the most
 * recent of the year was deleted, since the `MembershipInvoice.userId` relation cascade-deletes
 * their invoice and leaves a numbering gap. Reading the max suffix instead means a gap anywhere
 * but the end never collides; a genuine concurrent-write race still retries correctly, since each
 * attempt re-reads the (by then updated) max. The 6-digit zero-padding keeps lexicographic
 * `receiptNo` ordering equal to numeric ordering, so `ORDER BY receiptNo DESC` finds the max. */
async function nextReceiptNo(): Promise<string> {
  const prefix = `BIKIE-${new Date().getFullYear()}-`;
  const last = await prisma.membershipInvoice.findFirst({
    where: { receiptNo: { startsWith: prefix } },
    orderBy: { receiptNo: "desc" },
    select: { receiptNo: true },
  });
  const lastSeq = last ? parseInt(last.receiptNo.slice(prefix.length), 10) : 0;
  return `${prefix}${String(lastSeq + 1).padStart(6, "0")}`;
}

async function findExistingFor(input: CreateInvoiceInput): Promise<InvoiceRow | null> {
  const or: Array<Record<string, string>> = [];
  if (input.userMembershipId) or.push({ userMembershipId: input.userMembershipId });
  if (input.partnerMembershipId) or.push({ partnerMembershipId: input.partnerMembershipId });
  if (input.razorpayPaymentId) or.push({ razorpayPaymentId: input.razorpayPaymentId });
  if (input.paymentId) or.push({ paymentId: input.paymentId });
  if (or.length === 0) return null;
  return prisma.membershipInvoice.findFirst({ where: { OR: or } });
}

/**
 * Idempotent: if an invoice already exists for this membership row or payment reference it is
 * returned unchanged (a replayed `/purchase`, ADR-069). Otherwise a new receipt is minted,
 * retrying only on a `receiptNo` race.
 */
export async function createInvoice(input: CreateInvoiceInput): Promise<InvoiceDetailDTO> {
  const existing = await findExistingFor(input);
  if (existing) return toDetail(existing, "ONE_TIME", null);

  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const inv = await prisma.membershipInvoice.create({
        data: {
          receiptNo: await nextReceiptNo(),
          userId: input.userId,
          accountType: input.accountType,
          userMembershipId: input.userMembershipId ?? null,
          partnerMembershipId: input.partnerMembershipId ?? null,
          planId: input.planId,
          planName: input.planName,
          amount: input.amount,
          currency: input.currency ?? "INR",
          durationDays: input.durationDays,
          membershipStartDate: input.membershipStartDate,
          membershipEndDate: input.membershipEndDate,
          customerName: input.customerName,
          customerPhone: input.customerPhone ?? null,
          paymentId: input.paymentId ?? null,
          razorpayPaymentId: input.razorpayPaymentId ?? null,
          razorpayOrderId: input.razorpayOrderId ?? null,
          paidAt: input.paidAt,
        },
      });
      return toDetail(inv, "ONE_TIME", null);
    } catch (err) {
      if (isUniqueViolation(err)) {
        // Either another request already invoiced this exact activation/payment (return it),
        // or a plain `receiptNo` collision (retry with a freshly recomputed sequence).
        const now = await findExistingFor(input);
        if (now) return toDetail(now, "ONE_TIME", null);
        continue;
      }
      throw err;
    }
  }
  throw new Error("[billing.repository] could not allocate a unique receipt number after 6 attempts");
}

/** Shared by `createRecurringInvoice` and `findByIdForUser` — resolves this one invoice's
 * `paymentType`/`subscription` via the same `paymentTypesFor` every other reader uses (a single
 * row is just a one-element bulk call), so a subscription's renewal count / "is this the
 * authorization charge" determination is identical everywhere, never a second implementation. */
async function detailForRow(inv: InvoiceRowWithSubscription): Promise<InvoiceDetailDTO> {
  const types = await paymentTypesFor([inv]);
  const t = types.get(inv.id)!;
  return toDetail(inv, t.paymentType, t.subscription);
}

/**
 * Recurring Razorpay Subscriptions (ADR-093-style additive change) — a SEPARATE creation path
 * from `createInvoice` above, deliberately NOT reusing it: `createInvoice`'s idempotency check
 * (`findExistingFor`) treats "an invoice already exists for this membership row" as "this is a
 * replay, don't create another" — correct for the one-time flow (one membership row = one
 * payment = one invoice, forever), but wrong here, where the SAME membership row (Rider
 * `UserMembership` ₹149/year, or Service Provider `PartnerMembership` ₹99/month — pass
 * `userMembershipId` or `partnerMembershipId`, never both) legitimately accumulates one new
 * invoice per recurring charge. This function's idempotency is keyed ONLY on `razorpayPaymentId`
 * (Razorpay guarantees it globally unique per charge) — never on the membership id — so a webhook
 * retry for the same charge returns the existing invoice, but the next period's genuinely
 * different charge always gets its own. The previous invoice is never touched either way. Same
 * receipt-numbering/retry-on-collision behavior as `createInvoice`.
 */
export async function createRecurringInvoice(input: CreateInvoiceInput & { razorpayPaymentId: string }): Promise<InvoiceDetailDTO> {
  const existing = await prisma.membershipInvoice.findUnique({
    where: { razorpayPaymentId: input.razorpayPaymentId },
    include: membershipPaymentTypeInclude,
  });
  if (existing) return detailForRow(existing);

  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const inv = await prisma.membershipInvoice.create({
        data: {
          receiptNo: await nextReceiptNo(),
          userId: input.userId,
          accountType: input.accountType,
          userMembershipId: input.userMembershipId ?? null,
          partnerMembershipId: input.partnerMembershipId ?? null,
          planId: input.planId,
          planName: input.planName,
          amount: input.amount,
          currency: input.currency ?? "INR",
          durationDays: input.durationDays,
          membershipStartDate: input.membershipStartDate,
          membershipEndDate: input.membershipEndDate,
          customerName: input.customerName,
          customerPhone: input.customerPhone ?? null,
          paymentId: input.paymentId ?? null,
          razorpayPaymentId: input.razorpayPaymentId,
          razorpayOrderId: input.razorpayOrderId ?? null,
          paidAt: input.paidAt,
        },
        include: membershipPaymentTypeInclude,
      });
      return detailForRow(inv);
    } catch (err) {
      if (isUniqueViolation(err)) {
        const now = await prisma.membershipInvoice.findUnique({
          where: { razorpayPaymentId: input.razorpayPaymentId },
          include: membershipPaymentTypeInclude,
        });
        if (now) return detailForRow(now);
        continue;
      }
      throw err;
    }
  }
  throw new Error("[billing.repository] could not allocate a unique receipt number after 6 attempts (recurring)");
}

/** Newest first. Scoped to one user — the route never accepts a userId from the client. */
export async function listForUser(userId: string): Promise<InvoiceSummaryDTO[]> {
  const rows = await prisma.membershipInvoice.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: membershipPaymentTypeInclude,
  });
  const types = await paymentTypesFor(rows);
  return rows.map((row) => toSummary(row, types.get(row.id)!.paymentType));
}

/** Returns `null` both when the invoice does not exist and when it belongs to another user —
 * the caller maps both to 404, so invoice ids can't be probed. */
export async function findByIdForUser(id: string, userId: string): Promise<InvoiceDetailDTO | null> {
  const inv = await prisma.membershipInvoice.findUnique({ where: { id }, include: membershipPaymentTypeInclude });
  if (!inv || inv.userId !== userId) return null;
  return detailForRow(inv);
}

/** Stamps the "confirmation SMS delivered" marker once. No-op if already set (so a retry that
 * races a first success can't move the timestamp). */
export async function markConfirmationSmsSent(invoiceId: string): Promise<void> {
  await prisma.membershipInvoice.updateMany({
    where: { id: invoiceId, confirmationSmsSentAt: null },
    data: { confirmationSmsSentAt: new Date() },
  });
}

// --- Admin financial reporting (ADR-076) ---------------------------------------------------
// Every figure below comes from `MembershipInvoice` snapshot columns, so historic amounts are
// always what was actually paid at the time — never recomputed from a plan's current price.

export type AdminTransactionFilters = {
  accountType?: "RIDER" | "SERVICE_PROVIDER";
  status?: "PAID" | "REFUNDED";
  planId?: string;
  /** paidAt >= from */
  from?: Date;
  /** paidAt <= to */
  to?: Date;
  /** case-insensitive contains across receiptNo / customerName / customerPhone /
   * razorpayPaymentId / razorpayOrderId / paymentId */
  search?: string;
};

function transactionWhere(f: AdminTransactionFilters): Prisma.MembershipInvoiceWhereInput {
  const where: Prisma.MembershipInvoiceWhereInput = {};
  if (f.accountType) where.accountType = f.accountType;
  if (f.status) where.status = f.status;
  if (f.planId) where.planId = f.planId;
  if (f.from || f.to) {
    where.paidAt = {};
    if (f.from) where.paidAt.gte = f.from;
    if (f.to) where.paidAt.lte = f.to;
  }
  const q = f.search?.trim();
  if (q) {
    where.OR = [
      { receiptNo: { contains: q, mode: "insensitive" } },
      { customerName: { contains: q, mode: "insensitive" } },
      { customerPhone: { contains: q } },
      { razorpayPaymentId: { contains: q } },
      { razorpayOrderId: { contains: q } },
      { paymentId: { contains: q } },
    ];
  }
  return where;
}

function toAdminTransaction(
  inv: InvoiceRow,
  paymentType: InvoicePaymentTypeDTO,
  subscription: InvoiceSubscriptionStateDTO | null,
): AdminTransactionDTO {
  return {
    id: inv.id,
    receiptNo: inv.receiptNo,
    userId: inv.userId,
    customerName: inv.customerName,
    customerPhone: inv.customerPhone,
    accountType: inv.accountType as AdminTransactionDTO["accountType"],
    planId: inv.planId,
    planName: inv.planName,
    amount: inv.amount.toNumber(),
    currency: inv.currency,
    status: inv.status as AdminTransactionDTO["status"],
    paymentId: inv.paymentId,
    razorpayPaymentId: inv.razorpayPaymentId,
    razorpayOrderId: inv.razorpayOrderId,
    paidAt: inv.paidAt.toISOString(),
    membershipStartDate: inv.membershipStartDate.toISOString(),
    membershipEndDate: inv.membershipEndDate.toISOString(),
    durationDays: inv.durationDays,
    confirmationSmsSentAt: inv.confirmationSmsSentAt ? inv.confirmationSmsSentAt.toISOString() : null,
    createdAt: inv.createdAt.toISOString(),
    paymentType,
    subscription,
  };
}

/** Server-side paginated + filtered transaction list, newest or oldest first. */
export async function listTransactionsForAdmin(
  filters: AdminTransactionFilters,
  opts: { page: number; pageSize: number; sort: "newest" | "oldest" },
): Promise<{ transactions: AdminTransactionDTO[]; total: number }> {
  const where = transactionWhere(filters);
  const [rows, total] = await Promise.all([
    prisma.membershipInvoice.findMany({
      where,
      orderBy: { paidAt: opts.sort === "oldest" ? "asc" : "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
      include: membershipPaymentTypeInclude,
    }),
    prisma.membershipInvoice.count({ where }),
  ]);
  const types = await paymentTypesFor(rows);
  return {
    transactions: rows.map((row) => {
      const t = types.get(row.id)!;
      return toAdminTransaction(row, t.paymentType, t.subscription);
    }),
    total,
  };
}

/** Unpaginated, for CSV export — caller applies `MAX_ADMIN_CSV_ROWS`. */
export async function listAllTransactionsForAdmin(
  filters: AdminTransactionFilters,
  opts: { sort: "newest" | "oldest"; limit: number },
): Promise<AdminTransactionDTO[]> {
  const rows = await prisma.membershipInvoice.findMany({
    where: transactionWhere(filters),
    orderBy: { paidAt: opts.sort === "oldest" ? "asc" : "desc" },
    take: opts.limit,
    include: membershipPaymentTypeInclude,
  });
  const types = await paymentTypesFor(rows);
  return rows.map((row) => {
    const t = types.get(row.id)!;
    return toAdminTransaction(row, t.paymentType, t.subscription);
  });
}

export async function getTransactionForAdmin(id: string): Promise<AdminTransactionDTO | null> {
  const inv = await prisma.membershipInvoice.findUnique({ where: { id }, include: membershipPaymentTypeInclude });
  if (!inv) return null;
  const types = await paymentTypesFor([inv]);
  const t = types.get(inv.id)!;
  return toAdminTransaction(inv, t.paymentType, t.subscription);
}

/** Distinct (planId, planName) pairs across all recorded transactions — powers the filter menu. */
export async function listTransactionPlanFacets(): Promise<{ planId: string; planName: string }[]> {
  const rows = await prisma.membershipInvoice.findMany({
    distinct: ["planId"],
    select: { planId: true, planName: true },
    orderBy: { planName: "asc" },
  });
  return rows;
}

function dec(v: Prisma.Decimal | null | undefined): number {
  return v ? Number(v) : 0;
}

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Aggregated revenue + membership report for the admin Reports page. `from`/`to` bound the
 * range-scoped figures; the rolling `revenue.{today,thisWeek,thisMonth,thisYear}` totals and the
 * all-time / live-membership counts ignore the range by design. */
export async function getRevenueReport(range: {
  from: Date;
  to: Date;
  key: string;
}): Promise<AdminRevenueReportDTO> {
  const now = new Date();
  const paid = (extra: Prisma.MembershipInvoiceWhereInput = {}) =>
    prisma.membershipInvoice.aggregate({
      where: { status: "PAID", ...extra },
      _sum: { amount: true },
      _count: true,
    });

  const rangeWhere = { paidAt: { gte: range.from, lte: range.to } };
  const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [
    totalAgg,
    todayAgg,
    weekAgg,
    monthAgg,
    yearAgg,
    inRangeAgg,
    refundedInRangeAgg,
    byAccountTypeRows,
    byPlanRows,
    byStatusRows,
    seriesRows,
    activeRider,
    activeServiceProvider,
    newInRange,
    expiredRider,
    expiredSp,
    expiringRider,
    expiringSp,
  ] = await Promise.all([
    paid(),
    paid({ paidAt: { gte: startOfUtcDay(now) } }),
    paid({ paidAt: { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) } }),
    paid({ paidAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) } }),
    paid({ paidAt: { gte: new Date(Date.UTC(now.getUTCFullYear(), 0, 1)) } }),
    paid(rangeWhere),
    prisma.membershipInvoice.aggregate({
      where: { status: "REFUNDED", ...rangeWhere },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.membershipInvoice.groupBy({
      by: ["accountType"],
      where: { status: "PAID", ...rangeWhere },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.membershipInvoice.groupBy({
      by: ["planId", "planName"],
      where: { status: "PAID", ...rangeWhere },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.membershipInvoice.groupBy({
      by: ["status"],
      where: rangeWhere,
      _sum: { amount: true },
      _count: true,
    }),
    prisma.membershipInvoice.findMany({
      where: rangeWhere,
      select: { paidAt: true, amount: true, status: true },
    }),
    prisma.userMembership.count({ where: { status: "ACTIVE", endDate: { gte: now } } }),
    prisma.partnerMembership.count({ where: { status: "ACTIVE", endDate: { gte: now } } }),
    prisma.membershipInvoice.count({ where: { createdAt: { gte: range.from, lte: range.to } } }),
    prisma.userMembership.count({ where: { endDate: { gte: range.from, lte: range.to } } }),
    prisma.partnerMembership.count({ where: { endDate: { gte: range.from, lte: range.to } } }),
    prisma.userMembership.count({ where: { status: "ACTIVE", endDate: { gte: now, lte: soon } } }),
    prisma.partnerMembership.count({ where: { status: "ACTIVE", endDate: { gte: now, lte: soon } } }),
  ]);

  const dayMap = new Map<string, { revenue: number; count: number }>();
  for (const r of seriesRows) {
    const key = r.paidAt.toISOString().slice(0, 10);
    const cur = dayMap.get(key) ?? { revenue: 0, count: 0 };
    if (r.status === "PAID") {
      cur.revenue += Number(r.amount);
      cur.count += 1;
    }
    dayMap.set(key, cur);
  }
  const timeSeries = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => ({ date, revenue: d.revenue, count: d.count }));

  const byStatus = (["PAID", "REFUNDED"] as const).map((status) => {
    const row = byStatusRows.find((r) => r.status === status);
    return { status, count: row?._count ?? 0, amount: dec(row?._sum.amount) };
  });

  return {
    range: { from: range.from.toISOString(), to: range.to.toISOString(), key: range.key },
    revenue: {
      total: dec(totalAgg._sum.amount),
      today: dec(todayAgg._sum.amount),
      thisWeek: dec(weekAgg._sum.amount),
      thisMonth: dec(monthAgg._sum.amount),
      thisYear: dec(yearAgg._sum.amount),
      inRange: dec(inRangeAgg._sum.amount),
    },
    counts: {
      paidAllTime: totalAgg._count,
      paidInRange: inRangeAgg._count,
      refundedInRange: refundedInRangeAgg._count,
    },
    refunds: { count: refundedInRangeAgg._count, amount: dec(refundedInRangeAgg._sum.amount) },
    byAccountType: byAccountTypeRows.map((r) => ({
      accountType: r.accountType as "RIDER" | "SERVICE_PROVIDER",
      revenue: dec(r._sum.amount),
      count: r._count,
    })),
    byPlan: byPlanRows
      .map((r) => ({
        planId: r.planId,
        planName: r.planName,
        revenue: dec(r._sum.amount),
        count: r._count,
      }))
      .sort((a, b) => b.revenue - a.revenue),
    byStatus,
    memberships: {
      activeRider,
      activeServiceProvider,
      newInRange,
      expiredInRange: expiredRider + expiredSp,
      expiringSoon: expiringRider + expiringSp,
    },
    timeSeries,
  };
}
