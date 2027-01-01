/**
 * ADR-123 — who may see an SOS alert outside dispatch, and at what radius.
 *
 * Paging (escalation.application.ts) already reaches only active riders inside a widening
 * radius. Every *read* path (the nearby-alerts list, alert detail by ID, a partner's "Nearby
 * Requests") must follow that same radius, so an alert is never visible to someone who is
 * outside the range it has actually reached.
 */

/** Same freshness window `findNearbyAroundPoint` (rider-location.repository.ts) uses for
 * dispatch — a viewer is "active" on exactly the same terms as a dispatch candidate. */
export const SOS_ACTIVE_VIEWER_MAX_AGE_MINUTES = 30;

/** Distances shown to a non-privileged viewer are rounded to this step, so a few calls from
 * different (possibly spoofed) points can't be combined to work out the reporter's exact spot. */
export const SOS_VIEWER_DISTANCE_STEP_METERS = 500;

function kmEnvToMeters(name: string, fallbackKm: number): number {
  const raw = Number(process.env[name]);
  const km = Number.isFinite(raw) && raw > 0 ? raw : fallbackKm;
  return km * 1000;
}

/** Radius the first dispatch tier starts at — `SOS_RADIUS_START_KM`, default 5 km. */
export function sosRadiusStartMeters(): number {
  return kmEnvToMeters("SOS_RADIUS_START_KM", 5);
}

/** Largest radius escalation ever widens to — `SOS_RADIUS_MAX_KM`, default 20 km. */
export function sosRadiusMaxMeters(): number {
  return kmEnvToMeters("SOS_RADIUS_MAX_KM", 20);
}

export function roundDistanceForViewer(distanceMeters: number): number {
  const step = SOS_VIEWER_DISTANCE_STEP_METERS;
  return Math.max(step, Math.round(distanceMeters / step) * step);
}

/** The viewer's saved rider_location row, as the visibility rule needs it. */
export type SosViewerFix = {
  sharingEnabled: boolean;
  receiveSosAlerts: boolean;
  latitude: number | null;
  longitude: number | null;
  updatedAt: Date;
};

export type SosViewerInactiveReason = "LOCATION_SHARING_OFF" | "SOS_ALERTS_OFF" | "LOCATION_STALE";

/** Whether a saved fix makes this viewer an active rider — the same three conditions
 * `findNearbyAroundPoint` applies to dispatch candidates. */
export function evaluateViewerFix(
  fix: SosViewerFix | null,
  now: Date = new Date(),
): { ok: true; latitude: number; longitude: number } | { ok: false; reason: SosViewerInactiveReason } {
  if (!fix || !fix.sharingEnabled) return { ok: false, reason: "LOCATION_SHARING_OFF" };
  if (!fix.receiveSosAlerts) return { ok: false, reason: "SOS_ALERTS_OFF" };
  if (fix.latitude === null || fix.longitude === null) return { ok: false, reason: "LOCATION_STALE" };
  const ageMs = now.getTime() - fix.updatedAt.getTime();
  if (ageMs > SOS_ACTIVE_VIEWER_MAX_AGE_MINUTES * 60_000) return { ok: false, reason: "LOCATION_STALE" };
  return { ok: true, latitude: fix.latitude, longitude: fix.longitude };
}
