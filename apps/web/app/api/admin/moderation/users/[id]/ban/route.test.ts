/**
 * Transport-layer coverage for the ban route's session-cache refresh — without it, a banned
 * user's already-cached session keeps its stale `accountStatus: ACTIVE` snapshot until that cache
 * entry's own TTL expires on its own. `ModerationService.banUser` itself is mocked out here, not
 * re-tested (see moderation.application.test.ts for that).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { banUser, refreshCachedUserSessions, logAdminAction } = vi.hoisted(() => ({
  banUser: vi.fn(),
  refreshCachedUserSessions: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock("@bikie/services", () => ({ ModerationService: { banUser } }));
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

describe("POST /api/admin/moderation/users/[id]/ban", () => {
  it("refreshes the target's cached session after banning, so the ban is enforced immediately", async () => {
    mockedRequireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });

    const res = await POST(postRequest({ reason: "abuse" }), params("user-1"));

    expect(res.status).toBe(200);
    expect(banUser).toHaveBeenCalledWith("user-1", "admin-1", "abuse", undefined);
    expect(refreshCachedUserSessions).toHaveBeenCalledWith("user-1");
  });

  it("never bans or refreshes sessions when the caller isn't an admin", async () => {
    mockedRequireRole.mockResolvedValueOnce({
      session: null,
      error: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
    });

    const res = await POST(postRequest({ reason: "abuse" }), params("user-1"));

    expect(res.status).toBe(401);
    expect(banUser).not.toHaveBeenCalled();
    expect(refreshCachedUserSessions).not.toHaveBeenCalled();
  });
});
