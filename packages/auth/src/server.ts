import { betterAuth } from "better-auth";
import { bearer, phoneNumber } from "better-auth/plugins";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { Redis } from "@upstash/redis";
import { APIError } from "better-auth/api";
import { prisma, userRepository } from "@bikie/database";
import { getIdentityAccessModule, isValidIndianMobile, LegalService, parseLegalConsentHeaders } from "@bikie/services";

// Rate limiting needs shared state across serverless function instances (Vercel), so
// Better Auth's default "memory" storage (per-instance, in-process) can't actually enforce
// a limit in production — every cold invocation gets its own empty counter. Reusing the
// same Upstash Redis REST client credentials as RealtimeService (packages/services/src/lib/realtime.ts)
// gives Better Auth's built-in rate limiter (see getDefaultSpecialRules: sign-in/sign-up
// already capped at 3 requests / 10s by the library itself) a durable, cross-instance store
// via the `secondaryStorage` hook instead of hand-rolling auth throttling.
// ADR-081 — sign-out (and every other secondaryStorage call: rate-limit increments, session
// deletion) was observed taking 20-30s. Root cause: `@upstash/redis`'s default client retries a
// failing/slow call up to 5x with exponential backoff (~50ms * e^n, ~11s of sleep alone before
// giving up), and Better Auth's `deleteSession` makes 4 of these calls SEQUENTIALLY per sign-out
// — a single unhealthy/rate-limited/unreachable Redis instance is enough to stack that into
// 20-30s+. Capping retries to 1 and bounding each request with a hard 2s abort timeout turns a
// Redis outage into a ~4s worst case instead of ~30s, at zero cost when Redis is healthy (a
// normal Upstash REST round trip is tens of milliseconds). Session deletion and rate-limiting
// are both best-effort against this store already — Better Auth clears the session cookie
// regardless of whether the Redis delete succeeds — so failing fast here is strictly better than
// hanging the request.
let redisClient: Redis | null | undefined;
function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    redisClient = null;
    return redisClient;
  }
  redisClient = new Redis({
    url,
    token,
    retry: { retries: 1, backoff: () => 150 },
    signal: () => AbortSignal.timeout(2000),
  });
  return redisClient;
}

const redis = getRedis();

// Implements Better Auth's `SecondaryStorage` interface. Left `undefined` (Better Auth then
// falls back to its in-memory store) when Upstash isn't configured, e.g. local dev — same
// dev-safe posture as RealtimeService.
const secondaryStorage = redis
  ? {
      get: async (key: string) => redis!.get<string>(key),
      set: async (key: string, value: string, ttl?: number) => {
        if (ttl) await redis!.set(key, value, { ex: ttl });
        else await redis!.set(key, value);
      },
      delete: async (key: string) => {
        await redis!.del(key);
      },
      increment: async (key: string, ttl: number) => {
        const count = await redis!.incr(key);
        if (count === 1) await redis!.expire(key, ttl);
        return count;
      },
    }
  : undefined;

// Preview/production URLs the app is actually deployed under. `VERCEL_URL` /
// `VERCEL_PROJECT_PRODUCTION_URL` are populated automatically by Vercel; anything beyond
// that (e.g. a stable preview alias) goes in `ADDITIONAL_TRUSTED_ORIGINS` (comma-separated,
// see .env.example) rather than being hardcoded here.
const additionalTrustedOrigins = (process.env.ADDITIONAL_TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

/** Turns a raw phone number into a syntactically-valid, RFC-safe local-part for a
 * placeholder email — real uniqueness is guaranteed by the phone number itself being
 * `@unique` on `User.phoneNumber`, this is just a value `emailAndPassword`'s schema needs
 * populated at signup time. Never shown to the user, never used to actually contact them. */
function tempEmailForPhone(phoneNumber: string) {
  return `phone-${phoneNumber.replace(/[^a-zA-Z0-9]/g, "")}@bikie.local`;
}

/** Shared by the plugin's own expiry and the OTP SMS copy so the two can't disagree. */
const OTP_EXPIRES_IN_SECONDS = 300;

function requestIp(headers: Headers | undefined): string | null {
  const forwarded = headers?.get("x-forwarded-for");
  return forwarded ? forwarded.split(",")[0]!.trim() : (headers?.get("x-real-ip") ?? null);
}

/**
 * ADR-090 — the backend's authoritative legal-consent gate. Every way Better Auth can create an
 * account (phone-OTP `signUpOnVerification` — the only one the apps use — plus email sign-up and
 * Google, which are enabled server-side) goes through `internalAdapter.createUser`, which runs
 * these hooks. So a client that skips the signup checkbox, or talks to the API directly, cannot
 * get an account created: `before` rejects unless the request names exactly the currently
 * published legal versions (`x-legal-consent-versions`), and `after` records one immutable
 * `LegalAcceptance` per version, deleting the new account again if that write fails.
 *
 * Only HTTP-originated creation is gated (`ctx.request` set). Server-side `auth.api.*` calls with
 * no request — none exist today, seeds write Prisma directly — have no end user to consent.
 */
const legalConsentHooks = {
  before: async (_user: unknown, ctx: { request?: Request; headers?: Headers } | null) => {
    if (!ctx?.request) return;
    const headers = ctx.headers ?? ctx.request.headers;
    const { versionIds } = parseLegalConsentHeaders(headers);
    const check = await LegalService.validateSignupConsent(versionIds);
    if (!check.ok) {
      console.log(`[LEGAL][CONSENT][REJECTED] code=${check.code} provided=${versionIds.length}`);
      throw new APIError(check.status === 409 ? "CONFLICT" : "BAD_REQUEST", {
        message: check.message,
        code: check.code,
      });
    }
  },
  after: async (user: { id: string }, ctx: { request?: Request; headers?: Headers } | null) => {
    if (!ctx?.request) return;
    const headers = ctx.headers ?? ctx.request.headers;
    const { versionIds, accountType } = parseLegalConsentHeaders(headers);
    const result = await LegalService.recordSignupConsent({
      userId: user.id,
      versionIds,
      accountType,
      ipAddress: requestIp(headers),
      userAgent: headers.get("user-agent"),
    });
    if (!result.ok) {
      throw new APIError("INTERNAL_SERVER_ERROR", {
        message: "We couldn't record your acceptance of the legal terms, so your account wasn't created. Please try again.",
        code: "LEGAL_CONSENT_NOT_RECORDED",
      });
    }
  },
};

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  databaseHooks: {
    user: { create: legalConsentHooks },
  },
  emailAndPassword: {
    enabled: true,
  },
  // ADR-101 — sessions must survive the Redis cache. With `secondaryStorage` set and no
  // `storeSessionInDatabase`, Better Auth keeps sessions ONLY in Upstash (confirmed in
  // better-auth/dist/db/internal-adapter.mjs `createSession`/`findSession`), so any eviction,
  // flush or plan limit there silently signed every user out, and `invalidateCachedUserSessions`
  // (which reads Postgres `session` rows) found nothing to revoke. Postgres is now the system of
  // record and Redis a cache in front of it. Sessions created before this change still live
  // only in Redis and keep working until they expire. Owner decision (2026-12-13): a signed-in
  // user must stay signed in until they log out themselves. `expiresIn` is therefore raised from
  // Better Auth's 7-day default to 365 days, and it SLIDES: any use at least once a day
  // (`updateAge`) pushes expiry another 365 days out, so only a full year of not opening the app
  // ends a session. Explicit sign-out, admin ban/suspend and account deletion still end it.
  session: {
    storeSessionInDatabase: true,
    expiresIn: 60 * 60 * 24 * 365,
    updateAge: 60 * 60 * 24,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        // Never accept role from client signup/update. RENTER is the creation-time default for
        // every account, including a Service Provider signup — Better Auth creates the row
        // before the app knows which account type was picked. ADR-055: the very next call,
        // `PATCH /api/user/complete-phone-signup`, promotes it to PARTNER through
        // `userRepository.setAccountType`, which is the one place `role` and `accountType` are
        // kept in step. ADMIN is only ever set by AdminService.
        input: false,
        defaultValue: "RENTER",
      },
      // ADR-046b — denormalized copy of Partner.verificationStatus, kept in sync on every
      // verification-state write (application submit/withdraw, admin approve/reject/etc.).
      // Exposes session.user.partnerStatus for cheap capability checks (middleware, route
      // guards) without a join, same mechanism as role/accountStatus above. `null` means no
      // Partner application has ever been started ("NOT_APPLIED"). ADR-053: means ONLY
      // verification/trust status now — see accountType below for the routing/capability signal.
      partnerStatus: {
        type: "string",
        input: false,
        required: false,
      },
      // ADR-053 — server-authoritative, mutually-exclusive Rider/Service-Provider selector.
      // Never client-writable; set only via identity-access's switchAccountType.
      accountType: {
        type: "string",
        input: false,
        defaultValue: "RIDER",
      },
      accountStatus: {
        type: "string",
        input: false,
        defaultValue: "ACTIVE",
      },
      accountStatusExpiresAt: {
        type: "date",
        input: false,
        required: false,
      },
    },
  },
  // Google sign-in (ADR-017) — a standard OAuth2 social provider through Better Auth itself,
  // NOT Firebase Authentication (Firebase is used only for Cloud Messaging push, ADR-016).
  // Unset GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET simply means the `google` provider/callback
  // route never registers — there's no dev-safe stub here the way SMS/Places/Push have one,
  // so the login/signup UI must handle a failed `signIn.social` call with a normal error.
  // Account linking uses Better Auth's default: a Google email matching an existing *verified*
  // email signs into that same account rather than creating a duplicate.
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },
  // Cookie sessions remain the primary mechanism for the web app; bearer()
  // additionally lets non-browser clients (the Flutter app) authenticate via
  // `Authorization: Bearer <token>` using the same session/getSession machinery.
  // phoneNumber() adds mobile-number + OTP sign-up/sign-in (ADR-013). As of ADR-034, MSG91 is
  // the sole OTP generator on both platforms (its Widget SDK on web, its native OTP API on
  // mobile) — Better Auth verifies by asking identity-access's `verifyLoginOtp`, which in turn
  // asks MSG91, instead of comparing against a Better-Auth-generated code. This supersedes
  // ADR-032's "Better Auth stays the OTP system of record" decision; see ADR-034 for why.
  //
  // `otpLength`/`expiresIn`/`allowedAttempts` below are now INERT — confirmed in
  // better-auth/dist/plugins/phone-number/routes.mjs, setting `verifyOTP` replaces the internal
  // comparison entirely, so the attempt-counting branch that reads these never runs. Left in
  // place as documentation of the intended shape (and so they're not silently wrong if
  // `verifyOTP` is ever removed again), not because they still do anything.
  //
  // Send/verify rate limiting (phone + IP + resend cooldown) lives in front of this plugin's
  // HTTP endpoints — see apps/web/app/api/auth/[...all]/route.ts and
  // apps/web/app/api/otp/mobile/send/route.ts.
  plugins: [
    bearer(),
    phoneNumber({
      otpLength: 6,
      expiresIn: OTP_EXPIRES_IN_SECONDS,
      allowedAttempts: 5,
      phoneNumberValidator: (phone) => isValidIndianMobile(phone),
      // `sendOTP` is a required option of PhoneNumberOptions (can't be omitted), but nothing
      // should ever call it: web sends via the MSG91 widget (browser talks to MSG91 directly),
      // mobile sends via POST /api/otp/mobile/send. Both bypass Better Auth's own send-otp
      // endpoint entirely, and that endpoint itself returns 410 at the route-gate layer
      // (apps/web/app/api/auth/[...all]/route.ts) — this throw is belt-and-suspenders against
      // any other caller reaching this callback and silently running a second OTP system.
      sendOTP: async () => {
        throw new Error(
          "Better Auth's phone-number send-otp is disabled (ADR-034) — MSG91 owns OTP delivery on both platforms.",
        );
      },
      verifyOTP: async ({ phoneNumber, code }) => getIdentityAccessModule().otp.verifyLoginOtp({ phoneNumber, code }),
      signUpOnVerification: {
        getTempEmail: tempEmailForPhone,
        getTempName: (phoneNumber) => phoneNumber,
      },
      // Keep the plain `User.phone` field (used elsewhere — SOS profile completeness,
      // mobile app) in sync with the verified login phone number, rather than making
      // every existing caller of `user.phone` learn about a second field. `phone` isn't
      // part of Better Auth's own `UserWithPhoneNumber` type (it's not one of the plugin's
      // declared fields), so this write is unconditional/idempotent rather than compared.
      callbackOnVerification: async ({ phoneNumber, user }) => {
        await userRepository.updatePhone(user.id, phoneNumber);
      },
    }),
  ],
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : process.env.BETTER_AUTH_URL || "http://localhost:4000",
  trustedOrigins: [
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
    ...(process.env.VERCEL_PROJECT_PRODUCTION_URL ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`] : []),
    ...additionalTrustedOrigins,
  ],
  // Rate limiting: enabled everywhere (not just production, which is Better Auth's own
  // default via `isProduction`) since this also needs to cover Vercel preview deployments.
  // Sign-in/sign-up/change-password/change-email are already capped at 3 requests per 10s
  // by Better Auth's built-in special rules (see getDefaultSpecialRules in
  // better-auth/dist/api/rate-limiter); `secondaryStorage` above makes that limit durable
  // across serverless instances instead of silently resetting on every cold start.
  rateLimit: {
    enabled: true,
    storage: secondaryStorage ? "secondary-storage" : "memory",
  },
  secondaryStorage,
  advanced: {
    // Secure cookies in production HTTPS; local dev stays on plain http://localhost:4000
    // (ADR-003) where `Secure` would silently drop the cookie.
    useSecureCookies: process.env.NODE_ENV === "production",
    defaultCookieAttributes: {
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
  },
});

/**
 * ADR-055 — re-publishes a user's live DB row into every cached session blob.
 *
 * `secondaryStorage` above doesn't only hold rate-limit counters: Better Auth's
 * `internalAdapter.findSession` reads the WHOLE `{ session, user }` document out of it and
 * returns that cached `user` verbatim, never touching Postgres (confirmed in
 * better-auth/dist/db/internal-adapter.mjs). So `session.user.role` / `.accountType` /
 * `.partnerStatus` / `.accountStatus` are a *snapshot taken when the session was created*.
 * Better Auth keeps its own writes coherent by calling `refreshUserSessions` inside
 * `updateUser`, but BIKIE writes those columns through Prisma repositories (ADR-053 made
 * `accountType` a server-only field precisely so it could never be a client `updateUser` call),
 * which bypasses that hook entirely.
 *
 * Result before this helper: a phone signup that picked Service Provider got the right row in
 * Postgres and a session still saying `accountType: "RIDER"` — so `proxy.ts` and
 * `/partner-onboarding`'s client-side guard both routed the account as a Rider until the session
 * happened to be recreated. Invisible in local dev, where Upstash is unset and `findSession`
 * falls through to the DB join.
 *
 * Call this from the API route layer after any write that changes a session-exposed `User`
 * column. It is a no-op when `secondaryStorage` isn't configured, so local dev is unaffected.
 * Lives here rather than in `@bikie/database` because `@bikie/auth` already depends on that
 * package — the reverse import would be a cycle.
 */
/**
 * Admin account deletion (`adminRepository.deleteUser`) deletes/anonymizes `Session` rows via a
 * raw Prisma `deleteMany`/transaction, same reason as the comment above: it goes through Prisma
 * directly, never Better Auth's adapter, so it never touches `secondaryStorage`. Without this, a
 * device that still holds the deleted account's bearer token/cookie keeps getting a valid
 * `findSession()` result straight from the Upstash cache — the correct Postgres state (row gone,
 * or anonymized + `accountStatus: BANNED`) is invisible to `findSession` until that cache entry's
 * TTL happens to expire on its own. A no-op when `secondaryStorage` isn't configured.
 *
 * Must be called **before** the deletion itself (the fast hard-delete path removes the `Session`
 * rows this reads to find the tokens to invalidate) — `AdminService.deleteUser`'s caller in
 * `apps/web/app/api/admin/users/[id]/route.ts` calls this first, then proceeds with the delete.
 *
 * Uses `internalAdapter.deleteSessions` (takes session tokens, not a userId) rather than a second
 * raw Prisma `session.deleteMany` — that method is also what correctly clears the matching
 * `secondaryStorage` entries in the same call, which a second raw Prisma delete would not.
 */
export async function invalidateCachedUserSessions(userId: string): Promise<void> {
  if (!secondaryStorage) return;

  const sessions = await prisma.session.findMany({ where: { userId }, select: { token: true } });
  if (sessions.length === 0) return;

  const ctx = await auth.$context;
  await ctx.internalAdapter.deleteSessions(sessions.map((s) => s.token));
}

export async function refreshCachedUserSessions(userId: string): Promise<void> {
  if (!secondaryStorage) return;

  // Selected explicitly rather than passed the whole Prisma row: this object is JSON-serialized
  // straight into the cache, and the full `User` model carries `Decimal` columns
  // (`helperRatingAvg`) plus relations that don't round-trip. These are exactly the Better Auth
  // core fields + the `additionalFields` declared above + the phone-number plugin's fields.
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      image: true,
      phoneNumber: true,
      phoneNumberVerified: true,
      role: true,
      partnerStatus: true,
      accountType: true,
      accountStatus: true,
      accountStatusExpiresAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!user) return;

  const ctx = await auth.$context;
  await ctx.internalAdapter.refreshUserSessions(user as never);
}
