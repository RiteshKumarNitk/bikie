"use client";

import { useState } from "react";
import { useToast } from "@/components/ui/Toast";

export type OfferKind = "TRIAL" | "LAUNCH_OFFER" | "PROMO_CODE" | "CAMPAIGN";

export interface AdminOffer {
  id: string;
  kind: OfferKind;
  name: string;
  description: string | null;
  code: string | null;
  audience: "RIDER" | "SERVICE_PROVIDER" | "BOTH";
  userEligibility: "ANY" | "NEW_USERS" | "EXISTING_USERS";
  durationValue: number;
  durationUnit: "DAYS" | "MONTHS";
  maxRedemptions: number | null;
  redeemedCount: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  location: string | null;
  bannerUrl: string | null;
  terms: string | null;
  scanCount: number;
  storeClickCount: number;
  createdAt: string;
}

export const KIND_LABEL: Record<OfferKind, string> = {
  TRIAL: "Free trial",
  LAUNCH_OFFER: "Launch offer",
  PROMO_CODE: "Promo code",
  CAMPAIGN: "Campaign / camp",
};

export const AUDIENCE_LABEL = { RIDER: "Riders", SERVICE_PROVIDER: "Service Providers", BOTH: "Both" } as const;

export function durationLabel(value: number, unit: "DAYS" | "MONTHS") {
  if (unit === "MONTHS") return value % 12 === 0 ? `${value / 12} year${value === 12 ? "" : "s"}` : `${value} month${value === 1 ? "" : "s"}`;
  return `${value} day${value === 1 ? "" : "s"}`;
}

const PRESETS: { label: string; value: number; unit: "DAYS" | "MONTHS" }[] = [
  { label: "7 days", value: 7, unit: "DAYS" },
  { label: "15 days", value: 15, unit: "DAYS" },
  { label: "1 month", value: 1, unit: "MONTHS" },
  { label: "3 months", value: 3, unit: "MONTHS" },
  { label: "6 months", value: 6, unit: "MONTHS" },
  { label: "1 year", value: 12, unit: "MONTHS" },
];

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export async function apiError(res: Response, fallback: string) {
  const data = await res.json().catch(() => ({}) as Record<string, unknown>);
  if (typeof data.message === "string") return data.message;
  if (typeof data.error === "string") return data.error;
  return fallback;
}

const input = "w-full rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent";
const label = "text-xs text-foreground/50";

/** Create (no `offer`) or edit (with `offer`) a membership offer. All checks are repeated server-side. */
export function OfferForm({ offer, onSaved, onCancel }: { offer?: AdminOffer; onSaved: (o: AdminOffer) => void; onCancel: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<OfferKind>(offer?.kind ?? "PROMO_CODE");
  const [name, setName] = useState(offer?.name ?? "");
  const [description, setDescription] = useState(offer?.description ?? "");
  const [code, setCode] = useState(offer?.code ?? "");
  const [audience, setAudience] = useState(offer?.audience ?? "BOTH");
  const [userEligibility, setUserEligibility] = useState(offer?.userEligibility ?? "ANY");
  const [durationValue, setDurationValue] = useState(offer?.durationValue ?? 1);
  const [durationUnit, setDurationUnit] = useState<"DAYS" | "MONTHS">(offer?.durationUnit ?? "MONTHS");
  const [limited, setLimited] = useState(offer ? offer.maxRedemptions !== null : false);
  const [maxRedemptions, setMaxRedemptions] = useState(offer?.maxRedemptions ?? 100);
  const [startsAt, setStartsAt] = useState(toLocalInput(offer?.startsAt ?? null));
  const [endsAt, setEndsAt] = useState(toLocalInput(offer?.endsAt ?? null));
  const [location, setLocation] = useState(offer?.location ?? "");
  const [bannerUrl, setBannerUrl] = useState(offer?.bannerUrl ?? "");
  const [terms, setTerms] = useState(offer?.terms ?? "");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const needsCode = kind === "PROMO_CODE" || kind === "CAMPAIGN";
  const isCampaign = kind === "CAMPAIGN";

  async function uploadBanner(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) return toast.error("Failed to upload image. Please try again.");
      setBannerUrl((await res.json()).url);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name,
        description: description.trim() || null,
        audience,
        userEligibility,
        durationValue: Number(durationValue),
        durationUnit,
        maxRedemptions: limited ? Number(maxRedemptions) : null,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        location: isCampaign ? location.trim() || null : null,
        bannerUrl: isCampaign ? bannerUrl || null : null,
        terms: terms.trim() || null,
      };
      if (needsCode) body.code = code;
      if (!offer) body.kind = kind;
      const res = await fetch(offer ? `/api/admin/offers/${offer.id}` : "/api/admin/offers", {
        method: offer ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) return toast.error(await apiError(res, "Could not save this offer. Check the fields."));
      const data = await res.json();
      toast.success(offer ? "Offer updated" : "Offer created");
      onSaved(data.offer);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-foreground/10 bg-card p-5">
      <p className="text-sm font-semibold">{offer ? "Edit offer" : "New offer"}</p>
      {offer && offer.redeemedCount > 0 && (
        <p className="mt-1 text-xs text-yellow-400">
          Changes apply to future claims only. {offer.redeemedCount} existing memberships keep their dates.
        </p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Type
          <select value={kind} disabled={!!offer} onChange={(e) => setKind(e.target.value as OfferKind)} className={`mt-1 ${input}`}>
            {Object.entries(KIND_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Name
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Jaipur Launch Camp" className={`mt-1 ${input}`} />
        </label>
        {needsCode && (
          <label className={label}>
            Code (riders type this in the app)
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ""))}
              placeholder="JAIPUR3"
              className={`mt-1 font-mono ${input}`}
            />
          </label>
        )}
        <label className={label}>
          Who can claim
          <select value={audience} onChange={(e) => setAudience(e.target.value as AdminOffer["audience"])} className={`mt-1 ${input}`}>
            <option value="BOTH">Riders and Service Providers</option>
            <option value="RIDER">Riders only</option>
            <option value="SERVICE_PROVIDER">Service Providers only</option>
          </select>
        </label>
        <label className={label}>
          New or existing users
          <select
            value={userEligibility}
            onChange={(e) => setUserEligibility(e.target.value as AdminOffer["userEligibility"])}
            className={`mt-1 ${input}`}
          >
            <option value="ANY">Everyone</option>
            <option value="NEW_USERS">New users only (joined after the start date)</option>
            <option value="EXISTING_USERS">Existing users only (joined before the start date)</option>
          </select>
        </label>
        <div className={label}>
          Free membership length
          <div className="mt-1 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setDurationValue(p.value);
                  setDurationUnit(p.unit);
                }}
                className={`rounded-full border px-3 py-1 text-xs ${
                  durationValue === p.value && durationUnit === p.unit ? "border-accent text-accent-text" : "border-foreground/15"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              type="number"
              min={1}
              max={durationUnit === "DAYS" ? 1098 : 36}
              value={durationValue}
              onChange={(e) => setDurationValue(Number(e.target.value))}
              className={`${input} max-w-[7rem]`}
            />
            <select value={durationUnit} onChange={(e) => setDurationUnit(e.target.value as "DAYS" | "MONTHS")} className={`${input} max-w-[9rem]`}>
              <option value="DAYS">days</option>
              <option value="MONTHS">months</option>
            </select>
          </div>
        </div>
        <div className={label}>
          Participant limit
          <div className="mt-1 flex items-center gap-3">
            <select value={limited ? "LIMITED" : "UNLIMITED"} onChange={(e) => setLimited(e.target.value === "LIMITED")} className={`${input} max-w-[10rem]`}>
              <option value="UNLIMITED">Unlimited</option>
              <option value="LIMITED">First N users</option>
            </select>
            {limited && (
              <input
                type="number"
                min={1}
                value={maxRedemptions}
                onChange={(e) => setMaxRedemptions(Number(e.target.value))}
                className={`${input} max-w-[8rem]`}
              />
            )}
          </div>
        </div>
        <label className={label}>
          Starts (optional)
          <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={`mt-1 ${input}`} />
        </label>
        <label className={label}>
          Ends (optional)
          <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={`mt-1 ${input}`} />
        </label>
        {isCampaign && (
          <label className={label}>
            Location
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Jaipur" className={`mt-1 ${input}`} />
          </label>
        )}
      </div>
      <label className={`mt-3 block ${label}`}>
        Description (optional)
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={`mt-1 ${input}`} />
      </label>
      <label className={`mt-3 block ${label}`}>
        Terms and conditions (optional)
        <textarea value={terms} onChange={(e) => setTerms(e.target.value)} rows={3} className={`mt-1 ${input}`} />
      </label>
      {isCampaign && (
        <div className="mt-3 flex items-center gap-3">
          {bannerUrl && <img src={bannerUrl} alt="" className="h-12 w-20 rounded-lg object-cover" />}
          <input type="file" accept="image/*" onChange={uploadBanner} disabled={uploading} className="text-xs text-foreground/60" />
          <span className="text-xs text-foreground/40">{uploading ? "Uploading…" : "Banner image (optional)"}</span>
        </div>
      )}
      <div className="mt-5 flex gap-3">
        <button
          type="submit"
          disabled={saving || uploading}
          className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-full border border-foreground/15 px-5 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}
