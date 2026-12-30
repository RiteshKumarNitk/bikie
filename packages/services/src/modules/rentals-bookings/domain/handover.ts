import { randomInt, timingSafeEqual } from "node:crypto";

/** ADR-119 — wrong pickup codes allowed before the form locks. */
export const PICKUP_OTP_MAX_ATTEMPTS = 5;
/** ADR-119 — how long the handover form stays locked after the last wrong code. */
export const PICKUP_OTP_LOCK_MS = 15 * 60_000;
const HOUR = 3_600_000;

/** A random 4-digit code, zero-padded ("0042"). */
export function generatePickupOtp(): string {
  return randomInt(0, 10_000).toString().padStart(4, "0");
}

/** Constant-time comparison, so response timing says nothing about how many digits matched. */
export function pickupOtpMatches(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The current month in India time as "YYYY-MM", and the [start, end) instants of a month. */
export function istMonth(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * HOUR).toISOString().slice(0, 7);
}

export function istMonthRange(month: string): { from: Date; to: Date } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const year = Number(m[1]);
  const mon = Number(m[2]);
  const offset = 5.5 * HOUR;
  const from = new Date(Date.UTC(year, mon - 1, 1) - offset);
  const to = new Date(Date.UTC(year, mon, 1) - offset);
  return { from, to };
}
