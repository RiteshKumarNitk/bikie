import { NextResponse } from "next/server";
import { SOSService } from "@bikie/services";
import { requireSosAccess } from "@/lib/require-role";

/** `requireSosAccess`, not `requireMembership` (ADR-109): resolving is ownership-gated inside
 * `SOSService.resolveAlert` itself (reporter, assigned helper, or admin) — a free Rider assigned
 * as helper, or a reporter whose membership has since lapsed mid-SOS, must still be able to close
 * it out. `requireMembership` was blocking both before reaching that check. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSosAccess();
  if (error) return error;

  const { id } = await params;
  const result = await SOSService.resolveAlert(id, session.user.id, session.user.role === "ADMIN");
  if (!result.ok) {
    const status = result.reason === "NOT_FOUND" ? 404 : 403;
    return NextResponse.json({ error: result.reason }, { status });
  }
  return NextResponse.json({ success: true });
}