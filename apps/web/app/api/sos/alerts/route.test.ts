/**
 * Transport coverage for the fix to a real "SOS sent but nobody notified" bug: the realtime
 * broadcast (now `RealtimeService.publishToAdmins` — ADR-123 moved it off the network-wide
 * `global` channel — feeding the admin live feed) used to run
 * BEFORE the real notification dispatch (`SOSDispatchService.fanOut`, which actually pages
 * nearby riders/Service Providers/emergency contacts) and was awaited with no `.catch` — a
 * transient Redis failure there threw out of the whole POST handler and `fanOut` never ran at
 * all, even though the alert row was already committed. This asserts dispatch now runs
 * regardless of whether the broadcast succeeds, and the route still responds 200.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { createAlert, getProfileWarning, fanOut, publishGlobal, publishToAdmins, getActiveAlerts, getNearbyAlertsForViewer } =
  vi.hoisted(() => ({
    createAlert: vi.fn(),
    getProfileWarning: vi.fn(),
    fanOut: vi.fn(),
    publishGlobal: vi.fn(),
    publishToAdmins: vi.fn(),
    getActiveAlerts: vi.fn(),
    getNearbyAlertsForViewer: vi.fn(),
  }));
const { requireMembership, requireSosAccess } = vi.hoisted(() => ({ requireMembership: vi.fn(), requireSosAccess: vi.fn() }));
const { enforceRateLimit } = vi.hoisted(() => ({ enforceRateLimit: vi.fn() }));

vi.mock("@bikie/services", () => ({
  SOSService: { createAlert, getProfileWarning, getActiveAlerts, getNearbyAlertsForViewer },
  SOSDispatchService: { fanOut },
  RealtimeService: { publishGlobal, publishToAdmins },
  isServiceProviderAccountType: vi.fn(() => false),
}));
vi.mock("@/lib/require-role", () => ({ requireMembership, requireSosAccess }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit }));

import { GET, POST } from "./route";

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
    publishToAdmins.mockRejectedValueOnce(new Error("Redis unreachable"));
    fanOut.mockResolvedValueOnce({ nearbyRiders: 2, serviceProviders: 0, emergencyContacts: 1, emergencyServices: 0 });

    const res = await POST(request());
    const body = await res.json();

    expect(fanOut).toHaveBeenCalledWith(alert);
    expect(res.status).toBe(200);
    expect(body.dispatch).toEqual({ nearbyRiders: 2, serviceProviders: 0, emergencyContacts: 1, emergencyServices: 0 });
  });

  it("calls fanOut before the admin broadcast, so a broadcast failure can never pre-empt it", async () => {
    requireMembership.mockResolvedValueOnce({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    enforceRateLimit.mockResolvedValueOnce(null);
    createAlert.mockResolvedValueOnce(alert);
    getProfileWarning.mockResolvedValueOnce(null);

    const callOrder: string[] = [];
    fanOut.mockImplementationOnce(async () => {
      callOrder.push("fanOut");
      return { nearbyRiders: 1, serviceProviders: 0, emergencyContacts: 0, emergencyServices: 0 };
    });
    publishToAdmins.mockImplementationOnce(async () => {
      callOrder.push("publishToAdmins");
    });

    await POST(request());

    expect(callOrder).toEqual(["fanOut", "publishToAdmins"]);
  });

  it("never broadcasts a new SOS on the network-wide global channel (ADR-123)", async () => {
    requireMembership.mockResolvedValueOnce({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    enforceRateLimit.mockResolvedValueOnce(null);
    createAlert.mockResolvedValueOnce(alert);
    getProfileWarning.mockResolvedValueOnce(null);
    fanOut.mockResolvedValueOnce({ nearbyRiders: 0, serviceProviders: 0, emergencyContacts: 0, emergencyServices: 0 });
    publishToAdmins.mockResolvedValueOnce(undefined);

    await POST(request());

    expect(publishGlobal).not.toHaveBeenCalled();
    expect(publishToAdmins).toHaveBeenCalledWith("sos_alert", alert);
  });
});

describe("GET /api/sos/alerts (ADR-123)", () => {
  function listRequest(query = "") {
    return new Request(`http://localhost/api/sos/alerts${query}`);
  }

  it("uses the viewer-scoped list for a rider and returns its reason", async () => {
    requireSosAccess.mockResolvedValueOnce({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    getNearbyAlertsForViewer.mockResolvedValueOnce({ alerts: [], reason: "LOCATION_SHARING_OFF" });

    const res = await GET(listRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ alerts: [], reason: "LOCATION_SHARING_OFF" });
    expect(getNearbyAlertsForViewer).toHaveBeenCalledWith(expect.objectContaining({ userId: "rider-1", isAdmin: false }), undefined);
    expect(getActiveAlerts).not.toHaveBeenCalled();
  });

  it("passes a client fix on only as a saved-location refresh, inside the location rate limit", async () => {
    requireSosAccess.mockResolvedValueOnce({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    enforceRateLimit.mockResolvedValueOnce(null);
    getNearbyAlertsForViewer.mockResolvedValueOnce({ alerts: [], reason: null });

    await GET(listRequest("?lat=26.9&lng=75.8"));

    expect(enforceRateLimit).toHaveBeenCalledWith("rider-location-update", "rider-1", { requests: 30, windowSeconds: 300 });
    expect(getNearbyAlertsForViewer).toHaveBeenCalledWith(expect.anything(), { latitude: 26.9, longitude: 75.8 });
  });

  it("skips the refresh (but still answers) when the location rate limit is used up", async () => {
    requireSosAccess.mockResolvedValueOnce({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    enforceRateLimit.mockResolvedValueOnce(new Response(null, { status: 429 }));
    getNearbyAlertsForViewer.mockResolvedValueOnce({ alerts: [], reason: null });

    const res = await GET(listRequest("?lat=26.9&lng=75.8"));

    expect(res.status).toBe(200);
    expect(getNearbyAlertsForViewer).toHaveBeenCalledWith(expect.anything(), undefined);
  });

  it("keeps the network-wide list for an admin", async () => {
    requireSosAccess.mockResolvedValueOnce({ session: { user: { id: "admin-1", role: "ADMIN" } }, error: null });
    getActiveAlerts.mockResolvedValueOnce([{ id: "alert-1" }]);

    const res = await GET(listRequest());
    const body = await res.json();

    expect(body.alerts).toEqual([{ id: "alert-1" }]);
    expect(getActiveAlerts).toHaveBeenCalledWith(undefined, expect.objectContaining({ userId: "admin-1", isAdmin: true }));
    expect(getNearbyAlertsForViewer).not.toHaveBeenCalled();
  });
});
