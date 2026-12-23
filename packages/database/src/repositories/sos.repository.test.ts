import { afterEach, describe, expect, it, vi } from "vitest";

const sosAlert = vi.hoisted(() => ({
  findMany: vi.fn(),
}));

vi.mock("../client", () => ({ prisma: { sOSAlert: sosAlert } }));

import { findAlertsDueForEscalation } from "./sos.repository";

afterEach(() => vi.clearAllMocks());

/**
 * ADR-114 — escalation ticks used to get bare alert rows with no `user`, so every message after
 * the first round said "undefined needs help" with no reporter contact. Fails if the include or
 * the DTO mapping is ever dropped again.
 */
describe("sos.repository — findAlertsDueForEscalation", () => {
  it("loads the reporter and returns the same DTO shape as getAlertById", async () => {
    const createdAt = new Date("2026-12-23T10:00:00Z");
    sosAlert.findMany.mockResolvedValueOnce([
      {
        id: "alert-1",
        userId: "user-1",
        user: { name: "Asha", phone: "9000000000", email: "asha@example.com", riderProfile: null },
        type: "BIKE_BREAKDOWN",
        description: null,
        latitude: 26.9,
        longitude: 75.8,
        city: "Jaipur",
        status: "ACTIVE",
        severity: "ASSISTANCE",
        escalationTier: "NEARBY_RIDERS_GENERAL",
        currentRadiusMeters: 3000,
        assignedHelperId: null,
        resolvedAt: null,
        createdAt,
        placeName: null,
        area: null,
        formattedAddress: null,
      },
    ]);

    const due = await findAlertsDueForEscalation(new Date(), 10);

    const arg = sosAlert.findMany.mock.calls[0][0] as { include?: { user?: unknown }; take?: number };
    expect(arg.include?.user).toBeDefined();
    expect(arg.take).toBe(10);
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({
      id: "alert-1",
      userName: "Asha",
      userPhone: "9000000000",
      userEmail: "asha@example.com",
      escalationTier: "NEARBY_RIDERS_GENERAL",
      currentRadiusMeters: 3000,
      createdAt: createdAt.toISOString(),
    });
  });
});
