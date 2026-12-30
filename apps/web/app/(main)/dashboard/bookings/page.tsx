import type { Metadata } from "next";
import { BikeImage } from "@/components/shared/BikeImage";
import Link from "next/link";
import type { BookingDTO } from "@bikie/types";
import { getJson } from "@/lib/api";
import { formatCurrency } from "@bikie/utils";
import { EmptyState } from "@/components/shared/EmptyState";

export const metadata: Metadata = { title: "My Bookings" };

/** ADR-117 — status and cancel reasons in the rider's words. */
const STATUS_LABEL: Record<string, string> = {
  PENDING: "Waiting for the shop",
  CONFIRMED: "Confirmed",
  ACTIVE: "On ride",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
const CANCEL_LABEL: Record<string, string> = {
  RIDER_CANCELLED: "You cancelled",
  OWNER_DECLINED: "The shop declined",
  OWNER_CANCELLED: "The shop cancelled",
  NO_SHOW: "Marked as no-show",
  TIMEOUT: "The shop didn't respond in time",
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

const tabs = [
  { key: "", label: "All" },
  { key: "PENDING,CONFIRMED", label: "Upcoming" },
  { key: "ACTIVE", label: "Active" },
  { key: "COMPLETED", label: "Completed" },
  { key: "CANCELLED", label: "Cancelled" },
];

export default async function DashboardBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const activeTab = tab ?? "";
  const { bookings: allBookings } = await getJson<{ bookings: BookingDTO[] }>("/api/bookings", { auth: true });

  const statuses = activeTab ? activeTab.split(",") : null;
  const bookings = statuses ? allBookings.filter((b) => statuses.includes(b.status)) : allBookings;

  return (
    <div>
      <h1 className="text-2xl font-semibold">My Bookings</h1>

      <div className="mt-6 flex flex-wrap gap-2 border-b border-foreground/10 pb-4">
        {tabs.map((t) => (
          <Link
            key={t.label}
            href={t.key ? `/dashboard/bookings?tab=${t.key}` : "/dashboard/bookings"}
            className={`rounded-full px-4 py-2 text-sm font-medium ${
              activeTab === t.key ? "bg-accent text-white" : "hover:bg-foreground/5"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {bookings.length === 0 ? (
        <div className="mt-8">
          <EmptyState title="No bookings here" actionHref="/explore-bikes" actionLabel="Rent a Bike" />
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          {bookings.map((booking) => (
            <div key={booking.id} className="flex items-center gap-4 rounded-3xl bg-card p-4">
              <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-xl">
                <BikeImage src={booking.bike.imageUrl} alt={booking.bike.name} iconClassName="text-3xl" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{booking.bike.name}</p>
                <p className="text-sm text-foreground/60">
                  {when(booking.startDate)} – {when(booking.endDate)} · {booking.pickupCity}
                </p>
                {booking.status === "PENDING" && booking.acceptBy && (
                  <p className="mt-1 text-xs text-foreground/60">The shop has until {when(booking.acceptBy)} to accept.</p>
                )}
                {booking.status === "CANCELLED" && booking.cancelReason && (
                  <p className="mt-1 text-xs text-foreground/60">
                    {CANCEL_LABEL[booking.cancelReason] ?? "Cancelled"}
                    {booking.cancelNote ? `: "${booking.cancelNote}"` : ""}
                  </p>
                )}
                {booking.status === "CONFIRMED" && booking.pickupOtp && (
                  <p className="mt-2 text-sm">
                    Pickup code{" "}
                    <span className="rounded-lg bg-accent/10 px-2 py-0.5 font-mono text-base font-semibold tracking-[0.3em] text-accent-text">
                      {booking.pickupOtp}
                    </span>
                    <span className="ml-2 text-xs text-foreground/60">Tell the shop this code only when you get the bike.</span>
                  </p>
                )}
                {booking.status === "ACTIVE" && (
                  <p className="mt-1 text-xs text-foreground/70">
                    Return by {when(booking.endDate)}. In an emergency, use{" "}
                    <Link href="/dashboard/sos" className="font-medium text-accent-text hover:underline">
                      SOS
                    </Link>
                    .
                  </p>
                )}
                {booking.status === "COMPLETED" && booking.finalAmount !== null && (
                  <div className="mt-2 space-y-0.5 text-xs text-foreground/70">
                    <p>Rental {formatCurrency(booking.totalPrice)}</p>
                    {booking.extraCharge !== null && (
                      <p>
                        Extra {formatCurrency(booking.extraCharge)}
                        {booking.extraChargeNote ? ` (${booking.extraChargeNote})` : ""}
                      </p>
                    )}
                    {booking.depositReturned !== null && <p>Deposit returned {formatCurrency(booking.depositReturned)}</p>}
                  </div>
                )}
                {booking.shop && (
                  <p className="mt-1 text-xs text-foreground/70">
                    Pick up at {booking.shop.name}
                    {booking.shop.address ? `, ${booking.shop.address}` : ""}, {booking.shop.city}
                    {booking.shop.phone && (
                      <>
                        {" · "}
                        <a href={`tel:${booking.shop.phone}`} className="font-medium text-accent-text hover:underline">
                          Call {booking.shop.phone}
                        </a>
                      </>
                    )}
                  </p>
                )}
              </div>
              <div className="text-right">
                <p className="font-semibold">{formatCurrency(booking.finalAmount ?? booking.totalPrice)}</p>
                {booking.status !== "COMPLETED" && booking.securityDeposit ? (
                  <p className="text-xs text-foreground/50">+ {formatCurrency(booking.securityDeposit)} deposit</p>
                ) : null}
                <span className="text-xs font-medium text-foreground/50">{STATUS_LABEL[booking.status] ?? booking.status}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
