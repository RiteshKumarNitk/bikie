"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import { AUDIENCE_LABEL, KIND_LABEL, OfferForm, durationLabel, type AdminOffer } from "@/components/admin/offers/OfferForm";

interface Redemption {
  id: string;
  accountType: "RIDER" | "SERVICE_PROVIDER";
  membershipStartDate: string;
  membershipEndDate: string;
  createdAt: string;
  user: { id: string; name: string; phone: string | null };
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** ADR-103 — offer detail: numbers, campaign link + QR, edit, and who claimed it. */
export default function AdminOfferDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [offer, setOffer] = useState<AdminOffer | null>(null);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [paidConversions, setPaidConversions] = useState(0);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  async function load() {
    const res = await fetch(`/api/admin/offers/${id}`);
    if (res.ok) {
      const data = await res.json();
      setOffer(data.offer);
      setRedemptions(data.redemptions);
      setPaidConversions(data.paidConversions);
    }
    setLoading(false);
  }

  useEffect(() => {
    setOrigin(window.location.origin);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const link = origin && offer?.kind === "CAMPAIGN" && offer.code ? `${origin}/c/${offer.code}` : null;

  useEffect(() => {
    if (!link) return setQr(null);
    QRCode.toDataURL(link, { width: 512, margin: 2 }).then(setQr).catch(() => setQr(null));
  }, [link]);

  if (loading) return <div className="h-64 animate-pulse rounded-3xl bg-card" />;
  if (!offer) return <div className="text-sm text-foreground/50">Offer not found.</div>;

  const stats = [
    { label: "Claimed", value: `${offer.redeemedCount}${offer.maxRedemptions !== null ? ` / ${offer.maxRedemptions}` : ""}` },
    { label: "Became paid members", value: String(paidConversions) },
    ...(offer.kind === "CAMPAIGN"
      ? [
          { label: "Page visits (QR scans)", value: String(offer.scanCount) },
          { label: "Store button clicks", value: String(offer.storeClickCount) },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/offers" className="text-xs text-foreground/50 underline">All offers</Link>
        <h1 className="mt-2 text-2xl font-semibold">{offer.name}</h1>
        <p className="mt-1 text-sm text-foreground/50">
          {KIND_LABEL[offer.kind]} · {AUDIENCE_LABEL[offer.audience]} · {durationLabel(offer.durationValue, offer.durationUnit)} free ·{" "}
          {offer.isActive ? "Active" : "Disabled"}
          {offer.code ? ` · Code ${offer.code}` : ""}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl bg-card p-4">
            <p className="text-xs text-foreground/50">{s.label}</p>
            <p className="mt-1 text-2xl font-semibold">{s.value}</p>
          </div>
        ))}
      </div>

      {link && (
        <section className="flex flex-wrap items-center gap-6 rounded-3xl bg-card p-6">
          {qr && <img src={qr} alt="Campaign QR code" className="h-40 w-40 rounded-xl bg-white p-2" />}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent-text">Campaign link</p>
            <p className="font-mono text-sm">{link}</p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(link).catch(() => undefined)}
                className="rounded-full border border-foreground/15 px-4 py-2 text-sm"
              >
                Copy link
              </button>
              {qr && (
                <a href={qr} download={`bikie-${offer.code}-qr.png`} className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white">
                  Download QR
                </a>
              )}
            </div>
            <p className="text-xs text-foreground/50">People scan this, install the app, sign in and enter the code {offer.code}.</p>
          </div>
        </section>
      )}

      {editing ? (
        <OfferForm
          offer={offer}
          onCancel={() => setEditing(false)}
          onSaved={(o) => {
            setOffer(o);
            setEditing(false);
          }}
        />
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="rounded-full border border-foreground/15 px-5 py-2 text-sm">
          Edit offer
        </button>
      )}

      <section className="overflow-x-auto rounded-2xl border border-foreground/10 bg-card">
        <p className="px-5 pt-4 text-sm font-semibold">Claims ({redemptions.length})</p>
        <table className="mt-2 w-full text-left text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-foreground/50">
              <th className="px-5 py-3 font-medium">User</th>
              <th className="px-5 py-3 font-medium">Phone</th>
              <th className="px-5 py-3 font-medium">Account</th>
              <th className="px-5 py-3 font-medium">Claimed on</th>
              <th className="px-5 py-3 font-medium">Free until</th>
            </tr>
          </thead>
          <tbody>
            {redemptions.map((r) => (
              <tr key={r.id} className="border-b border-foreground/5 last:border-0">
                <td className="px-5 py-3">{r.user.name}</td>
                <td className="px-5 py-3 text-foreground/60">{r.user.phone ?? "—"}</td>
                <td className="px-5 py-3 text-foreground/60">{r.accountType === "RIDER" ? "Rider" : "Service Provider"}</td>
                <td className="px-5 py-3 text-foreground/60">{fmt(r.createdAt)}</td>
                <td className="px-5 py-3">{fmt(r.membershipEndDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {redemptions.length === 0 && <div className="p-6 text-center text-sm text-foreground/50">No claims yet.</div>}
      </section>
    </div>
  );
}
