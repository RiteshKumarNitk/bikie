import { NextResponse } from "next/server";
import { ModerationService } from "@bikie/services";
import { moderationDurationSchema } from "@bikie/validation";
import { refreshCachedUserSessions } from "@bikie/auth";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const { id } = await params;
  const parsed = moderationDurationSchema.safeParse(await request.json());
  if (!parsed.success || !parsed.data.durationHours) {
    return NextResponse.json({ error: "durationHours is required" }, { status: 400 });
  }

  await ModerationService.suspendUser(id, session.user.id, parsed.data.reason, parsed.data.durationHours, parsed.data.reportId);
  // See ban/route.ts's comment — same stale-cached-session gap applies to every accountStatus write.
  await refreshCachedUserSessions(id);
  await logAdminAction({
    userId: session.user.id,
    action: "SUSPEND_USER",
    entity: "User",
    entityId: id,
    metadata: { reason: parsed.data.reason, durationHours: parsed.data.durationHours },
  });

  return NextResponse.json({ success: true });
}
