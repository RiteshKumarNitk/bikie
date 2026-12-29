/** ADR-117 — the public quote: validates input, flags the caller's own bike only when signed in. */
import { afterEach, describe, expect, it, vi } from "vitest";

const { quote, getServerSession } = vi.hoisted(() => ({ quote: vi.fn(), getServerSession: vi.fn() }));

vi.mock("@bikie/services", () => ({ BookingService: { quote } }));
vi.mock("@/lib/get-session", () => ({ getServerSession }));

import { POST } from "./route";
import type { NextRequest } from "next/server";

const body = { bikeId: "b1", startDate: "2027-01-10T04:30:00Z", endDate: "2027-01-11T04:30:00Z" };
const post = (b: unknown) =>
  new Request("http://localhost", { method: "POST", body: typeof b === "string" ? b : JSON.stringify(b) }) as unknown as NextRequest;

afterEach(() => vi.clearAllMocks());

describe("POST /api/bookings/quote", () => {
  it("works signed out and passes the signed-in user through", async () => {
    getServerSession.mockResolvedValueOnce(null);
    quote.mockResolvedValueOnce({ ok: true, quote: { available: true } });
    const res = await POST(post(body));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ quote: { available: true } });
    expect(quote).toHaveBeenLastCalledWith(body, null);

    getServerSession.mockResolvedValueOnce({ user: { id: "u1" } });
    quote.mockResolvedValueOnce({ ok: true, quote: { available: false, unavailableReason: "OWN_BIKE" } });
    await POST(post(body));
    expect(quote).toHaveBeenLastCalledWith(body, "u1");
  });

  it("400 on a bad body, 404 on an unknown or hidden bike", async () => {
    expect((await POST(post("nope"))).status).toBe(400);
    expect((await POST(post({ bikeId: "b1" }))).status).toBe(400);
    getServerSession.mockResolvedValueOnce(null);
    quote.mockResolvedValueOnce({ ok: false, reason: "BIKE_NOT_FOUND" });
    expect((await POST(post(body))).status).toBe(404);
  });
});
