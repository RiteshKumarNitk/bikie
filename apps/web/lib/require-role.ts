import { NextResponse } from "next/server";
import {
  getIdentityAccessModule,
  isServiceProviderAccountType,
  isSuperAdminEmail,
  type AccessDecision,
  type AccessDenialReason,
  type Permission,
  type SessionSnapshot,
} from "@bikie/services";
import { getServerSession } from "./get-session";

type SessionResult = Awaited<ReturnType<typeof getServerSession>>;

/**
 * Transport mapping only — the authorization policy itself lives in the identity-access
 * module (ADR-023). These status codes and bodies are part of the public API contract
 * consumed by the web app and the Flutter client, so they must not drift.
 */
/** ADR-051 — `MEMBERSHIP_REQUIRED` is returned by two different gates reading two different
 * membership systems (Rider `requireMembership` vs. Service Provider `requirePartnerCapability`)
 * that share this one `AccessDenialReason`; `context` picks the right message/copy without
 * changing the `error` code either caller's client-side handling already checks against. */
function toResponse(reason: AccessDenialReason, context: "rider" | "partner" = "rider") {
  switch (reason) {
    case "UNAUTHENTICATED":
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    case "ACCOUNT_RESTRICTED":
      return NextResponse.json({ error: "ACCOUNT_RESTRICTED" }, { status: 403 });
    case "MEMBERSHIP_REQUIRED":
      return NextResponse.json(
        {
          error: "MEMBERSHIP_REQUIRED",
          message:
            context === "partner"
              ? "This requires an active Service Provider membership. Join a plan to continue."
              : "This is a BIKIE Membership perk. Join a plan to continue.",
        },
        { status: 403 },
      );
    case "FORBIDDEN":
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    case "PARTNER_NOT_APPROVED":
      return NextResponse.json(
        {
          error: "PARTNER_NOT_APPROVED",
          message: "This requires an active Service Provider profile.",
        },
        { status: 403 },
      );
    case "WRONG_ACCOUNT_TYPE":
      return NextResponse.json(
        {
          error: "WRONG_ACCOUNT_TYPE",
          message: "This requires an active Service Provider account.",
        },
        { status: 403 },
      );
  }
}

export function toSnapshot(session: NonNullable<SessionResult>): SessionSnapshot {
  return {
    userId: session.user.id,
    role: session.user.role,
    accountStatus: session.user.accountStatus,
    accountStatusExpiresAt: session.user.accountStatusExpiresAt,
    partnerStatus: session.user.partnerStatus,
    accountType: (session.user as { accountType?: string }).accountType,
  };
}

function denialResponse(decision: AccessDecision) {
  return decision.allowed ? null : toResponse(decision.reason);
}

/** Shared moderation fast-path — banned/suspended sessions must fail every gate. */
export function assertAccountActive(session: NonNullable<SessionResult>) {
  const decision = getIdentityAccessModule().access.evaluateSession(toSnapshot(session));
  return denialResponse(decision);
}

export async function requireSession() {
  const session = await getServerSession();
  const { access } = getIdentityAccessModule();
  const decision = access.evaluateSession(session ? toSnapshot(session) : null);

  if (!decision.allowed || !session) {
    return { session: null, error: toResponse(decision.allowed ? "UNAUTHENTICATED" : decision.reason) };
  }

  return { session, error: null };
}

export async function requireMembership() {
  const session = await getServerSession();
  const { access } = getIdentityAccessModule();
  const decision = await access.evaluateMembership(session ? toSnapshot(session) : null);

  if (decision.allowed && session) {
    return { session, error: null };
  }

  const error = toResponse(decision.allowed ? "UNAUTHENTICATED" : decision.reason);

  // MEMBERSHIP_REQUIRED still hands back the session — callers historically read it for
  // logging/upsell context even though they return the 403.
  if (session && !decision.allowed && decision.reason === "MEMBERSHIP_REQUIRED") {
    return { session, error };
  }

  return { session: null, error };
}

/** ADR-107 — Rider-only, login-only gate. Be Findable (location sharing/consent) is no longer a
 * membership perk, but it is still Rider-specific: a Service Provider account has no row in the
 * Rider membership table and no business populating `rider_location`, so simply swapping in
 * `requireSession()` on those routes would newly let an SP account opt into Rider-to-Rider SOS
 * discovery. This keeps the login check only (no membership) while still rejecting the wrong
 * account type. SOS alert/session participation itself is unaffected — that still goes through
 * `requireSosAccess()` below. */
export async function requireRiderSession() {
  const session = await getServerSession();
  const { access } = getIdentityAccessModule();
  const snapshot = session ? toSnapshot(session) : null;
  const decision = access.evaluateSession(snapshot);

  if (!decision.allowed || !session) {
    return { session: null, error: toResponse(decision.allowed ? "UNAUTHENTICATED" : decision.reason) };
  }

  if (isServiceProviderAccountType(snapshot)) {
    return { session: null, error: toResponse("FORBIDDEN") };
  }

  return { session, error: null };
}

/** SOS alert/session participation gate — use this instead of `requireMembership()` on any
 * `/api/sos/**` route a Service Provider can also legitimately hit (viewing an alert, offering
 * help, viewing/withdrawing offers, active-session actions). `requireMembership()` only reads
 * Rider membership, so a Service-Provider-only account was denied with "This is a BIKIE
 * Membership perk" — the Rider upsell message — on every one of those routes even with a fully
 * active, separate Partner membership. This reads whichever membership system matches the
 * caller's own `accountType` (ADR-051/053) and picks the matching denial copy. */
export async function requireSosAccess() {
  const session = await getServerSession();
  const { access } = getIdentityAccessModule();
  const snapshot = session ? toSnapshot(session) : null;
  const decision = await access.evaluateSosAccess(snapshot);
  const context = isServiceProviderAccountType(snapshot) ? "partner" : "rider";

  if (decision.allowed && session) {
    return { session, error: null };
  }

  const error = toResponse(decision.allowed ? "UNAUTHENTICATED" : decision.reason, context);

  // MEMBERSHIP_REQUIRED/PARTNER_NOT_APPROVED still hand back the session — callers historically
  // read it for logging/upsell context even though they return the error response.
  if (
    session &&
    !decision.allowed &&
    (decision.reason === "MEMBERSHIP_REQUIRED" || decision.reason === "PARTNER_NOT_APPROVED")
  ) {
    return { session, error };
  }

  return { session: null, error };
}

/** ADR-046b/049/053 — Service Provider CAPABILITY gate for `/api/partner/**`, replacing
 * `requireRole("PARTNER")`. Checks `accountType === "SERVICE_PROVIDER"` (ADR-053) + an active
 * profile + active membership (never verification — `Partner.verificationStatus` is a separate,
 * optional trust badge, see DECISIONS.md ADR-049). The SOS `requireAvailableAndCapacity` gate
 * (`POST /api/sos/alerts/[id]/offer`) follows the same rule — any non-SUSPENDED profile, not only
 * APPROVED, may accept assistance requests (FINAL PRODUCT MODEL: verification never blocks
 * provider operation). */
export async function requirePartnerCapability() {
  const session = await getServerSession();
  const { access } = getIdentityAccessModule();
  const decision = await access.evaluatePartnerCapability(session ? toSnapshot(session) : null);

  if (!decision.allowed || !session) {
    return {
      session: null,
      error: toResponse(decision.allowed ? "UNAUTHENTICATED" : decision.reason, "partner"),
    };
  }

  return { session, error: null };
}

export async function requireRole(role: string | string[]) {
  const session = await getServerSession();
  const { access } = getIdentityAccessModule();
  const decision = access.evaluateRole(session ? toSnapshot(session) : null, role);

  if (!decision.allowed || !session) {
    return { session: null, error: toResponse(decision.allowed ? "UNAUTHENTICATED" : decision.reason) };
  }

  return { session, error: null };
}

/**
 * Permission gate for routes where a role name is not the intent being expressed.
 * Permissions are derived from the role (no schema/session change), so a permission
 * check can never be broader than the equivalent role check.
 */
export async function requirePermission(permission: Permission) {
  const session = await getServerSession();
  const { access } = getIdentityAccessModule();
  const decision = access.evaluatePermission(session ? toSnapshot(session) : null, permission);

  if (!decision.allowed || !session) {
    return { session: null, error: toResponse(decision.allowed ? "UNAUTHENTICATED" : decision.reason) };
  }

  return { session, error: null };
}

/**
 * ADR-103 — Super Admin gate for anything that hands out free membership (offers, grants,
 * extensions, revocations). Super Admin = ADMIN role AND email listed in `SUPER_ADMIN_EMAILS`.
 * Fails closed: if the env var is unset, no one passes.
 */
export async function requireSuperAdmin() {
  const result = await requireRole("ADMIN");
  if (result.error) return result;
  if (!isSuperAdminEmail(result.session.user.email, process.env.SUPER_ADMIN_EMAILS)) {
    return {
      session: null,
      error: NextResponse.json(
        { error: "SUPER_ADMIN_REQUIRED", message: "Only a Super Admin can do this." },
        { status: 403 },
      ),
    };
  }
  return result;
}
