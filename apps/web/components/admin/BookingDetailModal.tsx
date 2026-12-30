"use client";

import type { AdminBookingDetailDTO, BookingInspectionSummaryDTO } from "@bikie/types";

/** ADR-119 — one booking in full for support and disputes. View only: the admin can read the
 * timeline, the bill, the deposit, the licence the shop recorded and the odometer/fuel the shop
 * noted at handover and return (there are no photos). */

const FUEL: Record<string, string> = {
  EMPTY: "Empty",
  QUARTER: "1/4",
  HALF: "1/2",
  THREE_QUARTERS: "3/4",
  FULL: "Full",
};

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : "—";
const money = (n: number | null) => (n === null ? "—" : `₹${n.toLocaleString("en-IN")}`);

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1 text-sm">
      <span className="text-foreground/50">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

function Inspection({ record }: { record: BookingInspectionSummaryDTO }) {
  return (
    <div className="rounded-xl border border-foreground/10 p-3">
      <p className="text-sm font-medium">
        {record.kind === "HANDOVER" ? "Handover" : "Return"} · {when(record.createdAt)}
      </p>
      <p className="mt-1 text-xs text-foreground/60">
        Odometer {record.odometerKm.toLocaleString("en-IN")} km · Fuel {FUEL[record.fuelLevel] ?? record.fuelLevel}
        {record.note ? ` · ${record.note}` : ""}
      </p>
    </div>
  );
}

export function BookingDetailModal({
  booking,
  loading,
  onClose,
}: {
  booking: AdminBookingDetailDTO | null;
  loading: boolean;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-card p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {loading || !booking ? (
          <div className="h-48 animate-pulse rounded-xl bg-foreground/5" />
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold">{booking.bike.name}</h3>
                <p className="text-xs text-foreground/50">
                  {booking.id} · {booking.status}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-foreground/10 px-3 py-1 text-xs font-medium hover:bg-foreground/5"
              >
                Close
              </button>
            </div>

            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase text-foreground/40">People</p>
                <Row label="Rider" value={`${booking.renter.name} · ${booking.renter.phone ?? booking.renter.email}`} />
                <Row
                  label="Shop"
                  value={booking.owner ? `${booking.owner.businessName ?? booking.owner.name} · ${booking.owner.phone ?? booking.owner.email}` : "BIKIE"}
                />
                <Row label="Licence (shop checked)" value={booking.licenceNumber ?? "—"} />
                <Row label="Licence ticked at booking" value={when(booking.licenceConfirmedAt)} />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-foreground/40">Timeline</p>
                <Row label="Booked" value={when(booking.createdAt)} />
                <Row label="Pickup" value={when(booking.startDate)} />
                <Row label="Return due" value={when(booking.endDate)} />
                <Row label="Handed over" value={when(booking.handedOverAt)} />
                <Row label="Returned" value={when(booking.returnedAt)} />
                {booking.cancelledAt && (
                  <Row label="Cancelled" value={`${when(booking.cancelledAt)}${booking.cancelReason ? ` (${booking.cancelReason})` : ""}`} />
                )}
              </div>
            </div>

            <div className="mt-6">
              <p className="text-xs font-semibold uppercase text-foreground/40">Money</p>
              <Row label="Rental" value={money(booking.totalPrice)} />
              {booking.extraCharge !== null && (
                <Row
                  label="Extra charge"
                  value={`${money(booking.extraCharge)}${booking.extraChargeNote ? ` · ${booking.extraChargeNote}` : ""}`}
                />
              )}
              <Row label="Final bill" value={money(booking.finalAmount)} />
              <Row label="Deposit agreed / taken / returned" value={`${money(booking.securityDeposit)} / ${money(booking.depositCollected)} / ${money(booking.depositReturned)}`} />
              <Row label="Payment" value={booking.paymentStatus === "PAID" ? "Paid at shop" : "Not marked paid"} />
              {booking.cancelNote && <Row label="Shop note" value={booking.cancelNote} />}
            </div>

            <div className="mt-6 space-y-3">
              <p className="text-xs font-semibold uppercase text-foreground/40">Inspections</p>
              {booking.inspections.length === 0 ? (
                <p className="text-sm text-foreground/50">No handover or return recorded.</p>
              ) : (
                booking.inspections.map((r) => <Inspection key={r.kind} record={r} />)
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
