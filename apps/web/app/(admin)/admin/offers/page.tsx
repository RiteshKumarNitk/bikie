"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/ui/Toast";
import { AUDIENCE_LABEL, KIND_LABEL, OfferForm, apiError, durationLabel, type AdminOffer } from "@/components/admin/offers/OfferForm";

function windowLabel(o: AdminOffer) {
  const f = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  if (!o.startsAt && !o.endsAt) return "Always";
  return `${o.startsAt ? f(o.startsAt) : "Now"} – ${o.endsAt ? f(o.endsAt) : "No end"}`;
}

/** ADR-103 — one list for free trials, launch offers, promo codes and campaigns. */
export default function AdminOffersPage() {
  const [offers, setOffers] = useState<AdminOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const toast = useToast();

  async function load() {
    const res = await fetch("/api/admin/offers");
    if (res.ok) setOffers((await res.json()).offers);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function toggle(o: AdminOffer) {
    const res = await fetch(`/api/admin/offers/${o.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !o.isActive }),
    });
    if (!res.ok) return toast.error(await apiError(res, "Could not update this offer."));
    const { offer } = await res.json();
    setOffers((prev) => prev.map((x) => (x.id === offer.id ? offer : x)));
    toast.success(offer.isActive ? "Offer enabled" : "Offer disabled");
  }

  if (loading) return <div className="h-48 animate-pulse rounded-3xl bg-card" />;

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Offers &amp; Campaigns</h1>
          <p className="mt-1 text-sm text-foreground/50">
            Free trials, launch offers, promo codes and camps. Each gives a free membership for a set time. No card or UPI
            mandate is taken, and nobody is charged automatically when it ends. Only a Super Admin can create or change offers.
          </p>
        </div>
        {!creating && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="shrink-0 rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            New offer
          </button>
        )}
      </div>

      {creating && (
        <div className="mt-6">
          <OfferForm
            onCancel={() => setCreating(false)}
            onSaved={(o) => {
              setCreating(false);
              setOffers((prev) => [o, ...prev]);
            }}
          />
        </div>
      )}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-foreground/10 bg-card">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-foreground/50">
              <th className="px-5 py-3 font-medium">Name</th>
              <th className="px-5 py-3 font-medium">Type</th>
              <th className="px-5 py-3 font-medium">Code</th>
              <th className="px-5 py-3 font-medium">For</th>
              <th className="px-5 py-3 font-medium">Free for</th>
              <th className="px-5 py-3 font-medium">Claimed</th>
              <th className="px-5 py-3 font-medium">Dates</th>
              <th className="px-5 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {offers.map((o) => (
              <tr key={o.id} className="border-b border-foreground/5 last:border-0">
                <td className="px-5 py-3 font-medium">
                  <Link href={`/admin/offers/${o.id}`} className="text-accent-text underline">{o.name}</Link>
                </td>
                <td className="px-5 py-3 text-foreground/60">{KIND_LABEL[o.kind]}</td>
                <td className="px-5 py-3 font-mono text-xs">{o.code ?? "—"}</td>
                <td className="px-5 py-3 text-foreground/60">{AUDIENCE_LABEL[o.audience]}</td>
                <td className="px-5 py-3">{durationLabel(o.durationValue, o.durationUnit)}</td>
                <td className="px-5 py-3">{o.redeemedCount}{o.maxRedemptions !== null ? ` / ${o.maxRedemptions}` : ""}</td>
                <td className="px-5 py-3 text-foreground/60">{windowLabel(o)}</td>
                <td className="px-5 py-3">
                  <button
                    type="button"
                    onClick={() => toggle(o)}
                    className={`rounded-full px-3 py-1 text-xs ${o.isActive ? "bg-green-500/15 text-green-400" : "bg-foreground/10 text-foreground/50"}`}
                  >
                    {o.isActive ? "Active" : "Disabled"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {offers.length === 0 && <div className="p-8 text-center text-sm text-foreground/50">No offers yet.</div>}
      </div>
    </div>
  );
}
