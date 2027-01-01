import { getSafetyLocationModule } from "./modules/safety-location/public";
import type { AlertViewer } from "./modules/safety-location/application/sos.application";
import { isPrivilegedViewer, redactAlertForViewer } from "./modules/safety-location/domain/pii-redaction";
import type { RawSOSAlertDTO, SosLocationFilter } from "./modules/safety-location/ports";
import type { SOSAlertDTO, SOSAlertCreateInput } from "@bikie/types";

/** Compatibility facade — routes keep importing SOSService. */
export const SOSService = {
  /** Always the raw, non-redacted alert (fresh from creation) — the caller immediately hands
   * this to SOSDispatchService.fanOut, before any HTTP read/redaction boundary (ADR-045). */
  async createAlert(userId: string, data: SOSAlertCreateInput): Promise<RawSOSAlertDTO> {
    return getSafetyLocationModule().sos.createAlert(userId, data);
  },

  /** ADR-045 — `viewer` decides how much PII each returned alert carries; see pii-redaction.ts. */
  async getActiveAlerts(location: SosLocationFilter | undefined, viewer: AlertViewer): Promise<SOSAlertDTO[]> {
    return getSafetyLocationModule().sos.getActiveAlerts(location, viewer);
  },

  async getAlertById(alertId: string, viewer: AlertViewer): Promise<SOSAlertDTO | null> {
    return getSafetyLocationModule().sos.getAlertById(alertId, viewer);
  },

  /** ADR-123 — the nearby-alerts list for a non-admin viewer: only alerts inside the radius the
   * SOS has actually reached (from the viewer's saved fix), or that the viewer was paged for.
   * `freshFix`, when given, is saved first exactly like `PUT /api/rider-location` would. */
  async getNearbyAlertsForViewer(viewer: AlertViewer, freshFix?: { latitude: number; longitude: number }) {
    return getSafetyLocationModule().sos.getNearbyAlertsForViewer(viewer, freshFix);
  },

  /** ADR-123 — alert detail by ID, `null` for a Rider who is outside the rule above. */
  async getAlertByIdForViewer(alertId: string, viewer: AlertViewer): Promise<SOSAlertDTO | null> {
    return getSafetyLocationModule().sos.getAlertByIdForViewer(alertId, viewer);
  },

  /** ADR-123 — the timeline as one viewer may see it. The per-candidate dispatch rows
   * (`HELPER_OFFERED`, one per person paged) are for the reporter and admins only; everyone else
   * gets the alert's own status events. */
  async getTimelineForViewer(alertId: string, viewer: { userId: string; isAdmin: boolean }, reporterId: string) {
    const events = await getSafetyLocationModule().ports.sosTimeline.listForAlert(alertId);
    if (viewer.isAdmin || viewer.userId === reporterId) return events;
    return events.filter((e) => e.type !== "HELPER_OFFERED");
  },

  /** A rider's own open alerts, regardless of location-sharing state — for a "your active SOS
   * alert" Home banner, distinct from `getActiveAlerts`'s location-gated community browse list. */
  async getMyActiveAlerts(userId: string): Promise<SOSAlertDTO[]> {
    return getSafetyLocationModule().sos.getMyActiveAlerts(userId);
  },

  async getTimeline(alertId: string) {
    return getSafetyLocationModule().ports.sosTimeline.listForAlert(alertId);
  },

  /** Backs "Share Mechanic" / "Share Fuel Contact" quick-actions on an open SOS session.
   * Radius-based off the alert's own coordinates (25km, the same "nearby" meaning used
   * everywhere else partner proximity matters) — not the alert's free-text `city`, which could
   * mismatch a genuinely nearby partner's own free-text `city` on spelling/casing/boundary and
   * hide them for no real reason. */
  async findNearbyPartners(latitude: number, longitude: number, type?: string) {
    return getSafetyLocationModule().ports.partnerDispatch.findNearPoint(latitude, longitude, 25_000, 10, {
      type,
      verifiedOnly: true,
    });
  },

  async resolveAlert(alertId: string, userId: string, isAdmin: boolean) {
    return getSafetyLocationModule().sos.resolveAlert(alertId, userId, isAdmin);
  },

  /** §28 — reporter/admin cancel while dispatching: stops dispatch, expires offers, notifies
   * responders, records the SOS_CANCELLED timeline event. */
  async cancelAlert(alertId: string, userId: string, isAdmin: boolean, reason?: string) {
    return getSafetyLocationModule().sos.cancelAlert(alertId, userId, isAdmin, reason);
  },

  async respondToAlert(alertId: string, responderId: string, message?: string) {
    return getSafetyLocationModule().sos.respondToAlert(alertId, responderId, message);
  },

  async getAlertHistory(userId: string) {
    return getSafetyLocationModule().sos.getAlertHistory(userId);
  },

  async autoResolveStaleAlerts(minutes: number) {
    return getSafetyLocationModule().sos.autoResolveStaleAlerts(minutes);
  },

  /** Warn the reporter when SOS responders cannot reach them by phone. */
  async getProfileWarning(userId: string): Promise<string | null> {
    return getSafetyLocationModule().sos.getProfileWarning(userId);
  },

  /** Admin-facing global on/off per channel for SOS dispatch (push/SMS only — see
   * domain/channel-selection.ts). Read by every SOS fan-out/escalation call before it decides
   * which channels to use; never affects WhatsApp/email or any other notification type. */
  async getNotificationSettings() {
    return getSafetyLocationModule().ports.sosNotificationSettings.get();
  },

  async updateNotificationSettings(data: { pushEnabled?: boolean; smsEnabled?: boolean }, adminId: string) {
    return getSafetyLocationModule().ports.sosNotificationSettings.update(data, adminId);
  },

  /** ADR-045, applied at the realtime boundary — `POST /api/sos/alerts` broadcasts the raw,
   * unredacted alert (so the reporter's own admin/self view and dispatch stay correct), but the
   * SSE route fans that same event out to every connected, authenticated client regardless of
   * role or membership. This redacts it per-recipient right before it's emitted over SSE, same
   * rule `getActiveAlerts`/`getAlertById` already apply at the REST boundary. */
  redactAlertForRealtimeViewer(alert: SOSAlertDTO, viewer: { userId: string; isAdmin: boolean }): SOSAlertDTO {
    return redactAlertForViewer(alert, isPrivilegedViewer(alert, viewer));
  },
};
