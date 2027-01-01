import type { SOSAlertCreateInput, SOSAlertDTO } from "@bikie/types";
import { isPrivilegedViewer, redactAlertForViewer, type RawSOSAlertDTO } from "../domain/pii-redaction";
import { haversineDistanceMeters } from "../domain/eta";
import { deriveSeverity } from "../domain/severity";
import {
  evaluateViewerFix,
  roundDistanceForViewer,
  sosRadiusStartMeters,
  type SosViewerInactiveReason,
} from "../domain/sos-visibility";
import type { SafetyLocationPorts, SosLocationFilter } from "../ports";

/** ADR-045 — the caller's identity, used to decide how much of each alert they get to see.
 * Required (not optional) on every read below — redaction must never silently default to
 * "show everything" just because a caller forgot to pass it.
 *
 * `isServiceProvider` additionally backs the ADR-064 RED-tier exclusion (see
 * `isRedAlertHiddenFromServiceProvider` below) — Service Providers never get dispatched a RED/
 * EMERGENCY alert (`resolveServiceProviders`) or see one in their own "Nearby Requests" browse
 * list (`listNearbyOpenRequests`), so the general alert list/detail reads must not let them in
 * through a third door (browsing `/api/sos/alerts` directly, or a forwarded alert ID). */
export type AlertViewer = { userId: string; isAdmin: boolean; isServiceProvider: boolean };

/** ADR-064 — a Service Provider (not this alert's own reporter, not an admin) never gets to see
 * a RED/EMERGENCY alert through the general list/detail reads, exactly as they're already
 * excluded from its dispatch and from their own "Nearby Requests" browse list. Returning "hidden"
 * rather than a distinct error code lets both call sites degrade to their existing NOT_FOUND
 * handling, so this doesn't confirm the alert's existence to an ineligible viewer either. */
function isRedAlertHiddenFromServiceProvider(
  alert: { userId: string; type: string },
  viewer: AlertViewer,
): boolean {
  return (
    viewer.isServiceProvider &&
    !viewer.isAdmin &&
    alert.userId !== viewer.userId &&
    deriveSeverity(alert.type) === "EMERGENCY"
  );
}

/** ADR-123 — what `getNearbyAlertsForViewer` returns: the alerts this viewer may see, and, when
 * they aren't an active rider right now, why (so the client can tell them what to turn on). */
export type NearbyAlertsForViewer = { alerts: SOSAlertDTO[]; reason: SosViewerInactiveReason | null };

export function createSosApplication(ports: SafetyLocationPorts) {
  /** ADR-123 — the viewer's own saved fix, optionally refreshed from a fix the client just sent.
   * The refresh goes through the same `updateLocationIfSharing` write as `PUT /api/rider-location`
   * (a no-op unless sharing is already on), so a client-sent coordinate is never trusted on its
   * own: it only counts once it's the viewer's saved location, the same one dispatch pages by. */
  async function loadViewerFix(userId: string, freshFix?: { latitude: number; longitude: number }) {
    if (freshFix) {
      await ports.riderLocation
        .updateLocationIfSharing(userId, freshFix.latitude, freshFix.longitude)
        .catch(() => 0);
    }
    const saved = await ports.riderLocation.getViewerFix(userId).catch(() => null);
    return evaluateViewerFix(saved);
  }

  function withViewerDistance(
    alert: RawSOSAlertDTO,
    viewerPoint: { latitude: number; longitude: number } | null,
  ): RawSOSAlertDTO & { distanceMeters?: number | null } {
    if (!viewerPoint) return { ...alert, distanceMeters: null };
    return {
      ...alert,
      distanceMeters: haversineDistanceMeters(viewerPoint.latitude, viewerPoint.longitude, alert.latitude, alert.longitude),
    };
  }

  /** Redaction for one viewer, plus ADR-123's distance rounding for anyone who isn't privileged
   * — an exact distance from a few different points would give the exact location back. */
  function presentForViewer(alert: RawSOSAlertDTO & { distanceMeters?: number | null }, viewer: AlertViewer): SOSAlertDTO {
    const privileged = isPrivilegedViewer(alert, viewer);
    const redacted = redactAlertForViewer(alert, privileged);
    if (privileged || typeof redacted.distanceMeters !== "number") return redacted;
    return { ...redacted, distanceMeters: roundDistanceForViewer(redacted.distanceMeters) };
  }

  return {
    async createAlert(userId: string, data: SOSAlertCreateInput): Promise<RawSOSAlertDTO> {
      // Best-effort (ADR-038): a failed/timed-out lookup must never block sending the alert —
      // every downstream reader (dispatch text, UI) already falls back to city/raw coordinates
      // when these come back null.
      const geocoded = await ports.geocoding.reverseGeocode(data.latitude, data.longitude).catch(() => null);

      return ports.sosAlerts.createAlert({
        userId,
        ...data,
        severity: deriveSeverity(data.type),
        currentRadiusMeters: sosRadiusStartMeters(),
        // Set to the real value by escalation.seedEscalation() right after creation — the
        // repository just needs a non-throwing value at insert time.
        nextEscalationAt: null,
        placeName: geocoded?.placeName ?? null,
        area: geocoded?.area ?? null,
        formattedAddress: geocoded?.formattedAddress ?? null,
        // Prefer the server-geocoded city over the client's — the client falls back to the
        // literal string "Unknown" when the reporter doesn't type one, and `city` is the one
        // location field ADR-045 keeps visible to a pre-assignment candidate responder, so a
        // bad client value here is what they see in the SOS SMS. Only override when geocoding
        // actually produced a city; otherwise keep whatever the client sent.
        city: geocoded?.city ?? data.city,
      });
    },

    async getActiveAlerts(location: SosLocationFilter | undefined, viewer: AlertViewer): Promise<SOSAlertDTO[]> {
      const alerts = await ports.sosAlerts.getActiveAlerts(location);
      return alerts
        .filter((alert) => !isRedAlertHiddenFromServiceProvider(alert, viewer))
        .map((alert) => redactAlertForViewer(alert, isPrivilegedViewer(alert, viewer)));
    },

    /**
     * ADR-123 — the nearby-alerts list for a non-admin viewer. An alert is shown only if the
     * viewer is its reporter or assigned helper, was paged for it (or already offered/declined),
     * or is an active rider — Be findable on, SOS alerts on, saved fix under 30 minutes old, the
     * same terms dispatch uses — whose saved fix is inside the alert's *current* radius (the one
     * escalation has actually widened to), not a fixed 25 km around whatever point the client
     * sends. Admins keep using `getActiveAlerts(undefined, …)` for the network-wide view.
     */
    async getNearbyAlertsForViewer(
      viewer: AlertViewer,
      freshFix?: { latitude: number; longitude: number },
    ): Promise<NearbyAlertsForViewer> {
      const fix = await loadViewerFix(viewer.userId, freshFix);
      const viewerPoint = fix.ok ? { latitude: fix.latitude, longitude: fix.longitude } : null;

      const active = (await ports.sosAlerts.getActiveAlerts(undefined)).filter(
        (alert) => !isRedAlertHiddenFromServiceProvider(alert, viewer),
      );
      const withDistance = active.map((alert) => withViewerDistance(alert, viewerPoint));

      const inRadius = (a: (typeof withDistance)[number]) =>
        typeof a.distanceMeters === "number" && a.distanceMeters <= a.currentRadiusMeters;
      const isOwnOrAssigned = (a: RawSOSAlertDTO) =>
        a.userId === viewer.userId || a.assignedHelperId === viewer.userId;

      const needLookup = withDistance.filter((a) => !isOwnOrAssigned(a) && !inRadius(a)).map((a) => a.id);
      const [notified, responded] = needLookup.length
        ? await Promise.all([
            ports.sosAlerts.findAlertIdsNotifiedToUser(viewer.userId, needLookup).catch(() => new Set<string>()),
            ports.sosOffers.findRespondedAlertIds(viewer.userId, needLookup).catch(() => new Set<string>()),
          ])
        : [new Set<string>(), new Set<string>()];

      const visible = withDistance
        .filter((a) => isOwnOrAssigned(a) || inRadius(a) || notified.has(a.id) || responded.has(a.id))
        .sort((a, b) => (a.distanceMeters ?? Number.POSITIVE_INFINITY) - (b.distanceMeters ?? Number.POSITIVE_INFINITY));

      return {
        alerts: visible.map((a) => presentForViewer(a, viewer)),
        reason: fix.ok ? null : fix.reason,
      };
    },

    /**
     * ADR-123 — alert detail by ID under the same rule as `getNearbyAlertsForViewer`: a Rider who
     * is not the reporter/assigned helper/admin gets `null` (the route's 404) unless they were
     * paged for it, already offered/declined, or are an active rider inside its current radius.
     * Service Providers keep the existing ADR-064 behavior (Red hidden, Amber visible): their own
     * "Nearby Requests" list and its detail screen run on a live GPS fix that is never saved, so
     * there is no saved location to check them against here.
     */
    async getAlertByIdForViewer(alertId: string, viewer: AlertViewer): Promise<SOSAlertDTO | null> {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return null;
      if (isRedAlertHiddenFromServiceProvider(alert, viewer)) return null;

      const ownOrAssigned = alert.userId === viewer.userId || alert.assignedHelperId === viewer.userId;
      if (viewer.isAdmin || ownOrAssigned || viewer.isServiceProvider) return presentForViewer(alert, viewer);

      const [notified, responded] = await Promise.all([
        ports.sosAlerts.findAlertIdsNotifiedToUser(viewer.userId, [alert.id]).catch(() => new Set<string>()),
        ports.sosOffers.findRespondedAlertIds(viewer.userId, [alert.id]).catch(() => new Set<string>()),
      ]);
      if (notified.has(alert.id) || responded.has(alert.id)) return presentForViewer(alert, viewer);

      if (alert.status !== "ACTIVE") return null;
      const fix = await loadViewerFix(viewer.userId);
      if (!fix.ok) return null;
      const located = withViewerDistance(alert, { latitude: fix.latitude, longitude: fix.longitude });
      if (typeof located.distanceMeters !== "number" || located.distanceMeters > alert.currentRadiusMeters) return null;
      return presentForViewer(located, viewer);
    },

    /** A rider's own currently-open alerts — for surfacing "your active SOS alert" on Home,
     * independent of whether they've shared their location (`getActiveAlerts` above requires it
     * and returns the whole nearby community, the wrong shape for this). Never redacted: a
     * reporter is always the privileged viewer of their own alert. */
    async getMyActiveAlerts(userId: string): Promise<SOSAlertDTO[]> {
      const alerts = await ports.sosAlerts.getActiveAlertsForReporter(userId);
      return alerts.map((alert) => redactAlertForViewer(alert, isPrivilegedViewer(alert, { userId, isAdmin: false })));
    },

    async getAlertById(alertId: string, viewer: AlertViewer): Promise<SOSAlertDTO | null> {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return null;
      if (isRedAlertHiddenFromServiceProvider(alert, viewer)) return null;
      return redactAlertForViewer(alert, isPrivilegedViewer(alert, viewer));
    },

    /**
     * Only the reporter, the assigned helper, or an admin may resolve an alert — resolving is
     * a claim that the emergency is over, and a bystander marking someone else's alert resolved
     * would hide it from responders. Checked here (not just at the route) so Flutter, which
     * calls through the same application method, can't bypass it either.
     */
    async resolveAlert(alertId: string, userId: string, isAdmin: boolean) {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return { ok: false as const, reason: "NOT_FOUND" as const };
      const isOwner = alert.userId === userId;
      const isAssignedHelper = alert.assignedHelperId === userId;
      if (!isOwner && !isAssignedHelper && !isAdmin) return { ok: false as const, reason: "FORBIDDEN" as const };

      await ports.sosAlerts.resolveAlert(alertId, userId);
      await ports.sosTimeline.record({ alertId, type: "SOS_RESOLVED", actorId: userId });

      // Close the helper's session too. Left open, it kept counting toward the helper's capacity
      // (`findActiveHelperUserIds`), so a Service Provider who helped once and then saw the alert
      // resolved was silently skipped by every later SOS and couldn't offer help again.
      // COMPLETED, not CANCELLED: the emergency is over, the rider can still rate the helper
      // (`submitRating` requires COMPLETED), and CANCELLED would also clear the alert's
      // `assignedHelperId` — the record of who helped.
      const session = await ports.sosSessions.getActiveSessionForAlert(alertId).catch(() => null);
      if (session) {
        await ports.sosSessions.updateSessionStatus(session.id, "COMPLETED").catch(console.error);
      }

      // Notify whichever party didn't do the resolving — the one who did already knows.
      // An admin override notifies both.
      const recipients = new Set<string>();
      if (!isOwner || isAdmin) recipients.add(alert.userId);
      if (alert.assignedHelperId && (!isAssignedHelper || isAdmin)) recipients.add(alert.assignedHelperId);
      await Promise.all(
        [...recipients].map((recipientId) =>
          ports.notifications
            .notify(recipientId, "SOS_ALERT", "SOS closed", "This SOS alert has been marked resolved.", "sos_alert", alertId)
            .catch(console.error),
        ),
      );

      return { ok: true as const };
    },

    /** §28 — the reporter (or an admin) cancels an SOS while it's being dispatched. Stops the
     * dispatch (nextEscalationAt is cleared), expires every outstanding offer, ends an already-
     * assigned helper's active session if one exists ("already assigned → appropriate
     * cancellation flow" — the provider is never left travelling to a cancelled emergency), and
     * records the SOS_CANCELLED timeline event. Everyone who was mid-response gets told the
     * request is no longer available.
     */
    async cancelAlert(alertId: string, userId: string, isAdmin: boolean, reason?: string) {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return { ok: false as const, reason: "NOT_FOUND" as const };
      if (alert.userId !== userId && !isAdmin) return { ok: false as const, reason: "FORBIDDEN" as const };
      if (alert.status !== "ACTIVE") return { ok: false as const, reason: "ALERT_NOT_ACTIVE" as const };

      const assignedHelperId = alert.assignedHelperId;
      if (assignedHelperId) {
        const session = await ports.sosSessions.getActiveSessionForAlert(alertId).catch(() => null);
        if (session) {
          await ports.sosSessions
            .updateSessionStatus(session.id, "CANCELLED", reason ?? "SOS cancelled by rider")
            .catch(() => undefined);
        }
      }

      const expiredResponderIds = await ports.sosOffers.expireOpenOffersForAlert(alertId);
      const cancelled = await ports.sosAlerts.cancelAlert(alertId, userId);
      if (cancelled === 0) return { ok: false as const, reason: "ALERT_NOT_ACTIVE" as const };

      await ports.sosTimeline.record({
        alertId,
        type: "SOS_CANCELLED",
        actorId: userId,
        metadata: { reason: reason ?? null, expiredOffers: expiredResponderIds.length },
      });

      const recipients = new Set<string>();
      if (assignedHelperId) recipients.add(assignedHelperId);
      for (const id of expiredResponderIds) recipients.add(id);
      await Promise.all(
        [...recipients].map((recipientId) =>
          ports.notifications
            .notify(
              recipientId,
              "SOS_ALERT",
              "SOS cancelled",
              "This SOS request was cancelled by the rider and is no longer available.",
              "sos_alert",
              alertId,
            )
            .catch(console.error),
        ),
      );

      return { ok: true as const };
    },

    /** Deprecated alias target — kept only for the old /respond route (ADR-028: no facade
     * deletion without zero-use proof). New callers should use the session application's
     * offerHelp instead. */
    respondToAlert(alertId: string, responderId: string, message?: string) {
      return ports.sosAlerts.respondToAlert(alertId, responderId, message);
    },

    getAlertHistory(userId: string) {
      return ports.sosAlerts.getAlertHistory(userId);
    },

    /**
     * Cascades cleanup for stale alerts instead of a raw bulk update, so the timeline actually
     * captures why each one closed and any dangling active session doesn't linger assigned to
     * a helper who never followed through. Resolves each alert (`claimStaleAlertForResolve`)
     * BEFORE cascading side effects, not after — see that port method's doc comment for why.
     */
    async autoResolveStaleAlerts(minutes: number): Promise<void> {
      const stale = await ports.sosAlerts.autoResolveStaleAlerts(minutes);
      if (stale.length === 0) return;

      await Promise.all(
        stale.map(async ({ id: alertId, userId, assignedHelperId }) => {
          // Atomic claim FIRST — resolving before cascading side effects (not after, as before)
          // means two overlapping cron runs can't both cancel the session / record the timeline
          // event / notify for the same alert. A false claim is always a safe no-op: someone else
          // already resolved it in the meantime.
          const claimed = await ports.sosAlerts.claimStaleAlertForResolve(alertId);
          if (!claimed) return;

          const session = await ports.sosSessions.getActiveSessionForAlert(alertId).catch(() => null);
          if (session) {
            await ports.sosSessions
              .updateSessionStatus(session.id, "CANCELLED", "SOS auto-resolved (timed out)")
              .catch(() => undefined);
          }
          await ports.sosTimeline.record({ alertId, type: "SOS_RESOLVED", metadata: { reason: "auto-resolve-timeout" } });

          const recipients = assignedHelperId ? [userId, assignedHelperId] : [userId];
          await Promise.all(
            recipients.map((recipientId) =>
              ports.notifications
                .notify(
                  recipientId,
                  "SOS_ALERT",
                  "SOS closed",
                  "This SOS alert was automatically closed after 2 hours of inactivity.",
                  "sos_alert",
                  alertId,
                )
                .catch(console.error),
            ),
          );
        }),
      );
    },

    /**
     * Warn the reporter about gaps that make an SOS less effective: responders can't call them
     * back without a phone number, and with no emergency contacts saved the fan-out has nobody
     * guaranteed to reach (nearby riders depend on who happens to be sharing location).
     */
    async getProfileWarning(userId: string): Promise<string | null> {
      const [user, contacts] = await Promise.all([
        ports.userContact.findSosContactFields(userId),
        ports.emergencyContacts.findByUserId(userId).catch(() => []),
      ]);

      const missingFields: string[] = [];
      if (!user?.phone) missingFields.push("phone number");
      if (contacts.length === 0) missingFields.push("emergency contacts");
      if (missingFields.length === 0) return null;
      return `Your profile is missing: ${missingFields.join(", ")}. Update your profile so responders can reach you.`;
    },
  };
}

export type SosApplication = ReturnType<typeof createSosApplication>;
