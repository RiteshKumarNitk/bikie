/**
 * Transport coverage for the fix to a real "SOS sent but nobody notified" bug: the realtime
 * broadcast (`RealtimeService.publishGlobal`, feeding the admin live feed + SSE) used to run
 * BEFORE the real notification dispatch (`SOSDispatchService.fanOut`, which actually pages
 * nearby riders/Service Providers/emergency contacts) and was awaited with no `.catch` — a
 * transient Redis failure there threw out of the whole POST handler and `fanOut` never ran at
 * all, even though the alert row was already committed. This asserts dispatch now runs
 * regardless of whether the broadcast succeeds, and the route still responds 200.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { createAlert, getProfileWarning, fanOut, publishGlobal } = vi.hoisted(() => ({
  createAlert: vi.fn(),
  getProfileWarning: vi.fn(),
  fanOut: vi.fn(),
  publishGlobal: vi.fn(),
}));
const { requireMembership } = vi.hoisted(() => ({ requireMembership: vi.fn() }));
const { enforceRateLimit } = vi.hoisted(() => ({ enforceRateLimit: vi.fn() }));

vi.mock("@bikie/services", () => ({
  SOSService: { createAlert, getProfileWarning },
  SOSDispatchService: { fanOut },
  RealtimeService: { publishGlobal },
  isServiceProviderAccountType: vi.fn(() => false),
}));
vi.mock("@/lib/require-role", () => ({ requireMembership }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit }));

import { POST } from "./route";

afterEach(() => vi.resetAllMocks());

function request() {
  return new Request("http://localhost/api/sos/alerts", {
    method: "POST",
    body: JSON.stringify({ type: "BIKE_BREAKDOWN", latitude: 26.9, longitude: 75.8, city: "Jaipur" }),
  });
}

const alert = { id: "alert-1", userId: "rider-1" };

describe("POST /api/sos/alerts", () => {
  it("still runs the real dispatch and returns 200 when the realtime broadcast fails", async () => {
    requireMembership.mockResolvedValueOnce({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    enforceRateLimit.mockResolvedValueOnce(null);
    createAlert.mockResolvedValueOnce(alert);
    getProfileWarning.mockResolvedValueOnce(null);
    publishGlobal.mockRejectedValueOnce(new Error("Redis unreachable"));
    fanOut.mockResolvedValueOnce({ nearbyRiders: 2, serviceProviders: 0, emergencyContacts: 1, emergencyServices: 0 });

    const res = await POST(request());
    const body = await res.json();

    expect(fanOut).toHaveBeenCalledWith(alert);
    expect(res.status).toBe(200);
    expect(body.dispatch).toEqual({ nearbyRiders: 2, serviceProviders: 0, emergencyContacts: 1, emergencyServices: 0 });
  });

  it("calls fanOut before publishGlobal, so a broadcast failure can never pre-empt it", async () => {
    requireMembership.mockResolvedValueOnce({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    enforceRateLimit.mockResolvedValueOnce(null);
    createAlert.mockResolvedValueOnce(alert);
    getProfileWarning.mockResolvedValueOnce(null);

    const callOrder: string[] = [];
    fanOut.mockImplementationOnce(async () => {
      callOrder.push("fanOut");
      return { nearbyRiders: 1, serviceProviders: 0, emergencyContacts: 0, emergencyServices: 0 };
    });
    publishGlobal.mockImplementationOnce(async () => {
      callOrder.push("publishGlobal");
    });

    await POST(request());

    expect(callOrder).toEqual(["fanOut", "publishGlobal"]);
  });
});
