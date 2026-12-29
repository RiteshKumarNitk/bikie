"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { BikeAvailabilityDTO, BookingQuoteDTO } from "@bikie/types";
import { formatCurrency } from "@bikie/utils";
import { authClient } from "@/lib/auth-client";

/** ADR-117 — why a quote says no, in the rider's words. */
const UNAVAILABLE_TEXT: Record<NonNullable<BookingQuoteDTO["unavailableReason"]>, string> = {
  BIKE_UNAVAILABLE: "This bike is already booked for part of that time. Try other dates.",
  RENTAL_DAYS_OUT_OF_RANGE: "These dates are outside this bike's minimum or maximum rental length.",
  INVALID_DATES: "Return must be after pickup.",
  IN_THE_PAST: "Pickup can't be in the past.",
  TOO_FAR_AHEAD: "Bookings open up to a year ahead.",
  OWN_BIKE: "This is your own bike.",
};

const dateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** `YYYY-MM-DDTHH:mm` in the browser's own time zone, for a datetime-local input's `min`. */
function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * ADR-117 — the website's booking box: pick pickup and return date-times, see when the bike is
 * already taken, get the server's own price (rent + refundable deposit, paid at the shop), tick
 * the licence box and book. Replaces the earlier preview that booked nothing and added a made-up
 * 5% tax line.
 */
export function BookingCard({
  bikeId,
  bikeSlug,
  pricePerDay,
  securityDeposit,
  instantBooking,
  city,
}: {
  bikeId: string;
  bikeSlug: string;
  pricePerDay: number;
  securityDeposit: number;
  instantBooking: boolean;
  city: string;
}) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const [pickup, setPickup] = useState("");
  const [returnAt, setReturnAt] = useState("");
  const [licence, setLicence] = useState(false);
  const [busy, setBusy] = useState<BikeAvailabilityDTO["busy"]>([]);
  /** Bumped after a booking attempt so the busy list reloads. */
  const [availabilityVersion, setAvailabilityVersion] = useState(0);
  /** The latest quote answer, tagged with the pickup|return it was for, so a stale answer for
   * old dates is never shown against new ones. */
  const [quoteState, setQuoteState] = useState<{ key: string; quote?: BookingQuoteDTO; error?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [booked, setBooked] = useState<"CONFIRMED" | "PENDING" | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/bikes/${encodeURIComponent(bikeSlug)}/availability`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ availability: BikeAvailabilityDTO }>) : null))
      .then((data) => {
        if (!cancelled && data) setBusy(data.availability.busy);
      })
      // The calendar is a convenience; the server still refuses clashing dates.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [bikeSlug, availabilityVersion]);

  const { start, end, rangeReady } = useMemo(() => {
    const s = pickup ? new Date(pickup) : null;
    const e = returnAt ? new Date(returnAt) : null;
    return { start: s, end: e, rangeReady: Boolean(s && e && e > s) };
  }, [pickup, returnAt]);
  const quoteKey = `${pickup}|${returnAt}`;

  /** Clashes the rider can see before asking the server. */
  const clash = useMemo(() => {
    if (!start || !end || !rangeReady) return null;
    return busy.find((b) => new Date(b.start) < end && new Date(b.end) > start) ?? null;
  }, [busy, start, end, rangeReady]);

  useEffect(() => {
    if (!rangeReady || !start || !end) return;
    const controller = new AbortController();
    const failed = { key: quoteKey, error: "Couldn't get a price for these dates. Try again." };
    const timer = setTimeout(() => {
      fetch("/api/bookings/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bikeId, startDate: start.toISOString(), endDate: end.toISOString() }),
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) return setQuoteState(failed);
          setQuoteState({ key: quoteKey, quote: ((await res.json()) as { quote: BookingQuoteDTO }).quote });
        })
        .catch((err: Error) => {
          if (err.name !== "AbortError") setQuoteState(failed);
        });
    }, 300);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [quoteKey, bikeId, rangeReady, start, end]);

  const current = quoteState?.key === quoteKey ? quoteState : null;
  const quote = current?.quote ?? null;
  const quoteError = current?.error ?? null;

  const unavailable = quote && !quote.available ? UNAVAILABLE_TEXT[quote.unavailableReason ?? "BIKE_UNAVAILABLE"] : null;
  const canBook = rangeReady && !clash && quote?.available === true && licence && !submitting;

  async function handleBook() {
    setMessage(null);
    if (!session) {
      router.push(`/login?next=/bikes/${bikeSlug}`);
      return;
    }
    if (!start || !end || !canBook) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bikeId,
          startDate: start.toISOString(),
          endDate: end.toISOString(),
          pickupCity: city,
          licenceConfirmed: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: unknown; booking?: { status: string } };
      if (!res.ok) {
        setMessage(typeof data.error === "string" ? data.error : "Couldn't book these dates. Check them and try again.");
        setAvailabilityVersion((v) => v + 1);
        return;
      }
      setBooked(data.booking?.status === "CONFIRMED" ? "CONFIRMED" : "PENDING");
      setAvailabilityVersion((v) => v + 1);
    } catch {
      setMessage("Network problem. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const upcomingBusy = busy.filter((b) => new Date(b.end) > new Date()).slice(0, 4);

  return (
    <div className="sticky top-24 rounded-3xl bg-card p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.06)]">
      <p className="text-2xl font-semibold">
        {formatCurrency(pricePerDay)}
        <span className="text-sm font-normal text-foreground/60"> / day</span>
      </p>
      <p className="mt-1 text-xs text-foreground/60">
        {instantBooking ? "Instant booking" : "The shop confirms within 2 hours"} · Pay at the shop
      </p>

      {booked ? (
        <div className="mt-5 rounded-2xl bg-accent/10 p-4 text-sm">
          <p className="font-semibold">{booked === "CONFIRMED" ? "Booking confirmed" : "Request sent"}</p>
          <p className="mt-1 text-foreground/70">
            {booked === "CONFIRMED"
              ? "The shop's address and phone are in your booking."
              : "The shop has 2 hours to accept. We'll notify you either way."}
          </p>
          <Link href="/dashboard/bookings" className="mt-3 inline-block font-medium text-accent-text hover:underline">
            View my bookings
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-1 gap-3">
            <div>
              <label htmlFor="booking-pickup" className="text-xs font-medium uppercase tracking-wide text-foreground/60">
                Pickup
              </label>
              <input
                id="booking-pickup"
                type="datetime-local"
                value={pickup}
                min={localInputValue(new Date())}
                onChange={(e) => setPickup(e.target.value)}
                className="mt-1 w-full rounded-xl border border-foreground/10 bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </div>
            <div>
              <label htmlFor="booking-return" className="text-xs font-medium uppercase tracking-wide text-foreground/60">
                Return
              </label>
              <input
                id="booking-return"
                type="datetime-local"
                value={returnAt}
                min={pickup || localInputValue(new Date())}
                onChange={(e) => setReturnAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-foreground/10 bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </div>
          </div>

          {upcomingBusy.length > 0 && (
            <div className="mt-4 text-xs text-foreground/60">
              <p className="font-medium">Already booked</p>
              <ul className="mt-1 space-y-0.5">
                {upcomingBusy.map((b) => (
                  <li key={b.start}>
                    {dateTime.format(new Date(b.start))} – {dateTime.format(new Date(b.end))}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {pickup && returnAt && !rangeReady && <p className="mt-3 text-xs text-red-600">Return must be after pickup.</p>}
          {clash && (
            <p className="mt-3 text-xs text-red-600">
              Booked from {dateTime.format(new Date(clash.start))} to {dateTime.format(new Date(clash.end))}. Pick other
              times.
            </p>
          )}
          {!clash && unavailable && <p className="mt-3 text-xs text-red-600">{unavailable}</p>}
          {quoteError && <p className="mt-3 text-xs text-red-600">{quoteError}</p>}

          {quote && quote.available && !clash && (
            <div className="mt-5 space-y-2 border-t border-foreground/10 pt-4 text-sm">
              <div className="flex justify-between">
                <span className="text-foreground/60">
                  {formatCurrency(quote.dailyRate)} × {quote.rentalDays} day{quote.rentalDays > 1 ? "s" : ""}
                </span>
                <span>{formatCurrency(quote.rentalTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-foreground/60">Security deposit (refundable)</span>
                <span>{formatCurrency(quote.securityDeposit)}</span>
              </div>
              <div className="flex justify-between border-t border-foreground/10 pt-2 font-semibold">
                <span>Pay at the shop at pickup</span>
                <span>{formatCurrency(quote.payableAtPickup)}</span>
              </div>
              {quote.deliveryCharge !== null && (
                <p className="text-xs text-foreground/60">
                  Delivery available for {formatCurrency(quote.deliveryCharge)}: arrange it with the shop.
                </p>
              )}
              <p className="text-xs text-foreground/60">{quote.cancellationRule}</p>
            </div>
          )}
          {!quote && rangeReady && !clash && !quoteError && (
            <p className="mt-4 text-xs text-foreground/60">Checking price… (about {formatCurrency(pricePerDay)} a day plus a {formatCurrency(securityDeposit)} refundable deposit)</p>
          )}

          <label className="mt-5 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={licence} onChange={(e) => setLicence(e.target.checked)} className="mt-1" />
            <span>I have a valid driving licence for this bike and will show it at pickup.</span>
          </label>

          <button
            type="button"
            onClick={handleBook}
            disabled={session ? !canBook : false}
            className="mt-5 w-full rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-white hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {!session ? "Log in to book" : submitting ? "Booking…" : instantBooking ? "Book now" : "Request booking"}
          </button>
        </>
      )}

      {message && <p className="mt-3 text-xs text-red-600">{message}</p>}
    </div>
  );
}
