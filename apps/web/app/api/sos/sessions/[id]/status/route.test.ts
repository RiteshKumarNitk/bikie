/**
 * ADR-114: a finished session (COMPLETED/CANCELLED) can't be changed again. The route must turn
 * the application's SESSION_CLOSED into a 409, not a 403 — the caller isn't forbidden, the
 * session is just over.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { updateSessionStatus } = vi.hoisted(() => ({ updateSessionStatus: vi.fn() }));
const { requireSosAccess } = vi.hoisted(() => ({ requireSosAccess: vi.fn() }));

vi.mock("@bikie/services", () => ({ SOSSessionService: { updateSessionStatus } }));
vi.mock("@/lib/require-role", () => ({ requireSosAccess }));

import { POST } from "./route";

afterEach(() => vi.resetAllMocks());

function request(body: unknown) {
  return new Request("http://localhost/api/sos/sessions/session-1/status", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

describe("POST /api/sos/sessions/[id]/status", () => {
  it("returns 409 SESSION_CLOSED for a session that has already ended", async () => {
    requireSosAccess.mockResolvedValueOnce({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    updateSessionStatus.mockResolvedValueOnce({ ok: false, reason: "SESSION_CLOSED" });

    const res = await POST(request({ status: "CANCELLED", cancelReason: "late tap" }), {
      params: Promise.resolve({ id: "session-1" }),
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "SESSION_CLOSED" });
  });

  it("still returns 404 and 403 for the existing reasons", async () => {
    requireSosAccess.mockResolvedValue({ session: { user: { id: "rider-1", role: "RENTER" } }, error: null });
    updateSessionStatus.mockResolvedValueOnce({ ok: false, reason: "NOT_FOUND" });
    updateSessionStatus.mockResolvedValueOnce({ ok: false, reason: "FORBIDDEN" });
    const params = { params: Promise.resolve({ id: "session-1" }) };

    expect((await POST(request({ status: "CANCELLED" }), params)).status).toBe(404);
    expect((await POST(request({ status: "CANCELLED" }), params)).status).toBe(403);
  });
});
