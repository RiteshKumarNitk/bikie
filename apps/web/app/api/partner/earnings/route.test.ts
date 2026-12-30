/** ADR-119 — earnings month query and the audited admin booking detail. */
import { afterEach, describe, expect, it, vi } from "vitest";

const { earnings, adminBookingDetail, requirePartnerCapability, requireSession, requireRole, logAdminAction } = vi.hoisted(() => ({
  earnings: vi.fn(),
  adminBookingDetail: vi.fn(),
  requirePartnerCapability: vi.fn(),
  requireSession: vi.fn(),
  requireRole: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock("@bikie/services", () => ({
  getRentalsBookingsModule: () => ({ fleet: { earnings, adminBookingDetail } }),
  AdminService: {},
}));
vi.mock("@/lib/require-role", () => ({ requirePartnerCapability, requireSession, requireRole }));
vi.mock("@/lib/audit", () => ({ logAdminAction }));

import { GET as getEarnings } from "./route";
import { GET as adminDetail } from "../../admin/bookings/[id]/route";

const params = { params: Promise.resolve({ id: "bk1" }) };
afterEach(() => vi.clearAllMocks());

describe("ADR-119 routes", () => {
  it("earnings: passes the month through and rejects a bad one", async () => {
    requirePartnerCapability.mockResolvedValue({ session: { user: { id: "owner-1" } }, error: null });
    earnings.mockResolvedValueOnce({ ok: true, earnings: { month: "2027-01", total: 10 } });
    const res = await getEarnings(new Request("http://localhost/api/partner/earnings?month=2027-01"));
    expect(res.status).toBe(200);
    expect(earnings).toHaveBeenCalledWith("owner-1", "2027-01");
    expect((await getEarnings(new Request("http://localhost/api/partner/earnings?month=2027-13"))).status).toBe(400);
  });

  it("admin detail: audit-logs every read, and 404s without logging an unknown booking", async () => {
    requireRole.mockResolvedValue({ session: { user: { id: "admin-1" } }, error: null });
    adminBookingDetail.mockResolvedValueOnce({ id: "bk1" });
    const res = await adminDetail(new Request("http://localhost"), params);
    expect(res.status).toBe(200);
    expect(logAdminAction).toHaveBeenCalledWith({ userId: "admin-1", action: "VIEW_BOOKING_DETAIL", entity: "Booking", entityId: "bk1" });
    adminBookingDetail.mockResolvedValueOnce(null);
    expect((await adminDetail(new Request("http://localhost"), params)).status).toBe(404);
    expect(logAdminAction).toHaveBeenCalledTimes(1);
  });
});
