import { prisma } from "../client";
import { Prisma } from "../generated/prisma/client.js";

/** Thrown when the alert already has an assigned helper — the accept transaction lost the race. */
export class AlreadyAssignedError extends Error {}

/** Thrown when the offer being accepted/rejected/withdrawn is no longer in the OFFERED state. */
export class OfferNotAvailableError extends Error {}

/** Thrown on the `[alertId, responderId]` unique constraint — this helper already has an
 * offer (any status) on this alert; a second `createOffer` would otherwise 500. */
export class AlreadyOfferedError extends Error {}

export async function createOffer(params: {
  alertId: string;
  responderId: string;
  distanceMeters?: number;
  etaMinutes?: number;
  message?: string;
}) {
  try {
    return await prisma.sOSAlertResponse.create({
      data: {
        alertId: params.alertId,
        responderId: params.responderId,
        distanceMeters: params.distanceMeters,
        etaMinutes: params.etaMinutes,
        message: params.message,
        status: "OFFERED",
      },
      // The `SosOfferRow` port type (and session.application.ts's offerHelp, which reads
      // `offer.responder.name` to notify the reporter) requires this relation — same shape as
      // listOffersForAlert below. Omitting it left `responder` undefined at runtime despite the
      // port type promising it, since the adapter wires this through an `as any` cast.
      include: { responder: { select: { id: true, name: true, phone: true, email: true } } },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AlreadyOfferedError("You've already offered to help with this alert");
    }
    throw err;
  }
}

export async function withdrawOffer(offerId: string, responderId: string) {
  const result = await prisma.sOSAlertResponse.updateMany({
    where: { id: offerId, responderId, status: "OFFERED" },
    data: { status: "WITHDRAWN", respondedAt: new Date(), respondedBy: responderId },
  });
  if (result.count === 0) throw new OfferNotAvailableError("Offer is no longer available");
}

export async function rejectOffer(alertId: string, offerId: string, actorId: string) {
  const result = await prisma.sOSAlertResponse.updateMany({
    where: { id: offerId, alertId, status: "OFFERED" },
    data: { status: "REJECTED", respondedAt: new Date(), respondedBy: actorId },
  });
  if (result.count === 0) throw new OfferNotAvailableError("Offer is no longer available");
}

export async function listOffersForAlert(alertId: string) {
  return prisma.sOSAlertResponse.findMany({
    where: { alertId },
    orderBy: { createdAt: "asc" },
    include: { responder: { select: { id: true, name: true, phone: true, email: true } } },
  });
}

/** ADR-045 — a responder (typically a partner browsing "Nearby Requests") declines an alert
 * without ever offering. Same table/uniqueness constraint as `createOffer` — declining IS this
 * responder's terminal relationship to the alert, same concept `SOSAlertResponse` already models
 * for offers, just a different starting status. */
export async function declineAlert(params: { alertId: string; responderId: string; message?: string }) {
  try {
    return await prisma.sOSAlertResponse.create({
      data: {
        alertId: params.alertId,
        responderId: params.responderId,
        message: params.message,
        status: "DECLINED",
        respondedAt: new Date(),
        respondedBy: params.responderId,
      },
      // Same `SosOfferRow` contract as createOffer above — kept consistent even though no
      // current caller reads `.responder` off this one, so the type and the data stay truthful.
      include: { responder: { select: { id: true, name: true, phone: true, email: true } } },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AlreadyOfferedError("You've already responded to this alert");
    }
    throw err;
  }
}

/** §28 — cancellation: every outstanding OFFERED offer on an alert is expired in one bulk update
 * (the same transition `acceptOffer` uses for the offers it supersedes) and the responders who had
 * one are returned so the caller can notify them the request is no longer available. */
export async function expireOpenOffersForAlert(alertId: string): Promise<string[]> {
  const open = await prisma.sOSAlertResponse.findMany({
    where: { alertId, status: "OFFERED" },
    select: { responderId: true },
  });
  if (open.length > 0) {
    await prisma.sOSAlertResponse.updateMany({
      where: { alertId, status: "OFFERED" },
      data: { status: "EXPIRED", respondedAt: new Date() },
    });
  }
  return open.map((o) => o.responderId);
}

/** Batch lookup backing the partner "Nearby Requests" list (ADR-045) — alerts this responder has
 * already offered on or declined shouldn't keep reappearing as if they were still new. */
export async function findRespondedAlertIds(responderId: string, alertIds: string[]): Promise<Set<string>> {
  if (alertIds.length === 0) return new Set();
  const rows = await prisma.sOSAlertResponse.findMany({
    where: { responderId, alertId: { in: alertIds } },
    select: { alertId: true },
  });
  return new Set(rows.map((r) => r.alertId));
}

/** A partner's own outstanding responses — offered but not yet accepted, rejected, withdrawn, or
 * expired, on an alert that's still open. Distinct from "Nearby Requests" (which excludes these
 * on purpose, see `findRespondedAlertIds`) and from "Active Assistance" (which only exists once a
 * rider has accepted, creating an `SOSSession`) — without this, an offer a partner made has no
 * visible home anywhere in the app between those two states. */
export async function listPendingOffersForResponder(responderId: string) {
  const offers = await prisma.sOSAlertResponse.findMany({
    where: {
      responderId,
      status: "OFFERED",
      alert: { status: "ACTIVE", assignedHelperId: null },
    },
    orderBy: { createdAt: "desc" },
    include: { alert: { select: { type: true, city: true, severity: true } } },
  });
  return offers.map((o) => ({
    offerId: o.id,
    alertId: o.alertId,
    alertType: o.alert.type,
    city: o.alert.city,
    severity: o.alert.severity,
    distanceMeters: o.distanceMeters,
    etaMinutes: o.etaMinutes,
    createdAt: o.createdAt,
  }));
}

/**
 * The transactional accept — the single mechanism preventing two helpers from both being
 * assigned to the same alert. The guard is `WHERE assignedHelperId IS NULL` embedded inside
 * the mutating `updateMany`, not a separate read-then-write: under Postgres's default Read
 * Committed isolation, concurrent transactions serialize on the row lock, and the loser's
 * conditional update genuinely affects 0 rows once the winner commits — no silent overwrite,
 * no need to raise to Serializable isolation. If anything below throws, Prisma rolls back the
 * whole transaction, including the alert claim, so no partial assignment can persist.
 */
export async function acceptOffer(params: { alertId: string; offerId: string; actorId: string }) {
  const { alertId, offerId, actorId } = params;

  return prisma.$transaction(async (tx) => {
    const offer = await tx.sOSAlertResponse.findUnique({ where: { id: offerId } });
    if (!offer || offer.alertId !== alertId || offer.status !== "OFFERED") {
      throw new OfferNotAvailableError("Offer is no longer available");
    }
    const helperId = offer.responderId;

    const claimed = await tx.sOSAlert.updateMany({
      where: { id: alertId, assignedHelperId: null, status: "ACTIVE" },
      data: { assignedHelperId: helperId, nextEscalationAt: null },
    });
    if (claimed.count === 0) throw new AlreadyAssignedError("Alert already has an assigned helper");

    const acceptedOffer = await tx.sOSAlertResponse.updateMany({
      where: { id: offerId, status: "OFFERED" },
      data: { status: "ACCEPTED", respondedAt: new Date(), respondedBy: actorId },
    });
    if (acceptedOffer.count === 0) throw new OfferNotAvailableError("Offer is no longer available");

    // Captured before the bulk update below so the caller can tell every other pending
    // responder their offer is now moot ("this request has already been assigned") — ADR-047.
    const otherPendingOffers = await tx.sOSAlertResponse.findMany({
      where: { alertId, id: { not: offerId }, status: "OFFERED" },
      select: { responderId: true },
    });

    await tx.sOSAlertResponse.updateMany({
      where: { alertId, id: { not: offerId }, status: "OFFERED" },
      data: { status: "EXPIRED" },
    });

    const alert = await tx.sOSAlert.findUniqueOrThrow({ where: { id: alertId } });

    // Reuses the Community Platform's existing chat model — a session is not a new chat
    // system, just two participants on a plain Conversation.
    const conversation = await tx.conversation.create({
      data: {
        subject: `SOS: ${alert.type}`,
        participants: {
          create: [
            { userId: alert.userId, role: "ORGANIZER" },
            { userId: helperId, role: "MEMBER" },
          ],
        },
      },
    });

    const session = await tx.sOSSession.create({
      data: { alertId, helperId, riderId: alert.userId, offerId, conversationId: conversation.id },
    });

    await tx.sOSTimelineEvent.create({
      data: {
        alertId,
        sessionId: session.id,
        type: "HELPER_ACCEPTED",
        actorId,
        metadata: { helperId, offerId },
      },
    });

    return { session, expiredResponderIds: otherPendingOffers.map((o) => o.responderId) };
  });
}

export async function getSessionById(sessionId: string) {
  return prisma.sOSSession.findUnique({
    where: { id: sessionId },
    include: {
      alert: true,
      helper: { select: { id: true, name: true, phone: true, email: true } },
      rider: { select: { id: true, name: true, phone: true, email: true } },
    },
  });
}

export async function getActiveSessionForAlert(alertId: string) {
  return prisma.sOSSession.findFirst({
    where: { alertId, status: { notIn: ["COMPLETED", "CANCELLED"] } },
    orderBy: { startedAt: "desc" },
    include: {
      helper: { select: { id: true, name: true, phone: true, email: true } },
      rider: { select: { id: true, name: true, phone: true, email: true } },
    },
  });
}

const STATUS_TIMESTAMP_FIELD = {
  HELPER_ARRIVED: "helperArrivedAt",
  ASSISTANCE_IN_PROGRESS: "assistanceStartedAt",
  COMPLETED: "completedAt",
  CANCELLED: "cancelledAt",
} as const;

export async function updateSessionStatus(
  sessionId: string,
  status: "HELPER_ARRIVED" | "ASSISTANCE_IN_PROGRESS" | "COMPLETED" | "CANCELLED",
  cancelReason?: string,
) {
  const field = STATUS_TIMESTAMP_FIELD[status];
  const session = await prisma.sOSSession.update({
    where: { id: sessionId },
    data: { status, [field]: new Date(), ...(status === "CANCELLED" ? { cancelReason } : {}) },
  });

  // Cancelling a session re-opens the alert for a new offer instead of leaving it permanently
  // stuck with a dead assignment — the escalation ticker will pick it back up on its next tick.
  // Only when this session's helper is still the assigned one (ADR-114): an older session must
  // never unassign a newer helper.
  if (status === "CANCELLED") {
    await prisma.sOSAlert.updateMany({
      where: { id: session.alertId, assignedHelperId: session.helperId },
      data: { assignedHelperId: null, nextEscalationAt: new Date() },
    });
  }

  return session;
}

export async function submitRating(sessionId: string, rating: number, comment?: string) {
  return prisma.sOSSession.update({
    where: { id: sessionId },
    data: { rating, ratingComment: comment },
  });
}

/** "Open" for capacity purposes (ADR-044) — a session isn't done until COMPLETED/CANCELLED. */
const OPEN_SESSION_STATUSES = ["ACTIVE", "HELPER_ARRIVED", "ASSISTANCE_IN_PROGRESS"] as const;

/** An open session on an alert that is itself still ACTIVE. Before ADR-114, resolving an alert
 * left its session open, so production can hold sessions whose alert is long RESOLVED — counting
 * those would keep those helpers "busy" forever. Requiring an ACTIVE alert frees them without a
 * data migration. */
const OPEN_SESSION_WHERE = {
  status: { in: [...OPEN_SESSION_STATUSES] },
  alert: { status: "ACTIVE" as const },
};

export async function findActiveHelperUserIds(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await prisma.sOSSession.findMany({
    where: { helperId: { in: userIds }, ...OPEN_SESSION_WHERE },
    select: { helperId: true },
    distinct: ["helperId"],
  });
  return new Set(rows.map((r) => r.helperId));
}

export async function countSessionsForHelperSince(helperId: string, since: Date): Promise<number> {
  return prisma.sOSSession.count({ where: { helperId, startedAt: { gte: since } } });
}

export async function countActiveSessionsForHelper(helperId: string): Promise<number> {
  return prisma.sOSSession.count({ where: { helperId, ...OPEN_SESSION_WHERE } });
}

const HISTORY_SESSION_STATUSES = ["COMPLETED", "CANCELLED"] as const;

/** "Completed Assistance"/"Assistance History" (ADR-046b) — the counterpart to
 * `listActiveSessionsForHelper` above for sessions that have finished, newest first. */
export async function listHistorySessionsForHelper(helperId: string, take = 50) {
  const sessions = await prisma.sOSSession.findMany({
    where: { helperId, status: { in: [...HISTORY_SESSION_STATUSES] } },
    orderBy: { startedAt: "desc" },
    take,
    include: {
      rider: { select: { name: true } },
      alert: { select: { type: true } },
    },
  });
  return sessions.map((s) => ({
    sessionId: s.id,
    alertId: s.alertId,
    status: s.status,
    riderName: s.rider.name,
    alertType: s.alert.type,
    completedAt: s.completedAt,
    cancelledAt: s.cancelledAt,
    rating: s.rating,
  }));
}

export async function listActiveSessionsForHelper(helperId: string) {
  const sessions = await prisma.sOSSession.findMany({
    where: { helperId, ...OPEN_SESSION_WHERE },
    orderBy: { startedAt: "desc" },
    include: {
      rider: { select: { name: true } },
      alert: { select: { type: true } },
      offer: { select: { distanceMeters: true, etaMinutes: true } },
    },
  });
  return sessions.map((s) => ({
    sessionId: s.id,
    alertId: s.alertId,
    status: s.status,
    riderName: s.rider.name,
    alertType: s.alert.type,
    distanceMeters: s.offer.distanceMeters,
    etaMinutes: s.offer.etaMinutes,
  }));
}
