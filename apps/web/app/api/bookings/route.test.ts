/** ADR-116 — the rider sees the owner's rental-length rule, and blocked days read as unavailable. */
import { afterEach, describe, expect, it, vi } from "vitest";

const { create, requireSession } = vi.hoisted(() => ({ create: vi.fn(), requireSession: vi.fn() }));

vi.mock("@bikie/services", () => ({ BookingService: { create } }));
vi.mock("@/lib/require-role", () => ({ requireSession }));

import { POST } from "./route";
import type { NextRequest } from "next/server";

const body = { bikeId: "b1", startDate: "2027-01-10", endDate: "2027-01-11", pickupCity: "Jaipur" };
const post = () =>
  new Request("http://localhost", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) as unknown as NextRequest;

afterEach(() => vi.clearAllMocks());

describe("POST /api/bookings", () => {
  it("explains the owner's minimum and maximum rental length", async () => {
    requireSession.mockResolvedValue({ session: { user: { id: "u1" } }, error: null });
    create.mockResolvedValueOnce({ ok: false, reason: "RENTAL_DAYS_OUT_OF_RANGE", minRentalDays: 2, maxRentalDays: 7 });
    const res = await POST(post());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "This bike can be booked for 2 days to 7 days",
      code: "RENTAL_DAYS_OUT_OF_RANGE",
      minRentalDays: 2,
      maxRentalDays: 7,
    });

    create.mockResolvedValueOnce({ ok: false, reason: "RENTAL_DAYS_OUT_OF_RANGE", minRentalDays: 3, maxRentalDays: null });
    expect((await (await POST(post())).json()).error).toBe("This bike must be booked for at least 3 days");
  });

  it("taken or owner-blocked dates answer 409", async () => {
    requireSession.mockResolvedValue({ session: { user: { id: "u1" } }, error: null });
    create.mockResolvedValueOnce({ ok: false, reason: "BIKE_UNAVAILABLE" });
    const res = await POST(post());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This bike isn't available for the selected dates");
  });

  it("ADR-117: explains past dates, far-ahead dates, own bike and a missing licence tick", async () => {
    requireSession.mockResolvedValue({ session: { user: { id: "u1" } }, error: null });
    const cases = [
      ["IN_THE_PAST", 400, "Pickup can't be in the past"],
      ["TOO_FAR_AHEAD", 400, "Bookings open up to a year ahead"],
      ["OWN_BIKE", 409, "You can't book your own bike"],
      ["LICENCE_NOT_CONFIRMED", 400, "Please confirm you have a valid driving licence"],
    ] as const;
    for (const [reason, status, error] of cases) {
      create.mockResolvedValueOnce({ ok: false, reason });
      const res = await POST(post());
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ error, code: reason });
    }
  });

  it("ADR-117: passes the licence tick through and rejects a malformed body", async () => {
    requireSession.mockResolvedValue({ session: { user: { id: "u1" } }, error: null });
    create.mockResolvedValueOnce({ ok: true, booking: { id: "bk1" } });
    const req = new Request("http://localhost", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, licenceConfirmed: true }),
    }) as unknown as NextRequest;
    expect((await POST(req)).status).toBe(201);
    expect(create).toHaveBeenCalledWith("u1", { ...body, licenceConfirmed: true });

    const bad = new Request("http://localhost", { method: "POST", body: "not json" }) as unknown as NextRequest;
    expect((await POST(bad)).status).toBe(400);
  });
});
