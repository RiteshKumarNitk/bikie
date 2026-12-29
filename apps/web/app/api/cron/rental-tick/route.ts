import { NextResponse } from "next/server";
import { BookingService } from "@bikie/services";

/** ADR-117 — every 5 minutes: cancel booking requests the owner didn't accept in time, send
 * pickup/return reminders and late-return notices, and warn owners about bike papers expiring
 * within 15 days. Each send is claimed first, so overlapping runs never double-send. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || (request.headers.get("authorization") ?? "") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await BookingService.runScheduledTasks();
  return NextResponse.json({ success: true, ...result });
}
