import { NextResponse } from "next/server";
import { SOSService, SOSDispatchService, RealtimeService, isServiceProviderAccountType } from "@bikie/services";
import { sosAlertCreateSchema, sosActiveAlertsQuerySchema } from "@bikie/validation";
import { requireMembership, requireSosAccess } from "@/lib/require-role";
import { enforceRateLimit } from "@/lib/rate-limit";

/** ADR-108 — browsing nearby alerts to respond to is part of the same free-for-Riders path as
 * viewing/offering on one directly; `requireSosAccess()`, not `requireMembership()`. Creating an
 * alert below (`POST`) is unaffected and stays on `requireMembership()` — sending stays paid.
 *
 * ADR-123 — visibility follows the radius the SOS has actually been dispatched to, from the
 * viewer's SAVED location (the same one dispatch pages by), not a fixed 25 km around whatever
 * `lat`/`lng` the client sends. A `lat`/`lng` pair is still accepted, but only to refresh the
 * viewer's saved fix first (a no-op unless Be findable is on). A viewer who isn't an active rider
 * gets `200 { alerts: [...], reason }` — `reason` says what to turn on — instead of the old
 * `400 LOCATION_REQUIRED`. Admins still see every alert network-wide. */
export async function GET(request: Request) {
  const { session, error } = await requireSosAccess();
  if (error) return error;

  const url = new URL(request.url);
  const parsed = sosActiveAlertsQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { lat, lng } = parsed.data;

  const viewer = {
    userId: session.user.id,
    isAdmin: session.user.role === "ADMIN",
    isServiceProvider: isServiceProviderAccountType(session.user),
  };

  if (viewer.isAdmin) {
    const alerts = await SOSService.getActiveAlerts(undefined, viewer);
    return NextResponse.json({ alerts, reason: null });
  }

  // The fix refresh shares the `PUT /api/rider-location` budget, so polling this list can't be
  // used to move the saved location around faster than the location endpoint itself allows. Over
  // budget just skips the refresh; the list still comes back from the last saved fix.
  let freshFix: { latitude: number; longitude: number } | undefined;
  if (lat !== undefined && lng !== undefined) {
    const limited = await enforceRateLimit("rider-location-update", session.user.id, {
      requests: 30,
      windowSeconds: 300,
    });
    if (!limited) freshFix = { latitude: lat, longitude: lng };
  }

  const { alerts, reason } = await SOSService.getNearbyAlertsForViewer(viewer, freshFix);
  return NextResponse.json({ alerts, reason });
}

export async function POST(request: Request) {
  const { session, error } = await requireMembership();
  if (error) return error;

  // SOS alerts fan out to nearby riders + SMS/WhatsApp/email — cap how often one
  // account can trigger that (real emergencies are rare; 5 per 5 minutes is generous
  // headroom over a genuine false-alarm-then-correction flow while blocking spam/abuse).
  const rateLimitError = await enforceRateLimit("sos-alert-create", session.user.id, {
    requests: 5,
    windowSeconds: 300,
  });
  if (rateLimitError) return rateLimitError;

  const parsed = sosAlertCreateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const alert = await SOSService.createAlert(session.user.id, parsed.data);
  const profileWarning = await SOSService.getProfileWarning(session.user.id);

  // Fan-out: SMS + WhatsApp + email (+ in-app/push) to nearby riders, same-city service
  // providers, the reporter's emergency contacts, and optional emergency-services numbers.
  // Degrades to [SMS|WHATSAPP|EMAIL][DEV] console logs when live credentials are unset. Runs
  // before the realtime broadcast below and is never allowed to depend on it succeeding — this
  // is the actual notification path; the broadcast is just a live-feed convenience.
  const dispatch = await SOSDispatchService.fanOut(alert).catch((err) => {
    console.error("[SOS][DISPATCH] failed", err);
    return null;
  });

  // Admin live feed only (ADR-123). The `global` channel reaches every signed-in SSE connection
  // (any Rider/Service Provider with Chat open), so an SOS broadcast there went to the whole
  // network regardless of distance — nearby riders are reached by the dispatch above instead.
  // Best-effort only — a Redis failure here must never abort the response or block the real
  // dispatch above, which has already run by this point regardless of what happens next.
  await RealtimeService.publishToAdmins("sos_alert", alert).catch((err) => {
    console.error("[SOS][BROADCAST] failed", err);
  });

  return NextResponse.json({
    alert,
    dispatch,
    profileWarning,
  });
}
