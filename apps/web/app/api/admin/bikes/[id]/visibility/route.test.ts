/** ADR-116 — the admin's only listing control: hide (with a reason) or show again, audit-logged. */
import { afterEach, describe, expect, it, vi } from "vitest";

const { adminHideBike, adminUnhideBike, requireRole, logAdminAction } = vi.hoisted(() => ({
  adminHideBike: vi.fn(),
  adminUnhideBike: vi.fn(),
  requireRole: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock("@bikie/services", () => ({ getRentalsBookingsModule: () => ({ fleet: { adminHideBike, adminUnhideBike } }) }));
vi.mock("@/lib/require-role", () => ({ requireRole }));
vi.mock("@/lib/audit", () => ({ logAdminAction }));

import { PATCH } from "./route";

const params = { params: Promise.resolve({ id: "bike-1" }) };
const patch = (body: unknown) =>
  new Request("http://localhost", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

afterEach(() => vi.clearAllMocks());

describe("PATCH /api/admin/bikes/[id]/visibility", () => {
  it("hides with a reason and logs it", async () => {
    requireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });
    adminHideBike.mockResolvedValueOnce({ ok: true });
    const res = await PATCH(patch({ hidden: true, reason: "Fake photos" }), params);
    expect(res.status).toBe(200);
    expect(adminHideBike).toHaveBeenCalledWith("admin-1", "bike-1", "Fake photos");
    expect(logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: "HIDE_BIKE", entityId: "bike-1" }));
  });

  it("needs a reason to hide", async () => {
    requireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });
    expect((await PATCH(patch({ hidden: true }), params)).status).toBe(400);
    expect(adminHideBike).not.toHaveBeenCalled();
  });

  it("showing a bike that isn't hidden is 409 and logs nothing", async () => {
    requireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });
    adminUnhideBike.mockResolvedValueOnce({ ok: false, reason: "NOT_HIDDEN" });
    expect((await PATCH(patch({ hidden: false }), params)).status).toBe(409);
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("non-admins never reach the service", async () => {
    requireRole.mockResolvedValueOnce({ session: null, error: new Response(null, { status: 403 }) });
    expect((await PATCH(patch({ hidden: true, reason: "x x x" }), params)).status).toBe(403);
    expect(adminHideBike).not.toHaveBeenCalled();
  });
});
