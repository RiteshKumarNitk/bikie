/**
 * ADR-117 — booking times, accept deadline and the rider's price, in one place so the quote the
 * rider sees and the booking the server creates can never disagree.
 *
 * Bookings are half-open `[start, end)` instants (same as ADR-116 blocks). Older app versions send
 * whole days (midnight India time to midnight India time); newer clients send real date-times.
 */
import { istMidnight, istToday } from "./block-dates";
import { rentalDaysBetween } from "./pricing";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** An owner has this long to accept a request — but never past the pickup time itself. */
export const ACCEPT_WINDOW_MS = 2 * HOUR;
/** How far ahead a booking may start. */
export const MAX_BOOK_AHEAD_DAYS = 365;

export const CANCELLATION_RULE =
  "Pay at the shop at pickup: rent plus a refundable security deposit. Nothing is charged in the app, so you can cancel free of charge any time before pickup.";

export type WindowProblem = "INVALID_DATES" | "IN_THE_PAST" | "TOO_FAR_AHEAD";

/** Basic sanity of a requested window. "In the past" means before today (India time): an older
 * app booking "today" sends today's midnight, which must keep working. */
export function checkBookingWindow(start: Date, end: Date, now: Date = new Date()): WindowProblem | null {
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return "INVALID_DATES";
  if (start < istMidnight(istToday(now))) return "IN_THE_PAST";
  if (start.getTime() > now.getTime() + MAX_BOOK_AHEAD_DAYS * DAY) return "TOO_FAR_AHEAD";
  return null;
}

/** When a PENDING request times out: 2 hours from now, or the pickup time if that is sooner.
 * A pickup already in the past (an older app's "today" at midnight) gets the full 2 hours. */
export function acceptDeadline(now: Date, start: Date): Date {
  const twoHours = new Date(now.getTime() + ACCEPT_WINDOW_MS);
  if (start <= now) return twoHours;
  return start < twoHours ? start : twoHours;
}

/** True when both ends sit exactly on midnight India time — an older app's whole-day booking,
 * which has no real pickup/return time. Time-of-day reminders are skipped for those. */
export function isWholeDayRange(start: Date, end: Date): boolean {
  const atIstMidnight = (d: Date) => istMidnight(istToday(d)).getTime() === d.getTime();
  return atIstMidnight(start) && atIstMidnight(end);
}

export type BookingRules = {
  kmLimitPerDay: number | null;
  extraKmRate: number | null;
  lateChargePerHour: number | null;
  helmetCount: number | null;
};

export type PriceBreakdown = {
  rentalDays: number;
  dailyRate: number;
  rentalTotal: number;
  securityDeposit: number;
  payableAtPickup: number;
};

export function priceFor(dailyRate: number, securityDeposit: number, start: Date, end: Date): PriceBreakdown {
  // Each started 24 hours is one rental day (25 hours = 2 days); at least 1.
  const rentalDays = rentalDaysBetween(start, end);
  const rentalTotal = Math.round(dailyRate * rentalDays * 100) / 100;
  return {
    rentalDays,
    dailyRate,
    rentalTotal,
    securityDeposit,
    payableAtPickup: Math.round((rentalTotal + securityDeposit) * 100) / 100,
  };
}

/** Sorts and joins overlapping or touching ranges so the calendar gets the fewest busy spans. */
export function mergeRanges(ranges: { start: Date; end: Date }[]): { start: Date; end: Date }[] {
  const sorted = [...ranges].sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: { start: Date; end: Date }[] = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (last && r.start.getTime() <= last.end.getTime()) {
      if (r.end > last.end) last.end = r.end;
    } else {
      merged.push({ start: r.start, end: r.end });
    }
  }
  return merged;
}

const IST_DAY = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
const IST_DAY_TIME = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const IST_TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

/** "5 Jan, 10:00 am" (or "5 Jan" for an older app's whole-day booking) for notification text. */
export function formatIst(d: Date, wholeDay = false): string {
  return (wholeDay ? IST_DAY : IST_DAY_TIME).format(d);
}

export function formatIstTime(d: Date): string {
  return IST_TIME.format(d);
}

/** "5 Jan, 10:00 am → 7 Jan, 6:00 pm", or "5 Jan → 7 Jan" for an older app's whole-day booking
 * (the same two dates that app shows the rider). */
export function formatBookingWindow(start: Date, end: Date): string {
  const wholeDay = isWholeDayRange(start, end);
  return `${formatIst(start, wholeDay)} → ${formatIst(end, wholeDay)}`;
}
