"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useToast } from "@/components/ui/Toast";

type Visibility =
  | "VISIBLE"
  | "HIDDEN_SUSPENDED"
  | "HIDDEN_NO_MEMBERSHIP"
  | "HIDDEN_BY_ADMIN"
  | "PAUSED"
  | "DRAFT"
  | "HIDDEN_DOCUMENT_EXPIRED";

const VISIBILITY_LABEL: Record<Visibility, { label: string; className: string }> = {
  VISIBLE: { label: "Visible", className: "bg-green-500/15 text-green-400" },
  HIDDEN_SUSPENDED: { label: "Hidden: provider suspended", className: "bg-red-500/15 text-red-400" },
  HIDDEN_NO_MEMBERSHIP: { label: "Hidden: no active membership", className: "bg-yellow-500/15 text-yellow-400" },
  // ADR-116
  HIDDEN_BY_ADMIN: { label: "Hidden by BIKIE", className: "bg-red-500/15 text-red-400" },
  PAUSED: { label: "Paused by owner", className: "bg-foreground/10 text-foreground/60" },
  DRAFT: { label: "Draft", className: "bg-foreground/10 text-foreground/60" },
  HIDDEN_DOCUMENT_EXPIRED: { label: "Hidden: paper expired", className: "bg-yellow-500/15 text-yellow-400" },
};

interface AdminBike {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category: { name: string };
  city: string;
  pricePerDay: number;
  imageUrl: string;
  bookingCount: number;
  visibility: Visibility;
  listingStatus: "DRAFT" | "LIVE" | "PAUSED" | "HIDDEN";
  hiddenReason: string | null;
  owner: { id: string; name: string; phone: string | null; partnerId: string | null; businessName: string | null } | null;
}

export default function AdminBikesPage() {
  const [bikes, setBikes] = useState<AdminBike[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<"ALL" | "VISIBLE" | "HIDDEN">("ALL");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [hidingId, setHidingId] = useState<string | null>(null);
  const [hideReason, setHideReason] = useState("");
  const [savingVisibility, setSavingVisibility] = useState(false);
  const toast = useToast();

  useEffect(() => {
    fetch("/api/admin/bikes")
      .then((r) => r.json())
      .then((data) => { 
        if (data.bikes) {
          setBikes(data.bikes); 
          setTotal(data.total); 
        }
        setLoading(false); 
      });
  }, []);

  async function handleDelete(id: string) {
    const res = await fetch(`/api/admin/bikes/${id}`, { method: "DELETE" });
    setDeletingId(null);
    if (!res.ok) {
      toast.error("Unable to delete this bike. Please try again.");
      return;
    }
    setBikes((prev) => prev.filter((b) => b.id !== id));
    setTotal((prev) => prev - 1);
    toast.success("Bike deleted successfully");
  }

  // ADR-116 — admins can only hide or show a listing; there is no approval step.
  async function setHidden(id: string, hidden: boolean, reason?: string) {
    setSavingVisibility(true);
    const res = await fetch(`/api/admin/bikes/${id}/visibility`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(hidden ? { hidden, reason } : { hidden }),
    });
    setSavingVisibility(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(typeof data.message === "string" ? data.message : "Couldn't update this bike. Please try again.");
      return;
    }
    setHidingId(null);
    setHideReason("");
    setBikes((prev) =>
      prev.map((b) =>
        b.id !== id
          ? b
          : hidden
            ? { ...b, listingStatus: "HIDDEN", hiddenReason: reason ?? null, visibility: "HIDDEN_BY_ADMIN" }
            : // Shown again as LIVE; reload for the exact rider visibility (membership, papers).
              { ...b, listingStatus: "LIVE", hiddenReason: null, visibility: "VISIBLE" },
      ),
    );
    toast.success(hidden ? "Bike hidden from riders" : "Bike shown again");
  }

  const q = search.toLowerCase();
  const hiddenCount = bikes.filter((b) => b.visibility !== "VISIBLE").length;
  const filtered = bikes.filter((b) => {
    if (visibilityFilter === "VISIBLE" && b.visibility !== "VISIBLE") return false;
    if (visibilityFilter === "HIDDEN" && b.visibility === "VISIBLE") return false;
    return (
      b.name.toLowerCase().includes(q) ||
      b.brand.toLowerCase().includes(q) ||
      b.city.toLowerCase().includes(q) ||
      (b.owner?.businessName ?? b.owner?.name ?? "").toLowerCase().includes(q)
    );
  });

  if (loading) return <div className="h-48 animate-pulse rounded-3xl bg-card" />;

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Bikes ({total})</h1>
      </div>
      <p className="mt-1 text-sm text-foreground/50">
        All bikes, including {hiddenCount} riders can't see (paused, draft, hidden by BIKIE, expired paper, or the Service Provider is suspended or has no active membership).
      </p>

      <div className="mt-4">
        <input
          type="text"
          placeholder="Search by name, brand, or city..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-sm rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none transition-colors focus:border-accent focus:ring-1 focus:ring-accent/30"
        />
        <select
          value={visibilityFilter}
          onChange={(e) => setVisibilityFilter(e.target.value as "ALL" | "VISIBLE" | "HIDDEN")}
          className="ml-3 rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent"
        >
          <option value="ALL">All bikes</option>
          <option value="VISIBLE">Visible to riders</option>
          <option value="HIDDEN">Hidden from riders</option>
        </select>
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-foreground/10 bg-card">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-foreground/50">
              <th className="px-5 py-3 font-medium">Name</th>
              <th className="px-5 py-3 font-medium">Brand</th>
              <th className="px-5 py-3 font-medium">Category</th>
              <th className="px-5 py-3 font-medium">City</th>
              <th className="px-5 py-3 font-medium">Price/day</th>
              <th className="px-5 py-3 font-medium">Owner</th>
              <th className="px-5 py-3 font-medium">Bookings</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((bike) => (
              <tr key={bike.id} className="border-b border-foreground/5 last:border-0">
                <td className="px-5 py-3 font-medium">{bike.name}</td>
                <td className="px-5 py-3 text-foreground/60">{bike.brand}</td>
                <td className="px-5 py-3 text-foreground/60">{bike.category.name}</td>
                <td className="px-5 py-3 text-foreground/60">{bike.city}</td>
                <td className="px-5 py-3">₹{bike.pricePerDay}</td>
                <td className="px-5 py-3 text-foreground/60">
                  {!bike.owner ? (
                    "BIKIE"
                  ) : bike.owner.partnerId ? (
                    <Link href={`/admin/partners/${bike.owner.partnerId}`} className="text-accent-text underline">
                      {bike.owner.businessName ?? bike.owner.name}
                    </Link>
                  ) : (
                    bike.owner.name
                  )}
                </td>
                <td className="px-5 py-3 text-foreground/60">{bike.bookingCount}</td>
                <td className="px-5 py-3">
                  <span className={`rounded-full px-2.5 py-1 text-xs ${VISIBILITY_LABEL[bike.visibility].className}`}>
                    {VISIBILITY_LABEL[bike.visibility].label}
                  </span>
                  {bike.hiddenReason && (
                    <p className="mt-1 max-w-[16rem] text-xs text-foreground/50">{bike.hiddenReason}</p>
                  )}
                </td>
                <td className="flex gap-2 px-5 py-3">
                  {bike.listingStatus === "HIDDEN" ? (
                    <button
                      type="button"
                      disabled={savingVisibility}
                      onClick={() => setHidden(bike.id, false)}
                      className="rounded-lg border border-foreground/15 px-3 py-1 text-xs font-medium transition-colors hover:bg-foreground/5 disabled:opacity-50"
                    >
                      Show
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setHidingId(bike.id)}
                      className="rounded-lg border border-foreground/15 px-3 py-1 text-xs font-medium transition-colors hover:bg-foreground/5"
                    >
                      Hide
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeletingId(bike.id)}
                    className="rounded-lg border border-red-500/20 px-3 py-1 text-xs font-medium text-red-400 transition-colors hover:bg-red-500/10"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div className="p-8 text-center text-sm text-foreground/50">No bikes found</div>
        )}
      </div>

      {hidingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setHidingId(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold">Hide this bike?</h3>
            <p className="mt-2 text-sm text-foreground/50">
              Riders won&apos;t see or book it. Existing bookings stay. The owner sees your reason and can&apos;t show it again themselves.
            </p>
            <textarea
              value={hideReason}
              onChange={(e) => setHideReason(e.target.value)}
              placeholder="Reason (shown to the owner)"
              maxLength={300}
              rows={3}
              className="mt-4 w-full rounded-xl border border-foreground/15 bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
            />
            <div className="mt-4 flex gap-3">
              <button type="button" onClick={() => setHidingId(null)} className="flex-1 rounded-xl border border-foreground/10 px-4 py-2.5 text-sm font-medium transition-colors hover:bg-foreground/5">Cancel</button>
              <button
                type="button"
                disabled={savingVisibility || hideReason.trim().length < 3}
                onClick={() => setHidden(hidingId, true, hideReason.trim())}
                className="flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-50"
              >
                Hide
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setDeletingId(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold">Delete Bike?</h3>
            <p className="mt-2 text-sm text-foreground/50">This will permanently remove this bike listing and all associated bookings.</p>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setDeletingId(null)} className="flex-1 rounded-xl border border-foreground/10 px-4 py-2.5 text-sm font-medium transition-colors hover:bg-foreground/5">Cancel</button>
              <button type="button" onClick={() => handleDelete(deletingId)} className="flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-600">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}