/** ADR-119 (revised by ADR-120) — handover and return forms: JSON fields validated, refusals explained. No photos. */
import { afterEach, describe, expect, it, vi } from "vitest";

const { handOver, returnBike, requirePartnerCapability } = vi.hoisted(() => ({
  handOver: vi.fn(),
  returnBike: vi.fn(),
  requirePartnerCapability: vi.fn(),
}));

vi.mock("@bikie/services", () => ({
  getRentalsBookingsModule: () => ({ fleet: { handOver, returnBike } }),
}));
vi.mock("@/lib/require-role", () => ({ requirePartnerCapability }));

import { POST as handover } from "./route";
import { POST as returnRoute } from "../return/route";

const params = { params: Promise.resolve({ id: "bk1" }) };
const json = (body: unknown) =>
  new Request("http://localhost", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const handoverFields = { otp: "0427", licenceNumber: "rj14 2019 0012345", odometerKm: 12000, fuelLevel: "FULL" };

afterEach(() => vi.clearAllMocks());

describe("POST /api/partner/bookings/:id/handover", () => {
  it("passes the parsed fields to the service", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    handOver.mockResolvedValueOnce({ ok: true });
    const res = await handover(json({ ...handoverFields, depositCollected: "1500" }), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, status: "ACTIVE" });
    expect(handOver).toHaveBeenCalledWith("owner-1", "bk1", {
      otp: "0427",
      licenceNumber: "RJ14 2019 0012345",
      odometerKm: 12000,
      fuelLevel: "FULL",
      depositCollected: 1500,
    });
  });

  it("rejects a malformed code, fuel level, odometer or body before calling the service", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    expect((await handover(json({ ...handoverFields, otp: "12a4" }), params)).status).toBe(400);
    expect((await handover(json({ ...handoverFields, fuelLevel: "LOTS" }), params)).status).toBe(400);
    expect((await handover(json({ ...handoverFields, odometerKm: -1 }), params)).status).toBe(400);
    expect((await handover(new Request("http://localhost", { method: "POST", body: "not json" }), params)).status).toBe(400);
    expect(handOver).not.toHaveBeenCalled();
  });

  it("explains a wrong code with the tries left, and a lock with 429", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    handOver.mockResolvedValueOnce({ ok: false, reason: "WRONG_OTP", attemptsLeft: 1 });
    const wrong = await handover(json(handoverFields), params);
    expect(wrong.status).toBe(422);
    expect(await wrong.json()).toMatchObject({ attemptsLeft: 1, message: expect.stringMatching(/1 try left/) });

    handOver.mockResolvedValueOnce({ ok: false, reason: "OTP_LOCKED", lockedUntil: "2027-01-07T13:15:00.000Z" });
    const locked = await handover(json(handoverFields), params);
    expect(locked.status).toBe(429);
    expect(await locked.json()).toMatchObject({ lockedUntil: "2027-01-07T13:15:00.000Z" });
  });

  it("stops a caller who isn't a rental provider", async () => {
    requirePartnerCapability.mockResolvedValue({ session: null, error: new Response(null, { status: 403 }) });
    expect((await handover(json(handoverFields), params)).status).toBe(403);
    expect(handOver).not.toHaveBeenCalled();
  });
});

describe("POST /api/partner/bookings/:id/return", () => {
  it("passes the extra cost and its note, and returns the bill", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    returnBike.mockResolvedValueOnce({ ok: true, finalAmount: 3500, depositReturned: 1500, extraCharge: 500 });
    const res = await returnRoute(
      json({ odometerKm: 12520, fuelLevel: "HALF", extraCharge: 500, extraChargeNote: " Broken indicator " }),
      params,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, status: "COMPLETED", finalAmount: 3500, depositReturned: 1500, extraCharge: 500 });
    expect(returnBike).toHaveBeenCalledWith("owner-1", "bk1", {
      odometerKm: 12520,
      fuelLevel: "HALF",
      extraCharge: 500,
      extraChargeNote: "Broken indicator",
    });
  });

  it("maps refusals to clear messages", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    returnBike.mockResolvedValueOnce({ ok: false, reason: "DEPOSIT_RETURN_TOO_HIGH" });
    const res = await returnRoute(json({ odometerKm: 12520, fuelLevel: "HALF" }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/more deposit than you collected/);

    returnBike.mockResolvedValueOnce({ ok: false, reason: "EXTRA_CHARGE_NOTE_REQUIRED" });
    const noNote = await returnRoute(json({ odometerKm: 12520, fuelLevel: "HALF", extraCharge: 200 }), params);
    expect(noNote.status).toBe(400);
    expect((await noNote.json()).message).toMatch(/what the extra cost is for/);

    returnBike.mockResolvedValueOnce({ ok: false, reason: "NOT_ACTIVE" });
    expect((await returnRoute(json({ odometerKm: 12520, fuelLevel: "HALF" }), params)).status).toBe(409);
  });

  it("rejects a negative extra cost before calling the service", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    expect((await returnRoute(json({ odometerKm: 1, fuelLevel: "HALF", extraCharge: -5 }), params)).status).toBe(400);
    expect(returnBike).not.toHaveBeenCalled();
  });
});
