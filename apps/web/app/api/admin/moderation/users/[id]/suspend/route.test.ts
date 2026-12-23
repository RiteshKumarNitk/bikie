/**
 * Transport-layer coverage for the suspend route's session-cache refresh — see ban/route.test.ts
 * for the full rationale (shared stale-cached-session gap, same fix shape).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { suspendUser, refreshCachedUserSessions, logAdminAction } = vi.hoisted(() => ({
  suspendUser: vi.fn(),
  refreshCachedUserSessions: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock("@bikie/services", () => ({ ModerationService: { suspendUser } }));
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

describe("POST /api/admin/moderation/users/[id]/suspend", () => {
  it("refreshes the target's cached session after suspending, so the suspension is enforced immediately", async () => {
    mockedRequireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });

    const res = await POST(postRequest({ reason: "fraud", durationHours: 72 }), params("user-1"));

    expect(res.status).toBe(200);
    expect(suspendUser).toHaveBeenCalledWith("user-1", "admin-1", "fraud", 72, undefined);
    expect(refreshCachedUserSessions).toHaveBeenCalledWith("user-1");
  });

  it("never suspends or refreshes sessions without a durationHours", async () => {
    mockedRequireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });

    const res = await POST(postRequest({ reason: "fraud" }), params("user-1"));

    expect(res.status).toBe(400);
    expect(suspendUser).not.toHaveBeenCalled();
    expect(refreshCachedUserSessions).not.toHaveBeenCalled();
  });
});
