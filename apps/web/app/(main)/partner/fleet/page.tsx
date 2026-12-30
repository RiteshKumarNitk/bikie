"use client";

import { useState, useEffect, useMemo } from "react";
import type { BikeModelDTO } from "@bikie/types";
import { formatCurrency } from "@bikie/utils";
import { Skeleton } from "@bikie/ui";
import { EmptyState } from "@/components/shared/EmptyState";
import { BikeImage } from "@/components/shared/BikeImage";
import { MembershipRequiredNotice } from "@/components/partner/PartnerMembershipStatus";

interface Bike {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category: { name: string; slug?: string };
  city: string;
  pricePerDay: number;
  imageUrl: string;
  ratingAvg: number;
  // ADR-116
  listingStatus?: "DRAFT" | "LIVE" | "PAUSED" | "HIDDEN";
  hiddenReason?: string | null;
  expiredDocuments?: string[];
}

/** ADR-116 — why riders can or can't see a bike. Editing status, dates and papers is in the app. */
function listingLabel(bike: Bike): { text: string; className: string } {
  if (bike.listingStatus === "HIDDEN") return { text: "Hidden by BIKIE", className: "bg-red-500/15 text-red-400" };
  if (bike.listingStatus === "PAUSED") return { text: "Paused", className: "bg-foreground/10 text-foreground/60" };
  if (bike.listingStatus === "DRAFT") return { text: "Draft", className: "bg-foreground/10 text-foreground/60" };
  if (bike.expiredDocuments && bike.expiredDocuments.length > 0) {
    return { text: "Paper expired", className: "bg-yellow-500/15 text-yellow-400" };
  }
  return { text: "Live", className: "bg-green-500/15 text-green-400" };
}

interface Category {
  id: string;
  name: string;
}

/** The "Other" entry in the company and model pickers (ADR-120). */
const OTHER = "__other__";
const emptyForm = { brandPick: "", modelPick: "", name: "", brand: "", categoryId: "", city: "", pricePerDay: "", description: "" };

export default function PartnerFleetPage() {
  const [bikes, setBikes] = useState<Bike[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [models, setModels] = useState<BikeModelDTO[]>([]);
  // ADR-120 — the bike is picked from the shared company + model list ("Other" types it in).
  // Providers upload no photos: riders see the model's common photo (set by an admin) or the icon.
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // ADR-056 — `/api/partner/bikes` is capability-gated (`requirePartnerCapability`), which also
  // requires an active membership. A non-member reaching this page (accountType lets them in,
  // membership doesn't) previously got a 403 body with no `bikes` field, and `setBikes(undefined)`
  // crashed the page on the very next render (`bikes.length`). Tracked separately from `loading`
  // so the empty-fleet state and the locked state render distinct messaging.
  const [membershipRequired, setMembershipRequired] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/partner/bikes").then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json() })),
      fetch("/api/categories").then((r) => r.json()),
      fetch("/api/bike-models")
        .then((r) => (r.ok ? r.json() : { models: [] }))
        .catch(() => ({ models: [] })),
    ]).then(([bikesRes, catsData, modelsData]) => {
      if (bikesRes.ok) {
        setBikes(bikesRes.data.bikes ?? []);
      } else {
        setMembershipRequired(bikesRes.status === 403);
      }
      setCategories(catsData.categories ?? []);
      setModels(modelsData.models ?? []);
      setLoading(false);
    });
  }, []);

  const brands = useMemo(() => [...new Set(models.map((m) => m.brand))].sort(), [models]);
  const brandModels = models.filter((m) => m.brand === form.brandPick);
  const fromList = form.brandPick !== "" && form.brandPick !== OTHER;
  const isOther = form.brandPick === OTHER || form.modelPick === OTHER;
  const pickedModel = !isOther ? models.find((m) => m.id === form.modelPick) : undefined;
  const bikeChosen = isOther
    ? Boolean((fromList ? form.brandPick : form.brand.trim()) && form.name.trim() && form.categoryId)
    : form.modelPick !== "";

  async function handleAdd() {
    setSubmitting(true);
    setAddError(null);
    const bike = isOther
      ? { modelId: null, brand: fromList ? form.brandPick : form.brand, name: form.name, categoryId: form.categoryId }
      : { modelId: form.modelPick };
    const res = await fetch("/api/partner/bikes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...bike,
        city: form.city,
        pricePerDay: Number(form.pricePerDay),
        description: form.description || null,
      }),
    });
    setSubmitting(false);
    if (res.ok) {
      setShowAdd(false);
      setForm(emptyForm);
      const data = await res.json();
      setBikes((prev) => [...prev, data.bike]);
    } else {
      const data = (await res.json().catch(() => ({}))) as { message?: unknown };
      setAddError(typeof data.message === "string" ? data.message : "Couldn't add this bike. Please try again.");
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/partner/bikes/${id}`, { method: "DELETE" });
    setDeletingId(null);
    setBikes((prev) => prev.filter((b) => b.id !== id));
  }

  if (loading) return <Skeleton className="h-48 rounded-2xl" />;

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">My Fleet ({bikes.length})</h1>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          disabled={membershipRequired}
          className="rounded-xl bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          + Add Bike
        </button>
      </div>

      <MembershipRequiredNotice feature="Fleet management" />

      {membershipRequired ? null : bikes.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon="🏍️"
            title="No bikes listed yet"
            description="Add your first bike to start receiving bookings."
            action={
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="rounded-xl bg-accent px-6 py-2.5 text-sm font-medium text-white"
              >
                Add Your First Bike
              </button>
            }
          />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bikes.map((bike) => (
            <div key={bike.id} className="group relative rounded-2xl border border-foreground/10 bg-card overflow-hidden">
              <div className="relative aspect-[4/3] bg-foreground/5">
                <BikeImage src={bike.imageUrl} alt={bike.name} categorySlug={bike.category.slug} sizes="(max-width: 640px) 100vw, 33vw" />
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{bike.name}</p>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ${listingLabel(bike).className}`}>
                    {listingLabel(bike).text}
                  </span>
                </div>
                <p className="text-sm text-foreground/50">{bike.brand} · {bike.category.name}</p>
                {bike.hiddenReason && <p className="mt-1 text-xs text-red-400">{bike.hiddenReason}</p>}
                <div className="mt-3 flex items-center justify-between">
                  <p className="font-semibold text-accent-text">{formatCurrency(bike.pricePerDay)}<span className="text-xs text-foreground/50">/day</span></p>
                  <button
                    type="button"
                    onClick={() => setDeletingId(bike.id)}
                    className="rounded-lg border border-red-500/20 px-3 py-1 text-xs font-medium text-red-400 opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 overflow-y-auto py-10" onClick={() => setShowAdd(false)}>
          <div className="w-full max-w-lg rounded-2xl bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold">Add Bike to Fleet</h3>
            <p className="mt-1 text-sm text-foreground/50">List your bike for rental on the platform.</p>

            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium">Company</label>
                  <select
                    value={form.brandPick}
                    onChange={(e) => setForm({ ...form, brandPick: e.target.value, modelPick: "", name: "", brand: "" })}
                    className="mt-1 w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent"
                  >
                    <option value="">Select company</option>
                    {brands.map((b) => <option key={b} value={b} className="bg-card">{b}</option>)}
                    <option value={OTHER} className="bg-card">Other (not in the list)</option>
                  </select>
                </div>
                {fromList && (
                  <div>
                    <label className="text-xs font-medium">Model</label>
                    <select
                      value={form.modelPick}
                      onChange={(e) => setForm({ ...form, modelPick: e.target.value, name: "" })}
                      className="mt-1 w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent"
                    >
                      <option value="">Select model</option>
                      {brandModels.map((m) => <option key={m.id} value={m.id} className="bg-card">{m.name}</option>)}
                      <option value={OTHER} className="bg-card">Other (not in the list)</option>
                    </select>
                  </div>
                )}
              </div>
              {pickedModel && (
                <div className="flex items-center gap-3">
                  <div className="relative h-12 w-16 overflow-hidden rounded-lg bg-foreground/5">
                    <BikeImage
                      src={pickedModel.imageUrl ?? ""}
                      alt=""
                      categorySlug={pickedModel.category.toLowerCase().replace(/_/g, "-")}
                      sizes="64px"
                      iconClassName="text-2xl"
                    />
                  </div>
                  <p className="text-xs text-foreground/50">Riders see this {pickedModel.imageUrl ? "photo" : "icon"} on your listing.</p>
                </div>
              )}
              {isOther && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    {form.brandPick === OTHER && (
                      <div>
                        <label className="text-xs font-medium">Company name</label>
                        <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="e.g. Kinetic" className="mt-1 w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent" />
                      </div>
                    )}
                    <div>
                      <label className="text-xs font-medium">Model name</label>
                      <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Activa 6G" className="mt-1 w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent" />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-medium">Category</label>
                    <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="mt-1 w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent">
                      <option value="">Select category</option>
                      {categories.map((c) => <option key={c.id} value={c.id} className="bg-card">{c.name}</option>)}
                    </select>
                  </div>
                </>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium">City</label>
                  <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="e.g. Goa" className="mt-1 w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent" />
                </div>
                <div>
                  <label className="text-xs font-medium">Price per day (₹)</label>
                  <input type="number" value={form.pricePerDay} onChange={(e) => setForm({ ...form, pricePerDay: e.target.value })} placeholder="e.g. 1500" className="mt-1 w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent" />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium">Description</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent" />
              </div>
            </div>

            {addError && <p className="mt-4 text-xs text-red-400">{addError}</p>}
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setShowAdd(false)} className="flex-1 rounded-xl border border-foreground/10 px-4 py-2.5 text-sm font-medium transition-colors hover:bg-foreground/5">Cancel</button>
              <button type="button" onClick={handleAdd} disabled={submitting || !bikeChosen || !form.city || !form.pricePerDay} className="flex-1 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50">{submitting ? "Adding..." : "Add Bike"}</button>
            </div>
          </div>
        </div>
      )}

      {deletingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setDeletingId(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold">Remove Bike?</h3>
            <p className="mt-2 text-sm text-foreground/50">This will remove this bike from your fleet.</p>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setDeletingId(null)} className="flex-1 rounded-xl border border-foreground/10 px-4 py-2.5 text-sm font-medium">Cancel</button>
              <button type="button" onClick={() => handleDelete(deletingId)} className="flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-medium text-white">Remove</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}