/**
 * ADR-103 — the Super Admin gate: ADMIN role AND email in SUPER_ADMIN_EMAILS, fail-closed.
 * Uses the real `isSuperAdminEmail`; only the session lookup and role policy are stubbed.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { isSuperAdminEmail } from "../../../packages/services/src/offer.domain";

const { getServerSession } = vi.hoisted(() => ({ getServerSession: vi.fn() }));

vi.mock("./get-session", () => ({ getServerSession }));
vi.mock("@bikie/services", () => ({
  isServiceProviderAccountType: () => false,
  isSuperAdminEmail,
  getIdentityAccessModule: () => ({
    access: {
      evaluateRole: (snap: { role?: string } | null, role: string) =>
        !snap ? { allowed: false, reason: "UNAUTHENTICATED" } : snap.role === role ? { allowed: true } : { allowed: false, reason: "FORBIDDEN" },
    },
  }),
}));

import { requireSuperAdmin } from "./require-role";

function session(role: string, email: string) {
  return { user: { id: "u1", role, email, accountStatus: "ACTIVE" }, session: { id: "s1" } };
}

const ORIGINAL = process.env.SUPER_ADMIN_EMAILS;
afterEach(() => {
  process.env.SUPER_ADMIN_EMAILS = ORIGINAL;
  vi.clearAllMocks();
});

describe("requireSuperAdmin", () => {
  it("allows an ADMIN whose email is listed (case-insensitive)", async () => {
    process.env.SUPER_ADMIN_EMAILS = "owner@example.com, Boss@Example.com";
    getServerSession.mockResolvedValue(session("ADMIN", "boss@example.com"));
    const res = await requireSuperAdmin();
    expect(res.error).toBeNull();
  });

  it("refuses a regular ADMIN with 403 SUPER_ADMIN_REQUIRED", async () => {
    process.env.SUPER_ADMIN_EMAILS = "owner@example.com";
    getServerSession.mockResolvedValue(session("ADMIN", "staff@example.com"));
    const res = await requireSuperAdmin();
    expect(res.error?.status).toBe(403);
    expect(await res.error?.json()).toMatchObject({ error: "SUPER_ADMIN_REQUIRED" });
  });

  it("refuses everyone when SUPER_ADMIN_EMAILS is unset", async () => {
    delete process.env.SUPER_ADMIN_EMAILS;
    getServerSession.mockResolvedValue(session("ADMIN", "owner@example.com"));
    expect((await requireSuperAdmin()).error?.status).toBe(403);
  });

  it("refuses a listed email that is not an ADMIN", async () => {
    process.env.SUPER_ADMIN_EMAILS = "owner@example.com";
    getServerSession.mockResolvedValue(session("RENTER", "owner@example.com"));
    expect((await requireSuperAdmin()).error?.status).toBe(403);
  });

  it("401s without a session", async () => {
    process.env.SUPER_ADMIN_EMAILS = "owner@example.com";
    getServerSession.mockResolvedValue(null);
    expect((await requireSuperAdmin()).error?.status).toBe(401);
  });
});
