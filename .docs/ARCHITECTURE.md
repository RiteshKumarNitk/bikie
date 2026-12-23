# BIKIE — Architecture

Table of contents: [Monorepo layout](#monorepo-layout) · [Layering rule](#layering-rule-enforced-not-aspirational) ·
[Module boundaries](#module-boundaries) · [Modular monolith migration](#modular-monolith-migration-in-progress) ·
[Database architecture](#database-architecture) · [API conventions](#api-conventions) ·
[Auth & roles](#auth--roles) · [Dual capability](#dual-capability-rider--service-provider-adr-046b-capability-vs-verification-adr-049) ·
[Legal terms & consent](#legal-terms--consent-adr-091) · [Rides](#rides-community-rides) ·
[Community Platform v2](#community-platform-v2-milestone-8) · [External integrations](#external-integrations) ·
[Deployment & infrastructure](#deployment--infrastructure) · [Security & privacy](#security--privacy) ·
[UI guidelines](#ui-guidelines--reusable-components) · [Decision log index](#approved-architectural-decisions-index)

## Monorepo layout

```
bikie/
├── apps/
│   ├── web/                 # Next.js 16 (App Router) — site + API route handlers
│   └── mobile/               # Flutter app (Riders + Service Providers) — NOT a pnpm/turbo workspace member
├── packages/
│   ├── database/           # Prisma schema, generated client, repositories
│   ├── auth/                # Better Auth server config, session-cache helpers
│   ├── services/           # Business logic — modules (ports/application/infrastructure) + compatibility facades
│   ├── validation/         # Zod schemas
│   ├── types/               # Shared DTOs
│   ├── ui/                  # Design-system primitives (Button, Card, GlassPanel, ...)
│   └── utils/                # cn(), formatCurrency, slugify
├── .docs/                    # Primary documentation (this file, FEATURES.md, PROJECT_STATUS.md, CHANGELOG.md, DECISIONS.md, API.md, ...)
├── project doc/              # Historical design docs + the still-partially-open modular-monolith plan
└── pnpm-workspace.yaml / turbo.json
```

## Layering rule (enforced, not aspirational)

```
UI (Server/Client Components, Flutter screens)
  → Route Handler (apps/web/app/api/**)
    → Service / Application (packages/services)
      → Port (module interface)
        → Repository (packages/database) | Adapter (MSG91/Meta/SMTP/FCM/Razorpay/Cloudinary/Google Places/…)
          → Prisma / vendor API
```

External vendors must be reached only through adapters behind ports. Compatibility facades
(`EmailService`, `SMSService`, `WhatsAppService`, `PushService`, `SOSService`, `SOSDispatchService`,
`SOSSessionService`, `RiderLocationService`, `PlacesService`, `BikeService`, `BookingService`,
`PartnerService`, `MembershipService`, `PartnerMembershipService`, `TripService`, `RideRoomService`,
`MessageService`, `AdminService`, `ReportService`, `ModerationService`, `AuditService`, …) keep
existing imports stable while the modular-monolith migration proceeds (ADR-021–028).

Server Components fetch their own `/api/*` routes rather than importing `packages/services`
directly — this keeps the API boundary real, since it's the exact contract the Flutter app also
consumes. No `@prisma/client` import may appear anywhere outside `packages/database`.

## Module boundaries

First extracted modules under `packages/services/src/modules/`:

| Module | Owns | Facade entry points |
|---|---|---|
| `communications` | Email/SMS/WhatsApp/push ports + adapters, channel-availability gating (incl. the admin SOS on/off switch, ADR-096) | `EmailService`, `SMSService`, `WhatsAppService`, `PushService` |
| `safety-location` | SOS alerts, staged escalation, helper-acceptance sessions, rider location + findability, Places | `SOSService`, `SOSDispatchService`, `SOSSessionService`, `RiderLocationService`, `PlacesService` |
| `reputation` | Minimal SOS-helper reputation — assist counter + rating avg only, no badges | consumed by `safety-location`'s `session.application.ts`, no facade of its own yet |
| `identity-access` | Account status, roles, permissions, membership/SOS-access/partner-capability gates, login OTP, legal consent | `apps/web/lib/require-role.ts`, Better Auth `sendOTP`/`user.create` hooks, `LegalService` |
| `catalog` | Bikes, destinations, categories, testimonials | `BikeService`, `DestinationService`, `CategoryService`, `TestimonialService` |
| `rentals-bookings` | Booking pricing/lifecycle, review eligibility, wishlist | `BookingService`, `ReviewService`, `WishlistService` |
| `partners` | Partner profile, dashboard stats, Partner Membership, billing/invoices | `PartnerService`, `PartnerMembershipService`, `BillingService`/`AdminBillingService` |
| `rides-community` | Trips/rides, join/approve/leave/cancel/reschedule, Ride Room (announcements, meeting point, emergency contacts, media) | `TripService`, `RideRoomService` |
| `messaging` | Conversations, encrypted messages, receipts/reactions, typing | `MessageService` |
| `administration` | Admin CRUD, bounded CSV export, revenue reports/transactions | `AdminService`, `AdminBillingService` |
| `trust-safety` | Reports, moderation actions, audit log | `ReportService`, `ModerationService`, `AuditService` |
| `platform` | Retry, idempotency, sync job queue | used by SOS fan-out; full async workers deferred |
| `mechanic-marketplace` | Mechanic listings + service requests (quoted-price snapshot, atomic lifecycle) — **backend only, no web/mobile UI yet** (ADR-099, retrospective) | no facade — new-style module, consumed directly |
| `community` | Rider-facing Group create/join/leave/members, wrapping the pre-existing admin-only Group CRUD — **backend only, no web/mobile UI yet** (ADR-099, retrospective) | no facade — new-style module, consumed directly |

Authorization policy lives in `identity-access` and returns a transport-neutral `AccessDecision`;
`apps/web/lib/require-role.ts` maps each denial reason to the HTTP status and body it has always
returned. Permissions are derived from `User.role`, not stored, so they can never grant more than
the equivalent role check.

## Modular monolith migration (in progress)

Bounded contexts are being extracted under `packages/services/src/modules/*` using a Strangler
pattern: characterization tests → ports/adapters → compatibility facades → caller migration →
delete legacy paths. Full plan: `project doc/MODULAR_MONOLITH_IMPLEMENTATION_PLAN.md` (still the
authoritative detail document for the remaining, gated phases — not superseded). Phases 1–9
foundation landed (ADR-021–028): all modules above extracted; ride approval and SOS fan-out are
atomic/idempotent; admin CSV exports are formula-safe and capped; message history is bounded;
production rate limits fail closed without Redis; OpenAPI v1 is generated from the real route
inventory (`GET /api/openapi`, regenerate with `pnpm openapi:generate`). **Still gated**: `/api/v2`
and deleting the compatibility facades (both wait on a zero-use proof against real traffic), and a
full async outbox/worker system (waits on staging NFR baselines — nothing in production today needs
it; SOS dispatch's synchronous, independently-caught-per-recipient fan-out already satisfies "one
failure doesn't block the rest" without a queue).

## Why API stays inside `apps/web` (no separate `apps/api`)

Route Handlers already deploy as independent functions. Splitting into a second app would mean a
second domain, CORS, and cross-origin Better Auth cookie handling for no present benefit. If a
dedicated API app is ever needed, it can be extracted later by pointing new route handlers at the
same `@bikie/services` package (ADR-001).

## Database architecture

PostgreSQL via Prisma. **Neon** (serverless Postgres) in local/dev; **production runs its own
`postgres` Docker Compose service**, not Neon (ADR-054 — this is why 9 catalog/listing routes had
to move off build-time ISR `revalidate` to `dynamic = "force-dynamic"`: the production image must
build without a reachable database). PostGIS powers geo queries (`rider_location` nearby search,
SOS dispatch radius, nearby-partner search) via hand-written raw-SQL indexes that `prisma migrate
dev`'s shadow-DB diff cannot see or reproduce (ADR-016).

**Migrations are hand-written**, not `prisma migrate dev`-generated, for anything touching PostGIS
indexes, enum value additions, or any change against a dev database whose migration history has
unrelated drift the diff engine can't resolve — this has been the project's practice since early
on (ADR-004) and remains so through the most recent schema changes (membership subscriptions,
legal consent, SOS notification settings). `docker/entrypoint.sh` runs `prisma migrate deploy` on
every production container boot, so a committed migration is applied automatically on the *next*
deploy — but history here includes more than one case of a migration being committed and
genuinely forgotten for weeks before anyone deployed it (see `.docs/PROJECT_STATUS.md`'s "verify
before trusting" note), so never assume a migration is live in production without checking
`prisma migrate status` there.

**Idempotent one-off scripts** (`packages/database/prisma/patch-*.ts`, run via `pnpm exec tsx` or
raw SQL inside the `web`/`postgres` container) are the established pattern for a production *data*
fix that isn't a schema change — seeding a missing plan row, backfilling a demo account's phone
number, etc. They check-before-write and are safe to re-run.

**Atomic conditional updates ("claim before you act")** are the standard pattern for any
concurrency-sensitive write: `UPDATE ... WHERE <still-in-expected-state>`, checking the affected
row count rather than reading-then-writing. Established examples: `approveParticipantAtomically`
(ride seat accounting), `acceptOffer`'s `assignedHelperId IS NULL` guard (SOS offer acceptance),
`claimAlertForEscalation`/`claimStaleAlertForResolve` (cron idempotency, ADR-052), `cancelTrip`'s
`WHERE status = 'UPCOMING'`, and the unique-index-plus-catch-`P2002` pattern used for payment/
invoice idempotency (ADR-069/070). New concurrency-sensitive writes should follow this pattern.
**Known exception, not yet fixed**: `SOSSession.status` transitions (`ACTIVE → HELPER_ARRIVED →
ASSISTANCE_IN_PROGRESS → COMPLETED/CANCELLED`) are a plain unconditional `update` — role
permission on the *target* status is enforced server-side, but the *ordering* between states is
enforced only by which buttons each client screen chooses to render, not by a database-level CAS
check against the `from` status.

## API conventions

All routes live under `apps/web/app/api/**`, validate input with Zod (`@bikie/validation`), call a
`@bikie/services` function, and return typed JSON (`packages/types` DTOs — Prisma types never leak
past the repository layer). **Contract version**: the current surface is stable **v1** (ADR-028);
there is no `/api/v2`. Machine-readable OpenAPI 3.1 is served at `GET /api/openapi` and regenerated
with `pnpm openapi:generate`; `.docs/API.md` remains the authoritative narrative reference for
request/response shapes until the generated schema is fully enriched.

- **Response envelope**: a raw, resource-named JSON object — plural key for a collection
  (`{ bikes: [...] }`), singular key for one resource (`{ booking: {...} }`), or `{ success: true }`
  for a mutation with no payload. `GET /api/bikes` is the one exception, returning
  `{ bikes, total, page, pageSize }` unwrapped.
- **Errors**: `{ error: string }` for 401/403/404, or a typed `{ error: "SOME_CODE", message? }`
  for a domain-specific denial (membership/capability gates, SOS access, payment idempotency,
  subscription state), or `{ error: ZodFlattenedError }` for 400 validation failures.
- **Auth resolution**: `auth.api.getSession({ headers })` resolves from either the web session
  cookie or an `Authorization: Bearer <token>` header transparently — every protected route goes
  through `requireSession()`/`requireRole()`/`requireMembership()`/`requireSosAccess()`/
  `requirePartnerCapability()` in `apps/web/lib/require-role.ts`, never a bespoke check.
- **IDOR safety**: a resource scoped to the caller (billing invoices, account deletion, etc.)
  returns `404` for both a non-existent id and another user's id — never a distinguishable `403`
  that would let an id be probed.
- Full per-route reference: `.docs/API.md`.

## Auth & roles

Better Auth, backed by Postgres via the Prisma adapter. `User.role` is one of
`RENTER | PARTNER | ADMIN`. It means account **tier**, not capability — nothing authorizes Service
Provider work off `role` alone. Since **ADR-055**, `role` is a derived mirror of `accountType`,
written in the same statement (`SERVICE_PROVIDER → PARTNER`, `RIDER → RENTER`, `ADMIN` preserved)
by the single write path `userRepository.setAccountType`, so the pair can never disagree in the DB.

Dashboard routes are gated in `proxy.ts` (Next 16's renamed `middleware.ts`, Node runtime) plus a
server-side session check in each dashboard's layout. `proxy.ts`'s `matcher` is a negative-
lookahead exclusion list — anything NOT matching one of its named prefixes runs the gate function,
which redirects any session-less request to `/welcome`. The home page (`/`), `robots.txt`,
`sitemap.xml`, and `/faq` were missing from that list entirely until ADR-111, so a logged-out
visitor or crawler hitting any of them was unconditionally redirected to `/welcome` instead of
served — broken SEO crawlability and broken first-visit access to the marketing site. `$` in the
matcher regex (added for the root path) matches only when nothing follows the leading `/`.

**Session values are a cached snapshot.** When `UPSTASH_REDIS_REST_URL`/`_TOKEN` are set, Better
Auth's `secondaryStorage` holds the whole `{ session, user }` document and `getSession` never
re-reads Postgres. Since BIKIE writes `role`/`accountType`/`partnerStatus`/`accountStatus` through
Prisma repositories rather than Better Auth's own `updateUser`, **any such write must be followed
by `refreshCachedUserSessions(userId)`** from `@bikie/auth` at the API route layer (or
`invalidateCachedUserSessions` for a delete), or the session keeps routing by stale values until
TTL expiry (ADR-055). It is a no-op when Upstash is unset, which is why staleness is invisible in
local dev and has repeatedly only surfaced in production (ADR-055/078/082/111 are all instances of
this same gap at a different write site — grep for `partnerStatus`/`accountType`/`accountStatus`
writes before adding a new one and refresh the cache if it's missing). ADR-111 found the four
`ModerationService` mutators (`banUser`/`muteUser`/`suspendUser`/`restoreUser`) had never been
wired to this rule at all — their route handlers now call `refreshCachedUserSessions` same as
every other `accountStatus`-adjacent write.

The web app authenticates via Better Auth's HTTP-only session cookie. The Flutter app instead uses
**bearer tokens**, enabled by the `bearer()` plugin (ADR-007). Both mechanisms are active
simultaneously with no per-route changes needed.

**Phone OTP (ADR-034/057/072)**: MSG91 is the OTP authority on both platforms — Better Auth only
verifies by asking MSG91 (or, in a non-production/allowlisted-test-number case, a fixed test code),
then issues the session as usual. Web and mobile release builds talk to MSG91's Widget SDK
directly from the client; mobile debug builds use a backend-proxied native-API path specifically so
the dev/test-OTP bypass keeps working. See `.docs/API.md`'s Auth section for the exact endpoints.

### Dual capability: Rider + Service Provider (ADR-046b), capability vs. verification (ADR-049)

Superseded in its original "dual-mode, switch at will" form by **ADR-053**: `User.accountType` is
now `RIDER | SERVICE_PROVIDER`, **mutually exclusive**, chosen once at registration, and changed
only through an admin-approved `AccountTypeChangeRequest` — never a self-service switch. The
concerns this section still usefully separates:

- **Account tier** — `User.role`. Mirrors `accountType` (ADR-055), never itself a capability check.
- **Partner CAPABILITY** (ADR-049/050/051/056) — whether the account can operate as a Service
  Provider: creating a `Partner` profile **is** the capability (no admin approval needed for this
  part), gated at the point of actually *using* it on an active, admin-managed ₹99/month Partner
  Membership (separate system from the Rider Membership below) plus not being admin-`SUSPENDED`.
  Verification status is irrelevant to capability. Gated by `evaluatePartnerCapability`
  (`requirePartnerCapability()` in `require-role.ts`) for API access.
- **Partner VERIFICATION** — `Partner.verificationStatus` (`DRAFT → PENDING_VERIFICATION →
  APPROVED`, or `MORE_INFORMATION_REQUIRED`/`REJECTED`/`SUSPENDED`), a real but **optional**
  application + admin-review workflow that only earns a trust badge — never required to operate.
  Denormalized onto `User.partnerStatus` for cheap session-level reads.
- **SOS access** specifically reads whichever membership system matches the caller's own
  `accountType` (`evaluateSosAccess()`/`requireSosAccess()`, ADR-061) — a Service Provider's SOS
  actions are never gated by the Rider `MembershipPort`.

`requirePartnerCapability()` replaces a role check on every `/api/partner/**` route except
`GET`/`PUT /api/partner/profile`, which stay on a plain `accountType: SERVICE_PROVIDER` session
check (ADR-053/055) — reading/creating your own business profile is what happens *before* buying a
membership, so gating it on capability would lock a new provider out of the page that sells one.

## Legal terms & consent (ADR-091)

Legal documents are versioned rows (`LegalDocument` → `LegalDocumentVersion`,
`DRAFT → PUBLISHED → ARCHIVED`), managed only from the web Admin Dashboard (`/admin/legal`) — the
mobile app is read-only, no admin surface. Invariants live in the database: partial unique indexes
allow at most one `PUBLISHED` and one `DRAFT` version per document, a trigger makes any non-`DRAFT`
version's content immutable/undeletable, and a trigger makes `LegalAcceptance` rows append-only.
`LegalAcceptance.userId` is `onDelete: Restrict`, so a user with consent history is anonymized
rather than hard-deleted by `adminRepository.deleteUser`.

Consent at signup is enforced in **Better Auth's `databaseHooks.user.create`** — the single point
every account-creation path passes through, not the signup screens. `before` rejects creation
unless the request's `x-legal-consent-versions` header names exactly the current published
versions; `after` writes one immutable acceptance per version and deletes the new user again if
that write fails (the user insert is Better Auth's own, so the two can't share a transaction). Web
and mobile signup require an unchecked-by-default consent checkbox before sending the OTP. Re-
consent for existing users is supported by the API (`GET /api/legal/status`, `POST /api/legal/accept`);
no client UI prompts for it yet.

## Rides (community rides)

User-organized group rides (`Trip`/`TripParticipant` — internal name unchanged, user-facing copy
says "Ride", ADR-010) follow a request-then-approve flow: `TripParticipant.status` moves
`PENDING → APPROVED|REJECTED`, `CANCELLED` on withdrawal. `Trip.seatsLeft` is a real counter,
decremented atomically on approval and incremented back on a later leave. A ride can be cancelled
(`UPCOMING → CANCELLED`, organizer/admin only, ADR-067) or rescheduled (date-range re-validated
against the trip's own other date, approved members notified directly, ADR-068).

The "Ride Group" chat is **not** a separate subsystem — it's the existing `Conversation`/
`ConversationParticipant`/`Message` models, linked via a nullable `Conversation.tripId` FK, created
on the ride's first approval. **Mobile has no reschedule/edit UI yet** — a known gap, flagged, not
silently built (ADR-068).

## Community Platform v2 (Milestone 8)

Built on top of Rides above, per **ADR-011**'s full design (schema, encryption, realtime,
moderation). Largely shipped, not a stub: **Ride Room** (every approved ride gets a private room —
announcements, meeting point, emergency contacts, shared media, `assertRideRoomAccess` gating
Organizer + Approved Riders + Admin); **message encryption** (AES-256-GCM, server-only key, never
exposed to any client — admin moderation reads go through the same authorized path, audit-logged);
**realtime** via Upstash Redis (REST client), replacing a broken in-process SSE `Map` that never
worked across independent serverless instances; **moderation** (warn/mute/suspend/ban, message/
conversation delete/lock, a `ModerationAction` trust-and-safety ledger distinct from the general
`AuditLog`); **reports** (spam/abuse/fake-account/dangerous-behaviour/harassment/scam, landing in
`/admin → Safety → Moderation`). Web has backend + route coverage for Ride Room but no shipped UI
yet; the Flutter Ride Room screen was the first UI consumer. **Still explicitly deferred**: Polls,
Live Location.

**User-facing Group/Community/Club creation/joining is no longer deferred at the backend level** —
corrected from this document's earlier "admin-seeded only" statement, which was stale. The
`community` module (`packages/services/src/modules/community/`) shipped create/discover/join/
leave/decide-membership/remove-member/update/delete, wrapping the pre-existing admin-only Group
CRUD rather than replacing it (committed `2cd6ba8`, 2026-11-06; retrospective **ADR-099**, written
up after the fact since no ADR was raised at the time). **No web or mobile UI exists for it yet** —
confirmed by direct source search on both platforms as of this consolidation pass — so treat this
as "backend foundation shipped, feature not yet usable by anyone," not "done." See
`.docs/FEATURES.md` for the full current-behavior writeup and `.docs/PROJECT_STATUS.md` for
granular implementation/deployment status. The same commit also shipped the **Mechanic Marketplace**
(`packages/services/src/modules/mechanic-marketplace/` — listings + service requests between
Riders and `MECHANIC`-type Partners), a distinct feature from Community but documented under the
same retrospective ADR since both shipped together with identical scope/status.

## External integrations

| Service | Used for | Status |
|---|---|---|
| Postgres (Neon dev / self-hosted `postgres` prod) | Primary database | Live |
| Better Auth | Sessions, phone-OTP account creation, bearer tokens for mobile | Live |
| Google OAuth (via Better Auth `socialProviders`) | "Continue with Google" | Live |
| MSG91 | Phone OTP (native API + Widget SDK), SOS SMS (Flow API, DLT-templated), membership confirmation SMS | Live — 3 DLT templates (OTP, Rider membership, SOS); a Service-Provider-membership DLT template does not exist yet, so that purchase stays SMS-silent until one is registered |
| WhatsApp (Meta Cloud API, Twilio fallback) | SOS multi-channel fan-out | Built, **hidden from every user-facing flow** (ADR-071) — dormant, one flag flip to re-enable |
| SMTP (nodemailer) / Resend fallback | SOS email, admin compose | Live |
| Firebase Cloud Messaging | Android push (SOS, chat, ride notifications) | Live, Android only (ADR-035); iOS push not implemented |
| Google Places (New) | "Nearby help" (gas/repair/hospital) — unrelated to SOS dispatch | Live, Redis-cached, rate-limited |
| Leaflet + OpenStreetMap (web) / flutter_map + OSM (mobile) | All map rendering — partner shop location, ride meeting point, nearby-providers map | Live. **Google Maps and Mapbox were both explicitly evaluated and rejected** (ADR-036) — no paid map provider is used anywhere |
| Cloudinary | Image uploads (bike/partner/testimonial photos, chat attachments) | Live |
| Upstash Redis | Realtime SSE (chat, SOS live feed), rate limiting, Better Auth session cache, SOS-dispatch idempotency claims | Live |
| Razorpay | Membership payments — **both** one-time Orders and real recurring Subscriptions (AutoPay/UPI mandate), Rider (₹149/year) and Service Provider (₹99/month), webhook-confirmed activation | Live (test + production credentials both exist in different environments — see `.docs/PROJECT_STATUS.md` for exactly which VPS env vars are confirmed set) |
| OpenStreetMap Nominatim | Reverse geocoding for SOS alert addresses | Live, free, no API key |

Full historical vendor-by-vendor detail: `.docs/PRODUCTION_INTEGRATIONS.md`.

## Deployment & infrastructure

Production deploys via GitHub Actions → SSH → a self-hosted VPS running `docker compose`
(`docker compose build web && docker compose up -d --no-deps web`) — **not Vercel**; a
`vercel.json` at the repo root is inert leftover from an earlier deployment plan and does nothing
on the actual host. `docker-compose.yml` runs `web`, `postgres`, and (ADR-060) a minimal `cron`
service (Alpine + busybox `crond`) that schedules the three `/api/cron/*` routes
(`sos-escalate` every 1 min, `sos-resolve` every 5 min, `rider-location-cleanup` every 15 min,
and, ADR-103, `membership-expiry-reminders` daily at 04:30 UTC / 10:00 IST — the deploy step only
rebuilds `web`, so a new cron line needs a manual `docker compose up -d --build cron`)
against `web` over the internal Compose network, reusing `CRON_SECRET` from the same env file —
these routes were fully implemented and tested long before anything actually triggered them in
production, which is why a cron service exists at all rather than relying on an external
scheduler. Secrets live in `apps/.env` / `apps/web/.env` on the VPS; `.env.example` at the repo
root documents variable names only. Full CI/CD + manual-deploy fallback: `.docs/DEPLOYMENT.md`.

Database migrations run via `prisma migrate deploy` inside `docker/entrypoint.sh` on every
container start — but see the Database architecture section above: a committed migration is only
*applied* on the next real deploy, and this project's history has more than one case of that
deploy not happening for weeks after the migration was merged.

## Security & privacy

- **PII redaction at outward-facing boundaries**: `redactAlertForViewer`/`isPrivilegedViewer`
  (SOS, ADR-045) and `redactTripDetailForViewer` (ride meeting point/members, ADR-065) are the
  established pattern for "most of this fact is hidden from anyone who isn't the owner, the
  assigned counterpart, or an admin" — applied once at the API boundary and again, for SOS, at the
  outbound-dispatch boundary (ADR-048), never duplicated ad hoc inside business logic that doesn't
  need it.
- **Message encryption**: AES-256-GCM at rest, server-only key, never sent to any client; admin
  moderation reads decrypt through the same authorized path as any other read, logged to
  `AuditLog`.
- **Audit logging**: every admin mutation route writes an `AuditLog` entry via `logAdminAction()`;
  moderation actions additionally write a separate `ModerationAction` trust-and-safety ledger.
- **Rate limiting**: `enforceRateLimit`/`RateLimitService`, Upstash-backed in production,
  **degrades (never fails closed) locally** but **fails closed in production** without Redis
  (ADR-029) — applied to SOS alert creation, ride creation/join-requests, message send, and OTP
  send/verify.
- **Idempotency / claim-before-act**: see the Database architecture section's "atomic conditional
  updates" — the same pattern closes both double-submit races (payments) and duplicate-
  notification races (SOS cron escalation, ADR-052).
- **No application-level cross-tenant leakage by id**: see API conventions' IDOR-safety note.
- **Test/dev bypasses are production-capable but opt-in and scoped**: a fixed-code OTP bypass and
  a payment-exempt test account exist for Play Store/App Store review (ADR-072/089/097) — both are
  **inert unless the operator explicitly sets the corresponding env vars**, and both are scoped to
  non-privileged demo accounts, never admin.
- **Secrets**: real values only in `apps/web/.env.local` (dev) / the VPS's `apps/.env`/
  `apps/web/.env` (production), both gitignored; `.env.example` documents names only. Server-side
  credentials (`MSG91_AUTH_KEY`, `RAZORPAY_KEY_SECRET`, Firebase service-account keys, etc.) never
  reach a client bundle or a log line — phone numbers are masked in every SMS-related log line
  (ADR-080).

## UI guidelines & reusable components

- **Theme: dark-only.** The light theme and the sun/moon toggle were removed entirely (ADR-040) —
  `ThemeProvider` uses `forcedTheme="dark"`; no stored preference can put anyone back in light
  mode. Mobile was always dark-only. Live theme tokens are defined in `apps/web/app/globals.css`
  (`--color-accent` for solid fills, `--color-accent-text` for text/links/icons — split because the
  literal brand indigo `#3B3A91` fails WCAG AA contrast as text on the dark background; dark mode
  uses a lighter tint, `#8482D6`, for the text variant) — **treat `globals.css` as the source of
  truth for exact color values**, not a hand-maintained token table in this document, since that
  table has drifted stale at least once before (ADR-009/018) and is not worth re-introducing as a
  second place the same fact can go out of date.
- **Fonts**: Geist Sans (display, `geist/font/sans`), Inter (body, `next/font/google` on web;
  bundled locally as `assets/fonts/Inter-Variable.ttf` on mobile rather than fetched at runtime —
  a runtime `google_fonts` fetch crashed on an emulator with no general internet DNS, a realistic
  failure mode for a restricted-network device at first launch, ADR-008).
- **Brand color is logo-only, never a general fill.** `--color-brand` (`#FF4D1A`, orange) is
  theme-independent and reserved for the "B" logo mark (`apps/web/components/layout/LogoMark.tsx`)
  so the navbar, footer, auth, and onboarding screens all render the same mark — buttons/badges
  always use `--color-accent` (indigo) instead, never `--color-brand`.
- **Layout primitives**: shared mega-nav, breadcrumbs, skeleton loaders, empty states, error
  pages, page transitions (`packages/ui`). Mobile's `ResponsiveFrame` (in `MaterialApp.builder`)
  caps content at 840dp centered on tablets/wide-landscape and clamps system font scale to
  1.0–1.4x — one app-wide widget instead of per-screen breakpoints, since every mobile screen is a
  single-column phone layout and a capped column is the correct tablet behavior for all of them.
- **Animation**: Lenis owns global smooth scroll; GSAP + ScrollTrigger is reserved for the Hero's
  parallax; Motion (`motion/react`) handles scroll reveals, hover states, carousels, and page
  transitions.
- **Maps**: Leaflet must be dynamic-imported (`import()`), never imported eagerly at module scope,
  in any client component that might be server-rendered for its initial HTML — a top-level import
  crashed `/login`'s prerender in production once already (ADR-041).

## Approved architectural decisions (index)

`.docs/DECISIONS.md` is the full, numbered ADR log (currently through **ADR-099**) and remains the
one authoritative source for *why* each decision was made, its consequences, and what it
superseded — read the specific entries below for the area you're touching rather than the whole
file. Index by topic (ADR numbers, not exhaustive — see `DECISIONS.md`'s own headings for the
complete list):

| Topic | ADRs |
|---|---|
| Core platform (monorepo, Prisma config, dev port, fonts, rebrand) | 001–009, 040 |
| Auth, roles, account types, dual capability → single accountType | 007, 013–015, 017, 019, 046–051, 053, 055, 072, 082, 089, 097, 111 |
| SOS emergency system (the largest single thread — see `FEATURES.md` + `SOS.md` for current behavior) | 016, 018, 020, 028–030, 033, 036, 038, 042, 044, 045, 047, 048, 052, 059–061, 063, 064, 066, 077, 079, 080, 083–088, 090, 096 |
| Rides / Community Platform v2 | 010, 011, 037, 062, 065, 067, 068 |
| Mechanic Marketplace & Rider Community Groups backend (retrospective) | **099** |
| Membership & payments (Razorpay) | 043, 051, 056, 058, 069, 070, 073–076, 078, 089, 091, 094, 095, 097, 098, 111 |
| Mobile app (build/release, push, legal consent) | 006, 008, 016 (push), 034, 035, 057, 071, 072, 075, 090–093, **100** |
| Infrastructure / deployment / modular monolith | 021–028, 054, 060, 081 |
| Admin / moderation / legal / financial reporting | 074, 076, 090, 091, 111 |

Note: `DECISIONS.md` previously contained two entries both numbered **ADR-018** (one on mobile
color tokens, one on SOS multi-channel fan-out) — a genuine identifier collision, confirmed by
direct inspection, distinct from the already-resolved **ADR-089–092 → ADR-090–093** branch-merge
collision (which has its own inline resolution comment). **Resolved in this documentation
consolidation pass**: the SOS multi-channel fan-out entry keeps **ADR-018** (it's the original
holder of the number — ADR-020's own text cross-references "ADR-018 shipped the fan-out...",
proving 018 was already taken when the mobile-color-tokens entry was added later, during the
Milestone 8.8 mobile-parity work); the mobile-color-tokens entry was renumbered to **ADR-100**
(the next unused number after ADR-099), with an inline HTML comment at that point in
`DECISIONS.md` documenting the correction — content, date, and historical context unchanged,
only the identifier moved. One known, deliberately unfixed stale reference remains:
`project doc/LLD.md`'s own "(ADR-018)" mention of the mobile-color-tokens rule was **not**
updated to ADR-100, since that file is an explicitly historical, point-in-time snapshot (see this
document's own header) — editing it would misrepresent what the number was at the time it was
written.
