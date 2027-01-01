/**
 * Coverage for a real PII leak: the `global` broadcast channel fans every event out to every
 * authenticated SSE connection (any Rider/Service Provider with the Chat screen open, not just
 * admins watching the SOS live feed — `ChatArea.tsx`/`use-sse.ts` already opens one on normal
 * use). A raw `sos_alert` event previously went out unredacted to all of them (ADR-110 redacted
 * it per connection). ADR-123 goes further: SOS alerts reach only admin connections over SSE.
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

  // ADR-123 — a new SOS is published to the admin channel only; any `sos_alert` still sitting on
  // `global` (from an older server version) is dropped for every non-admin connection, the
  // reporter's own included, rather than sent network-wide.
  it.each([["an unrelated viewer", "bystander-1"], ["the reporter", "reporter-1"]])(
    "never emits a global sos_alert to %s (non-admin)",
    async (_label, userId) => {
      getServerSession.mockResolvedValueOnce({ user: { id: userId, role: "RENTER" } });
      mockOneGlobalAlertEvent();

      const res = await GET();
      const reader = res.body!.getReader();
      await readEvent(reader); // "connected"

      await vi.advanceTimersByTimeAsync(30_000);
      const { event } = await readEvent(reader);

      expect(event).toBe("heartbeat");
    },
  );

  it("still delivers the admin-channel sos_alert to an admin connection", async () => {
    getServerSession.mockResolvedValueOnce({ user: { id: "admin-1", role: "ADMIN" } });
    drainBroadcastSince.mockImplementation(async (channel: string) => {
      if (channel === "admin") {
        return { events: [{ event: "sos_alert", data: rawAlert, ts: Date.now() }], cursor: 1 };
      }
      return { events: [], cursor: 0 };
    });

    const res = await GET();
    const reader = res.body!.getReader();
    await readEvent(reader);

    await vi.advanceTimersByTimeAsync(2000);
    const { event, data } = await readEvent(reader);

    expect(event).toBe("sos_alert");
    expect(data.userPhone).toBe("+91-9999999999");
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
