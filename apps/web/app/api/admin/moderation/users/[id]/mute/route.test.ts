/**
 * Transport-layer coverage for the mute route's session-cache refresh — see ban/route.test.ts for
 * the full rationale (shared stale-cached-session gap, same fix shape).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const { muteUser, refreshCachedUserSessions, logAdminAction } = vi.hoisted(() => ({
  muteUser: vi.fn(),
  refreshCachedUserSessions: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock("@bikie/services", () => ({ ModerationService: { muteUser } }));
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

describe("POST /api/admin/moderation/users/[id]/mute", () => {
  it("refreshes the target's cached session after muting, so the mute is enforced immediately", async () => {
    mockedRequireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });

    const res = await POST(postRequest({ reason: "spam", durationHours: 24 }), params("user-1"));

    expect(res.status).toBe(200);
    expect(muteUser).toHaveBeenCalledWith("user-1", "admin-1", "spam", 24, undefined);
    expect(refreshCachedUserSessions).toHaveBeenCalledWith("user-1");
  });

  it("never mutes or refreshes sessions without a durationHours", async () => {
    mockedRequireRole.mockResolvedValueOnce({ session: { user: { id: "admin-1" } }, error: null });

    const res = await POST(postRequest({ reason: "spam" }), params("user-1"));

    expect(res.status).toBe(400);
    expect(muteUser).not.toHaveBeenCalled();
    expect(refreshCachedUserSessions).not.toHaveBeenCalled();
  });
});
