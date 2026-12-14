import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { OfferService } from "@bikie/services";
import { campaignTrackSchema } from "@bikie/validation";
import { enforceRateLimit } from "@/lib/rate-limit";

/** ADR-103 — public, anonymous funnel counter for the campaign page (QR scan / store click). */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "unknown").split(",")[0].trim();
  const limited = await enforceRateLimit("campaign-track", ip, { requests: 30, windowSeconds: 60 });
  if (limited) return limited;

  const parsed = campaignTrackSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });

  const { code } = await params;
  await OfferService.trackCampaign(code, parsed.data.event);
  return NextResponse.json({ ok: true });
}
