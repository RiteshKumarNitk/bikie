/**
 * Transport coverage for ADR-109: this route must gate on `requireSosAccess`, not
 * `requireMembership` — `SOSService.resolveAlert` itself already enforces reporter-or-assigned-
 * helper-or-admin ownership, so the only thing `requireMembership` was doing here was wrongly
 * blocking a membership-less Rider helper, or a reporter whose membership lapsed mid-SOS, from
 * ever reaching that check.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { resolveAlert } = vi.hoisted(() => ({ resolveAlert: vi.fn() }));
const { requireSosAccess } = vi.hoisted(() => ({ requireSosAccess: vi.fn() }));

vi.mock("@bikie/services", () => ({ SOSService: { resolveAlert } }));
// Deliberately exports ONLY requireSosAccess — if route.ts still imported requireMembership,
// that import would be undefined and calling it would throw, failing this test.
vi.mock("@/lib/require-role", () => ({ requireSosAccess }));

import { POST } from "./route";

afterEach(() => vi.resetAllMocks());

function request() {
  return new Request("http://localhost/api/sos/alerts/alert-1/resolve", { method: "POST" });
}

describe("POST /api/sos/alerts/[id]/resolve", () => {
  it("a free Rider assigned as the SOS helper can resolve it — no membership read on this path", async () => {
    requireSosAccess.mockResolvedValueOnce({
      session: { user: { id: "free-helper-1", role: "RENTER" } },
      error: null,
    });
    resolveAlert.mockResolvedValueOnce({ ok: true });

    const res = await POST(request(), { params: Promise.resolve({ id: "alert-1" }) });

    expect(requireSosAccess).toHaveBeenCalledTimes(1);
    expect(resolveAlert).toHaveBeenCalledWith("alert-1", "free-helper-1", false);
    expect(res.status).toBe(200);
  });

  it("a reporter whose membership has since lapsed can still resolve their own already-sent alert", async () => {
    requireSosAccess.mockResolvedValueOnce({
      session: { user: { id: "lapsed-sender-1", role: "RENTER" } },
      error: null,
    });
    resolveAlert.mockResolvedValueOnce({ ok: true });

    const res = await POST(request(), { params: Promise.resolve({ id: "alert-1" }) });

    expect(resolveAlert).toHaveBeenCalledWith("alert-1", "lapsed-sender-1", false);
    expect(res.status).toBe(200);
  });

  it("401s without a valid session and never touches the service", async () => {
    requireSosAccess.mockResolvedValueOnce({
      session: null,
      error: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
    });

    const res = await POST(request(), { params: Promise.resolve({ id: "alert-1" }) });

    expect(res.status).toBe(401);
    expect(resolveAlert).not.toHaveBeenCalled();
  });

  it("403s when the service reports FORBIDDEN — an unrelated bystander, not the sender or assigned helper", async () => {
    requireSosAccess.mockResolvedValueOnce({
      session: { user: { id: "bystander-1", role: "RENTER" } },
      error: null,
    });
    resolveAlert.mockResolvedValueOnce({ ok: false, reason: "FORBIDDEN" });

    const res = await POST(request(), { params: Promise.resolve({ id: "alert-1" }) });

    expect(res.status).toBe(403);
  });
});
