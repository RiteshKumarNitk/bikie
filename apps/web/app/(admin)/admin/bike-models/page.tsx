"use client";

import { useEffect, useMemo, useState } from "react";
import type { BikeCategoryType, BikeModelDTO } from "@bikie/types";
import { BikeImage } from "@/components/shared/BikeImage";
import { useToast } from "@/components/ui/Toast";

/**
 * ADR-120 — the shared make + model list every Service Provider picks from when listing a bike.
 * Admins add missing models, correct specs, switch a model off (it disappears from the
 * providers' picker; bikes already listed with it keep working), and give a model its one
 * common photo, which every listing of that model shows. Providers never upload photos; a model
 * without a photo shows its category icon. Nothing is deleted.
 */

const CATEGORIES: BikeCategoryType[] = [
  "SCOOTER",
  "COMMUTER",
  "CRUISER",
  "ROYAL_ENFIELD",
  "SPORTS",
  "ADVENTURE",
  "TOURING",
  "OFF_ROAD",
  "ELECTRIC",
  "LUXURY",
];
const FUELS = ["PETROL", "ELECTRIC", "CNG", "DIESEL"] as const;
const GEARS = ["GEARED", "GEARLESS"] as const;

type FormState = {
  brand: string;
  name: string;
  category: BikeCategoryType;
  engineCc: string;
  fuelType: string;
  transmission: string;
  imageUrl: string;
};
const emptyForm: FormState = {
  brand: "",
  name: "",
  category: "SCOOTER",
  engineCc: "",
  fuelType: "PETROL",
  transmission: "GEARLESS",
  imageUrl: "",
};

/** Category slug for the icon fallback (`BikeImage` picks scooter / electric / bike from it). */
const iconSlug = (c: BikeCategoryType) => c.toLowerCase().replace(/_/g, "-");

const label = (v: string) => v.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

async function errorMessage(res: Response, fallback: string) {
  const data = (await res.json().catch(() => ({}))) as { message?: unknown; error?: unknown };
  if (typeof data.message === "string") return data.message;
  return typeof data.error === "string" ? data.error : fallback;
}

export default function AdminBikeModelsPage() {
  const [models, setModels] = useState<BikeModelDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const toast = useToast();

  useEffect(() => {
    fetch("/api/admin/bike-models")
      .then((res) => (res.ok ? res.json() : { models: [] }))
      .then((data: { models: BikeModelDTO[] }) => setModels(data.models))
      .finally(() => setLoading(false));
  }, []);

  const brands = useMemo(() => [...new Set(models.map((m) => m.brand))], [models]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? models.filter((m) => `${m.brand} ${m.name}`.toLowerCase().includes(q)) : models;
  }, [models, query]);

  function startEdit(m: BikeModelDTO) {
    setForm({
      brand: m.brand,
      name: m.name,
      category: m.category,
      engineCc: m.engineCc?.toString() ?? "",
      fuelType: m.fuelType ?? "",
      transmission: m.transmission ?? "",
      imageUrl: m.imageUrl ?? "",
    });
    setEditingId(m.id);
  }

  async function uploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      if (!res.ok) {
        toast.error(await errorMessage(res, "Could not upload this photo."));
        return;
      }
      const { url } = (await res.json()) as { url: string };
      setForm((f) => ({ ...f, imageUrl: url }));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const body = {
      brand: form.brand.trim(),
      name: form.name.trim(),
      category: form.category,
      engineCc: form.engineCc ? Number(form.engineCc) : null,
      fuelType: form.fuelType || null,
      transmission: form.transmission || null,
      imageUrl: form.imageUrl || null,
    };
    const isNew = editingId === "new";
    const res = await fetch(isNew ? "/api/admin/bike-models" : `/api/admin/bike-models/${editingId}`, {
      method: isNew ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(await errorMessage(res, "Could not save this model."));
      return;
    }
    const { model } = (await res.json()) as { model: BikeModelDTO };
    setModels((prev) => (isNew ? [...prev, model] : prev.map((m) => (m.id === model.id ? model : m))));
    setEditingId(null);
    toast.success(isNew ? "Model added" : "Model saved");
  }

  async function toggleActive(m: BikeModelDTO) {
    const res = await fetch(`/api/admin/bike-models/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !m.isActive }),
    });
    if (!res.ok) {
      toast.error(await errorMessage(res, "Could not update this model."));
      return;
    }
    const { model } = (await res.json()) as { model: BikeModelDTO };
    setModels((prev) => prev.map((x) => (x.id === model.id ? model : x)));
  }

  if (loading) return <div className="h-48 animate-pulse rounded-3xl bg-card" />;

  const inputClass =
    "w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Bike Models ({models.length})</h1>
          <p className="mt-1 text-sm text-foreground/50">
            The make and model list every Service Provider picks from when adding a bike. Switch a model off instead of
            deleting it.
          </p>
        </div>
        {editingId === null && (
          <button
            type="button"
            onClick={() => {
              setForm(emptyForm);
              setEditingId("new");
            }}
            className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            Add model
          </button>
        )}
      </div>

      {editingId !== null && (
        <form onSubmit={save} className="mt-6 rounded-2xl border border-foreground/10 bg-card p-5">
          <p className="text-sm font-semibold">{editingId === "new" ? "New model" : "Edit model"}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-foreground/50">
              Make (company)
              <input
                required
                list="bike-model-brands"
                value={form.brand}
                onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
                className={`mt-1 ${inputClass}`}
              />
              <datalist id="bike-model-brands">
                {brands.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </label>
            <label className="text-xs text-foreground/50">
              Model
              <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={`mt-1 ${inputClass}`} />
            </label>
            <label className="text-xs text-foreground/50">
              Category
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as BikeCategoryType }))}
                className={`mt-1 ${inputClass}`}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{label(c)}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-foreground/50">
              Engine (cc, blank for electric)
              <input
                type="number"
                min={50}
                max={3000}
                value={form.engineCc}
                onChange={(e) => setForm((f) => ({ ...f, engineCc: e.target.value }))}
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <label className="text-xs text-foreground/50">
              Fuel
              <select value={form.fuelType} onChange={(e) => setForm((f) => ({ ...f, fuelType: e.target.value }))} className={`mt-1 ${inputClass}`}>
                <option value="">—</option>
                {FUELS.map((v) => (
                  <option key={v} value={v}>{label(v)}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-foreground/50">
              Gears
              <select
                value={form.transmission}
                onChange={(e) => setForm((f) => ({ ...f, transmission: e.target.value }))}
                className={`mt-1 ${inputClass}`}
              >
                <option value="">—</option>
                {GEARS.map((v) => (
                  <option key={v} value={v}>{label(v)}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="relative h-14 w-20 overflow-hidden rounded-lg bg-foreground/5">
              <BikeImage src={form.imageUrl} alt="" categorySlug={iconSlug(form.category)} sizes="80px" iconClassName="text-3xl" />
            </div>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={uploadPhoto}
              disabled={uploading}
              className="block text-xs text-foreground/60 file:mr-3 file:rounded-lg file:border-0 file:bg-foreground/10 file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
            {form.imageUrl && (
              <button type="button" onClick={() => setForm((f) => ({ ...f, imageUrl: "" }))} className="text-xs text-red-400">
                Remove photo
              </button>
            )}
            <span className="w-full text-xs text-foreground/40">
              {uploading
                ? "Uploading…"
                : "One photo for every listing of this model (optional — without it riders see the icon). Use your own photo or one you have the right to use, not one copied from a company website."}
            </span>
          </div>
          <div className="mt-4 flex gap-3">
            <button
              type="submit"
              disabled={saving || uploading}
              className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setEditingId(null)} className="rounded-full border border-foreground/15 px-5 py-2 text-sm">
              Cancel
            </button>
          </div>
        </form>
      )}

      <input
        type="search"
        placeholder="Search make or model"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className={`mt-6 max-w-sm ${inputClass}`}
      />

      <div className="mt-4 overflow-x-auto rounded-2xl border border-foreground/10">
        <table className="w-full text-sm">
          <thead className="bg-foreground/5 text-left text-xs uppercase text-foreground/50">
            <tr>
              <th className="px-4 py-3">Photo</th>
              <th className="px-4 py-3">Make</th>
              <th className="px-4 py-3">Model</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Specs</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id} className={`border-t border-foreground/10 ${m.isActive ? "" : "opacity-50"}`}>
                <td className="px-4 py-2">
                  <div className="relative h-9 w-12 overflow-hidden rounded-md bg-foreground/5">
                    <BikeImage src={m.imageUrl ?? ""} alt="" categorySlug={iconSlug(m.category)} sizes="48px" iconClassName="text-xl" />
                  </div>
                </td>
                <td className="px-4 py-2">{m.brand}</td>
                <td className="px-4 py-2 font-medium">{m.name}</td>
                <td className="px-4 py-2">{label(m.category)}</td>
                <td className="px-4 py-2 text-foreground/60">
                  {[m.engineCc ? `${m.engineCc} cc` : null, m.fuelType ? label(m.fuelType) : null, m.transmission ? label(m.transmission) : null]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </td>
                <td className="px-4 py-2">{m.isActive ? "In list" : "Switched off"}</td>
                <td className="px-4 py-2 text-right">
                  <button type="button" onClick={() => startEdit(m)} className="mr-3 text-xs font-medium text-accent-text hover:underline">
                    Edit
                  </button>
                  <button type="button" onClick={() => toggleActive(m)} className="text-xs font-medium text-foreground/60 hover:underline">
                    {m.isActive ? "Switch off" : "Switch on"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
