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
});
