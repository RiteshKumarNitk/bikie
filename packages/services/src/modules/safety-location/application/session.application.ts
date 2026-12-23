import { estimateEtaMinutes, haversineDistanceMeters } from "../domain/eta";
import { partnerMatchesAlertType } from "../domain/partner-mapping";
import { deriveSeverity } from "../domain/severity";
import { getReputationModule, type ReputationApplication } from "../../reputation/public";
import { AlreadyAssignedError, AlreadyOfferedError, OfferNotAvailableError, type SafetyLocationPorts } from "../ports";


export type SessionApplicationDeps = { reputation?: ReputationApplication };

export function createSessionApplication(ports: SafetyLocationPorts, deps: SessionApplicationDeps = {}) {
  const reputation = deps.reputation ?? getReputationModule().reputation;

  return {
    /**
     * Helper taps "I'm Coming" (or, for a partner, "ACCEPT" on a request — same underlying call,
     * ADR-044). `opts.requireAvailableAndCapacity` is additive and opt-in: existing renter/
     * nearby-rider callers pass nothing and are completely unaffected. Belt-and-suspenders with
     * the dispatch-side filtering in escalation.application.ts's `resolveServiceProviders` — a
     * partner could otherwise still offer on an alert they were never eligible to be dispatched
     * for in the first place (e.g. by opening a deep link to an alert someone forwarded them).
     */
    async offerHelp(
      alertId: string,
      responderId: string,
      location?: { latitude: number; longitude: number },
      message?: string,
      opts?: { requireAvailableAndCapacity?: boolean },
    ) {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return { ok: false as const, reason: "NOT_FOUND" as const };
      if (alert.status !== "ACTIVE") return { ok: false as const, reason: "ALERT_NOT_ACTIVE" as const };
      if (alert.assignedHelperId) return { ok: false as const, reason: "ALREADY_ASSIGNED" as const };
      if (alert.userId === responderId) return { ok: false as const, reason: "FORBIDDEN" as const };

      if (opts?.requireAvailableAndCapacity) {
        const partner = await ports.partnerDispatch.getEligibilityFields(responderId);
        // FINAL PRODUCT MODEL — capability = a profile that exists and isn't admin-SUSPENDED;
        // verification is a separate trust badge and does NOT gate accepting assistance requests.
        // An unverified (DRAFT/PENDING/REJECTED) but available, type-matched provider passes.
        if (!partner || partner.verificationStatus === "SUSPENDED") {
          return { ok: false as const, reason: "NOT_VERIFIED" as const };
        }
        // ADR-056 — the ₹99/month Service Provider membership is what turns capability into
        // permission to actually operate (mirrors `evaluatePartnerCapability`'s membership check,
        // ADR-051). Checked here too, not only at dispatch fan-out
        // (`findEligiblePartnersNearPoint`), because this endpoint is reachable directly with any
        // alert ID a non-member happened to learn (a forwarded link, an expired membership after
        // the alert was already dispatched) — dispatch filtering alone doesn't cover that.
        if (!(await ports.partnerDispatch.hasActivePartnerMembership(responderId))) {
          return { ok: false as const, reason: "MEMBERSHIP_REQUIRED" as const };
        }
        if (!partner.isAvailable) return { ok: false as const, reason: "PARTNER_OFFLINE" as const };
        // ADR-064 — Service Providers are excluded entirely from the RED/EMERGENCY tier, same as
        // dispatch (`resolveServiceProviders`) and the "Nearby Requests" browse list
        // (`listNearbyOpenRequests`) already exclude it. Without this, a general-responder partner
        // could still open-and-offer on a RED alert by its ID: `partnerMatchesAlertType` has no
        // severity awareness and falls through to `isGeneralResponder` for every RED alert type
        // (none of ACCIDENT/MEDICAL/LIFE_THREATENING has a dedicated partner-type mapping).
        if (deriveSeverity(alert.type) === "EMERGENCY") {
          return { ok: false as const, reason: "FORBIDDEN" as const };
        }
        if (!partnerMatchesAlertType(partner, alert.type)) {
          return { ok: false as const, reason: "CATEGORY_MISMATCH" as const };
        }
        if ((await ports.sosSessions.findActiveHelperUserIds([responderId])).size > 0) {
          return { ok: false as const, reason: "AT_CAPACITY" as const };
        }
      }

      let distanceMeters: number | undefined;
      let etaMinutes: number | undefined;
      if (location) {
        distanceMeters = Math.round(
          haversineDistanceMeters(alert.latitude, alert.longitude, location.latitude, location.longitude),
        );
        etaMinutes = estimateEtaMinutes(distanceMeters);
      }

      let offer;
      try {
        offer = await ports.sosOffers.createOffer({ alertId, responderId, distanceMeters, etaMinutes, message });
      } catch (err) {
        if (err instanceof AlreadyOfferedError) return { ok: false as const, reason: "ALREADY_OFFERED" as const };
        throw err;
      }
      await ports.sosTimeline.record({
        alertId,
        type: "HELPER_OFFERED",
        actorId: responderId,
        metadata: { offerId: offer.id, distanceMeters, etaMinutes },
      });
      await ports.notifications
        .notify(
          alert.userId,
          "SOS_ALERT",
          "Someone offered to help",
          `${offer.responder.name} is ${distanceMeters ? `~${Math.round(distanceMeters / 100) / 10}km` : "nearby"} away and wants to help. Review their offer in Dashboard → SOS.`,
          "sos_alert",
          alertId,
        )
        .catch(console.error);

      return { ok: true as const, offer };
    },

    /** Helper taps "Cannot Help" on their own offer. */
    async withdrawOffer(offerId: string, responderId: string) {
      try {
        await ports.sosOffers.withdrawOffer(offerId, responderId);
        return { ok: true as const };
      } catch (err) {
        if (err instanceof OfferNotAvailableError) return { ok: false as const, reason: "OFFER_NOT_AVAILABLE" as const };
        throw err;
      }
    },

    /**
     * A responder (typically a partner browsing "Nearby Requests") declines without ever
     * offering (ADR-045) — a real, persisted decision, not a local UI-only dismissal. Never
     * notifies the reporter or touches the timeline: this is the responder's own private signal,
     * same as it silently not offering would have been, just now remembered so the same request
     * doesn't keep reappearing in their own list.
     */
    async declineAlert(alertId: string, responderId: string, message?: string) {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return { ok: false as const, reason: "NOT_FOUND" as const };
      if (alert.status !== "ACTIVE") return { ok: false as const, reason: "ALERT_NOT_ACTIVE" as const };
      if (alert.assignedHelperId) return { ok: false as const, reason: "ALREADY_ASSIGNED" as const };
      if (alert.userId === responderId) return { ok: false as const, reason: "FORBIDDEN" as const };

      try {
        await ports.sosOffers.declineAlert({ alertId, responderId, message });
        return { ok: true as const };
      } catch (err) {
        if (err instanceof AlreadyOfferedError) return { ok: false as const, reason: "ALREADY_RESPONDED" as const };
        throw err;
      }
    },

    async listOffers(alertId: string, actorId: string, isAdmin: boolean) {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return { ok: false as const, reason: "NOT_FOUND" as const };
      if (alert.userId !== actorId && !isAdmin) return { ok: false as const, reason: "FORBIDDEN" as const };
      const offers = await ports.sosOffers.listOffersForAlert(alertId);
      return { ok: true as const, offers };
    },

    /** Rider (or admin) accepts a specific helper's offer — the transactional assignment. */
    async acceptOffer(alertId: string, offerId: string, actorId: string, isAdmin: boolean) {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return { ok: false as const, reason: "NOT_FOUND" as const };
      if (alert.userId !== actorId && !isAdmin) return { ok: false as const, reason: "FORBIDDEN" as const };

      try {
        const { session, expiredResponderIds } = await ports.sosSessions.acceptOffer({ alertId, offerId, actorId });
        await ports.notifications
          .notify(session.helperId, "SOS_ALERT", "You're confirmed", "The rider accepted your offer to help. Open the SOS session to chat and navigate.", "sos_session", session.id)
          .catch(console.error);
        // ADR-047 — every other responder whose offer was just auto-expired by this acceptance
        // gets told directly, instead of only finding out by refreshing.
        await Promise.all(
          expiredResponderIds.map((responderId) =>
            ports.notifications
              .notify(
                responderId,
                "SOS_ALERT",
                "Request already assigned",
                "This assistance request has already been assigned to another responder.",
                "sos_alert",
                alertId,
              )
              .catch(console.error),
          ),
        );
        return { ok: true as const, session };
      } catch (err) {
        if (err instanceof AlreadyAssignedError) return { ok: false as const, reason: "ALREADY_ASSIGNED" as const };
        if (err instanceof OfferNotAvailableError) return { ok: false as const, reason: "OFFER_NOT_AVAILABLE" as const };
        throw err;
      }
    },

    /** Rider (or admin) rejects a specific helper's offer without assigning them. */
    async rejectOffer(alertId: string, offerId: string, actorId: string, isAdmin: boolean) {
      const alert = await ports.sosAlerts.getAlertById(alertId);
      if (!alert) return { ok: false as const, reason: "NOT_FOUND" as const };
      if (alert.userId !== actorId && !isAdmin) return { ok: false as const, reason: "FORBIDDEN" as const };

      try {
        await ports.sosOffers.rejectOffer(alertId, offerId, actorId);
        await ports.sosTimeline.record({ alertId, type: "HELPER_REJECTED", actorId, metadata: { offerId } });
        return { ok: true as const };
      } catch (err) {
        if (err instanceof OfferNotAvailableError) return { ok: false as const, reason: "OFFER_NOT_AVAILABLE" as const };
        throw err;
      }
    },

    async getSession(sessionId: string, actorId: string, isAdmin: boolean) {
      const session = await ports.sosSessions.getSessionById(sessionId);
      if (!session) return { ok: false as const, reason: "NOT_FOUND" as const };
      if (session.helperId !== actorId && session.riderId !== actorId && !isAdmin) {
        return { ok: false as const, reason: "FORBIDDEN" as const };
      }
      return { ok: true as const, session };
    },

    /**
     * Status ownership rule (flagged as a product decision, not purely architectural, when this
     * was planned): the helper drives ARRIVED/ASSISTANCE_IN_PROGRESS (they're the one physically
     * there to say so), the rider drives COMPLETED (confirming the emergency is actually over),
     * and either party can CANCELLED. Admins can always override.
     */
    async updateSessionStatus(
      sessionId: string,
      status: "HELPER_ARRIVED" | "ASSISTANCE_IN_PROGRESS" | "COMPLETED" | "CANCELLED",
      actorId: string,
      isAdmin: boolean,
      cancelReason?: string,
    ) {
      const session = await ports.sosSessions.getSessionById(sessionId);
      if (!session) return { ok: false as const, reason: "NOT_FOUND" as const };
      const isHelper = session.helperId === actorId;
      const isRider = session.riderId === actorId;
      if (!isHelper && !isRider && !isAdmin) return { ok: false as const, reason: "FORBIDDEN" as const };

      const helperOnly = status === "HELPER_ARRIVED" || status === "ASSISTANCE_IN_PROGRESS";
      const riderOnly = status === "COMPLETED";
      if (!isAdmin) {
        if (helperOnly && !isHelper) return { ok: false as const, reason: "FORBIDDEN" as const };
        if (riderOnly && !isRider) return { ok: false as const, reason: "FORBIDDEN" as const };
      }

      // A finished session is final (ADR-114). Before, cancelling an old session — a stale screen,
      // a late tap — still ran the CANCELLED side effect that clears the alert's assigned helper,
      // which by then could be a *different*, current helper on their way. Admins included:
      // there is nothing left to override on a closed session. Checked after the role rules, so
      // an action the caller may never take is still FORBIDDEN, whatever the session's state.
      if (session.status === "COMPLETED" || session.status === "CANCELLED") {
        return { ok: false as const, reason: "SESSION_CLOSED" as const };
      }

      const updated = await ports.sosSessions.updateSessionStatus(sessionId, status, cancelReason);
      const eventType =
        status === "HELPER_ARRIVED"
          ? "HELPER_ARRIVED"
          : status === "ASSISTANCE_IN_PROGRESS"
            ? "ASSISTANCE_STARTED"
            : status === "COMPLETED"
              ? "ASSISTANCE_COMPLETED"
              : "SOS_CANCELLED";
      await ports.sosTimeline.record({ alertId: updated.alertId, sessionId, type: eventType, actorId });

      if (status === "COMPLETED") {
        await reputation.recordAssist(updated.helperId).catch(console.error);
        // A completed session means the emergency is over — resolve the parent alert right now
        // instead of leaving it ACTIVE until the 120-minute stale-cron eventually catches it,
        // which would otherwise mislabel a successful rescue with the same
        // `reason: "auto-resolve-timeout"` a truly-abandoned alert gets (ADR-052).
        await ports.sosAlerts.resolveAlert(updated.alertId, actorId);
        await ports.sosTimeline.record({
          alertId: updated.alertId,
          sessionId,
          type: "SOS_RESOLVED",
          actorId,
          metadata: { reason: "session-completed" },
        });
      }

      const notifyUserId = isHelper ? updated.riderId : updated.helperId;
      const label =
        status === "HELPER_ARRIVED"
          ? "Your helper has arrived"
          : status === "ASSISTANCE_IN_PROGRESS"
            ? "Assistance has started"
            : status === "COMPLETED"
              ? "Assistance marked complete"
              : "The SOS session was cancelled";
      await ports.notifications.notify(notifyUserId, "SOS_ALERT", label, label, "sos_session", sessionId).catch(console.error);

      return { ok: true as const, session: updated };
    },

    async submitRating(sessionId: string, riderId: string, rating: number, comment?: string) {
      const session = await ports.sosSessions.getSessionById(sessionId);
      if (!session) return { ok: false as const, reason: "NOT_FOUND" as const };
      if (session.riderId !== riderId) return { ok: false as const, reason: "FORBIDDEN" as const };
      if (session.status !== "COMPLETED") return { ok: false as const, reason: "SESSION_NOT_COMPLETED" as const };
      if (session.rating != null) return { ok: false as const, reason: "ALREADY_RATED" as const };
      if (rating < 1 || rating > 5) return { ok: false as const, reason: "INVALID_RATING" as const };

      await ports.sosSessions.submitRating(sessionId, rating, comment);
      await ports.sosTimeline.record({ alertId: session.alertId, sessionId, type: "RATING_SUBMITTED", actorId: riderId, metadata: { rating } });
      await reputation.recordRating(session.helperId, rating).catch(console.error);

      // §25 — if the helper has a Service Provider profile, record a public ProviderReview that
      // powers the "⭐ 4.8 (126)" on discovery cards. A helper without a Partner row is a nearby
      // rider, not a service provider — getEligibilityFields returns providerId: null for them.
      const eligibility = await ports.partnerDispatch.getEligibilityFields(session.helperId).catch(() => null);
      if (eligibility?.providerId) {
        await ports.providerReviews
          .addProviderReview({
            providerId: eligibility.providerId,
            riderId,
            sessionId,
            rating,
            comment,
          })
          .catch((err: unknown) =>
            console.error("[SOS][ProviderReview] failed to write", err),
          );
      }

      return { ok: true as const };
    },
  };
}

export type SessionApplication = ReturnType<typeof createSessionApplication>;
