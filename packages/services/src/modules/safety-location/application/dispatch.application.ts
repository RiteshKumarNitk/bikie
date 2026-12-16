import type { RawSOSAlertDTO } from "../domain/pii-redaction";
import { getPlatformModule } from "../../platform/public";
import { resolveChannelAvailability } from "../domain/channel-selection";
import { deriveSeverity } from "../domain/severity";
import type { SOSRecipient } from "../domain/dispatch-message";
import type { SafetyLocationPorts } from "../ports";
import {
  createFanOutApplication,
  dispatchToRecipient,
  emptySummary,
  mergeSummaries,
  resolveEscalationRecipients,
  sendSosSmsSequentially,
  type FanOutDeps,
  type SOSDispatchSummary,
} from "./fan-out.application";
import { createEscalationApplication } from "./escalation.application";

const SOS_DISPATCH_IDEMPOTENCY_TTL_SECONDS = 86_400;

/**
 * Orchestrates SOS creation's two immediate legs (emergency contacts/services, and tier-1
 * nearby riders) into the one summary the API response and success screen render, then decides
 * whether the combined result is "zero recipients anywhere" and needs an immediate admin
 * escalation (ADR-030's guarantee, preserved across the ADR-033 staging change — see
 * fan-out.application.ts's doc comment on why this check moved here).
 *
 * Owns the idempotency claim for the WHOLE combined flow — it has to span both legs, since a
 * retried create-alert request must not double-notify either one.
 */
export function createDispatchOrchestrator(ports: SafetyLocationPorts) {
  const fanOutApp = createFanOutApplication(ports);
  const escalationApp = createEscalationApplication(ports);

  return {
    async fanOut(alert: RawSOSAlertDTO, deps: FanOutDeps = {}): Promise<SOSDispatchSummary> {
      const communications = deps.communications ?? ports.communications;
      const idempotency = deps.idempotency ?? getPlatformModule().ports.idempotency;
      const idemKey = `sos-dispatch:${alert.id}`;
      const settings = await ports.sosNotificationSettings.get();

      const claimed = await idempotency.claim(idemKey, SOS_DISPATCH_IDEMPOTENCY_TTL_SECONDS);
      if (!claimed) {
        const cached = await idempotency.recall<SOSDispatchSummary>(idemKey);
        if (cached) return cached;
        // In-flight duplicate — skip side effects; return an empty accounting summary.
        return emptySummary(resolveChannelAvailability(communications, settings));
      }

      const [contactsSummary, escalationResult] = await Promise.all([
        fanOutApp.fanOut(alert, deps),
        escalationApp.seedEscalation(alert, deps),
      ]);

      let summary = mergeSummaries(contactsSummary, escalationResult.summary);
      // ADR-104 — a dispatched Service Provider only defers the immediate admin alert for a
      // non-EMERGENCY (breakdown-type) alert. RED/EMERGENCY types (ACCIDENT, MEDICAL, …) never
      // count providers, so a provider can never be the reason admins aren't told at once.
      // (`resolveServiceProviders` already returns none for them — this keeps that true even if
      // the dispatch gate ever changes.)
      const providersCounted =
        deriveSeverity(alert.type) === "EMERGENCY" ? 0 : escalationResult.summary.serviceProviders;
      const respondersFound =
        summary.emergencyContacts + summary.emergencyServices + escalationResult.nearbyRiderCount + providersCounted;

      if (respondersFound === 0) {
        const availability = resolveChannelAvailability(communications, settings);
        const admins = await resolveEscalationRecipients(ports);
        const adminSummary = emptySummary(availability);
        // ADR-085 — SMS runs its own sequential loop alongside the parallel WhatsApp/email/
        // in-app dispatch, same pattern as fanOut/notifyRecipients (admins aren't capped by
        // markSmsEligibility, so every admin with a phone gets one, just one at a time).
        await Promise.all([
          sendSosSmsSequentially(alert, admins, communications, availability, adminSummary),
          Promise.all(
            admins.map((r: SOSRecipient) => dispatchToRecipient(alert, r, adminSummary, communications, ports, availability)),
          ),
        ]);
        adminSummary.escalatedToAdmins = admins.length;
        summary = mergeSummaries(summary, adminSummary);

        // Admins are alerted now (ADR-030's "never reach nobody"), but the escalation state that
        // seedEscalation just wrote is deliberately left alone: nobody inside the starting radius
        // doesn't mean nobody further out, so the radius keeps widening on the normal cron ticks
        // and still reaches riders/Service Providers up to SOS_RADIUS_MAX_KM. Previously this
        // jumped straight to the terminal ADMIN tier, which stopped widening for good.
        await ports.sosTimeline.record({ alertId: alert.id, type: "ESCALATED_ADMIN", metadata: { notified: admins.length, immediate: true } });
        console.error(
          `[SOS][DISPATCH][NO-RECIPIENTS] alert=${alert.id} city=${alert.city} — no nearby riders, Service Providers, ` +
            `emergency contacts, or emergency-services contact in the starting radius; alerted ${admins.length} admin(s) ` +
            `immediately, radius keeps widening.`,
        );
      }

      await ports.notifications
        .notify(
          alert.userId,
          "SOS_ALERT",
          "Your SOS alert is live",
          respondersFound > 0
            ? `Alerting ${respondersFound} responder(s) in ${alert.city}. Track responses in Dashboard → SOS.`
            : `No responders could be reached nearby in ${alert.city} yet — BIKIE admins are alerted and we're widening the search. Add emergency contacts in your profile and call local emergency services now.`,
          "sos_alert",
          alert.id,
        )
        .catch(console.error);

      console.log(
        `[SOS][DISPATCH] alert=${alert.id} nearby=${summary.nearbyRiders} contacts=${summary.emergencyContacts} ` +
          `sms=${summary.smsSent}/${summary.smsAttempted} wa=${summary.whatsappSent}/${summary.whatsappAttempted} ` +
          `email=${summary.emailSent}/${summary.emailAttempted} inApp=${summary.inAppNotified} admins=${summary.escalatedToAdmins}`,
      );

      await idempotency.remember(idemKey, summary, SOS_DISPATCH_IDEMPOTENCY_TTL_SECONDS);
      return summary;
    },
  };
}

export type DispatchOrchestrator = ReturnType<typeof createDispatchOrchestrator>;
