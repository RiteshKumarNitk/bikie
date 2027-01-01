import { NextResponse } from "next/server";
import { SOSService, SOSSessionService, isServiceProviderAccountType } from "@bikie/services";
import { requireSosAccess } from "@/lib/require-role";

/** Alert detail + timeline — same visibility rule as the active-alerts list (ADR-123: paged,
 * already responded, or an active rider inside the alert's current radius).
 * The active session, if one exists, is only attached for its participants or an admin.
 * `requireSosAccess` (not `requireMembership`) — a Service Provider clicking in from "Nearby
 * Requests" holds a Partner membership, not a Rider one. ADR-064 — a RED/EMERGENCY alert that
 * isn't this viewer's own stays hidden from a Service Provider even by direct ID (a forwarded
 * link), same as `getActiveAlerts` above. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session: authSession, error } = await requireSosAccess();
  if (error) return error;

  const { id } = await params;
  // ADR-045 — redacted (phone/email/exact location nulled) unless this viewer is the reporter,
  // the assigned helper, or an admin.
  // ADR-123 — a Rider who is neither the reporter, the assigned helper, nor an admin only gets
  // this alert if they were paged for it, already offered/declined, or are an active rider inside
  // its current radius; anyone else gets the same NOT_FOUND as a missing ID.
  const viewer = {
    userId: authSession.user.id,
    isAdmin: authSession.user.role === "ADMIN",
    isServiceProvider: isServiceProviderAccountType(authSession.user),
  };
  const alert = await SOSService.getAlertByIdForViewer(id, viewer);
  if (!alert) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const timeline = await SOSService.getTimelineForViewer(id, viewer, alert.userId);

  let sosSession = null;
  if (alert.assignedHelperId) {
    const active = await SOSSessionService.getActiveSessionForAlert(id);
    const isAdmin = authSession.user.role === "ADMIN";
    const isParticipant =
      active && (active.helperId === authSession.user.id || active.riderId === authSession.user.id);
    if (active && (isParticipant || isAdmin)) sosSession = active;
  }

  return NextResponse.json({ alert, timeline, session: sosSession });
}
