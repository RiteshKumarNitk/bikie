/** ADR-116 — HTTP mapping for owner-blocked dates. Calendar rules live in fleet.test.ts. */
import { afterEach, describe, expect, it, vi } from "vitest";

const { addBlock, requirePartnerCapability } = vi.hoisted(() => ({
  addBlock: vi.fn(),
  requirePartnerCapability: vi.fn(),
}));

vi.mock("@bikie/services", () => ({ getRentalsBookingsModule: () => ({ fleet: { addBlock } }) }));
vi.mock("@/lib/require-role", () => ({ requirePartnerCapability }));

import { POST } from "./route";

const params = { params: Promise.resolve({ id: "bike-1" }) };
const post = (body: unknown) =>
  new Request("http://localhost", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

afterEach(() => vi.clearAllMocks());

describe("POST /api/partner/bikes/[id]/blocks", () => {
  it("creates a block for the caller's bike", async () => {
    requirePartnerCapability.mockResolvedValueOnce({ session: { user: { id: "u1" } }, error: null });
    addBlock.mockResolvedValueOnce({ ok: true, block: { id: "k1" } });
    const res = await POST(post({ startDay: "2027-01-11", endDay: "2027-01-12", reason: "Service" }), params);
    expect(res.status).toBe(201);
    expect(addBlock).toHaveBeenCalledWith("u1", "bike-1", { startDay: "2027-01-11", endDay: "2027-01-12", reason: "Service" });
  });

  it("answers 409 when a booking already covers the dates, 404 for someone else's bike", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "u1" } }, error: null });
    addBlock.mockResolvedValueOnce({ ok: false, reason: "OVERLAPS_BOOKING" });
    const overlap = await POST(post({ startDay: "2027-01-11", endDay: "2027-01-12" }), params);
    expect(overlap.status).toBe(409);
    expect((await overlap.json()).error).toBe("OVERLAPS_BOOKING");

    addBlock.mockResolvedValueOnce({ ok: false, reason: "NOT_FOUND" });
    expect((await POST(post({ startDay: "2027-01-11", endDay: "2027-01-12" }), params)).status).toBe(404);
  });

  it("rejects a malformed body before the service", async () => {
    requirePartnerCapability.mockResolvedValueOnce({ session: { user: { id: "u1" } }, error: null });
    expect((await POST(post({ startDay: "11/01/2027", endDay: "2027-01-12" }), params)).status).toBe(400);
    expect(addBlock).not.toHaveBeenCalled();
  });
});
