"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/Toast";

const CATEGORY_TYPES = [
  "ADVENTURE",
  "CRUISER",
  "ROYAL_ENFIELD",
  "SPORTS",
  "SCOOTER",
  "ELECTRIC",
  "TOURING",
  "LUXURY",
  "OFF_ROAD",
  "COMMUTER",
] as const;

interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  type: string;
  iconUrl: string | null;
  imageUrl: string;
  sortOrder: number;
  bikeCount: number;
}

type FormState = { name: string; slug: string; type: string; imageUrl: string; sortOrder: number };

const emptyForm: FormState = { name: "", slug: "", type: "", imageUrl: "", sortOrder: 0 };

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

async function errorMessage(res: Response, fallback: string) {
  const data = await res.json().catch(() => ({}) as { error?: unknown });
  return typeof data.error === "string" ? data.error : fallback;
}

/** Admin CRUD for bike categories (the list riders and Service Providers pick from). */
export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const toast = useToast();

  async function load() {
    const res = await fetch("/api/admin/categories");
    if (res.ok) setCategories((await res.json()).categories);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const usedTypes = new Set(categories.map((c) => c.type));
  const freeTypes = CATEGORY_TYPES.filter((t) => !usedTypes.has(t));

  function startNew() {
    setForm({ ...emptyForm, type: freeTypes[0] ?? "", sortOrder: categories.length });
    setEditingId("new");
  }

  function startEdit(c: AdminCategory) {
    setForm({ name: c.name, slug: c.slug, type: c.type, imageUrl: c.imageUrl, sortOrder: c.sortOrder });
    setEditingId(c.id);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      if (!res.ok) {
        toast.error("Failed to upload image. Please try again.");
        return;
      }
      const { url } = await res.json();
      setForm((f) => ({ ...f, imageUrl: url }));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const isNew = editingId === "new";
      const res = await fetch(isNew ? "/api/admin/categories" : `/api/admin/categories/${editingId}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, sortOrder: Number(form.sortOrder) }),
      });
      if (!res.ok) {
        toast.error(await errorMessage(res, "Could not save this category. Check the fields and try again."));
        return;
      }
      toast.success(isNew ? "Category created" : "Category updated");
      setEditingId(null);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    setDeletingId(null);
    const res = await fetch(`/api/admin/categories/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error(await errorMessage(res, "Could not delete this category."));
      return;
    }
    toast.success("Category deleted");
    setCategories((prev) => prev.filter((c) => c.id !== id));
  }

  if (loading) return <div className="h-48 animate-pulse rounded-3xl bg-card" />;

  const inputClass =
    "w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent";

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Bike Categories ({categories.length})</h1>
          <p className="mt-1 text-sm text-foreground/50">
            Categories riders browse and Service Providers choose when adding a bike. One category per type.
          </p>
        </div>
        {editingId === null && freeTypes.length > 0 && (
          <button
            type="button"
            onClick={startNew}
            className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            Add category
          </button>
        )}
      </div>

      {editingId !== null && (
        <form onSubmit={save} className="mt-6 rounded-2xl border border-foreground/10 bg-card p-5">
          <p className="text-sm font-semibold">{editingId === "new" ? "New category" : "Edit category"}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-foreground/50">
              Name
              <input
                required
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value, ...(editingId === "new" ? { slug: slugify(e.target.value) } : {}) }))
                }
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <label className="text-xs text-foreground/50">
              Slug (used in links)
              <input required value={form.slug} onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))} className={`mt-1 ${inputClass}`} />
            </label>
            <label className="text-xs text-foreground/50">
              Type
              <select
                required
                value={form.type}
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                className={`mt-1 ${inputClass}`}
              >
                {CATEGORY_TYPES.filter((t) => t === form.type || !usedTypes.has(t)).map((t) => (
                  <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-foreground/50">
              Sort order
              <input
                type="number"
                min={0}
                max={999}
                value={form.sortOrder}
                onChange={(e) => setForm((f) => ({ ...f, sortOrder: Number(e.target.value) }))}
                className={`mt-1 ${inputClass}`}
              />
            </label>
          </div>
          <div className="mt-4 flex items-center gap-3">
            {form.imageUrl && <img src={form.imageUrl} alt="" className="h-12 w-16 rounded-lg object-cover" />}
            <input
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              disabled={uploading}
              className="block text-xs text-foreground/60 file:mr-3 file:rounded-lg file:border-0 file:bg-foreground/10 file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
            <span className="text-xs text-foreground/40">{uploading ? "Uploading…" : "Image (optional)"}</span>
            {form.imageUrl && (
              <button type="button" onClick={() => setForm((f) => ({ ...f, imageUrl: "" }))} className="text-xs text-red-400">
                Remove image
              </button>
            )}
          </div>
          <div className="mt-5 flex gap-3">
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

      <div className="mt-6 overflow-x-auto rounded-2xl border border-foreground/10 bg-card">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-foreground/50">
              <th className="px-5 py-3 font-medium">Order</th>
              <th className="px-5 py-3 font-medium">Name</th>
              <th className="px-5 py-3 font-medium">Type</th>
              <th className="px-5 py-3 font-medium">Slug</th>
              <th className="px-5 py-3 font-medium">Bikes</th>
              <th className="px-5 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.id} className="border-b border-foreground/5 last:border-0">
                <td className="px-5 py-3 text-foreground/60">{c.sortOrder}</td>
                <td className="px-5 py-3 font-medium">{c.name}</td>
                <td className="px-5 py-3 text-foreground/60">{c.type.replace(/_/g, " ")}</td>
                <td className="px-5 py-3 font-mono text-xs text-foreground/60">{c.slug}</td>
                <td className="px-5 py-3 text-foreground/60">{c.bikeCount}</td>
                <td className="px-5 py-3">
                  <div className="flex gap-2">
                    <button type="button" onClick={() => startEdit(c)} className="rounded-lg border border-foreground/15 px-3 py-1 text-xs">
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(c.id)}
                      disabled={c.bikeCount > 0}
                      title={c.bikeCount > 0 ? "Bikes use this category" : undefined}
                      className="rounded-lg border border-red-500/20 px-3 py-1 text-xs text-red-400 hover:bg-red-500/10 disabled:opacity-40"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {categories.length === 0 && <div className="p-8 text-center text-sm text-foreground/50">No categories yet. Add the first one.</div>}
      </div>

      {deletingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => setDeletingId(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold">Delete category?</h3>
            <p className="mt-2 text-sm text-foreground/50">It will disappear from the app and website. This cannot be undone.</p>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setDeletingId(null)} className="flex-1 rounded-xl border border-foreground/10 px-4 py-2.5 text-sm font-medium">Cancel</button>
              <button type="button" onClick={() => remove(deletingId)} className="flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-medium text-white">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
