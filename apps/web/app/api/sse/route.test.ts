/**
 * Coverage for a real PII leak: the `global` broadcast channel fans every event out to every
 * authenticated SSE connection (any Rider/Service Provider with the Chat screen open, not just
 * admins watching the SOS live feed — `ChatArea.tsx`/`use-sse.ts` already opens one on normal
 * use). A raw `sos_alert` event previously went out unredacted to all of them. This asserts the
 * route now redacts it per-connection (ADR-045) before emitting — full detail only for the
 * reporter, the assigned helper, or an admin.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getServerSession } = vi.hoisted(() => ({ getServerSession: vi.fn() }));
const { getBroadcastCursor, drainInbox, drainBroadcastSince } = vi.hoisted(() => ({
  getBroadcastCursor: vi.fn(),
  drainInbox: vi.fn(),
  drainBroadcastSince: vi.fn(),
}));

vi.mock("@/lib/get-session", () => ({ getServerSession }));
vi.mock("@bikie/services", async () => {
  const actual = await vi.importActual<typeof import("@bikie/services")>("@bikie/services");
  return { ...actual, RealtimeService: { getBroadcastCursor, drainInbox, drainBroadcastSince } };
});

import { GET } from "./route";

const rawAlert = {
  id: "alert-1",
  userId: "reporter-1",
  userName: "Reporter One",
  userPhone: "+91-9999999999",
  userEmail: "reporter@bikie.app",
  type: "ACCIDENT",
  description: null,
  latitude: 26.9,
  longitude: 75.8,
  city: "Jaipur",
  status: "ACTIVE",
  severity: "EMERGENCY",
  escalationTier: "NEARBY_RIDERS_GENERAL",
  currentRadiusMeters: 5000,
  assignedHelperId: null,
  resolvedAt: null,
  createdAt: "2026-12-22T00:00:00.000Z",
  placeName: "MI Road",
  area: "C-Scheme",
  formattedAddress: "MI Road, C-Scheme, Jaipur",
};

async function readEvent(reader: ReadableStreamDefaultReader<Uint8Array>) {
  const { value } = await reader.read();
  const text = new TextDecoder().decode(value);
  const [eventLine, dataLine] = text.trim().split("\n");
  return { event: eventLine.replace("event: ", ""), data: JSON.parse(dataLine.replace("data: ", "")) };
}

function mockOneGlobalAlertEvent() {
  drainBroadcastSince.mockImplementation(async (channel: string) => {
    if (channel === "global") {
      return { events: [{ event: "sos_alert", data: rawAlert, ts: Date.now() }], cursor: 1 };
    }
    return { events: [], cursor: 0 };
  });
}

describe("GET /api/sse", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getBroadcastCursor.mockResolvedValue(0);
    drainInbox.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it("redacts a raw sos_alert broadcast for an unrelated, non-admin viewer", async () => {
    getServerSession.mockResolvedValueOnce({ user: { id: "bystander-1", role: "RENTER" } });
    mockOneGlobalAlertEvent();

    const res = await GET();
    const reader = res.body!.getReader();
    await readEvent(reader); // "connected"

    await vi.advanceTimersByTimeAsync(2000);
    const { event, data } = await readEvent(reader);

    expect(event).toBe("sos_alert");
    expect(data.userPhone).toBeNull();
    expect(data.userEmail).toBeNull();
    expect(data.latitude).toBeNull();
    expect(data.longitude).toBeNull();
    expect(data.formattedAddress).toBeNull();
    expect(data.userName).toBe("Reporter One"); // non-PII fields stay usable
  });

  it("keeps the full alert intact on the reporter's own connection", async () => {
    getServerSession.mockResolvedValueOnce({ user: { id: "reporter-1", role: "RENTER" } });
    mockOneGlobalAlertEvent();

    const res = await GET();
    const reader = res.body!.getReader();
    await readEvent(reader);

    await vi.advanceTimersByTimeAsync(2000);
    const { data } = await readEvent(reader);

    expect(data.userPhone).toBe("+91-9999999999");
    expect(data.latitude).toBe(26.9);
  });

  it("keeps the full alert intact for an admin connection", async () => {
    getServerSession.mockResolvedValueOnce({ user: { id: "admin-1", role: "ADMIN" } });
    mockOneGlobalAlertEvent();

    const res = await GET();
    const reader = res.body!.getReader();
    await readEvent(reader);

    await vi.advanceTimersByTimeAsync(2000);
    const { data } = await readEvent(reader);

    expect(data.userPhone).toBe("+91-9999999999");
    expect(data.longitude).toBe(75.8);
  });
});
