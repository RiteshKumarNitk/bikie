"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { apiError } from "@/components/admin/offers/OfferForm";

type AccountType = "RIDER" | "SERVICE_PROVIDER";

interface FreeMembership {
  id: string;
  accountType: AccountType;
  source: "TRIAL" | "LAUNCH_OFFER" | "PROMO_CODE" | "CAMPAIGN" | "COMPLIMENTARY";
  status: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  offerName: string | null;
  grantReason: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  user: { id: string; name: string; phone: string | null; email: string };
}

interface FoundUser {
  id: string;
  name: string;
  phone: string | null;
  email: string;
  accountType: AccountType;
}

const SOURCE_LABEL = {
  TRIAL: "Free trial",
  LAUNCH_OFFER: "Launch offer",
  PROMO_CODE: "Promo code",
  CAMPAIGN: "Campaign",
  COMPLIMENTARY: "Given by admin",
} as const;

const DURATIONS = [
  { label: "1 day", value: 1, unit: "DAYS" },
  { label: "7 days", value: 7, unit: "DAYS" },
  { label: "15 days", value: 15, unit: "DAYS" },
  { label: "1 month", value: 1, unit: "MONTHS" },
  { label: "2 months", value: 2, unit: "MONTHS" },
  { label: "3 months", value: 3, unit: "MONTHS" },
  { label: "6 months", value: 6, unit: "MONTHS" },
  { label: "1 year", value: 12, unit: "MONTHS" },
] as const;

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const input = "rounded-xl border border-foreground/15 bg-transparent px-4 py-2.5 text-sm outline-none focus:border-accent";

/** Duration picker shared by grant + extend: preset, custom days/months, or a custom end date. */
function DurationPicker({ value, onChange }: { value: DurationChoice; onChange: (v: DurationChoice) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={value.mode === "preset" ? `${value.value}-${value.unit}` : value.mode}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "custom") onChange({ mode: "custom", value: 10, unit: "DAYS" });
          else if (v === "date") onChange({ mode: "date", endDate: "" });
          else {
            const [n, u] = v.split("-");
            onChange({ mode: "preset", value: Number(n), unit: u as "DAYS" | "MONTHS" });
          }
        }}
        className={input}
      >
        {DURATIONS.map((d) => (
          <option key={d.label} value={`${d.value}-${d.unit}`}>{d.label}</option>
        ))}
        <option value="custom">Custom days / months</option>
        <option value="date">Until a date</option>
      </select>
      {value.mode === "custom" && (
        <>
          <input type="number" min={1} value={value.value} onChange={(e) => onChange({ ...value, value: Number(e.target.value) })} className={`${input} w-24`} />
          <select value={value.unit} onChange={(e) => onChange({ ...value, unit: e.target.value as "DAYS" | "MONTHS" })} className={input}>
            <option value="DAYS">days</option>
            <option value="MONTHS">months</option>
          </select>
        </>
      )}
      {value.mode === "date" && (
        <input type="date" value={value.endDate} onChange={(e) => onChange({ mode: "date", endDate: e.target.value })} className={input} />
      )}
    </div>
  );
}

type DurationChoice =
  | { mode: "preset" | "custom"; value: number; unit: "DAYS" | "MONTHS" }
  | { mode: "date"; endDate: string };

function durationBody(d: DurationChoice) {
  // A picked date means "until the end of that day" in India time.
  if (d.mode === "date") return { endDate: d.endDate ? new Date(`${d.endDate}T23:59:59+05:30`).toISOString() : undefined };
  return { durationValue: d.value, durationUnit: d.unit };
}

/**
 * ADR-103 — every free membership (trial / offer / promo / campaign / given by admin), with
 * Super Admin grant, extend and revoke. Paid memberships never appear here and can't be changed.
 */
export default function FreeMembershipsPage() {
  const toast = useToast();
  const [view, setView] = useState<"active" | "expiring" | "all">("active");
  const [rows, setRows] = useState<FreeMembership[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [found, setFound] = useState<FoundUser[]>([]);
  const [target, setTarget] = useState<FoundUser | null>(null);
  const [grantDuration, setGrantDuration] = useState<DurationChoice>({ mode: "preset", value: 1, unit: "MONTHS" });
  const [grantReason, setGrantReason] = useState("");
  const [busy, setBusy] = useState(false);

  const [action, setAction] = useState<{ row: FreeMembership; kind: "EXTEND" | "REVOKE" } | null>(null);
  const [actionDuration, setActionDuration] = useState<DurationChoice>({ mode: "preset", value: 1, unit: "MONTHS" });
  const [actionReason, setActionReason] = useState("");

  async function load(v = view) {
    setLoading(true);
    const res = await fetch(`/api/admin/free-memberships?view=${v}`);
    if (res.ok) setRows((await res.json()).memberships);
    setLoading(false);
  }

  useEffect(() => {
    load(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/admin/users/lookup?q=${encodeURIComponent(query)}`);
    if (res.ok) setFound((await res.json()).users);
  }

  async function grant() {
    if (!target) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/free-memberships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: target.id, reason: grantReason, ...durationBody(grantDuration) }),
      });
      if (!res.ok) return toast.error(await apiError(res, "Could not give the membership."));
      const data = await res.json();
      toast.success(`Free membership given until ${fmt(data.endDate)}`);
      setTarget(null);
      setFound([]);
      setQuery("");
      setGrantReason("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function runAction() {
    if (!action) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/free-memberships/${action.row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: action.kind,
          accountType: action.row.accountType,
          reason: actionReason,
          ...(action.kind === "EXTEND" ? durationBody(actionDuration) : {}),
        }),
      });
      if (!res.ok) return toast.error(await apiError(res, "Could not complete this action."));
      toast.success(action.kind === "EXTEND" ? "Membership extended" : "Membership revoked");
      setAction(null);
      setActionReason("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Free Memberships</h1>
        <p className="mt-1 text-sm text-foreground/50">
          Trials, offer, promo and campaign memberships, and ones given by the team. Paid memberships are not shown and cannot
          be changed here. Giving, extending and revoking needs a Super Admin and a reason, and is saved in the audit log.
        </p>
      </div>

      <section className="rounded-3xl bg-card p-6">
        <p className="text-sm font-semibold">Give a free membership</p>
        <form onSubmit={search} className="mt-3 flex flex-wrap gap-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Mobile number, email or name"
            className={`${input} min-w-[16rem] flex-1`}
          />
          <button type="submit" className="rounded-full border border-foreground/15 px-5 py-2 text-sm">Search</button>
        </form>
        {found.length > 0 && !target && (
          <ul className="mt-3 divide-y divide-foreground/10 rounded-xl border border-foreground/10">
            {found.map((u) => (
              <li key={u.id} className="flex items-center justify-between px-4 py-2 text-sm">
                <span>
                  {u.name} · {u.phone ?? u.email} · {u.accountType === "RIDER" ? "Rider" : "Service Provider"}
                </span>
                <button type="button" onClick={() => setTarget(u)} className="text-accent-text underline">Select</button>
              </li>
            ))}
          </ul>
        )}
        {target && (
          <div className="mt-4 space-y-3">
            <p className="text-sm">
              <span className="font-medium">{target.name}</span> · {target.phone ?? target.email} ·{" "}
              {target.accountType === "RIDER" ? "Rider" : "Service Provider"}{" "}
              <button type="button" onClick={() => setTarget(null)} className="ml-2 text-xs text-foreground/50 underline">Change</button>
            </p>
            <DurationPicker value={grantDuration} onChange={setGrantDuration} />
            <input
              value={grantReason}
              onChange={(e) => setGrantReason(e.target.value)}
              maxLength={300}
              placeholder="Reason (required, saved in the audit log)"
              className={`${input} w-full`}
            />
            <button
              type="button"
              onClick={grant}
              disabled={busy || grantReason.trim().length < 3}
              className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {busy ? "Saving…" : "Give free membership"}
            </button>
          </div>
        )}
      </section>

      <div className="flex gap-2">
        {(["active", "expiring", "all"] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`rounded-full px-4 py-1.5 text-sm ${view === v ? "bg-accent text-white" : "border border-foreground/15"}`}
          >
            {v === "active" ? "Active" : v === "expiring" ? "Ending in 7 days" : "All"}
          </button>
        ))}
      </div>

      {action && (
        <section className="rounded-2xl border border-foreground/10 bg-card p-5">
          <p className="text-sm font-semibold">
            {action.kind === "EXTEND" ? "Extend" : "Revoke"} free membership of {action.row.user.name}
          </p>
          <p className="mt-1 text-xs text-foreground/50">
            {action.kind === "EXTEND"
              ? `Adds time after the current end date (${fmt(action.row.endDate)}).`
              : "Ends the free membership now. The user keeps their account and can buy a membership."}
          </p>
          <div className="mt-3 space-y-3">
            {action.kind === "EXTEND" && <DurationPicker value={actionDuration} onChange={setActionDuration} />}
            <input
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              maxLength={300}
              placeholder="Reason (required)"
              className={`${input} w-full`}
            />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={runAction}
                disabled={busy || actionReason.trim().length < 3}
                className={`rounded-full px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                  action.kind === "REVOKE" ? "bg-red-500" : "bg-accent hover:bg-accent-hover"
                }`}
              >
                {action.kind === "EXTEND" ? "Extend" : "Revoke"}
              </button>
              <button type="button" onClick={() => setAction(null)} className="rounded-full border border-foreground/15 px-5 py-2 text-sm">
                Cancel
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="overflow-x-auto rounded-2xl border border-foreground/10 bg-card">
        {loading ? (
          <div className="h-32 animate-pulse" />
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-foreground/10 text-foreground/50">
                <th className="px-5 py-3 font-medium">User</th>
                <th className="px-5 py-3 font-medium">Account</th>
                <th className="px-5 py-3 font-medium">From</th>
                <th className="px-5 py-3 font-medium">Start</th>
                <th className="px-5 py-3 font-medium">Ends</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.accountType}-${r.id}`} className="border-b border-foreground/5 last:border-0">
                  <td className="px-5 py-3">
                    {r.user.name}
                    <span className="block text-xs text-foreground/50">{r.user.phone ?? r.user.email}</span>
                  </td>
                  <td className="px-5 py-3 text-foreground/60">{r.accountType === "RIDER" ? "Rider" : "Service Provider"}</td>
                  <td className="px-5 py-3 text-foreground/60">
                    {SOURCE_LABEL[r.source]}
                    {r.offerName ? ` · ${r.offerName}` : ""}
                    {r.grantReason ? <span className="block text-xs">{r.grantReason}</span> : null}
                  </td>
                  <td className="px-5 py-3 text-foreground/60">{fmt(r.startDate)}</td>
                  <td className="px-5 py-3">{fmt(r.endDate)}</td>
                  <td className="px-5 py-3 text-foreground/60">
                    {r.revokedAt ? "Revoked" : r.isActive ? "Active" : "Ended"}
                  </td>
                  <td className="px-5 py-3">
                    {r.isActive && (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setAction({ row: r, kind: "EXTEND" })} className="rounded-lg border border-foreground/15 px-3 py-1 text-xs">
                          Extend
                        </button>
                        <button
                          type="button"
                          onClick={() => setAction({ row: r, kind: "REVOKE" })}
                          className="rounded-lg border border-red-500/20 px-3 py-1 text-xs text-red-400"
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && rows.length === 0 && <div className="p-8 text-center text-sm text-foreground/50">Nothing here yet.</div>}
      </div>
    </div>
  );
}
