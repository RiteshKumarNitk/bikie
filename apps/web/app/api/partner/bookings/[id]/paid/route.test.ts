/** ADR-117 — recording payment at the shop. */
import { describe, expect, it, vi } from "vitest";

const { markBookingPaid, requirePartnerCapability } = vi.hoisted(() => ({
  markBookingPaid: vi.fn(),
  requirePartnerCapability: vi.fn(),
}));
vi.mock("@bikie/services", () => ({ getRentalsBookingsModule: () => ({ fleet: { markBookingPaid } }) }));
vi.mock("@/lib/require-role", () => ({ requirePartnerCapability }));

import { POST } from "./route";

const params = { params: Promise.resolve({ id: "bk1" }) };

describe("POST /api/partner/bookings/:id/paid", () => {
  it("marks the owner's booking paid, 409 when it can't be", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    markBookingPaid.mockResolvedValueOnce({ ok: true });
    const ok = await POST(new Request("http://localhost", { method: "POST" }), params);
    expect(ok.status).toBe(200);
    expect(markBookingPaid).toHaveBeenCalledWith("owner-1", "bk1");

    markBookingPaid.mockResolvedValueOnce({ ok: false, reason: "NOT_FOUND_OR_STALE" });
    expect((await POST(new Request("http://localhost", { method: "POST" }), params)).status).toBe(409);
  });

  it("stops non-providers before touching anything", async () => {
    const denied = new Response(null, { status: 403 });
    requirePartnerCapability.mockResolvedValueOnce({ session: null, error: denied });
    expect((await POST(new Request("http://localhost", { method: "POST" }), params)).status).toBe(403);
  });
});
