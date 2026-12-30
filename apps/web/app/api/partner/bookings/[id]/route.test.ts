/** ADR-117 — owner moves: reason and note reach the service; refusals explain themselves. */
import { afterEach, describe, expect, it, vi } from "vitest";

const { changeBookingStatus, requirePartnerCapability } = vi.hoisted(() => ({
  changeBookingStatus: vi.fn(),
  requirePartnerCapability: vi.fn(),
}));

vi.mock("@bikie/services", () => ({ getRentalsBookingsModule: () => ({ fleet: { changeBookingStatus } }) }));
vi.mock("@/lib/require-role", () => ({ requirePartnerCapability }));

import { PATCH } from "./route";

const patch = (b: unknown) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify(b) });
const params = { params: Promise.resolve({ id: "bk1" }) };

afterEach(() => vi.clearAllMocks());

describe("PATCH /api/partner/bookings/:id", () => {
  it("passes a no-show reason and a note through", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    changeBookingStatus.mockResolvedValueOnce({ ok: true });
    const res = await PATCH(patch({ status: "CANCELLED", reason: "NO_SHOW", note: "Waited 2 hours" }), params);
    expect(res.status).toBe(200);
    expect(changeBookingStatus).toHaveBeenCalledWith("OWNER", "owner-1", "bk1", "CANCELLED", {
      reason: "NO_SHOW",
      note: "Waited 2 hours",
    });
  });

  it("explains a late accept and an early no-show", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    changeBookingStatus.mockResolvedValue({ ok: false, reason: "NOT_FOUND_OR_STALE" });
    const accept = await PATCH(patch({ status: "CONFIRMED" }), params);
    expect(accept.status).toBe(409);
    expect((await accept.json()).message).toMatch(/2-hour accept time/);
    const noShow = await PATCH(patch({ status: "CANCELLED", reason: "NO_SHOW" }), params);
    expect((await noShow.json()).message).toMatch(/after its pickup time/);
  });

  it("ADR-119: tells an older app to update instead of marking a bike handed over or returned", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    changeBookingStatus.mockResolvedValueOnce({ ok: false, reason: "HANDOVER_FORM_REQUIRED" });
    const res = await PATCH(patch({ status: "ACTIVE" }), params);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "HANDOVER_FORM_REQUIRED", message: expect.stringMatching(/Update the BIKIE app/) });
  });

  it("400 on an unknown reason or an overlong note", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    expect((await PATCH(patch({ status: "CANCELLED", reason: "BORED" }), params)).status).toBe(400);
    expect((await PATCH(patch({ status: "CANCELLED", note: "x".repeat(201) }), params)).status).toBe(400);
    expect(changeBookingStatus).not.toHaveBeenCalled();
  });
});
