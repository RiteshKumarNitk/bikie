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
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  await ModerationService.banUser(id, session.user.id, parsed.data.reason, parsed.data.reportId);
  // Without this, a banned user's already-cached session keeps its stale `accountStatus: ACTIVE`
  // snapshot and `evaluateSession`'s moderation fast-path never sees the ban until that cache
  // entry's own TTL expires on its own (sessions last 365 days).
  await refreshCachedUserSessions(id);
  await logAdminAction({
    userId: session.user.id,
    action: "BAN_USER",
    entity: "User",
    entityId: id,
    metadata: { reason: parsed.data.reason },
  });

  return NextResponse.json({ success: true });
}
