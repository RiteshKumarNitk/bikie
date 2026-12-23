/**
 * Transport-layer coverage for the restore route's session-cache refresh — a restore needs this
 * just as much as a ban: without it, a Rider's already-cached session can keep failing the
 * moderation check on the old BANNED/SUSPENDED/MUTED status even after the admin has restored
 * them in Postgres. See ban/route.test.ts for the full rationale.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { restoreUser, refreshCachedUserSessions, logAdminAction } = vi.hoisted(() => ({
  restoreUser: vi.fn(),
  refreshCachedUserSessions: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock("@bikie/services", () => ({ ModerationService: { restoreUser } }));
vi.mock("@bikie/auth", () => ({ refreshCachedUserSessions }));
vi.mock("@/lib/require-role", () => ({ requireRole: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction }));

import { POST } from "./route";
import { requireRole } from "@/lib/require-role";

const mockedRequireRole = requireRole as unknown as ReturnType<typeof vi.fn>;

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

function postRequest(body: unknown) {
  return new Request("http://localhost", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/admin/moderation/users/[id]/restore", () => {
  it("refreshes the target's cached session after restoring, so the restore takes effect immediately", async () => {
    mockedRequireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });

    const res = await POST(postRequest({ reason: "appeal approved" }), params("user-1"));

    expect(res.status).toBe(200);
    expect(restoreUser).toHaveBeenCalledWith("user-1", "admin-1", "appeal approved");
    expect(refreshCachedUserSessions).toHaveBeenCalledWith("user-1");
  });

  it("never restores or refreshes sessions when the caller isn't an admin", async () => {
    mockedRequireRole.mockResolvedValueOnce({
      session: null,
      error: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
    });

    const res = await POST(postRequest({ reason: "appeal approved" }), params("user-1"));

    expect(res.status).toBe(401);
    expect(restoreUser).not.toHaveBeenCalled();
    expect(refreshCachedUserSessions).not.toHaveBeenCalled();
  });
});
