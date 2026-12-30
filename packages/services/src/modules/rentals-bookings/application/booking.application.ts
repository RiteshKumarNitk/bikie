import type { BikeAvailabilityDTO, BookingDTO, BookingQuoteDTO } from "@bikie/types";
import type { CreateBookingInput } from "@bikie/validation";
import { istMidnight, istToday } from "../domain/block-dates";
import {
  CANCELLATION_RULE,
  MAX_BOOK_AHEAD_DAYS,
  acceptDeadline,
  checkBookingWindow,
  formatBookingWindow,
  formatIst,
  formatIstTime,
  isWholeDayRange,
  mergeRanges,
  priceFor,
  type BookingRules,
} from "../domain/booking-window";
import { generatePickupOtp } from "../domain/handover";
import { isWithinRentalDays } from "../domain/listing-rules";
import { initialBookingStatus } from "../domain/pricing";
import type { BikeForBooking, BookingReminderKind, RentalsBookingsPorts } from "../ports";
import { createBookingTeller } from "./notify";

export type CreateBookingResult =
  | { ok: true; booking: BookingDTO }
  | {
      ok: false;
      reason:
        | "BIKE_NOT_FOUND"
        | "INVALID_DATES"
        | "BIKE_UNAVAILABLE"
        // --- ADR-117 ---
        | "IN_THE_PAST"
        | "TOO_FAR_AHEAD"
        | "OWN_BIKE"
        | "LICENCE_NOT_CONFIRMED";
    }
  | { ok: false; reason: "RENTAL_DAYS_OUT_OF_RANGE"; minRentalDays: number; maxRentalDays: number | null };

export type QuoteResult = { ok: true; quote: BookingQuoteDTO } | { ok: false; reason: "BIKE_NOT_FOUND" };

const NO_RULES: BookingRules = { kmLimitPerDay: null, extraKmRate: null, lateChargePerHour: null, helmetCount: null };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** ADR-117 — owners are reminded about papers expiring within this many days. */
export const PAPER_REMINDER_DAYS = 15;

const PAPER_LABEL: Record<string, string> = { INSURANCE: "insurance", PUC: "PUC certificate", PERMIT: "permit", RC: "RC" };

type Problem = Exclude<CreateBookingResult, { ok: true }>;

/** ADR-117 — every check a booking request must pass before the locked insert, shared by the
 * quote and the real booking so they can't disagree. Returns the price when it passes. */
function evaluate(bike: BikeForBooking, userId: string | null, start: Date, end: Date, now: Date) {
  const windowProblem = checkBookingWindow(start, end, now);
  if (windowProblem) return { problem: { ok: false, reason: windowProblem } as Problem };
  if (userId && bike.ownerId && bike.ownerId === userId) return { problem: { ok: false, reason: "OWN_BIKE" } as Problem };
  // ADR-116: the owner's min/max rental length. Older bikes have 1 and no max, so nothing changes for them.
  const minRentalDays = bike.minRentalDays ?? 1;
  const maxRentalDays = bike.maxRentalDays ?? null;
  const price = priceFor(bike.pricePerDay, bike.securityDeposit ?? 0, start, end);
  if (!isWithinRentalDays(price.rentalDays, minRentalDays, maxRentalDays)) {
    return { problem: { ok: false, reason: "RENTAL_DAYS_OUT_OF_RANGE", minRentalDays, maxRentalDays } as Problem };
  }
  return { price, minRentalDays, maxRentalDays };
}

export function createBookingApplication(ports: RentalsBookingsPorts) {
  const tell = createBookingTeller(ports);

  return {
    /** ADR-119: a CONFIRMED booking without a pickup code (an admin confirmed it by hand) gets
     * one the moment its rider looks, so the rider always has a code to show at the shop. */
    async getForUser(userId: string, status?: string) {
      await ports.handovers
        .ensurePickupOtps(userId, generatePickupOtp)
        .catch((err) => console.error(`PICKUP_OTP_ENSURE_FAILED userId=${userId} error=${String(err).slice(0, 200)}`));
      return ports.bookings.findByUser(userId, status);
    },

    getForPartner(ownerId: string) {
      return ports.bookings.findForPartner(ownerId);
    },

    /** ADR-117 — the price and availability the rider sees before booking. `userId` is optional:
     * the web shows prices before login. */
    async quote(
      input: { bikeId: string; startDate: string; endDate: string },
      userId: string | null,
      now: Date = new Date(),
    ): Promise<QuoteResult> {
      const bike = await ports.bikes.findForBooking(input.bikeId);
      if (!bike) return { ok: false, reason: "BIKE_NOT_FOUND" };
      const start = new Date(input.startDate);
      const end = new Date(input.endDate);
      const result = evaluate(bike, userId, start, end, now);
      const price = result.price ?? priceFor(bike.pricePerDay, bike.securityDeposit ?? 0, start, end);
      let unavailableReason: BookingQuoteDTO["unavailableReason"] = null;
      if (result.problem) {
        unavailableReason = result.problem.reason as BookingQuoteDTO["unavailableReason"];
      } else {
        const busy = await ports.bookings.findBusyRanges(bike.id, start, end);
        if (busy.length > 0) unavailableReason = "BIKE_UNAVAILABLE";
      }
      const validDates = !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end > start;
      return {
        ok: true,
        quote: {
          available: unavailableReason === null,
          unavailableReason,
          rentalDays: validDates ? price.rentalDays : 0,
          dailyRate: bike.pricePerDay,
          rentalTotal: validDates ? price.rentalTotal : 0,
          securityDeposit: price.securityDeposit,
          deliveryCharge: bike.deliveryCharge ?? null,
          payableAtPickup: validDates ? price.payableAtPickup : 0,
          minRentalDays: bike.minRentalDays ?? 1,
          maxRentalDays: bike.maxRentalDays ?? null,
          instantBooking: bike.instantBooking,
          cancellationRule: CANCELLATION_RULE,
          rules: bike.rules ?? NO_RULES,
        },
      };
    },

    /** ADR-117 — the bike page calendar: busy spans from today (India time) for a year. */
    async availability(slug: string, now: Date = new Date()): Promise<BikeAvailabilityDTO | null> {
      const bikeId = await ports.bikes.findPublicIdBySlug(slug);
      if (!bikeId) return null;
      const from = istMidnight(istToday(now));
      const to = new Date(from.getTime() + (MAX_BOOK_AHEAD_DAYS + 31) * DAY);
      const busy = mergeRanges(await ports.bookings.findBusyRanges(bikeId, from, to));
      return {
        bikeId,
        from: from.toISOString(),
        to: to.toISOString(),
        busy: busy.map((r) => ({ start: r.start.toISOString(), end: r.end.toISOString() })),
      };
    },

    async create(userId: string, input: CreateBookingInput, now: Date = new Date()): Promise<CreateBookingResult> {
      const bike = await ports.bikes.findForBooking(input.bikeId);
      if (!bike) return { ok: false, reason: "BIKE_NOT_FOUND" };
      // ADR-117: older app versions don't send the tick; an explicit "no" is refused.
      if (input.licenceConfirmed === false) return { ok: false, reason: "LICENCE_NOT_CONFIRMED" };

      const startDate = new Date(input.startDate);
      const endDate = new Date(input.endDate);
      const result = evaluate(bike, userId, startDate, endDate, now);
      if (result.problem) return result.problem;
      const { price } = result;

      const status = initialBookingStatus(bike.instantBooking);
      const acceptBy = status === "PENDING" ? acceptDeadline(now, startDate) : null;

      const booking = await ports.bookings.createIfAvailable({
        userId,
        bikeId: input.bikeId,
        startDate,
        endDate,
        pickupCity: input.pickupCity,
        totalPrice: price.rentalTotal,
        status,
        dailyRate: price.dailyRate,
        rentalDays: price.rentalDays,
        securityDeposit: price.securityDeposit,
        rulesSnapshot: bike.rules ?? NO_RULES,
        acceptBy,
        licenceConfirmedAt: input.licenceConfirmed ? now : null,
        // ADR-119: an instant booking is CONFIRMED straight away, so it gets its pickup code now.
        pickupOtp: status === "CONFIRMED" ? generatePickupOtp() : null,
      });
      if (!booking) return { ok: false, reason: "BIKE_UNAVAILABLE" };

      const notice = await ports.bookingStatus.findNotice(booking.id).catch(() => null);
      if (notice?.ownerId) {
        const window = formatBookingWindow(startDate, endDate);
        if (status === "PENDING" && acceptBy) {
          await tell(
            notice.ownerId,
            "BOOKING_REQUESTED",
            "New booking request",
            `${notice.renterName} wants ${notice.bikeName} for ${window}. Accept by ${formatIst(acceptBy)} or it is cancelled automatically.`,
            "partner_booking",
            booking.id,
          );
        } else {
          await tell(
            notice.ownerId,
            "BOOKING_REQUESTED",
            "New booking",
            `${notice.renterName} booked ${notice.bikeName} for ${window}.`,
            "partner_booking",
            booking.id,
          );
        }
      }
      return { ok: true, booking };
    },

    /** ADR-117 — the five-minute rental job: time out unanswered requests, send pickup/return
     * reminders and late-return notices, and warn owners about papers expiring soon. Every send
     * is claimed first, so overlapping runs never double-send. */
    async runScheduledTasks(now: Date = new Date()) {
      const counts = { expired: 0, pickupReminders: 0, returnReminders: 0, lateNotices: 0, paperReminders: 0 };

      for (const id of await ports.bookingTasks.findExpiredPendingIds(now)) {
        if (!(await ports.bookingTasks.expirePending(id, now))) continue;
        counts.expired++;
        const n = await ports.bookingStatus.findNotice(id).catch(() => null);
        if (!n) continue;
        const window = formatBookingWindow(n.startDate, n.endDate);
        await tell(
          n.renterId,
          "BOOKING_EXPIRED",
          "Booking request expired",
          `The shop didn't confirm ${n.bikeName} for ${window} in time, so the request was cancelled. Nothing was charged. Try another bike.`,
          "booking",
          id,
        );
        await tell(
          n.ownerId,
          "BOOKING_EXPIRED",
          "Booking request expired",
          `${n.renterName}'s request for ${n.bikeName} (${window}) wasn't accepted in time, so it was cancelled.`,
          "partner_booking",
          id,
        );
      }

      const kinds: BookingReminderKind[] = ["PICKUP", "RETURN", "LATE"];
      for (const kind of kinds) {
        for (const b of await ports.bookingTasks.findDueReminders(kind, now)) {
          if (!(await ports.bookingTasks.claimReminder(b.id, kind, now))) continue;
          const wholeDay = isWholeDayRange(b.startDate, b.endDate);
          if (kind === "PICKUP") {
            // Booked less than a day before pickup: they just got the confirmation; skip.
            if (b.startDate.getTime() - b.createdAt.getTime() < DAY) continue;
            const when = formatIst(b.startDate, wholeDay);
            await tell(
              b.renterId,
              "BOOKING_REMINDER",
              "Pickup reminder",
              `Your ${b.bikeName} pickup is on ${when}. Carry your driving licence and an ID.`,
              "booking",
              b.id,
            );
            await tell(b.ownerId, "BOOKING_REMINDER", "Pickup reminder", `${b.bikeName} is due for pickup on ${when}.`, "partner_booking", b.id);
            counts.pickupReminders++;
          } else if (wholeDay) {
            // Older app bookings carry no return time: no time-of-day reminder.
            continue;
          } else if (kind === "RETURN") {
            await tell(
              b.renterId,
              "BOOKING_REMINDER",
              "Return reminder",
              `Please return ${b.bikeName} by ${formatIstTime(b.endDate)} today.`,
              "booking",
              b.id,
            );
            counts.returnReminders++;
          } else {
            const due = formatIst(b.endDate);
            await tell(
              b.renterId,
              "BOOKING_LATE_RETURN",
              "Return overdue",
              `${b.bikeName} was due back on ${due}. Please return it; the shop's late charges may apply.`,
              "booking",
              b.id,
            );
            await tell(
              b.ownerId,
              "BOOKING_LATE_RETURN",
              "Return overdue",
              `${b.bikeName} was due back on ${due} and isn't marked returned yet.`,
              "partner_booking",
              b.id,
            );
            counts.lateNotices++;
          }
        }
      }

      const until = new Date(now.getTime() + PAPER_REMINDER_DAYS * DAY);
      for (const doc of await ports.bookingTasks.findDuePaperReminders(now, until)) {
        if (!(await ports.bookingTasks.claimPaperReminder(doc.id, now))) continue;
        // The stored instant is the next midnight after the "valid till" day (ADR-116).
        const lastValidDay = formatIst(new Date(doc.expiresAt.getTime() - 1), true);
        await tell(
          doc.ownerId,
          "BIKE_DOCUMENT_EXPIRING",
          "Bike paper expiring soon",
          `${doc.bikeName}'s ${PAPER_LABEL[doc.type] ?? doc.type} is valid till ${lastValidDay}. Upload the new one in Papers, or riders can't book this bike after that.`,
          "partner_bike",
          doc.bikeId,
        );
        counts.paperReminders++;
      }
      return counts;
    },
  };
}

export type BookingApplication = ReturnType<typeof createBookingApplication>;
