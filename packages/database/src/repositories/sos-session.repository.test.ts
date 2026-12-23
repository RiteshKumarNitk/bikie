import { afterEach, describe, expect, it, vi } from "vitest";

const sosAlertResponse = vi.hoisted(() => ({
  create: vi.fn(),
}));
const sosSession = vi.hoisted(() => ({
  findMany: vi.fn(),
  count: vi.fn(),
  update: vi.fn(),
}));
const sosAlert = vi.hoisted(() => ({
  updateMany: vi.fn(),
}));

vi.mock("../client", () => ({
  prisma: { sOSAlertResponse: sosAlertResponse, sOSSession: sosSession, sOSAlert: sosAlert },
}));
vi.mock("../generated/prisma/client.js", () => ({
  Prisma: { PrismaClientKnownRequestError: class extends Error {} },
}));

import {
  countActiveSessionsForHelper,
  createOffer,
  declineAlert,
  findActiveHelperUserIds,
  listActiveSessionsForHelper,
  updateSessionStatus,
} from "./sos-session.repository";

afterEach(() => vi.clearAllMocks());

/**
 * Regression coverage for a production crash: `session.application.ts`'s `offerHelp` reads
 * `offer.responder.name` to build the reporter's notification, and the `SosOfferRow` port type
 * (packages/services/.../ports/index.ts) promises `responder` is always populated. The actual
 * `prisma.sOSAlertResponse.create` call here never included that relation, so `offer.responder`
 * was `undefined` on every real call — masked at compile time only because the adapter wired this
 * through an `as any` cast (now removed). This test fails immediately if the `include` clause
 * ever gets dropped again, without needing a real database.
 */
describe("sos-session.repository — responder relation (regression)", () => {
  it("createOffer includes the responder relation prisma must fetch for offerHelp's notification", async () => {
    sosAlertResponse.create.mockResolvedValueOnce({
      id: "offer-1",
      alertId: "alert-1",
      responderId: "helper-1",
      responder: { id: "helper-1", name: "Helper One", phone: "9000000000", email: "h@example.com" },
      status: "OFFERED",
      distanceMeters: null,
      etaMinutes: null,
      message: null,
      createdAt: new Date(),
    });

    const result = await createOffer({ alertId: "alert-1", responderId: "helper-1" });

    const callArg = sosAlertResponse.create.mock.calls[0][0] as { include?: unknown };
    expect(callArg.include).toEqual({
      responder: { select: { id: true, name: true, phone: true, email: true } },
    });
    // The exact access pattern offerHelp uses — this throws a TypeError if responder is undefined.
    expect(result.responder.name).toBe("Helper One");
  });

  it("declineAlert also includes the responder relation, matching the SosOfferRow contract", async () => {
    sosAlertResponse.create.mockResolvedValueOnce({
      id: "offer-2",
      alertId: "alert-1",
      responderId: "helper-2",
      responder: { id: "helper-2", name: "Helper Two", phone: null, email: "h2@example.com" },
      status: "DECLINED",
      distanceMeters: null,
      etaMinutes: null,
      message: null,
      createdAt: new Date(),
    });

    const result = await declineAlert({ alertId: "alert-1", responderId: "helper-2" });

    const callArg = sosAlertResponse.create.mock.calls[0][0] as { include?: unknown };
    expect(callArg.include).toEqual({
      responder: { select: { id: true, name: true, phone: true, email: true } },
    });
    expect(result.responder.name).toBe("Helper Two");
  });
});

describe("sos-session.repository — ADR-114", () => {
  it("a helper only counts as busy for sessions on a still-ACTIVE alert", async () => {
    sosSession.findMany.mockResolvedValueOnce([{ helperId: "helper-1" }]);

    const busy = await findActiveHelperUserIds(["helper-1", "helper-2"]);

    expect(busy).toEqual(new Set(["helper-1"]));
    const where = (sosSession.findMany.mock.calls[0][0] as { where: Record<string, unknown> }).where;
    expect(where.alert).toEqual({ status: "ACTIVE" });
    expect(where.status).toEqual({ in: ["ACTIVE", "HELPER_ARRIVED", "ASSISTANCE_IN_PROGRESS"] });
  });

  it("the capacity count and the helper's Active list use the same rule", async () => {
    sosSession.count.mockResolvedValueOnce(0);
    sosSession.findMany.mockResolvedValueOnce([]);

    await countActiveSessionsForHelper("helper-1");
    await listActiveSessionsForHelper("helper-1");

    expect((sosSession.count.mock.calls[0][0] as { where: { alert: unknown } }).where.alert).toEqual({
      status: "ACTIVE",
    });
    expect((sosSession.findMany.mock.calls[0][0] as { where: { alert: unknown } }).where.alert).toEqual({
      status: "ACTIVE",
    });
  });

  it("cancelling a session only unassigns the alert if that session's helper is still the assigned one", async () => {
    sosSession.update.mockResolvedValueOnce({ id: "session-old", alertId: "alert-1", helperId: "helper-old" });
    sosAlert.updateMany.mockResolvedValueOnce({ count: 0 });

    await updateSessionStatus("session-old", "CANCELLED", "late tap");

    expect(sosAlert.updateMany).toHaveBeenCalledWith({
      where: { id: "alert-1", assignedHelperId: "helper-old" },
      data: { assignedHelperId: null, nextEscalationAt: expect.any(Date) },
    });
  });

  it("completing a session never touches the alert's assignment", async () => {
    sosSession.update.mockResolvedValueOnce({ id: "session-1", alertId: "alert-1", helperId: "helper-1" });

    await updateSessionStatus("session-1", "COMPLETED");

    expect(sosAlert.updateMany).not.toHaveBeenCalled();
  });
});
