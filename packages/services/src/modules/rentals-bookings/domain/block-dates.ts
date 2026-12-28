/**
 * ADR-116 — owner-blocked dates are whole days in India time. The client sends calendar days
 * ("2027-01-10" to "2027-01-12", both inclusive); they are stored as `[start, end)` instants at
 * midnight IST, the same half-open shape bookings use, so one overlap rule covers both.
 */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_BLOCK_DAYS = 365;

/** Midnight India time (UTC+05:30, no daylight saving) at the start of `day`. */
export function istMidnight(day: string): Date {
  return new Date(`${day}T00:00:00+05:30`);
}

/** Today's calendar day in India, as YYYY-MM-DD. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export type BlockRangeResult =
  | { ok: true; startDate: Date; endDate: Date }
  | { ok: false; reason: "INVALID_DATES" | "IN_THE_PAST" | "TOO_LONG" };

export function blockRangeFromDays(startDay: string, endDay: string, now: Date = new Date()): BlockRangeResult {
  if (!DAY.test(startDay) || !DAY.test(endDay)) return { ok: false, reason: "INVALID_DATES" };
  const startDate = istMidnight(startDay);
  const lastDay = istMidnight(endDay);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(lastDay.getTime())) return { ok: false, reason: "INVALID_DATES" };
  // Reject rollovers like 2027-02-30 that `Date` silently turns into March.
  if (istToday(startDate) !== startDay || istToday(lastDay) !== endDay) return { ok: false, reason: "INVALID_DATES" };
  if (lastDay < startDate) return { ok: false, reason: "INVALID_DATES" };
  if (startDay < istToday(now)) return { ok: false, reason: "IN_THE_PAST" };
  const endDate = new Date(lastDay.getTime() + 24 * 60 * 60 * 1000);
  const days = Math.round((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000));
  if (days > MAX_BLOCK_DAYS) return { ok: false, reason: "TOO_LONG" };
  return { ok: true, startDate, endDate };
}

/** The instant a paper valid "until `day`" stops being valid: the next midnight in India.
 * Null for a malformed or impossible day (e.g. 2027-02-30). */
export function istDayEnd(day: string): Date | null {
  if (!DAY.test(day)) return null;
  const start = istMidnight(day);
  if (Number.isNaN(start.getTime()) || istToday(start) !== day) return null;
  return new Date(start.getTime() + 24 * 60 * 60 * 1000);
}
