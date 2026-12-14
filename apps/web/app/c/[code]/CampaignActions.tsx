"use client";

import { useEffect, useState } from "react";

function track(code: string, event: "scan" | "store") {
  fetch(`/api/campaigns/${encodeURIComponent(code)}/track`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event }),
    keepalive: true,
  }).catch(() => undefined);
}

export function CampaignActions({
  code,
  playStoreUrl,
  appStoreUrl,
}: {
  code: string;
  playStoreUrl: string;
  appStoreUrl: string | null;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // One "scan" per browser session per code, so refreshes don't inflate the count.
    const key = `bikie-campaign-scan-${code}`;
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, "1");
      track(code, "scan");
    }
  }, [code]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked; the code is visible on screen anyway.
    }
  }

  return (
    <div className="mt-6 space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-foreground/15 bg-card px-5 py-4">
        <div>
          <p className="text-xs text-foreground/50">Your code</p>
          <p className="font-mono text-2xl font-semibold tracking-wider">{code}</p>
        </div>
        <button type="button" onClick={copy} className="rounded-full border border-foreground/20 px-4 py-2 text-sm">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <a
          href={playStoreUrl}
          onClick={() => track(code, "store")}
          className="rounded-full bg-accent px-5 py-3 text-center text-sm font-semibold text-white hover:bg-accent-hover"
        >
          Get it on Google Play
        </a>
        {appStoreUrl && (
          <a
            href={appStoreUrl}
            onClick={() => track(code, "store")}
            className="rounded-full bg-foreground px-5 py-3 text-center text-sm font-semibold text-background"
          >
            Download on the App Store
          </a>
        )}
      </div>
    </div>
  );
}
