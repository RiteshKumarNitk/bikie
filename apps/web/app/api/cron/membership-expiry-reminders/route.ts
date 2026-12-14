import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";

/** ADR-103 — daily: remind users whose FREE membership ends within 3 days (once per membership). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || (request.headers.get("authorization") ?? "") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await OfferService.sendExpiryReminders();
  return NextResponse.json({ success: true, ...result });
}
