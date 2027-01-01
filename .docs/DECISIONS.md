# BIKIE — Architecture Decision Records

> **Note on cross-references (added 2026-12-13, documentation consolidation pass):** several ADR
> entries below reference `.docs/PROJECT.md`, `.docs/UI_GUIDELINES.md`, `.docs/ROADMAP.md`, and
> `.docs/TASKS.md` as they existed when each decision was recorded. Those four files have since
> been consolidated into the seven primary docs and deleted — their content now lives in
> `README.md`/`.docs/ARCHITECTURE.md` (product overview, UI tokens), `.docs/FEATURES.md` (current
> feature behavior), `.docs/PROJECT_STATUS.md` (current backlog/known-bugs), and
> `.docs/CHANGELOG.md` (dated history/itemized fix lists), respectively. The ADR text below is
> left unchanged, as a historical record of what was true and referenced at the time.

## ADR-001: API stays inside `apps/web`, no separate `apps/api`
Route Handlers already deploy independently on Vercel; a second app would add a
domain/CORS/cookie-sharing problem for zero present benefit. Revisit only if the
Flutter app needs the API to scale independently of the website.

## ADR-002: Dark theme is default, not just a toggle option
The product brief calls for a premium dark aesthetic (Dark Navy / Midnight Blue /
Deep Slate) as the primary identity, matching Linear/Notion/Tesla-style dark-first
products. Light mode was originally kept as an accessibility toggle; **superseded by
ADR-040**, which removes the toggle and locks dark mode as the only theme.

## ADR-003: Dev server pinned to port 3000 (was 4000)
Originally pinned to 4000 because port 3000 was occupied by an unrelated project on the
original dev machine. Changed back to 3000 because port 4000 falls into a Windows Hyper-V
reserved range (`3909?4008`) on a subsequent machine, making it unusable without admin
privileges. SSR internal fetches derive from request headers (not the env var), so the port
remains a local-only convention with no production impact.

## ADR-004: Prisma 7 config split (`prisma.config.ts` + driver adapter)
Prisma 7 removed `datasource.url`; migrations run via `prisma.config.ts` against
Neon's **unpooled** `DIRECT_URL`, while the runtime `PrismaClient` uses
`@prisma/adapter-neon` against the **pooled** `DATABASE_URL`.

## ADR-005: Booking/Review/Trip/Partner modeled as first-class Prisma models
Added in this pass specifically to support seed data and the dashboards. `Partner`
is a profile attached 1:1 to a `User` with `role = PARTNER` (not a separate auth
identity) ? one account, a partner profile unlocks partner-mode UI, matching the
"one account, multiple modes" principle from the original product vision.

## ADR-006: Font substitution ? Geist Sans + Inter instead of Satoshi/General Sans
Satoshi/General Sans (Fontshare) require self-hosted licensing; Geist Sans (MIT,
official Vercel `next/font` package) is a close geometric-grotesque match and adds
zero licensing friction. Documented upgrade path: swap via `next/font/local` later
if brand assets are finalized.

## ADR-007: Better Auth `bearer` plugin for mobile auth
The web app was built cookie-session-only (Better Auth default). A native Flutter app
can't reasonably manage a browser-style cookie jar, so rather than build a separate
mobile auth service, `packages/auth/src/server.ts` adds Better Auth's built-in `bearer()`
plugin. Sign-in/sign-up responses gain a `set-auth-token` header; the Flutter app stores
that token (`flutter_secure_storage`) and sends `Authorization: Bearer <token>`. Every
existing route handler already resolves sessions via `auth.api.getSession({ headers })`
(through `requireSession`/`requireRole`/`requireMembership`), so this required zero
route-handler changes ? cookie and bearer auth now work side by side against the same API.

## ADR-008: Flutter font ? Inter, bundled locally (not `google_fonts` runtime fetch)
No Flutter/Dart package exists for Geist Sans (see ADR-006 for why the web uses it), so the
Flutter app uses Inter instead ? closest available geometric-grotesque match, same
rationale as ADR-006. Initially wired up via the `google_fonts` package's default runtime
fetch (downloads the TTF from fonts.gstatic.com on first use); this **crashed the app**
during Phase 1 verification on a fresh Android emulator with no general internet DNS
(reachable the host loopback for API calls, but not `fonts.gstatic.com`) ? a realistic
failure mode for any device that's offline or on a restricted network at first launch, not
just an emulator artifact. Fixed by downloading `Inter[opsz,wght].ttf` (OFL-licensed, from
Google's official `google/fonts` GitHub repo) and bundling it directly as
`apps/mobile/assets/fonts/Inter-Variable.ttf`, declared in `pubspec.yaml`'s `fonts:`
section ? zero runtime network dependency for text rendering.

## ADR-009: Brand accent changed to indigo (`#3B3A91`), split into fill vs. text tokens
Requested rebrand from the orange CTA accent to `#3B3A91` across both web and mobile.
`#3B3A91` contrasts well as a solid fill with white text (~7.5:1) and as text against the
light-mode background (~9.8:1), but as text/icon color against the dark-mode background
(the default theme, ADR-002) it's only ~1.8:1 ? well under WCAG AA's 4.5:1 minimum. Rather
than accept that regression or water down the requested color, the accent was split into
two tokens: `--color-accent` (`#3B3A91` literal, for solid fills ? buttons, badges, avatar
and chat-bubble backgrounds) and `--color-accent-text` (`#3B3A91` in light mode, `#8482D6`
? a lighter tint of the same hue ? in dark mode, for links/labels/star-ratings/badge text).
Web: Tailwind classes `bg-accent` vs. `text-accent-text` (swapped project-wide from the
prior single `text-accent`). Mobile: `Theme.of(context).colorScheme.primary` for fills vs.
`AppTheme.accentTextOf(context)` for text/icons.

## ADR-010: Rides ? request/approve join, keep the `Trip` model name, reuse `Conversation` for group chat, defer reputation/badges/tiers/clubs
Product direction shifted from "rent a bike" toward "find riders, plan adventures, ride
together" ? a community layer on top of the existing `Trip` concept (which previously had no
working join mechanism at all; the web "Join Trip" button was a literal no-op stub). Four
scoped decisions, each chosen to minimize new surface area:
- **Keep `Trip`/`TripParticipant` as the model names** (DB table, API routes, DTOs) and only
  relabel user-facing copy to "Ride"/"Rides". A full rename would touch the DB schema, every
  route path, the DTOs, and the already-working Flutter trip screens for zero functional
  gain ? Prisma model names aren't user-visible.
- **Request-then-approve, not instant join.** `ParticipantStatus` changed from
  `JOINED | CANCELLED` to `PENDING | APPROVED | REJECTED | CANCELLED` (migration:
  `packages/database/prisma/migrations/20260710120000_ride_request_flow` ? the 2 existing
  `JOINED` rows in the live DB were remapped to `APPROVED` inline during the enum type swap).
  `seatsTotal`/`seatsLeft` unchanged; `seatsLeft` now decrements atomically on approval
  instead of on request.
- **Reuse `Conversation`/`ConversationParticipant`/`Message` for the "Ride Group" chat**
  instead of a new `RideChat` model ? those models already support N participants with zero
  schema changes (only addition: a nullable `Conversation.tripId` FK). See ARCHITECTURE.md.
- **Deferred to a later pass, not built now:** rider-to-rider reviews (the existing `Review`
  model is hard-locked to `Bike`+`Booking`, can't flex ? would need a new `RideReview` model),
  badges, membership tiers (Guest/Member/Verified Member ? membership today is binary
  active/inactive, reused as-is via the existing `requireMembership()` gate for ride
  creation), and clubs. Reputation in v1 is a simple computed stat
  (`ridesOrganized`/`requestsSent`/`requestsApproved`/`ridesCancelled`/`approvalRate`), not a
  stored field.

## ADR-011: Community Platform v2 ? Groups/Communities/Clubs/Events terminology, Ride Room composition, message encryption, moderation, realtime

A full-project audit (before Milestone 8) confirmed `Communities`, `Groups`, `Clubs`,
`Events`, `Reports`, `Moderation`, `Notification` had **no Prisma models at all** ? not
missing UI, missing data models ? while the spec listed them as five separate
admin-manageable concepts alongside the existing `Trip`-based Rides. Seven scoped decisions,
continuing ADR-010's "reuse over new surface area" precedent:

- **`Group` is one new model** (`Group` + `GroupMember`, `GroupType { COMMUNITY, CLUB }`),
  not three. Admin nav "Groups" = full CRUD table; "Communities"/"Clubs" are the same table
  pre-filtered by `type`, not separate models or pages. Reuses `Conversation`/`Message` for
  group chat via a nullable unique `Group.conversationId` ? identical shape to
  `Trip.conversation`, zero new chat infrastructure.
- **User-facing Group creation/joining is deferred (Milestone 8b).** Nothing in the
  functional spec describes a user creating or requesting to join a persistent group, only
  rides. Groups ship admin-seeded only in this pass ? the same posture `Destination`,
  `Category`, and `Testimonial` already have (admin-created-only content, no user-facing
  creation flow). A future request/approve flow can reuse `TripParticipant`'s
  `PENDING ? APPROVED|REJECTED` pattern directly.
- **"Events" is a new `TripType` enum value (`EVENT`), not a new model.** Same shape as a
  Ride (title, date range, location, capacity, organizer) ? a separate `Event` model would
  duplicate `Trip` for zero structural gain, the exact anti-pattern ADR-010 already rejected
  once. Admin "Events" nav is `/admin/trips?type=EVENT`, reusing the Trips admin page.
- **Ride Room is a composition, not a new top-level entity**: the existing `Trip` ?
  `Conversation` pair (ADR-010) plus a new `Announcement` model, `Trip.emergencyContacts`
  (`Json?`, following the existing `Bike.gallery: String[]`/`MembershipPlan.benefits: String[]`
  precedent for small structured lists that don't need their own table), `Trip.meetingLat`/
  `meetingLng`, and "Shared Media" as a filtered view over `MessageAttachment` joined through
  the room's conversation ? not a parallel media-library table. One shared guard function
  (`assertRideRoomAccess`) is called on every Ride Room route: Organizer + Approved Riders +
  Admin only. Polls and Live Location are explicitly deferred (documented extension points:
  `MessageType.POLL`, `Trip.liveLocationEnabled`), not built now.
- **Message encryption: AES-256-GCM via Node's built-in `crypto`, server-only key.** New env
  var `MESSAGE_ENCRYPTION_KEY` (32-byte base64), same posture as `BETTER_AUTH_SECRET` ? no
  KMS, no new npm dependency for crypto itself. `message.repository.ts` stays a dumb
  ciphertext-in/ciphertext-out store (per the existing layering rule); `message.service.ts`
  (+ new `lib/message-crypto.ts`) owns encrypt-on-write/decrypt-on-read, including the admin
  moderation decrypt path ? which goes through the *same* `getMessages` call as every other
  read, gated by a role branch and an `logAdminAction("VIEW_CONVERSATION")` audit write, not
  a separate code path that could drift out of sync. Deleting a message nulls
  `ciphertext`/`iv`/`authTag`/`content` outright (true erasure), not a soft-delete flag.
- **Realtime: Upstash Redis, REST-client inbox-drain ? not raw TCP `SUBSCRIBE`.** The
  existing `apps/web/lib/sse-manager.ts` in-process `Map` is confirmed broken across
  Vercel's independent serverless function instances (ADR-001). Vercel functions can't hold
  long-lived TCP subscriptions cleanly, so `@upstash/redis`'s REST client (not `ioredis`) is
  used: each user gets an `inbox:<userId>` Redis list, publishers `RPUSH`, the SSE route
  drains+deletes on a 2s poll. This list-per-user design is also the authorization
  boundary ? there is no shared "conversation channel" an unauthorized listener could
  subscribe to. Mobile has no SSE client and stays on polling (tightened to 3s for an open
  Ride Room thread) — deliberately trimmed from v1 since Dart has no mature first-party SSE
  client and `/api/sse` is a generic heartbeat channel shared with SOS, not a per-conversation
  stream; revisit by either adapting `/api/sse` for bearer auth or introducing WebSockets once
  realtime mobile chat becomes a priority (see `.docs/FEATURES.md` §4 for current behavior).
- **Moderation state: hybrid `User.accountStatus` (denormalized fast-path) + `ModerationAction`
  (audit-trail source of truth), on top of the existing `AuditLog`, not instead of it.**
  `AuditLog`/`logAdminAction()` remains the generic cross-feature ledger (unchanged, still
  feeds CSV export and the Audit Logs page); `ModerationAction` is the trust-and-safety-specific
  state machine with `expiresAt` semantics (mute/suspend durations) that hot paths
  (`requireSession`, `sendMessage`) query directly, without joining history on every request.

## ADR-012: Rider profile onboarding ? new `RiderProfile`/`RiderEmergencyContact` models, skippable gate, no Aadhaar/KYC verification
A client meeting requested an extensive KYC-style post-signup form (vehicle details, Aadhaar
number + OTP verification, driving licence, address, medical history, emergency contacts).
Scoped down, per explicit user decision, to what the app can actually back today:
- **New `RiderProfile` (1:1 with `User`) + `RiderEmergencyContact` (many, cascade-deleted with
  the profile)** ? driving licence number/expiry, address (line/area/district/pincode/country),
  and 0-3 emergency contacts. Named distinctly from the existing ride-level
  `Trip.emergencyContacts`/`EmergencyContactDTO` (Ride Room, ADR-011) ? this is a *profile*-level
  concept, a different thing that happens to share a name; kept as separate models rather than
  reusing the Ride Room shape, since a rider's own contacts aren't scoped to any one ride.
- **No Aadhaar/government-ID verification.** UIDAI doesn't allow direct third-party Aadhaar
  integration ? real verification needs a licensed vendor, a cost/compliance decision, not a
  code change. Not built; the form only collects driving-licence-style fields the app already
  has a reason to show back to the user (e.g. on the Settings page).
- **Skippable, not mandatory.** `RiderProfile.onboardingSkipped` (boolean) plus the mere
  existence of a `RiderProfile` row is how `RiderProfileService.needsOnboarding()` decides
  whether to show the gate again ? a user who explicitly skips gets an (mostly empty) row
  written so they aren't re-prompted every login, distinct from a user who was never asked yet
  (no row at all).
- **No mobile+OTP login** in this pass either (a separate, larger ask from the same meeting) ?
  real OTP delivery needs an SMS provider (Twilio/MSG91/etc.), and none is configured
  (`apps/web/.env.local` has no SMS vendor, only email via Resend). Deferred until a provider
  is chosen; email/password (plus the existing bearer-token mobile auth) is unchanged.

## ADR-013: Mobile number + OTP login, for both Rider and Partner ? Better Auth's `phoneNumber` plugin, console-logged OTP until a real SMS vendor is chosen
Follow-up to ADR-012, once the SMS-provider question came back "build it now anyway." Three
decisions:
- **Better Auth's built-in `phoneNumber` plugin** (already present in the installed
  `better-auth` version, no new dependency) rather than hand-rolling OTP storage/expiry/retry
  logic ? it owns OTP generation, expiry (5 min), and attempt-limiting (3 tries), and exposes
  `POST /phone-number/send-otp` / `POST /phone-number/verify`. `signUpOnVerification` auto-
  creates the `User` row on a brand-new phone number's first successful verification (with a
  placeholder email/name ? see `tempEmailForPhone`/`getTempName` in `packages/auth/src/server.ts`),
  auto-logging them in with a session in the same call. New `User.phoneNumber` (unique) /
  `phoneNumberVerified` columns are the plugin's own required schema, added alongside ? not
  merged into ? the pre-existing plain `User.phone` field (used by SOS profile-completeness
  and the mobile app before this ADR), which a `callbackOnVerification` hook keeps in sync so
  none of those existing call sites needed to change.
- **OTP delivery reuses the existing `SMSService`** (`packages/services/src/sms.service.ts`)
  rather than a new one ? it already has the exact dev-safe posture needed: if
  `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`/`TWILIO_FROM_NUMBER` aren't set, it logs
  `[SMS][DEV] To: ... | Message: ...` to the server console instead of failing. Per explicit
  user decision, that's the shipped behavior for now ? real SMS delivery is a one-time env-var
  addition away, no code change, whenever a Twilio (or compatible) account is set up.
  Email/password sign-in is unchanged server-side and still works side by side ? **but the
  first pass of `/login` replaced the UI wholesale with phone/OTP fields and lost the only UI
  path to it**, which would have locked out the seeded admin account (`admin@bikie.app`,
  created via email/password, no `phoneNumber` set ? admins aren't created through the public
  phone-based signup at all). Fixed by adding an "Admin or existing email account? Log in with
  email instead" toggle on `/login` (not `/signup`, which stays phone-only by design ? new
  account creation is the part that moved to OTP, not every login path).
- **Role upgrade (Rider ? Partner) is self-service, not admin-approved**: an existing user can
  sign back in via the same phone number through the Partner path on `/welcome`, then supply
  business details, which calls the new `POST /api/user/become-partner` ? sets `User.role` to
  `PARTNER` and upserts a `Partner` profile in one step (`UserService.becomePartner`, guarded
  to refuse if already `PARTNER`/`ADMIN`). This is a narrower, explicitly-scoped version of the
  "one account, multiple modes" principle from ADR-005 ? a real admin-reviewed partner
  application queue (the existing signup flow's "will be reviewed by our team" copy) is a
  separate, larger feature not built here.

## ADR-014: Onboarding field list from a second reference doc ? fields only, not the doc's parallel schema
A second reference document arrived with its own full technical spec (`Biker`/`Provider`/
`Trip`/`Booking`/`PanicAlert` Prisma models, NextAuth-based auth, a different API surface) ?
a complete, different design for the same product, not a diff against what's actually built.
Per explicit user confirmation ("I just want onboarding from this"), only the onboarding field
*list* was adopted, layered onto the existing models ? the doc's architecture was not adopted:
- **`RiderProfile` gains**: `fatherName`/`motherName`, `dateOfBirth`, `gender`, `bloodGroup`,
  `medicalHistory`, `allergies`, `vehicleType`/`vehicleBrand`/`vehicleModel`, a
  `GovernmentIdType` (`AADHAAR | PASSPORT`) + `governmentIdNumber` (raw text, no verification ?
  same reasoning as ADR-012: real Aadhaar verification needs a licensed vendor, not a code
  change), `RiderFrequency` (`OCCASIONAL | WEEKLY | DAILY`, named to avoid colliding with any
  future "rider type" concept), and `RidingClubType` (`SOLO | CLUB_MEMBER`) + `clubName`. All
  optional, all part of the existing skippable onboarding gate (ADR-012) ? not a new gate.
- **`Partner` gains**: `aadhaarNumber` and two optional contact-person name/mobile pairs. The
  reference doc's `ServiceType` enum (Rental/Mechanic/Fuel/Puncture/Medical/Towing/Multi-service)
  was deliberately **not** adopted in place of the existing `PartnerType` enum (Rental/Mechanic/
  Fuel Delivery/Tour Guide/Hotel/Camping/Accessories/Photography) ? swapping it would silently
  drop categories the current `/partners/services` marketing page already advertises; that's a
  business-scope decision, not something to infer from a reference doc.
- **What was explicitly not built**: a parallel `Biker`/`Provider` model set, a separate
  `PanicAlert` system (the existing `SOSAlert` Red/Amber-equivalent flow already exists),
  `RentalRequest`/`RentalResponse` marketplace matching, or a `Trip`/`TripOption`/`TripMember`
  redesign (the existing `Trip`/`TripParticipant` ? Rides ? already covers this per ADR-010).
  These would replace working systems for no stated gain; revisit only if a real gap in the
  *existing* systems is identified, not because a reference doc modeled the same idea twice.
- **`/welcome` flow**: role selection no longer drops the visitor straight onto the
  homepage/marketing page ? both paths now route to `/login` (which already offers a
  "no account yet? sign up" fallback), so a role is chosen *and then* the visitor authenticates
  before seeing any dashboard content. Anonymous marketing-site browsing without picking a role
  is unaffected (the role cookie is separate from being logged in).
  > **Superseded by ADR-106** (2026-12-22): both `/welcome` role cards now route to `/signup`,
  > not `/login` — see ADR-106 below.

## ADR-015: Name moves from the OTP signup step to the onboarding/partner-onboarding form; Panic UI becomes modal-based and moves above the Hero
Per a third reference doc (a full rider-registration mockup) plus explicit user instructions:
- **Full name is no longer collected on `/signup`'s OTP step.** It previously appeared inline
  in the OTP-entry form for brand-new phone numbers and was sent to
  `PATCH /api/user/complete-phone-signup` alongside the chosen role. That endpoint's `name`
  field is now optional (`completePhoneSignupSchema`, `UserService.completePhoneSignup`) ? the
  call is still made immediately after OTP verify, but now only to apply the Rider/Partner role
  picked on `/welcome`; the account keeps Better Auth's placeholder name (the raw phone number,
  `getTempName`) until the user reaches onboarding. Name is instead collected as a plain field
  in the "Rider profile" section of `/onboarding` (and a new "Your details" section on
  `/partner-onboarding`, since both roles share the same OTP step), saved via
  `authClient.updateUser({ name, image })` directly from the client ? no new backend route,
  reusing the same Better Auth `updateUser` call `ProfileSettings.tsx` already uses for the
  profile picture. Per explicit user decision, the whole onboarding form ? including the name
  field ? stays skippable exactly as it was before (ADR-012); an account can still end up keeping
  its phone-number placeholder name if the user skips.
- **Rider photo upload added to onboarding**, reusing the existing `/api/upload` ? Cloudinary
  pipeline (`UploadService`) and the same `authClient.updateUser({ image })` pattern as
  `ProfileSettings.tsx` ? no new upload route or DB column; the photo is stored on `User.image`,
  the same field the dashboard Settings page already reads/writes.
- **Onboarding form reordered** to match the reference mockup's section order (Vehicle details ?
  Rider profile ? Driving licence ? Address ? Emergency contacts ? Government ID ? Riding
  details). `RiderProfileExtraFields` (`components/shared/RiderProfileExtraFields.tsx`) was
  split into four exported sub-components (`VehicleDetailsFields`, `RiderPersonalFields`,
  `GovernmentIdFields`, `RidingDetailsFields`) so `/onboarding` can interleave them with its own
  Full Name/DL/Address/Emergency-contacts sections in that order; the original combined
  `RiderProfileExtraFields` export is unchanged (same fields, same original order) so the
  Settings "Rider Details" section needed no changes.
- **Panic Button restructured to a modal-based confirm flow**, matching the reference mockup:
  the two cards (`PanicButtonSection.tsx`) are now purely presentational (icon/tagline/category
  badges/channels), and tapping either opens a centered modal overlay instead of expanding an
  inline panel ? Red shows a single "Are you sure?" confirm (category defaults to `ACCIDENT`,
  since the mockup's Red flow is one-tap with no picker); Amber shows the same category buttons
  moved into the modal; both fall through to the existing login-required / membership-required /
  sending / success states, now rendered as modal content instead of inline. GPS location is
  captured silently in the background the moment the modal opens (falls back to a small city
  input only if geolocation fails or is denied) rather than requiring the user to tap "share
  location" ? same `POST /api/sos/alerts` call, membership gate, and rate limit as before.
- **Panic section moved above the Hero** on the homepage (`apps/web/app/(main)/page.tsx`) ?
  per explicit user decision, it's now the first thing a visitor sees, ahead of the marketing
  hero banner.
- **Twilio**: no code change ? `SMSService` (ADR-013) already sends real SMS through Twilio's
  REST API whenever `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`/`TWILIO_FROM_NUMBER` are set, for
  both OTP delivery and SOS alerts. The only actual gap found was that `.env.example` never
  documented those three variables even though the code already reads them ? added under the
  "ACTIVE" section. Real delivery still requires a real Twilio account's credentials in
  `apps/web/.env.local`, which is out of scope for a code change.

## ADR-016: Nearby Riders (PostGIS), Google Places "Nearby Help", Firebase push notifications

Per explicit user decision, three previously future-roadmapped features were pulled into scope
on top of the existing Next.js/Vercel/Prisma/Neon stack (no ASP.NET Core/VPS split ? ADR-001's
reasoning still holds and was re-confirmed against a competing stack proposal):

- **"Nearby riders within Xkm" un-defers ADR-011's Live Location extension point** (which was
  explicitly descoped ? see `.docs/TASKS.md`). New `RiderLocation` model: one row per user,
  `location Unsupported("geography(Point, 4326)")?` (nullable ? Prisma has no native geometry
  type, so this column is only ever read/written via `$queryRaw`/`$executeRaw` in
  `rider-location.repository.ts`, never the normal Client API) plus an explicit
  `sharingEnabled` opt-in boolean, default off. The `postgis` extension and this table's GiST
  index (required for `ST_DWithin` to be fast) are **both hand-written into this migration's
  SQL and are permanently invisible to `schema.prisma`/`prisma migrate dev`'s diff engine** ?
  do not "clean up" `packages/database/prisma/migrations/20260717094251_add_missing_columns_rider_location_push/migration.sql`
  expecting Prisma to regenerate it correctly; it can't. Consent design: the "nearby riders"
  query (`GET /api/riders/nearby`) self-joins on the *caller's own* location row as the search
  center rather than accepting an external lat/lng ? this makes "you must have your own
  location on file (i.e. sharing must be on) to search" a natural side effect of the query
  (`ST_DWithin`/`ST_Distance` against a null geography evaluate to null, filtering out every
  row) rather than a bolted-on rule, and gives reciprocity for free. A `staleMinutes` filter (15
  min) hides abandoned-but-still-"on" rows from query results, and a new cron
  (`GET /api/cron/rider-location-cleanup`, same `Bearer CRON_SECRET` pattern as
  `cron/sos-resolve`) flips `sharingEnabled` off after 30 minutes of no fix, so opting in doesn't
  silently assert consent at the DB level forever after the client stops reporting. Gated behind
  `requireMembership()`, matching the existing SOS "membership perk" precedent.
  > **Superseded by ADR-107** (2026-12-22): the membership gate on findability/location-sharing
  > (`PUT /api/rider-location`, `/consent`, `/sos-opt-out`) was removed — see ADR-107 below.
  > Reporting/responding to an SOS alert itself remains membership-gated, unaffected.
- **Google Places "Nearby Help"** (petrol pump/mechanic/hospital), a new tab on the existing SOS
  dashboard page (`/dashboard/sos`) rather than a new page ? reuses the same
  `navigator.geolocation` capture pattern already in `PanicAlertCards.tsx`. Calls the newer
  Places API (New) v1 `searchNearby` (not the legacy `nearbysearch/json`), server-side only via
  a new `PlacesService` (`GOOGLE_PLACES_API_KEY` never reaches the browser ? it's a billable
  key). Cached in the existing Upstash Redis instance on a ~1.1km grid cell (10 min TTL) and
  rate-limited (`enforceRateLimit`), both specifically to bound billing risk from an
  unauthenticated-cost-abuse angle even though the route also sits behind `requireMembership()`.
  No visual map/Maps JS SDK ? results are a list with a `google.com/maps/dir` deep link (needs
  no API key), a deliberately smaller scope than a rendered map widget.
- **Firebase Cloud Messaging**, wired into every existing notification type at once by hooking
  the one existing choke point every notification already passes through ?
  `NotificationService.notify()` (`packages/services/src/notification.service.ts`) ? with a
  fire-and-forget `PushService.sendToUser(...).catch(console.error)` call, rather than adding
  push calls at each of the many call sites (bookings, trip requests, chat, moderation, SOS).
  New `PushSubscription` model (plain, ordinary migration ? a user can have multiple
  tokens/devices). Dead tokens (FCM's `messaging/registration-token-not-registered` error code)
  are deleted automatically after a failed send. **Web only for now** ? a native Flutter app
  would need `firebase_messaging` and native FCM tokens, a different mechanism than the Web
  SDK/VAPID/service-worker path built here; scoped out as a separate later effort. The static
  `public/firebase-messaging-sw.js` service worker can't read `NEXT_PUBLIC_*` env vars at all
  (only code Next actually builds gets them inlined), so it fetches its config from a new
  `GET /api/firebase-config` route at load time instead of hardcoding values.
- **Not built**: a rendered Google Map anywhere in the app (the `NEXT_PUBLIC_MAPBOX_TOKEN`
  placeholder remains unwired ? a visual map, e.g. for the existing unused
  `Trip.meetingLat`/`meetingLng` fields, is a separate future feature), and any push notification
  path for the mobile app.

**2026-10-21 ? Firebase project migrated to `bikie-3baba`.** Per explicit user decision, the
Firebase project backing this ADR changed from `bikie-b9459` to a brand-new project,
`bikie-3baba`, on all three platforms at once: backend Admin SDK (`FIREBASE_PROJECT_ID` /
`FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` in `apps/web/.env`), web client config
(`NEXT_PUBLIC_FIREBASE_*` in the same file), and `apps/mobile/android/app/google-services.json`
(gitignored, package `com.bikie.mobile`) ? all three must always name the same project, since FCM
rejects a token issued by one project when sent from another. `NEXT_PUBLIC_FIREBASE_VAPID_KEY`
is project-scoped (tied to the Web Push certificate under that project's Cloud Messaging
settings) ? it was regenerated under `bikie-3baba` on 2026-10-22, so all Firebase config is now
consistently on `bikie-3baba` locally. The same env vars were applied to the production VPS and
the `web` container force-recreated on 2026-10-22 ? confirmed live (`FIREBASE_PROJECT_ID=bikie-3baba`
set in the running container).

**Operational note**: applying this migration required resolving pre-existing, unrelated schema
drift on the dev database (a `message_reaction` table, extra `TripStatus` enum values, `message
.metadata`, and `user.lastActiveAt` existed in the live Neon database with no corresponding
migration file ? likely from an earlier `prisma db push`). Per explicit user consent (dev-phase,
no real users yet), this was resolved via `prisma migrate reset`, which reseeded the three
standard test accounts but **did not** restore any ad hoc account created outside the seed
script (e.g. a real phone-OTP signup) ? those are gone and would need to be recreated.

**2026-10-23 ? "Be findable in an emergency" didn't survive app restart; fixed client-side, cron
untouched.** Reported as a persistence bug ("I have to turn it on again every time"), but the real
cause was upstream of persistence: `rider_location.sharingEnabled` was always correctly saved
server-side (`PUT /api/rider-location/consent`), and the existing `rider-location-cleanup` cron
(`autoDisableStaleSharing`, every 15min, 30min staleness ? by design, so opt-in consent doesn't
silently persist forever once the client stops reporting) was working exactly as built. The gap:
the Flutter client only ever pushed one location fix at toggle-on time and genuinely "never tracked
in the background" (the old code comment said so outright) ? so the cron auto-disabled sharing
within ~30 minutes of every single toggle-on, independent of whether the app was ever restarted.
New `apps/mobile/lib/features/nearby_riders/domain/rider_findability_service.dart` restores the
persisted preference (re-read fresh from the backend on every call, never cached locally) on
login/signup/OTP-verify/bootstrap (`AuthController`) and on every app resume
(`RiderFindabilityGate`, mirroring `NotificationPermissionGate`'s `WidgetsBindingObserver`
pattern), and runs a 10-minute periodic refresh while the app process is alive ? comfortably under
the cron's 30-minute window, with no change to the cron, `staleMinutes`, SOS eligibility, radius,
or escalation. Android permission is only ever *requested* on an explicit toggle tap
(`enable()`); `restore()` only *checks* it, so reopening the app never re-prompts for a permission
that's already granted ? if it's been revoked since, the Home row shows a distinct "permission
needed" state instead of silently reading as off. `rider_location_permission.dart` mirrors
`notification_permission.dart`'s `NotificationPermissionService` interface shape for the same
reason that one exists: a fake in tests, not `Geolocator`'s static calls. The one-shot GPS capture
itself reuses the existing `oneShotLocationProvider`/`captureOneShotLocation`
(`sos_providers.dart`) rather than calling `Geolocator.getCurrentPosition()` a third way.

## ADR-017: "Continue with Google" via Better Auth's `socialProviders`, not Firebase Authentication

The user asked for Google login and initially pasted a Firebase Web SDK config snippet
(`apiKey`/`authDomain`/`projectId`/etc.), believing it was the credential needed. It isn't ?
that snippet is Firebase's general app config (used for Cloud Messaging push per ADR-016, and
optionally Analytics), not an OAuth credential. It was used to fill in the previously-blank
`NEXT_PUBLIC_FIREBASE_*` client vars in `apps/web/.env.local` (`apiKey` ? `NEXT_PUBLIC_FIREBASE_API_KEY`,
`projectId` ? both `FIREBASE_PROJECT_ID` and `NEXT_PUBLIC_FIREBASE_PROJECT_ID`,
`messagingSenderId` ? `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `appId` ?
`NEXT_PUBLIC_FIREBASE_APP_ID`) ? push *sending* still needs a separate service account key
(`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY`) the user hasn't generated yet, so it still uses
the `[Push][DEV]` console fallback until that's added.

Actual Google login is a standard OAuth2 **Better Auth social provider** ? added as a
`socialProviders.google` block in `packages/auth/src/server.ts`, using a Google OAuth **Client
ID + Client Secret** from Google Cloud Console (a different credential than the Firebase config
above, obtained from APIs & Services ? Credentials ? OAuth client ID, redirect URI
`/api/auth/callback/google`). This does **not** involve Firebase Authentication at all ? the
existing constraint against using Firebase for auth (Firebase is FCM/Analytics-only, per
ADR-016) is unaffected. No schema migration was needed: `Account` (`schema.prisma:330-348`)
already has `providerId`/`accountId`/`accessToken`/`refreshToken`/`idToken`/`scope` ? the
standard Better Auth Prisma-adapter shape for any OAuth provider ? and `User.email`/`image`/
`emailVerified` already cover the profile fields Google returns.

Per explicit user decisions:
- **Account linking**: Better Auth's default behavior is used as-is (no `accountLinking`
  override) ? a Google sign-in whose email matches an existing account's **verified** email
  signs into that same account rather than creating a duplicate.
- **Placement**: "Continue with Google" appears on both `/login` and `/signup`, above the
  existing phone/OTP and admin-email flows, hidden only during the OTP-entry/partner-upgrade
  sub-steps.
- **Role**: a brand-new Google sign-up always lands as `RENTER` (`user.additionalFields.role`'s
  existing default, `server.ts:75-79`) ? the Rider/Partner choice from `/welcome` isn't threaded
  through the OAuth redirect; anyone who wants Partner uses the existing self-service
  `POST /api/user/become-partner` upgrade afterward, same as any phone-signup Rider today.
- **No dev-safe fallback**: unlike SMS/Places/Push, there's no graceful no-op mode for Google
  sign-in ? if `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are unset, Better Auth logs a warning
  and simply never registers the `google` provider/callback route; the login/signup UI shows a
  normal error message if the button is clicked in that state rather than assuming a stub exists.

<!-- Identifier correction (documentation consolidation pass, 2026-12-13): this entry was
     originally written as ADR-018, colliding with the pre-existing ADR-018 ("SOS multi-channel
     fan-out") below, which is the original holder of that number — ADR-020's own text explicitly
     cross-references "ADR-018 shipped the fan-out...", confirming that number was already in use
     when this mobile-color-tokens entry was added later (during the Milestone 8.8 mobile-parity
     work). Renumbered to ADR-100 to resolve the collision — content, original context, and
     historical narrative below are otherwise unchanged. -->

## ADR-100: Mobile color tokens corrected to the live `globals.css`, not `.docs/UI_GUIDELINES.md`

A Phase 1 audit (ahead of bringing `apps/mobile` to feature parity with the current site,
Milestone 8.8) found `apps/mobile/lib/core/theme/app_colors.dart` and
`.docs/UI_GUIDELINES.md` both describe a near-black dark theme (`#0A0E1A` background,
`#111827` card) that predates ADR-009's indigo rebrand ? the site itself has moved on and
`apps/web/app/globals.css`'s `.dark` block is the actual shipped palette: background/card/
surface `#26258F`/`#1E1D72`/`#1E1D72`, foreground `#EDF0F7`, accent `#3B3A91` (`--color-accent`,
distinct from `:root`'s light-mode `#26258F`), accent-hover `#2E2D74`. Corrected
`AppColors` to these live values (light-mode tokens also corrected: background `#F0F2F5`,
surface `#E2E6ED`, foreground `#0A1628`, secondary `#182244` ? previously generic
slate placeholders, not the site's actual light palette) and added the previously-missing
`darkAccentHover`/`lightAccentHover` pair, wired into `ElevatedButtonThemeData`'s pressed
state. `.docs/UI_GUIDELINES.md` is left as a known-stale doc to be reconciled in a
follow-up docs pass (Milestone 8.9) rather than rewritten mid-mobile-milestone ? the runtime
CSS is the source of truth in the meantime, not the doc describing it.

## ADR-019: Mobile auth rebuilt as a mandatory Splash ? Intro ? Welcome ? Phone-OTP-Login gate; default API target moved to the live `https://bikie.app`

Per explicit user direction, treated as the most urgent outstanding mobile gap. Three
changes:

- **Full pre-auth gate, not free browsing.** `apps/mobile` previously let an unauthenticated
  visitor land straight on Home/Bikes with no onboarding at all, and its `/login`/`/signup`
  were still email/password-only ? never updated after the web moved to phone+OTP as the
  primary flow (ADR-013). The web itself still allows anonymous marketing browsing (ADR-014);
  mobile now deliberately does **not** ? every route except `/intro`, `/welcome`, `/login`,
  `/signup` requires a session (`app_router.dart`'s `redirect`), by explicit product decision
  for this platform, not an oversight or a divergence to be reconciled later. New
  `apps/mobile/lib/features/onboarding/` (mobile-only, no web equivalent): `SplashScreen`
  (shown in `main.dart` while `AuthController.bootstrap()` resolves, replacing a bare spinner),
  `IntroScreen` (first-launch-only 3-slide carousel, gated on a new `AppPreferences`
  (`SharedPreferences`) flag distinct from `SecureStorage`, which stays reserved for the
  bearer token), `WelcomeScreen` (ports the web's `/welcome` role cards ? "I'm a Biker" /
  "Service Provider" ? both leading to `/login`, matching ADR-014's redirect-to-login-not-signup
  behavior exactly, via a new `selectedRoleProvider`).
- **Phone + OTP via Better Auth's `phoneNumber` plugin, called directly** ? no Dart client
  exists for this plugin, so `AuthRepository` calls the raw REST endpoints found in
  `node_modules/better-auth`'s `plugins/phone-number/routes.mjs`: `POST
  /api/auth/phone-number/send-otp` `{phoneNumber}` and `POST /api/auth/phone-number/verify`
  `{phoneNumber, code}`. The verify response carries the session token in its **JSON body's
  `token` field** (Better Auth's own documented shape for this endpoint) rather than the
  `set-auth-token` header the email routes use ? `AuthRepository.verifyOtp` reads it from
  there instead. `GET /api/auth-helpers/phone-exists` (pre-OTP existence check, login flow
  only) and `PATCH /api/user/complete-phone-signup` (role application, brand-new numbers only)
  are wired the same as web. Email/password sign-in is kept as a same-screen fallback toggle
  ("Admin or existing email account? Log in with email instead") for the identical reason web
  keeps it ? the seeded `admin@bikie.app` account has no `phoneNumber` at all.
  **Deliberately not ported**: the mid-login "existing Rider signs in via the Partner path
  ? show a Become-a-Partner mini-form" upgrade step (ADR-013's self-service upgrade edge
  case), and the post-signup rider-profile `/onboarding` form (ADR-012/014/015's large field
  set) ? a brand-new mobile signup goes straight to Home with just the chosen role applied,
  keeping Better Auth's phone-number placeholder name until a future Settings/onboarding
  milestone. Both are separate, larger features, not silently dropped scope.
- **Default API target changed to the live production site.** `app_config.dart` previously
  had no production fallback at all ? release builds threw unless `--dart-define=API_BASE_URL`
  was passed, because the production Vercel deploy genuinely lagged `origin/master` on several
  routes at the time (Milestone 6). Per explicit user confirmation that `https://bikie.app` is
  now live, and independent verification in this pass (`GET /api/bikes/featured` ? 200 with
  real bike data), both debug and release builds now default to `https://bikie.app` with no
  `--dart-define` needed. `--dart-define=API_BASE_URL=http://10.0.2.2:4000` (or the LAN-IP/
  localhost equivalents) still overrides it for local `pnpm dev` iteration.

## ADR-018: SOS multi-channel fan-out (SMS / WhatsApp / Email)

- **Context.** The Panic Button UI already promised SMS, WhatsApp, fellow riders, and service
  providers, but `POST /api/sos/alerts` only persisted the alert, published an SSE event, and
  emailed the *reporter*. Emergency contacts and Twilio `sendSOSAlert` existed but were never
  called from the create path.
- **Decision.** Introduce `SOSDispatchService.fanOut` as the single post-create side-effect
  owner. Recipients: nearby riders (new PostGIS `findNearbyAroundPoint` around the alert's
  own lat/lng ? not the reporter's sharing consent), same-city `Partner` rows (+ contact
  person mobiles), `RiderEmergencyContact` rows, and optional `SOS_EMERGENCY_SERVICES_*`
  env targets. Channels: `SMSService`, new `WhatsAppService` (Twilio WhatsApp),
  `EmailService`, plus `NotificationService.notify(..., "SOS_ALERT")` for platform users.
  Unset credentials keep the existing `[DEV]` console fallback so E2E works before go-live.
- **Consequences.** Going live is an env swap only (superseded in part by ADR-020). Seed fixtures cover membership, Bangalore
  partner phones, two nearby riders with GPS, and emergency contacts ? see
  `project doc/SOS_E2E_TESTING.md`.

## ADR-020: SOS email/WhatsApp send directly (SMTP + Meta Cloud API), with per-recipient delivery results

- **Context.** ADR-018 shipped the fan-out behind Resend (email) and Twilio (WhatsApp). Neither
  could be exercised locally without signing up for a reseller, so local tests only ever
  produced `[DEV]` logs, and the API's `dispatch` summary counted *attempts* ? it could not
  distinguish "provider accepted it" from "no credentials, nothing happened".
- **Decision.** Send over the lowest-level transport each channel offers.
  - Email: plain SMTP via `nodemailer` (`SMTP_HOST`/`SMTP_USER`/`SMTP_PASS`), so a personal
    Gmail App Password is enough to deliver for real. Resend stays as a fallback for hosted
    environments and is only consulted when SMTP is unconfigured.
  - WhatsApp: Meta's own WhatsApp Cloud API (`WHATSAPP_ACCESS_TOKEN` +
    `WHATSAPP_PHONE_NUMBER_ID`), which also unlocks the native **location message** ? the same
    card a person sends via Attach ? Location ? alongside the text. Twilio's WhatsApp channel
    drops to a fallback. Outside the 24h customer-service window the send is retried as an
    approved template when `WHATSAPP_TEMPLATE_NAME` is set.
  - With no credentials at all, WhatsApp emits a `wa.me` click-to-send deep link (logged and
    returned as `whatsappClickToSend`) so an alert can still be delivered by hand in testing.
- **Consequences.** `SMSService`/`EmailService`/`WhatsAppService` now return
  `{ ok, provider, error }` instead of `void`, and `SOSDispatchSummary` gained `smsSent`,
  `whatsappSent`, `emailSent`, `whatsappClickToSend`, and `errors` carrying the provider's own
  rejection text. `nodemailer` is listed in `serverExternalPackages` because it opens raw TCP
  sockets and must not be bundled.

## ADR-021: Communications ports/adapters + Vitest foundation (modular monolith Phase 1–2)

- **Context.** The modular-monolith prompt requires hexagonal boundaries and tests before
  broad refactors. SMS/email/WhatsApp/push logic lived as concrete singletons with vendor
  HTTP and env selection inside `@bikie/services`, and SOS dispatch queried `prisma.partner`
  directly.
- **Decision.** Introduce `packages/services/src/modules/communications` with
  `EmailPort`/`SmsPort`/`WhatsAppPort`/`PushPort`, SMTP/Resend/Twilio/Meta/FCM adapters, and
  `createCommunicationsPorts()` composition. Keep `EmailService`/`SMSService`/
  `WhatsAppService`/`PushService` as compatibility facades. SOS fan-out injects the ports and
  uses `partnerRepository.findPartnersByCityForDispatch` instead of Prisma in the service.
  Add Vitest (`pnpm test`) with characterization tests for phone/map helpers and DEV
  adapter fallbacks. Provider HTTP calls use a shared timeout (`PROVIDER_HTTP_TIMEOUT_MS`,
  default 10s).
- **Consequences.** Existing import paths and API contracts are unchanged. Later modules
  (safety-location, identity, bookings) follow the same Strangler pattern. Do not add
  Kafka/JWT/CQRS in this pass.

## ADR-022: Safety-location module extraction (modular monolith Phase 3)

- **Context.** SOS CRUD, dispatch fan-out, rider location, and Places lived as flat services
  importing `@bikie/database` repositories and (for Places) Google/Redis vendors directly.
  Phase 3 of the Strangler plan migrates this bounded context without changing business
  rules or `/api/*` contracts.
- **Decision.** Introduce `packages/services/src/modules/safety-location` with:
  - domain: map URL helpers, `alertKind`, dispatch text/HTML builders;
  - ports: SOS alert / rider-location repositories, partner-dispatch DTOs, emergency
    contacts, user contact fields, Places, in-app notification;
  - application: SOS, rider-location, Places, and fan-out use cases;
  - infrastructure adapters wrapping existing repositories + Google Places (timeout-aware)
    + Upstash cache + `NotificationService`;
  - `createSafetyLocationModule()` / `getSafetyLocationModule()` composition root.
  Keep `SOSService` / `SOSDispatchService` / `RiderLocationService` / `PlacesService` /
  `sos-maps` as compatibility facades at existing import paths.
- **Consequences.** Business behavior (recipient resolution, channel accounting, RED/AMBER
  prefixes, Places DEV empty array, PostGIS stale windows) is unchanged. Application code
  no longer imports Prisma or Google Places SDK details. Next slices: identity-access,
  then catalog/bookings. Async dispatch/outbox remains deferred to Phase 8.

## ADR-023: Identity-access policy centralization (modular monolith Phase 4)

- **Context.** Authorization logic lived entirely in `apps/web/lib/require-role.ts`: the
  banned/suspended window, the ADMIN membership bypass, and the role-list comparison were
  inline alongside `NextResponse` construction, so the policy could not be unit-tested
  without Next.js and could not be reused by any non-HTTP caller. Better Auth's OTP hook
  also called `SMSService` and `DevOtpStore` directly and wrote `prisma.user.update` inside
  `callbackOnVerification`. The generic prompt asks for JWT/refresh-token/session
  management, most of which Better Auth already owns.
- **Decision.** Add `packages/services/src/modules/identity-access`:
  - domain: `isAccountRestricted`, `hasRole`/`isAdmin`, a **derived** permission catalog
    (`permissionsForRole`), `buildOtpMessage`, and a transport-neutral `AccessDecision`
    with reasons `UNAUTHENTICATED | ACCOUNT_RESTRICTED | FORBIDDEN | MEMBERSHIP_REQUIRED`;
  - ports: `MembershipPort`, `OtpEchoStorePort`, plus the communications `SmsPort`;
  - application: `access.evaluateSession/evaluateRole/evaluatePermission/evaluateMembership`
    and `otp.sendLoginOtp`;
  - `createIdentityAccessModule()` / `getIdentityAccessModule()` composition.

  `require-role.ts` keeps its exported signatures and becomes pure HTTP mapping. Permissions
  are derived from `User.role` rather than stored, so there is no schema, session, or token
  change and a permission check can never grant more than the equivalent role check.
  Better Auth stays the session authority — **no** parallel JWT/refresh implementation.
- **Consequences.** Every 401/403 status and body is unchanged (`{ error: "Unauthorized" }`,
  `{ error: "ACCOUNT_RESTRICTED" }`, `{ error: "Forbidden" }`, `MEMBERSHIP_REQUIRED` with its
  upsell message), including `requireMembership` still returning the session alongside a
  `MEMBERSHIP_REQUIRED` error. `requirePermission()` is available but not yet wired into
  routes; rewiring is a separate reviewable change per route. Resource-ownership policies
  remain with their owning modules until Phases 5–7.

## ADR-024: Catalog, rentals-bookings, and partners modules (modular monolith Phase 5)

- **Context.** Bike search, booking creation, review eligibility, wishlist, and partner
  profile lived as flat services importing `@bikie/database` repositories directly. Booking
  pricing/date/status rules and review eligibility were embedded in service methods with no
  unit tests. Audit P1 called out missing indexes for booking overlap, `Partner.city`, and
  `TripParticipant.userId`.
- **Decision.** Extract three modules under `packages/services/src/modules/`:
  - `catalog` — bikes / destinations / categories / testimonials; search defaults
    (`page=1`, `pageSize=12`) in domain;
  - `rentals-bookings` — booking pricing (`rentalDaysBetween`, `computeBookingTotal`,
    `initialBookingStatus`), review eligibility policy, wishlist; overlap locking stays in
    `createBookingIfAvailable` (row lock + transaction unchanged);
  - `partners` — profile upsert and dashboard stats.
  Keep existing `*Service` exports as compatibility facades. Add additive btree indexes via
  migration `20260802000000_phase5_query_indexes` (Booking composite date range, Partner.city,
  Bike.city/ownerId, TripParticipant.userId).
- **Consequences.** API envelopes and error reasons (`BIKE_NOT_FOUND` → 404,
  `BIKE_UNAVAILABLE` → 409, `INVALID_DATES` → 400, review eligibility → 403/400/404) are
  unchanged. Route `revalidate` / Next.js caching stays at the edge. Search Redis caching and
  Razorpay payment ports remain deferred until measured need / Milestone 4. Next: rides /
  messaging (Phase 6) and the P0 ride-approval atomic transaction.

## ADR-025: Rides-community + messaging modules; atomic ride approval (Phase 6)

- **Context.** Ride join approval ran as three separate writes (`decrementSeatsLeft` →
  `decideParticipant` → `getOrCreateRideConversation`). A failure after the seat decrement
  could leave capacity permanently reduced without an approved rider (audit P0). Trip,
  Ride Room, and Message services were flat and cross-imported each other.
- **Decision.**
  1. Add `tripRepository.approveParticipantAtomically` — one Postgres transaction:
     `FOR UPDATE` on Trip → re-check PENDING → conditional seat decrement → APPROVED →
     get-or-create conversation. Side effects (system message, notification) stay outside.
  2. Extract `modules/rides-community` (participation + room-access domain; trip & ride-room
     applications) and `modules/messaging` (mute policy; crypto/realtime/account-status ports).
  3. Keep `TripService` / `RideRoomService` / `MessageService` as facades.
- **Consequences.** Approve/reject HTTP contracts unchanged. Concurrent double-approves cannot
  oversell seats or leave orphan conversations. Messaging encryption and SSE/polling paths
  unchanged. Next: administration / trust-safety (Phase 7).

## ADR-026: Administration + trust-safety modules; bounded CSV export (Phase 7)

- **Context.** Admin CRUD, CSV export, reports/moderation, and audit logging lived as flat
  services. CSV formula injection was already sanitized, but exports were unbounded
  (`findMany()` with no `take`). Moderation expiry math and action ledger writes were
  embedded in `ModerationService` without unit tests.
- **Decision.**
  1. Extract `modules/administration` with CSV domain (`sanitizeCsvCell`, `buildCsv`,
     `MAX_ADMIN_CSV_ROWS = 10_000`) and an Admin application facade for `AdminService`.
  2. Extract `modules/trust-safety` for reports, moderation (WARN/MUTE/SUSPEND/BAN/UNBAN +
     message/room actions), and audit; facades for `ReportService` / `ModerationService` /
     `AuditService`.
  3. Cap export queries at 10k rows (`orderBy createdAt desc`) in `admin.repository`.
- **Consequences.** Admin/moderation API contracts unchanged. Large exports are truncated at
  10k rather than OOM. Next measured work is Phase 8 (async/outbox) only after NFR baselines.

## ADR-027: Platform foundation — retry, idempotency, sync job queue (Phase 8)

- **Context.** Phase 8 in the modular-monolith plan calls for outbox/queues/workers only after
  measured NFR baselines. SOS fan-out could still double-send on retries; message history was
  unbounded; production rate limiting could silently no-op without Upstash.
- **Decision.**
  1. Add `modules/platform` with `JobQueuePort` (default: in-process sync), `IdempotencyPort`
     (Upstash SET NX when configured, else process memory), and `withRetry` (exponential + jitter).
  2. Gate SOS fan-out with idempotency key `sos-dispatch:{alertId}` (claim → work → remember);
     duplicate calls replay the remembered summary or skip side effects.
  3. Bound conversation history to the newest 200 messages (hard max 500), still returned
     oldest→newest.
  4. Mandate Upstash for `RateLimitService` in production (fail closed); keep no-op in non-prod.
  5. Ship an NFR baseline scaffold (domain hot-path timings); defer Kafka/Bull/outbox workers
     until load evidence warrants them. `SOS_ASYNC_DISPATCH=true` reserves a future enqueue path
     without changing the current sync HTTP contract.
- **Consequences.** No `/api/*` contract break. Side-effect fan-out is safer under retries.
  Full async outbox remains backlog pending staging baselines.

## ADR-028: OpenAPI v1 contract snapshot; no premature `/api/v2` or facade deletion (Phase 9)

- **Context.** Phase 9 calls for publishing OpenAPI, optional `/api/v2`, deprecation windows,
  and removing compatibility facades after zero-use proof. Flutter and web still depend on
  the unversioned `/api/*` surface and on `*.service.ts` facades.
- **Decision.**
  1. Treat current `/api/*` as **stable v1**. Do not create `/api/v2` until an ADR approves a
     specific breaking change with a consumer migration window.
  2. Publish OpenAPI 3.1 via `pnpm openapi:generate` → `.docs/openapi/openapi-v1.json`,
     mirrored to `apps/web/public/openapi-v1.json`, served at `GET /api/openapi`.
  3. Keep a filesystem-derived `route-inventory.json` and a Vitest contract check so new
     routes cannot silently drift from the snapshot.
  4. Add `apps/web/lib/api-contract.ts` helpers (`x-request-id`, `x-api-version`, Deprecation /
     Sunset / successor `Link`) for gradual adoption — no mass route rewrite.
  5. Document auth classes (`.docs/openapi/auth-matrix.md`) and facade removal gates
     (`.docs/openapi/facade-registry.md`). **Do not delete facades** until zero-use proof.
- **Consequences.** Contract discovery is machine-readable without breaking clients.
  Schema detail remains incremental (narratives in `.docs/API.md`). Legacy facade cleanup
  stays gated.

## ADR-029: Rate limits degrade instead of failing closed; channels chosen by configuration

- **Context.** ADR-027 made `RateLimitService` fail closed in production when Upstash was
  unset. In the Docker deployment that turned into a hard block on `POST /api/sos/alerts`
  ("Rate limiting is unavailable"), i.e. a rate limiter outage could stop an emergency alert.
  Separately, SOS fan-out fired SMS/WhatsApp/email at every recipient regardless of which
  providers were actually configured, so DEV-only fallbacks were counted as delivery attempts.
- **Decision.**
  1. Replace fail-closed with a per-instance in-memory fixed-window fallback, used both when
     Upstash is unconfigured and when a Redis check throws mid-request. Results carry
     `degraded: true`. Availability wins over perfect accounting on safety-critical paths.
  2. Add optional `isConfigured()` to `EmailPort` / `SmsPort` / `WhatsAppPort`. A port without
     it counts as configured, so existing adapters and test fakes are unaffected.
  3. SOS fan-out resolves channel availability once per dispatch and, per recipient, requires
     both a configured provider and the matching contact detail (phone → SMS/WhatsApp,
     email → email). Unconfigured channels are skipped rather than attempted; an unconfigured
     WhatsApp still returns a `wa.me` click-to-send link for manual escalation.
  4. `SOSDispatchSummary.channels` reports which channels were live, and the dispatch log line
     ends with `channels=sms:…,wa:…,email:…`.
  5. Twilio SMS accepts `TWILIO_PHONE_NUMBER` as an alias for `TWILIO_FROM_NUMBER`, matching
     the variable name already used by existing deployment env files.
- **Consequences.** Emergency alerts are never blocked by limiter infrastructure; abuse limits
  still apply per instance while degraded (under-counting across replicas is accepted). Channel
  counters now reflect real delivery attempts. Supersedes the fail-closed rule in ADR-027.

## ADR-030: An SOS must never silently reach nobody

- **Context.** Field testing produced three consecutive alerts logging
  `nearby=0 providers=0 contacts=0 sms=0/0 wa=0/0 email=0/0 inApp=0 channels=sms:on,wa:off,email:off`
  while the UI showed "Alert Sent! GPS shared via SMS, WhatsApp, and email to nearby riders,
  service providers, and your emergency contacts." Nothing was misfiring in the dispatch code —
  the recipient set was genuinely empty (no saved emergency contacts, nobody sharing location
  in range, no same-city partner, `SOS_EMERGENCY_SERVICES_*` unset) and the email/WhatsApp
  providers had no credentials. `RiderEmergencyContact` also stored only `name`/`phone`, so
  contacts were structurally unreachable by email even once SMTP was configured.
- **Decision.**
  1. The success screen reports the actual `SOSDispatchSummary` instead of a fixed sentence:
     recipient counts, per-channel `sent/attempted`, which channels are unconfigured, and a
     distinct "nobody reached" state that tells the rider to call emergency services and links
     to the emergency-contacts form. A null summary (fan-out threw) is its own error state.
  2. `RiderEmergencyContact.email` — nullable, additive. SOS fan-out emails contacts who have
     one; phone-only contacts behave exactly as before.
  3. A dispatch that resolves to zero recipients escalates to up to five `ADMIN` users through
     a new `EscalationPort`, logs `[SOS][DISPATCH][NO-RECIPIENTS]`, and reports
     `escalatedToAdmins` in the summary. Admins are an escalation path only — they are never
     added to a dispatch that already found responders.
  4. The reporter always receives an in-app notification confirming the alert is live (with the
     responder count, or an explicit "no responders could be reached" instruction), independent
     of whether any provider is configured.
  5. `getProfileWarning` also flags missing emergency contacts, not just a missing phone number,
     so the gap is visible before an emergency rather than during one.
- **Consequences.** A misconfigured or thinly-populated deployment now fails loudly and
  actionably instead of showing a false success. `escalatedToAdmins > 0` in logs is the signal
  that recipient coverage — not the delivery code — is what needs attention.

## ADR-031: SMS provider switched from Twilio to MSG91

- **Context.** Per explicit product decision, Twilio is replaced as the SMS provider. ADR-018's
  ports/adapters design (`SmsPort`) meant the swap is contained entirely to
  `packages/services/src/modules/communications/infrastructure/sms.adapter.ts` — every caller
  (`SMSService`, the identity-access OTP flow, SOS fan-out) goes through `SmsPort.send(to, message)`
  and is provider-agnostic already.
- **Decision.** `createSmsAdapter()` now calls MSG91's v2 `sendsms` API
  (`POST https://api.msg91.com/api/v2/sendsms`, `authkey` header) instead of Twilio's REST API.
  New env vars: `MSG91_AUTH_KEY`, `MSG91_SENDER_ID`, `MSG91_ROUTE` (default `4`, transactional),
  `MSG91_TEMPLATE_ID`. `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`/`TWILIO_MESSAGING_SERVICE_SID`/
  `TWILIO_FROM_NUMBER`/`TWILIO_PHONE_NUMBER` are no longer read for SMS. `isConfigured()` still
  gates SOS channel selection (ADR-029) the same way, just against MSG91 credentials.
- **Known gap.** OTP and SOS-alert bodies are built as free text in TypeScript
  (`buildOtpMessage`, `SMSService.sendSOSAlert`), but India's TRAI DLT rules require the SMS body
  sent through MSG91 to match a pre-registered template per sender ID. `MSG91_TEMPLATE_ID` is a
  single env var today; if OTP and SOS need different registered templates, this will need to
  become per-message-type config, not a single shared ID. Not yet load-bearing until real DLT
  templates are registered and delivery is tested end-to-end.
- **Consequences.** `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN` are still read by
  `whatsapp.adapter.ts`'s Twilio-WhatsApp fallback (separate from this change, ADR-018) — if that
  fallback is ever activated, its credentials need to be reintroduced independently of the SMS vars
  removed here.

## ADR-032: Phone-OTP hardening stays on Better Auth, not MSG91's OTP API

- **Context.** A request came in to "integrate MSG91's OTP API" with production-grade OTP
  security (rate limits, resend cooldown, attempt caps, logging). Before building anything, the
  existing `phoneNumber()` plugin (`better-auth/plugins/phone-number`) was checked directly against
  its shipped source: it already does race-safe OTP generation, storage, and wrong-attempt
  counting (`verifyPhoneNumberOTP` in `routes.mjs` — an atomic consume-then-recreate pattern), and
  its default 5-minute expiry already matched the requested spec exactly. There was no dummy/mock
  OTP logic anywhere in `identity-access` to replace.
- **Decision.** Better Auth remains the OTP system of record (generation, expiry, wrong-attempt
  counting via its built-in `allowedAttempts`, bumped 3→5). MSG91 stays a pure SMS-delivery
  channel behind `SmsPort` (ADR-031) — the plugin's `verifyOTP` override (built for "SMS providers
  that handle their own OTP generation and verification") was deliberately **not** used, since
  switching to it would discard Better Auth's already-correct atomic attempt counting in favor of
  trusting MSG91's own OTP product as a second, untested source of truth for the same state.
  Everything the spec asked for that Better Auth doesn't already do — resend cooldown, per-window
  send caps, phone+IP rate limiting, structured logging, Indian-number validation — is layered on
  top instead:
  - `phoneNumberValidator: isValidIndianMobile` (new, `communications/domain/phone.ts`) rejects
    non-Indian/malformed numbers before Better Auth even generates a code.
  - `apps/web/app/api/auth/[...all]/route.ts` gates `/phone-number/send-otp` and
    `/phone-number/verify` before delegating to Better Auth's handler: a 60s per-phone resend
    cooldown (also covers "no duplicate OTP while one is active"), a 3-per-10-minute per-phone
    send cap, a 10-per-10-minute per-IP send cap, and a 20-per-10-minute per-IP verify cap, all via
    the existing `RateLimitService`/`enforceRateLimit` (ADR-027/029) — no new rate-limit mechanism.
    This had to happen at the route layer, not inside the `sendOTP` callback, because Better Auth's
    `send-otp` endpoint always returns 200 once the request body is valid regardless of what that
    callback does (it awaits it, but there's no built-in path from callback failure to an HTTP
    error status).
  - Every send/verify request is logged with phone number, IP, and outcome/status — never the OTP
    code itself (SMS delivery success/failure is already logged separately by the MSG91 adapter).
  - `apps/web/lib/use-resend-countdown.ts` drives the resend button's 60s countdown client-side on
    both `/login` and `/signup`, so the server-side cooldown is a backstop, not the primary UX.
- **Consequences.** OTP state lives in exactly one place (Better Auth's `verification` table), so
  there's no cross-system drift to reason about. The tradeoff: MSG91's own OTP-specific dashboard
  analytics (if any) won't reflect this flow, since MSG91 only ever sees an SMS send request, not
  an OTP verification. Revisit only if a hard requirement emerges to keep OTP state on MSG91's side.

## ADR-033: SOS becomes a staged Community Emergency Response System (Phase A — backend core)

- **Context.** The SOS module was Phase 1: `POST /api/sos/alerts` fanned out to nearby riders,
  same-city partners, and emergency contacts **all at once**, with no accept/assignment flow —
  the only responder action was a dashboard "I'm Nearby" button that wrote one
  `SOSAlertResponse` row and never notified the reporter. A full redesign was requested toward
  "the community responds first, providers are secondary," with staged escalation, mutual
  helper/rider confirmation, a live session, and a real audit timeline. Before writing any code,
  the existing implementation was audited directly against its source (schema, `fan-out.application.ts`,
  routes, UI, Flutter) — see the current-implementation analysis delivered ahead of this ADR.
  Four scope questions were confirmed with the client up front: (1) auth stays OTP-only for
  Riders/Partners, Admin keeps email+password — out of scope here; (2) implementation proceeds in
  phases, backend core first; (3) ETA uses a straight-line-distance + assumed-average-speed
  estimate, not a paid routing API; (4) reputation ships minimal (counters + rating) in a later
  phase, no badges/trust-tier yet.
- **Decision — extend `modules/safety-location`, don't replace it.** Per ARCHITECTURE.md's
  Strangler-fig convention, every change below extends the existing ports/adapters module rather
  than standing up a parallel system.
  - **Schema (additive only).** `SOSAlert` gains `severity` (server-derived from `type`, never
    client-trusted — prevents a reporter jumping tiers by mislabeling a case),
    `assignedHelperId`, `escalationTier`, `currentRadiusMeters` (default 5000, was a hardcoded
    10000 in `fan-out.application.ts`), `nextEscalationAt`. `SOSAlertType` gains
    `LIFE_THREATENING`/`FLAT_TYRE`/`BATTERY_ISSUE` (existing values untouched — no backfill on
    historical rows). `SOSAlertResponse.status` moves from a free-text `String` (100% of existing
    rows literally `"RESPONDING"`) to a real `SOSResponseStatus` enum — this **required a
    hand-written migration** (`prisma migrate dev`'s shadow-DB step hung indefinitely against
    this project's Neon instance, so the migration was hand-authored matching Prisma's exact
    naming conventions and applied via `prisma migrate deploy`, verified zero-drift afterward via
    `prisma migrate status`). New `SOSSession` (rider, helper, offer, status, `conversationId`
    reusing the Community Platform's existing `Conversation`/`Message` — no new chat system) and
    `SOSTimelineEvent` (deliberately separate from the moderation-only `AuditLog`) models.
    `SOSEscalationTier` includes `NEARBY_RIDERS_COMMUNITY` — reserved now, unused until the
    community-prioritization phase, so that phase needs no further migration.
  - **Duplicate-assignment prevention (client's explicit "use database transactions"
    requirement).** `sos-session.repository.ts`'s `acceptOffer` is one `prisma.$transaction`:
    `UPDATE sos_alert SET assignedHelperId=? WHERE id=? AND assignedHelperId IS NULL` is the
    guard, embedded in the mutating statement itself, not a separate read-then-write. Under
    Postgres's default Read Committed isolation, concurrent accept transactions serialize on the
    row lock; the loser's conditional update genuinely affects 0 rows once the winner commits —
    no Serializable isolation needed. A thrown `AlreadyAssignedError`/`OfferNotAvailableError`
    rolls back the whole transaction, so no partial assignment can persist; routes map these to
    409.
  - **Staged escalation, not simultaneous fan-out.** `dispatch.application.ts` is the new
    orchestrator: on alert creation it runs the "always fire" leg (emergency contacts, optional
    `SOS_EMERGENCY_SERVICES_*`, reporter confirmation/receipt — unchanged in spirit, now in
    `fan-out.application.ts`) together with `escalation.application.ts`'s `seedEscalation` (tier-1
    nearby riders, 5km). If nearby riders/providers don't respond, `GET /api/cron/sos-escalate`
    (same `Bearer CRON_SECRET` pattern as the existing `sos-resolve` cron, polled ~1min) drives
    `tickEscalation`: widen radius in `SOS_RADIUS_STEP_KM` steps up to `SOS_RADIUS_MAX_KM` (only
    notifying newly-in-range riders, de-duped via the `Notification` table's existing
    `entity='sos_alert'` rows — no new join table), then advance tier
    `NEARBY_RIDERS_GENERAL → SERVICE_PROVIDERS → ADMIN`. `SERVICE_PROVIDERS` now uses
    `Partner.type`/`isVerified` to target relevant, verified partners first (a breakdown pages
    `MECHANIC`s, not every partner type in the city — the fan-out never did this before),
    broadening to any partner if the strict search is empty. `ADMIN` is terminal, matching
    ADR-030's original behavior. A cron-poll ticker was chosen over precise per-alert scheduling
    (e.g. Upstash QStash) because it needs zero new vendor dependency and matches the existing
    `sos-resolve` precedent — QStash is a clearly-scoped, additive follow-up behind the same
    `tickEscalation` interface if poll-interval latency ever becomes a real problem.
  - **ADR-030's zero-recipient escalation is preserved, not silently weakened, but its trigger
    changed shape.** Previously the immediate-admin-escalation check spanned all four legs
    (riders+providers+contacts+services) synchronously in one request. Providers are no longer
    resolved synchronously (`SERVICE_PROVIDERS` is tier 2, reached later), so
    `dispatch.application.ts` now escalates to admin **immediately** only when contacts +
    emergency-services + tier-1 nearby riders are *all* empty (the rider's personal safety net
    plus the first responder search both come up empty) — otherwise the staged engine still
    reaches `ADMIN` as its terminal tier if nothing else works out. This is a deliberate,
    documented behavior change, not an oversight: the degenerate "reaches literally nobody" case
    still pings admins synchronously; a merely-slow case now waits for tier timeouts instead of
    firing an admin ping the same second SOS_ALERT is fired.
  - **Helper-acceptance flow.** New routes: `POST .../offer` ("I'm Coming" — replaces `/respond`,
    which becomes a thin deprecated alias per ADR-028, no facade deletion without zero-use proof),
    `.../offer/withdraw`, `GET .../offers` (reporter/admin only — **helper phone stays hidden
    until their specific offer is `ACCEPTED`**, symmetric with the reporter's own contact info
    already being hidden from non-city-matching members), `.../offers/[id]/accept`,
    `.../offers/[id]/reject`. Accepting creates the `SOSSession` and expires every other open
    offer on that alert.
  - **Session status ownership** (flagged to the client as a product call, not purely
    architectural, then implemented with the sensible default): helper drives
    `HELPER_ARRIVED`/`ASSISTANCE_IN_PROGRESS` (they're the one physically there to say so), rider
    drives `COMPLETED` (confirming the emergency is actually over), either drives `CANCELLED`,
    admin always overrides. Cancelling releases `assignedHelperId` so the alert re-opens.
  - **Security fix shipped independently of the rest:** `POST /api/sos/alerts/[id]/resolve` used
    `requireSession()` with **zero ownership check anywhere in the chain** — confirmed by reading
    both the route and `sos.repository.ts`'s `resolveAlert` directly — meaning any authenticated
    user could resolve *any* SOS alert, not just their own. Fixed to `requireMembership()` +
    reporter/assigned-helper/admin check, enforced in the application layer (not just the route)
    so Flutter can't bypass it either.
  - **ETA** is `domain/eta.ts`'s `estimateEtaMinutes(distanceMeters, avgSpeedKmph=25)` — pure,
    synchronous, no external call. A future Google Distance Matrix implementation is a drop-in
    replacement behind the same signature.
  - **Deliberately deferred, hooks only:** `CommunityMembershipPort.findSharedGroupMemberIds` is
    fully implemented against `GroupMember` but not yet wired into `seedEscalation`'s tier
    selection — that's the community-prioritization phase. `SOSSession.rating`/`ratingComment`
    columns exist so something can capture a rating now, but nothing aggregates them into
    `User.emergencyResponseCount`/`helperRatingAvg` until the reputation phase (deliberately
    minimal per the client's call — no badges/trust-tier).
- **Consequences.** OTP-style ports/adapters discipline held throughout — no route imports
  Prisma, no application method imports a repository directly. Test coverage added at the
  application layer (offer/accept/reject ownership, `AlreadyAssignedError` mapping, radius
  widening only notifying fresh riders, tier advancement, resolve-route ownership) rather than
  only at the route layer, since Flutter exercises the same application methods through the same
  routes — no duplicate API surface.
- **Update (Phases B–D, same pass).** All three remaining phases shipped:
  - **B (web UI):** new `/dashboard/sos/[id]` session page. Found two more real gaps while
    building it — `acceptOffer` never created the session's `Conversation` (chat had nothing to
    attach to) and `createOffer` didn't handle the `[alertId,responderId]` unique constraint (a
    duplicate offer attempt would 500) — both fixed as part of Phase A's own files.
  - **C (Flutter):** full parity, same routes. Found two *more* pre-existing bugs while porting —
    `getActive()` was called with no `city` param (the API requires one for non-admins), and
    `getHistory()` force-parsed the history response as a full `SOSAlertDTO` even though that
    endpoint returns a smaller, different shape (would throw on every required-field mismatch);
    fixed with a dedicated `SOSHistoryEntry` model. Chat needed zero new code — the existing
    `ConversationThreadBody` widget is already fully self-contained and was just embedded
    directly, mirroring the web's `ChatArea` reuse.
  - **D (reputation + community):** minimal counters only, as scoped (no badges/trust-tier).
    Community/Club members among the nearby-rider pool get first crack via a
    `NEARBY_RIDERS_COMMUNITY` tier (shorter timeout) using the port reserved in Phase A, then the
    tier advances to the full general pool with already-notified riders excluded via the same
    `Notification`-table de-dup radius-widening already used — no new dedup mechanism needed.
  - Final state: 9/9 packages typecheck clean, 102/102 vitest passing, 73/73 flutter tests
    passing, `flutter analyze` clean. Not done: a full authenticated browser click-through — typecheck/build/compile-verified only, real interactive testing needs a browser session.

## ADR-034: MSG91 becomes the OTP system of record, superseding ADR-032

- **Supersedes ADR-032** ("Phone-OTP hardening stays on Better Auth, not MSG91's OTP API").
  ADR-032 explicitly rejected switching to Better Auth's `verifyOTP` override, reasoning that it
  would "discard Better Auth's already-correct atomic attempt counting in favor of trusting
  MSG91's own OTP product as a second, untested source of truth," while noting: *"Revisit only if
  a hard requirement emerges to keep OTP state on MSG91's side."* That requirement has now
  emerged: MSG91's Widget SDK (browser-only, already configured in the MSG91 dashboard) for web,
  for the bot/fraud-signal properties it provides over a self-rolled code; and, since the widget
  has no Flutter equivalent, MSG91's native server-to-server OTP API for mobile. This ADR
  resolves ADR-032's core fear directly: MSG91 becomes the **sole** OTP generator on **both**
  platforms — Better Auth never generates a code again, so there is exactly one source of truth
  per verification, not two running concurrently.
- **Decision.** Better Auth's `phoneNumber()` plugin exposes a documented extension point,
  `verifyOTP?: (data: {phoneNumber, code}) => Awaitable<boolean>` — "useful when using SMS
  providers that handle their own OTP generation and verification." Confirmed directly in
  `better-auth/dist/plugins/phone-number/routes.mjs`: when set, it replaces Better Auth's internal
  code comparison, but the rest of the pipeline (find-or-create user via `signUpOnVerification`,
  mark `phoneNumberVerified: true`, run `callbackOnVerification`, create the session, mint the
  mobile `set-auth-token` header via `bearer()`) runs completely unchanged. `packages/auth/src/server.ts`
  now wires `verifyOTP` to `identity-access`'s `verifyLoginOtp`, which asks MSG91 instead of
  comparing against a Better-Auth-generated code — Better Auth still owns every account/session
  decision, it just no longer decides *whether a code was right*.
  - **Web:** the widget (`apps/web/lib/use-msg91-widget.ts`, `exposeMethods: true`) drives our
    existing PhoneNumberInput/OTP form — no new UI, only new wiring. `window.sendOtp`/`retryOtp`
    (explicit `channel: 'text'`, since MSG91's own default for that call is a voice call) talk to
    MSG91 directly from the browser; our backend never sees that leg. `window.verifyOtp` returns
    an opaque access token, which is then sent through the **unchanged**
    `authClient.phoneNumber.verify({phoneNumber, code: accessToken})` call — `code` here is the
    token, not a 6-digit OTP.
  - **Mobile:** a new backend-only endpoint, `POST /api/otp/mobile/send`
    (`apps/web/app/api/otp/mobile/send/route.ts`), calls MSG91's native OTP API
    (`POST/GET https://control.msg91.com/api/v5/otp{,/verify}`, `otp_length=6` to match existing
    UI copy everywhere). Verify stays on the exact same unchanged
    `POST /api/auth/phone-number/verify` endpoint web uses — this is the entire point: one shared
    verify path, one session-issuance pipeline, for both platforms.
  - **Discriminator.** The verify endpoint's body is fixed to `{phoneNumber, code}` with no room
    for a third "which transport" field, so `verifyLoginOtp`
    (`packages/services/src/modules/identity-access/application/otp-verify.application.ts`)
    decides by shape: `/^\d{4,9}$/` → MSG91's native OTP (mobile), otherwise → widget access token
    (web), re-verified server-side via `POST .../widget/verifyAccessToken` and cross-checked
    against the claimed phone number when MSG91's response includes one. This is a heuristic, not
    a cryptographic proof — MSG91's own APIs remain the actual trust boundary; a client's claim of
    widget success is never trusted alone.
  - **`sendOTP` is required-but-neutralized, not deleted.** `PhoneNumberOptions.sendOTP` has no
    `?` — it can't be omitted — so it's now a hard-fail trip-wire (`throw`) instead of generating
    a code. Belt-and-suspenders alongside `apps/web/app/api/auth/[...all]/route.ts` returning
    **410** on `/phone-number/send-otp` itself: both exist so nothing can silently run a second
    OTP system, whether reached via HTTP or a future internal call.
  - **Dead configuration, accepted.** The moment `verifyOTP` is set, Better Auth's own
    `otpLength`/`expiresIn`/`allowedAttempts` stop doing anything — the internal attempt-counting
    branch that reads them simply never runs (confirmed in `routes.mjs`). Left in place as
    documentation of intended shape, not because they're functional. Brute-force protection on
    verify now rests on MSG91's own (undocumented) limits plus the existing
    `otp-verify-phone`/`otp-verify-ip` route-level rate limits — sized as a coarse abuse guard
    originally, not a precise per-OTP attempt cap. Accepted gap, not a silent regression.
  - **Dev workflow, mobile-only now.** `SHOW_OTP_TOAST`'s local-code bypass
    (`sendNativeLoginOtp`/`verifyLoginOtp` checking `DevOtpStore` first) only exists for mobile's
    custom send endpoint, which we fully control. Web's widget talks to MSG91 directly from the
    browser, bypassing our backend for the send leg entirely — there's no interception point left
    to fake a code, so local web dev now needs a real MSG91 send. Accepted regression, not fixed
    with a second, web-specific simulation path.
  - **Env vars.** New: `MSG91_OTP_TEMPLATE_ID` (server-only — a DLT-approved template for OTP
    content specifically, distinct from `MSG91_TEMPLATE_ID` which stays scoped to SOS alert SMS),
    `NEXT_PUBLIC_MSG91_WIDGET_ID`/`NEXT_PUBLIC_MSG91_WIDGET_TOKEN_AUTH` (client-exposed **by
    design** — the widget is a browser `<script>` tag, so these are visible in page source; MSG91
    scopes/restricts the widget by domain in its own dashboard, not by keeping this value hidden,
    unlike `MSG91_AUTH_KEY` which stays server-only).
  - **Dead code removed.** `identity-access`'s old `otp.application.ts`
    (`sendLoginOtp`)/`domain/otp-message.ts` (`buildOtpMessage`) had exactly one caller — Better
    Auth's old `sendOTP` callback — and zero remaining callers once it's neutralized; deleted
    rather than left as an unused second OTP-message code path.
- **Consequences.** Exactly one OTP authority (MSG91) per platform, exactly one verify pipeline
  (Better Auth's, unchanged endpoint/session/bearer-token logic) for both. Known gaps, not yet
  load-bearing until live-verified: MSG91 wallet balance (last confirmed 0 — blocks real delivery
  regardless of which system is used), `MSG91_OTP_TEMPLATE_ID` still needs DLT registration in the
  MSG91 dashboard, the exact `verifyAccessToken` success-response schema (does it always echo a
  phone number?) wasn't confirmed from renderable MSG91 docs at implementation time, and the
  widget's real CSP network origins (`apps/web/next.config.ts`) are a starting allow-list
  (`verify.msg91.com`/`verify.phone91.com`/`control.msg91.com`) to be captured from the Network
  tab and tightened on first live test, not guessed-and-shipped as final.

## ADR-035: Android push notifications (FCM) — reuse the existing pipeline, no separate mobile system; iOS explicitly out of scope

> **iOS scope superseded by ADR-105** (2026-12-17): iOS now receives push through the same FCM pipeline.

- **Context.** ADR-016 shipped push for web only; native Flutter push (`firebase_messaging` +
  real FCM device tokens, not the Web SDK/VAPID/service-worker path) was explicitly deferred.
  Requested now for Android only — riders and service providers need SOS/ride/chat pushes to
  reach them even with the app backgrounded or fully closed.
- **Decision — extend, don't duplicate.** `NotificationService.notify()` stays the single choke
  point every notification type already passes through (bookings, SOS, rides, chat, moderation)
  — Android is a new *delivery leg* inside the existing `PushPort`/`push.adapter.ts`, not a
  parallel system, and registers against the **same** `PUT/DELETE /api/notifications/push-token`
  route the web client has always used.
  - **Schema (additive).** `PushSubscription` gains `platform` (`PushPlatform: WEB | ANDROID |
    IOS`, default `WEB` — existing rows keep working unchanged), `deviceId`/`deviceName`/
    `appVersion` (nullable — meaningless for a browser), `notificationsEnabled` (default `true`).
    One row per physical device per user, keyed by `token` as before — multi-device support
    falls out of that for free, no separate "device" model needed. Migration
    `20260805100000_push_device_metadata` is hand-authored (`CREATE TYPE` + additive
    `ALTER TABLE`), matching the precedent set by ADR-016/ADR-033's PostGIS/enum migrations —
    **not yet applied to the live database**, pending the user running `pnpm db:migrate`
    (or equivalent `prisma migrate deploy`) themselves; `prisma generate` (local codegen only,
    no DB write) was run so the rest of the stack typechecks against the new fields already.
  - **`push.adapter.ts`'s `sendEachForMulticast` gains a per-platform `android` override block**
    (`priority`, `notification.channelId`) computed from the notification's `NotificationType`
    via a new pure domain helper, `channelIdForNotificationType`
    (`communications/domain/push-channel.ts`). FCM applies platform-specific blocks (`android`/
    `webpush`/`apns`) only to tokens actually registered on that platform, so one multicast call
    safely covers a user's mixed web+Android devices — no branching in the adapter itself. The
    Flutter app mirrors the identical type→channel mapping client-side (`push_channels.dart`,
    for the foreground case, which the OS doesn't auto-display) — the two can't share code
    across TS/Dart, kept in sync by a doc comment on both sides pointing at each other.
  - **Two real gaps found and fixed while wiring this up**, both pre-existing and unrelated to
    Android specifically (they'd have been silently broken for web push too):
    1. `POST /api/sos/alerts/[id]/resolve` never notified anyone — resolving an alert (by the
       reporter, the assigned helper, or an admin override) now notifies whichever party didn't
       do the resolving; the cron auto-resolve path (`GET /api/cron/sos-resolve`) now notifies
       both. Reuses the existing `SOS_ALERT` notification type (no new enum value) — SOS
       notifications have always been differentiated by title/body text, not by type.
    2. `MessageService.sendMessage` never called `NotificationService.notify` at all — a
       `Notification` row (and therefore a push) was never created for a new chat message,
       including Ride Room chat (the same `Message`/`Conversation` models, per ADR-011/ADR-010).
       Fixed by adding a `notifications: InAppNotificationPort` to `MessagingPorts` (same
       adapter-to-`NotificationService` pattern as `safety-location`'s own notification port),
       wired into `sendMessage` with the existing `NEW_MESSAGE` enum value (already present in
       schema, unused until now) and a new `"conversation"` entity convention.
  - **Deep-link bug fixed at the source, not patched around on the client.** Ride notifications
    (`RIDE_REQUEST_RECEIVED`/`APPROVED`/`REJECTED`/`RIDE_ANNOUNCEMENT`) stored the trip's `id` as
    `entityId`, but `/trips/[slug]` is slug-keyed — every "View Trip" link (web) and mobile
    equivalent has 404'd since these notifications shipped. `trip.application.ts`/
    `ride-room.application.ts`'s four `notify()` call sites now pass the trip's `slug` (already
    in scope at each call site, or added as `tripSlug` to `ApproveAtomicResult`/
    `ParticipantWithTrip` — no new query, `include: { trip: {...} }` already fetches it).
    Discovered because Android's tap-to-navigate depends on `entityId` actually resolving.
  - **`sos_session`-entity notifications need a resolve hop.** Several SOS lifecycle
    notifications (`HELPER_ARRIVED`/`ASSISTANCE_STARTED`/etc., `session.application.ts`) carry a
    *session* id as `entityId`, but the only SOS route is alert-keyed (`/sos/[id]`). Rather than
    changing what the notification stores (the web dashboard's SOS page doesn't need a specific
    session's alert id — it links to the SOS list generically), the mobile
    `NotificationDeepLinkResolver` resolves session → alert via the existing
    `GET /api/sos/sessions/[id]` route before navigating. One extra network hop, only on tap, not
    a new endpoint.
- **Android client (`apps/mobile`).** `firebase_core`/`firebase_messaging`/
  `flutter_local_notifications`/`device_info_plus`/`package_info_plus`, new
  `lib/core/push/` module:
  - `push_bootstrap.dart` — Firebase init, the required top-level background message handler,
    local-notification channel creation, and the three listeners (foreground/background-tap/
    terminated-launch) that normalize every path into one `notificationTapController` stream.
    Deliberately has zero Riverpod dependency, because the isolate FCM spawns to run the
    background handler for a killed app has no `ProviderContainer` at all.
  - `notification_deep_link.dart` — `NotificationDeepLinkResolver` (the `entity`/`entityId` → route
    map above) shared by *both* the push-tap path and the existing in-app `/notifications` list
    (`notifications_screen.dart` was rewired to call it too, replacing its own narrower
    Trip-only inline logic) — one routing table, not two that could drift apart.
  - `push_registration_service.dart` — requests the Android 13+ `POST_NOTIFICATIONS` runtime
    permission, obtains/registers the FCM token (with device id/name/app version), re-registers
    on `onTokenRefresh`, and unregisters + deletes the local token on logout. Wired into
    `AuthController` (sign-in/sign-up/OTP-verify/bootstrap → register; sign-out/forced-logout →
    unregister) — the same lifecycle points that already own session state, not a separate
    "enable push" screen/toggle. Every method no-ops on non-Android platforms and swallows its
    own errors — push registration must never be able to break login.
  - `google-services.json` **is not committed and does not exist yet** — the Android app isn't
    registered in Firebase console. The Gradle plugin (`android/app/build.gradle.kts`) is applied
    **conditionally** (`if (file("google-services.json").exists())`), not via the normal
    `plugins {}` block, specifically so the app keeps building and running exactly as before for
    anyone who hasn't added that file yet — the plugin throws a hard build error otherwise.
    Dropping the real file in at that exact path is the only remaining step to go live; no further
    Gradle changes needed.
  - **No custom monochrome notification icon.** Android notifications want a white-silhouette
    small icon; none exists in the asset set. Falls back to `@mipmap/launcher_icon` (functional —
    renders as a colored square/box on the notification, not the ideal look). Flagged as a known
    polish item, not fabricated.
- **iOS is explicitly out of scope for this pass**, per the request — every push code path above
  is Android-only (`Platform.isAndroid` guards in the Dart registration service; no APNs
  entitlements/certs touched). Extending to iOS later is additive (the backend's `PushPlatform`
  enum already has an `IOS` value reserved) but needs its own APNs setup, not assumed to fall out
  of this work for free.
- **Consequences.** Every notification type already flowing through `NotificationService.notify()`
  reaches Android automatically once a device registers — no per-feature push code to write
  going forward. `channelIdForNotificationType`'s mapping must be kept in sync manually across
  `push-channel.ts` and `push_channels.dart` if a new `NotificationType` is ever added. The
  Android app cannot actually deliver a push until (1) the pending migration is applied and (2)
  a real `google-services.json` is added — both are one-time, user-side setup steps, not code
  gaps.

**2026-10-22 — SOS notifications get emergency-grade presentation, scoped to `SOS_ALERT` only.**
`sos_channel` (`push_channels.dart`) already had `Importance.max` + sound + vibration since it
was first created — the channel itself was never the gap, and because it's never been created
with lower importance on any shipped build, there's no Android channel-immutability problem to
work around (a tester's existing install would already have the right channel; a reinstall is
only "just in case," not required). Two small additions, both gated to `SOS_ALERT` so every other
notification type renders exactly as before:
- **Backend** (`push-channel.ts`'s new `androidNotificationOverridesForType`, consumed by
  `push.adapter.ts`): the background/terminated case (OS auto-displays straight from the FCM
  payload) now also sets `color: "#EF4444"` (the existing `error` red token, `app_theme.dart`),
  `visibility: "public"` (full content on the lock screen, not redacted), and
  `defaultSound`/`defaultVibrateTimings` for SOS only — belt-and-suspenders for pre-channel
  devices, since the channel's own settings are what actually drive heads-up/sound/vibration on
  Android 8+.
- **Mobile** (`push_bootstrap.dart`'s new `buildAndroidNotificationDetails`, a pure function
  factored out of the foreground `onMessage` listener so it's unit-testable without a platform
  channel): the foreground case gets the same red tint, public visibility, and
  `AndroidNotificationCategory.alarm` when the resolved channel is `sos_channel`; every other
  channel gets `null` for all three, i.e. unchanged.
- **Deliberately not done**: no new channel, no custom sound asset (none existed; default system
  sound reused), no full-screen intent (explicitly deferred pending an actual Play Store
  policy/UX review), no change to SOS recipient selection, eligibility, radius, escalation, or
  the `entity`/`entityId` deep-link contract (`notification_deep_link.dart` untouched — a tap
  still resolves `sos_alert` → `/sos/<alertId>` exactly as before).

## ADR-036: Partner gains a real shop location (address + map pin) and a typed government ID

- **Context.** `Partner` only ever stored a plain `city` string — no shop address, no map
  coordinates — and its sole "personal detail" was a single free-text `aadhaarNumber` field,
  unlike `RiderProfile`'s typed `governmentIdType`/`governmentIdNumber` pair. Asked to add both a
  text address and a real map pin, and to show partner locations on a map, plus bring the
  government-ID field up to the same typed shape riders already have (explicitly scoped to
  government ID only — no DOB/gender/blood-group for partners).
- **No map library existed anywhere in the app before this.** SOS's "Share Mechanic"/"Share Fuel
  Contact" and `NearbyHelpPanel.tsx` only ever produced external `https://www.google.com/maps/...`
  links. First pass used the Google Maps JS SDK (web) / `google_maps_flutter` (mobile) — swapped
  before shipping for **Leaflet + raw OpenStreetMap tiles** (web) and **`flutter_map` +
  OpenStreetMap** (mobile) once it turned out no Google Maps API key/billing account was actually
  available. Zero setup cost: Leaflet is npm-bundled (no external script, no CSP change beyond
  what the already-broad `img-src https:` covers for tile/marker images) and `flutter_map` needs
  no native Android/iOS key wiring at all — a real simplification over the Google Maps path, not
  just a substitution. Trade-off: `flutter_map` has no built-in draggable-marker gesture the way
  Google Maps' SDK does, so the mobile location picker is tap-only (tap again to move the pin)
  rather than drag-to-adjust like the web version, which Leaflet supports natively. OSM's public
  tile server (operations.osmfoundation.org/policies/tiles/) is meant for light/moderate use, not
  sustained high-traffic production load — fine to start with zero cost; revisit with a dedicated
  free-tier tile provider (MapTiler, Stadia Maps, etc.) if usage grows enough to matter.
- **Schema.** `Partner` gains `addressLine`/`area`/`pincode` (plain optional strings, same shape
  as `RiderProfile`'s address fields), `latitude`/`longitude` (optional `Float`, indexed together),
  and `governmentIdType`/`governmentIdNumber` (reusing `RiderProfile`'s `GovernmentIdType` enum).
  `aadhaarNumber` is dropped — hand-written migration (`20260805110000_partner_location_government_id`)
  backfills `governmentIdType='AADHAAR', governmentIdNumber=aadhaarNumber` for existing rows before
  dropping the column, same explicit-backfill-then-drop pattern as ADR-033's
  `sos_alert_response.status` migration.
- **Dispatch matching stays city-string-based, deliberately.** `findPartnersByCityForDispatch`
  (SOS fan-out/escalation) now also returns `latitude`/`longitude` for map plotting, but its
  `WHERE city = ...` filter is unchanged — real radius-based dispatch matching (replacing the
  city string) is a separate, later improvement, not silently implied as done here.
- **Bug found and fixed while touching this code, unrelated to the ask:**
  `PartnerDispatchPort.findByCity`'s adapter (`safety-location/infrastructure/repositories.adapter.ts`)
  destructured only `(city, take)`, silently dropping the `options` (`type`/`verifiedOnly`)
  parameter every caller passed. `SOSService.findNearbyPartners` (backs "Share Mechanic"/"Share
  Fuel Contact") and `escalation.application.ts`'s `resolveServiceProviders` (backs the
  SERVICE_PROVIDERS escalation tier) had therefore always been returning every partner type in
  the city, never the type actually requested, and the "broaden if the strict search comes up
  empty" fallback in `resolveServiceProviders` was comparing a strict result against itself. Fixed
  as part of this pass, not deferred — it was already reachable code, not new surface area.
- **New public endpoint, no auth.** `GET /api/partners/nearby` — plain in-app Haversine over
  verified, geotagged partners (not PostGIS, unlike `rider_location`'s `ST_DWithin` — partner
  volume is small enough that fetching and filtering in JS is simpler and fine for v1). IP rate
  limited (not membership-gated like `GET /api/places/nearby`, since it costs nothing per call —
  no paid external API involved, just our own table). Backs a new "Service providers near you"
  section on `/roadside-assistance` (web) and a new `/partners` screen (mobile, reachable from
  Profile — mobile has no roadside-assistance-equivalent page to extend).
- **`/partner/settings` was a read-only stub before this** — every field a disabled
  `<input readOnly>`, with the page literally saying "Profile editing is coming soon." Rebuilt into
  a real form (`PartnerSettingsForm.tsx`, reusing the same `PartnerBusinessFields` this pass
  already extended) — otherwise a partner who set their location wrong at onboarding would have
  had no way to ever fix it, same principle as riders revisiting `/onboarding` from Settings.
- **Consequences.** No API key, no billing account, no native Android/iOS config at all — the
  Google Maps-specific plumbing (Gradle manifest placeholder, `local.properties`/`Secrets.xcconfig`,
  `AppDelegate.swift`'s `GMSServices.provideAPIKey`) was fully removed, not just left unconfigured.
  Still unverified in this environment (no Xcode/macOS to build against, and OSM tile rendering
  wasn't visually confirmed in a real browser/device) — worth the user's own smoke test on both
  platforms before relying on it, but there's no credential/billing step blocking that test the
  way there would have been with Google Maps.

## ADR-037: Ride creation drops the destination dropdown for free text; meeting point gets a map pin; cover image upload reaches mobile

- **Context.** `/trips/create` (web) and its mobile equivalent forced the organizer to pick a
  destination from the curated `Destination` catalog (a `<select>`/`DropdownButtonFormField` bound
  to `destinationId`) — no way to name a destination that isn't in that catalog. Meeting point was
  plain text only, with no way for anyone viewing the ride to see it on a map, even though
  `Trip.meetingLat`/`meetingLng` already existed in the schema (added for the separate Ride Room
  "edit meeting point" feature, but never populated at creation, and with no picker UI on either
  platform). Cover image upload was already wired to Cloudinary on web
  (`apps/web/app/api/upload/route.ts` → `UploadService`, ADR predates this one) but mobile's
  create-ride form only had a raw "Cover image URL" text field — no actual picker/upload.
- **Destination becomes free text.** New `Trip.destinationName String?` column, decoupled from the
  curated `Destination` catalog — the organizer types it however riders will recognize it (`"Mount
  Abu, Rajasthan"`), same shape as `meetingPoint`. `destinationId`/the `Destination` relation stay
  in the schema (nothing consuming them elsewhere breaks — the destination browse page, homepage
  Popular Destinations, and the `/trips?destination=` catalog filter are unrelated features and are
  untouched), just no longer exposed as a picker on the create/edit forms. Every place that renders
  a trip's destination (`TripCard.tsx`, `UpcomingRides.tsx`, the dashboard calendar, the trip detail
  page, and both mobile screens) now prefers `destinationName`, falling back to `destination?.name`
  for older trips that only ever had the curated link.
- **Meeting point gets a map pin at creation time**, reusing the same address-text-plus-pin pattern
  as Partner shop location (ADR-036): the existing web `LocationPicker`/mobile `LocationPickerField`
  components are reused as-is (no new map code) on both the create and edit forms, writing into the
  `meetingLat`/`meetingLng` columns that already existed but were previously only ever set later,
  post-creation, via the separate Ride Room meeting-point editor (`PATCH .../room/meeting-point`,
  untouched by this change). The trip detail page (both platforms) now renders a read-only map pin
  (`PartnersMap.tsx` web, a plain non-interactive `flutter_map` mobile) whenever a meeting point pin
  is set, so anyone viewing the ride — not just the organizer — can see it, not just read an address
  string.
- **Validation.** `createTripSchema`/`updateTripSchema` (`packages/validation/src/trip.schema.ts`)
  gained `destinationName` (optional string) and `meetingLat`/`meetingLng` (optional numbers, paired
  via `.superRefine` — same both-present-or-both-absent rule as Partner's lat/lng pairing in
  ADR-036: a pin without both coordinates is a bug, not a valid partial state). The two schemas now
  share a `tripFields` object plus a `refineMeetingPin` function rather than deriving
  `updateTripSchema` from `createTripSchema` via `.partial()` — Zod 4's `.superRefine()` result
  isn't a plain `ZodObject` anymore, so the old `createTripSchema.partial()` pattern (still valid
  before this change, since `createTripSchema` was a bare `z.object(...)`) no longer typechecks once
  a refinement is added; sharing the base field set sidesteps the issue instead of relying on
  version-specific `ZodEffects` unwrapping APIs.
- **Cover image upload reaches mobile.** `TripRepository.uploadCoverImage` — the same four-line
  `POST /api/upload` multipart call `RiderProfileRepository.uploadPhoto` already used for the
  onboarding rider photo, now with a second caller. Kept as two small, separately-scoped copies
  rather than factored into a shared upload repository — there's nothing else to share between them
  beyond the four lines themselves.
- **Found and fixed in passing:** the web edit form's destination prefill logic
  (`apps/web/app/(main)/trips/[slug]/edit/page.tsx`) was reading `t.destination.id` off a `GET
  /api/trips/[slug]` response whose `destination` field is `{name, slug} | null` — no `id` ever
  present — so the dropdown could never actually preselect the trip's existing destination even
  before this change. Moot now that destination is free text (prefilled straight from
  `destinationName`), but worth noting as a real, previously-silent bug this pass incidentally
  closed.
- **Consequences.** No new dependencies, no new migration risk beyond the single `destinationName`
  column (hand-written, additive-only). Not done: the Ride Room's separate meeting-point editor
  (`ride_room_screen.dart` / the web equivalent) still only edits the text `meetingPoint`, not the
  map pin — left out of scope since the ask was specifically about ride creation, not the
  already-shipped Ride Room feature.

## ADR-038: SOS notifications show a reverse-geocoded address instead of raw coordinates

- **Context.** Every SOS notification (SMS/WhatsApp/email/in-app/push) and the alert list/detail
  screens on both platforms only ever showed `city` plus a bare lat/long pair or a "view on map"
  link — accurate, but not something a human recognizes at a glance ("12.9716, 77.5946" vs. "City
  Park, Malviya Nagar, Bengaluru"). Requested: resolve a real place name/area from the alert's
  GPS fix and show that instead.
- **Decision — reverse geocode once, at alert creation, store it on the alert.** Not per-recipient,
  not per-notification-send: `SOSService.createAlert` calls a new `ReverseGeocodingPort` right
  after receiving the GPS fix, and the result (or `null` on failure) is persisted on the
  `SOSAlert` row itself (`placeName`, `area`, `formattedAddress` — additive, nullable columns,
  migration `20260806100000_sos_reverse_geocoded_address`). Every subsequent reader — SMS/
  WhatsApp/email text, in-app/push notification body, the web and mobile alert list/detail
  screens — reads the same stored value instead of each independently calling a geocoding API
  (which would multiply external calls per nearby-rider notified, for zero benefit — the address
  doesn't vary by recipient).
  - **Provider: OpenStreetMap Nominatim, not Google Geocoding.** Same reasoning as ADR-036's map
    choice: no confirmed Google Maps Platform billing account for this project, so a paid/keyed
    API risks silently failing (or blocking a safety-critical create path) the first time it's
    actually needed. Nominatim needs no API key and no billing account. Its public-instance fair
    -use policy (~1 req/sec) is well within SOS alert volume, and results are cached in the
    existing Upstash Redis instance (~11m grid cell, 24h TTL — an address at a coordinate doesn't
    change) to keep repeat lookups near a hotspot cheap regardless.
  - **Bounded, non-blocking, best-effort.** The lookup runs with a 4s timeout
    (`fetchWithTimeout`) and is wrapped in a catch that returns `null` on any failure — a slow or
    down geocoding provider must never block or fail SOS alert creation, the one path in this
    app that cannot be allowed to degrade. Every caller already had a `city`/raw-coordinates
    fallback before this existed, so `null` is a normal, unremarkable outcome, not an error state
    surfaced to the user.
  - **New domain helper `describeLocation()`** (`dispatch-message.ts`, mirrored in Dart as
    `describeSosLocation()` in `sos_model.dart` — can't share code across TS/Dart) is the single
    place that decides what to show: `formattedAddress` if present, else a `placeName`/`area`/
    `city` join, else bare `city`. Used by `buildTextBody`/`buildEmailHtml` and the nearby-rider
    in-app notification text (`fan-out.application.ts`), plus both platforms' alert list/detail
    screens — one fallback chain, not reimplemented per call site.
  - **`city` is untouched and still does its own job.** The privacy-gated "same city only" active
    -alerts filter (`GET /api/sos/alerts`) and the `SERVICE_PROVIDERS` escalation tier's
    city-string partner matching are unrelated to this — reverse geocoding is purely a display
    enhancement layered on top, not a replacement for how recipients/visibility are computed.
- **Consequences.** SOS notifications and screens read like "Rider needs help near City Park,
  Malviya Nagar, Jaipur" instead of a bare coordinate pair, on both platforms, with zero new
  vendor cost or billing risk. A geocoding outage degrades silently back to the pre-ADR-038
  experience (city + map link), never to a broken or blocked SOS flow.

## ADR-039: Removed remaining demo seed data; real image upload (incl. multi-image galleries) replaces URL text fields; partner bike listing was actually broken

- **Context.** Following ADR-036/037/038's pattern of replacing seed/demo content with real
  data, the same request extended to categories, destinations, testimonials, and the sample
  ride catalog. Auditing what would replace them surfaced two real, unrelated gaps worth fixing
  in the same pass rather than leaving broken: the Testimonial admin form has no avatar field
  at all (not even a URL one — `authorAvatarUrl` has always been reachable server-side and
  never exposed client-side), and the Partner Fleet "Add Bike" page has been posting to the
  ADMIN-only `POST /api/admin/bikes` since it was built — a real partner clicking "Add Bike"
  gets a 403, not a listed bike. This was already flagged as a known backlog item
  (`.docs/TASKS.md`'s pre-existing-bugs list), but removing the dummy bike catalog (ADR-038's
  companion cleanup) makes it load-bearing: there is now no way for a partner to list a bike at
  all until this is fixed.
- **Live data removed** (same non-destructive-where-possible posture as the bike/partner
  cleanup): all 6 seed trips (cascading their `TripParticipant`/`Announcement` rows — no
  `Conversation` had `tripId` set yet, nothing to null out), then destinations and categories
  (Trip.destinationId has no `onDelete` clause, so trips had to go first), then testimonials
  (always standalone). `packages/database/prisma/seed.ts`'s corresponding arrays/loops removed
  to match — categories, destinations, testimonials, and rides are all admin/user-created now,
  not seeded.
- **Partner bike listing, fixed at the route, not patched over.** New
  `POST /api/partner/bikes` (PARTNER-gated, `ownerId` always forced from the session rather
  than trusted from the request body — the old client code fetched its own session and passed
  `ownerId` in the POST, which was both the wrong endpoint and an unnecessary trust boundary)
  and `DELETE /api/partner/bikes/[id]` (ownership-checked via the existing
  `BikeService.getByOwner`, 403 if the bike isn't the caller's). Both reuse the exact same
  `AdminService.createBike`/`deleteBike` logic the admin routes already call — the fix is which
  route/role gates the call, not new business logic.
- **Real upload (not a URL field) everywhere a create form remained**, all via the existing
  `POST /api/upload` (Cloudinary, unchanged) — no new upload infrastructure:
  - Testimonial admin form gained the avatar upload button it never had.
  - Partner Fleet "Add Bike" modal's "Image URL" text input became a real upload button.
  - Ride creation (web `/trips/create`, mobile `create_ride_screen.dart`) already uploaded a
    single cover image (ADR-037) — unchanged.
- **Multi-image galleries newly reachable**, on the two models that already had an unused
  `gallery: String[]` column (`Bike`, `Trip`) with no path to populate it:
  `createBikeSchema`/`updateBikeSchema`/`createTripSchema` gained an optional
  `gallery: string[].max(8)`, threaded through each stack's port/application/repository layers
  to the existing `prisma.*.create({ data })` calls (additive parameter only — every existing
  caller that doesn't pass `gallery` behaves exactly as before). Partner Fleet and both ride
  -creation forms gained a multi-file upload UI (web: `<input multiple>` + `Promise.all` over
  `/api/upload`; mobile: `image_picker`'s `pickMultiImage` + a sequential upload loop, since
  `/api/upload` is single-file-per-call with no batch variant) capped at 8 images, matching the
  schema limit.
- **Not built:** admin CRUD for Category/Destination. Confirmed during the audit that neither
  has ever had an admin UI *or* an admin API route — `.docs/TASKS.md` already listed CMS as
  "Testimonials only," this just re-confirms it's still true. Per explicit user decision
  ("if required we will create that"), building that out is deferred to a future pass, not
  silently assumed done here.
- **Consequences.** `pnpm openapi:generate` re-run for the two new partner-bikes routes (120
  routes now, was 119) — the committed OpenAPI/route-inventory snapshot test
  (`api-contract.test.ts`, ADR-028) would otherwise fail on the drift. No schema migration
  needed (`gallery` already existed on both models from their original design, just unreachable
  from any client).

## ADR-040: Removed the web light-theme toggle — dark is now the only theme

- **Context.** ADR-002 kept light mode reachable as an accessibility toggle alongside the
  dark-first default. User decision: BIKIE only ships one theme going forward — the toggle
  (and any way to land in light mode) is removed, not just hidden.
- **Web.** `apps/web/app/layout.tsx`'s `<ThemeProvider>` (a thin wrapper around `next-themes`)
  switched from `defaultTheme="dark"` to `forcedTheme="dark"` — this overrides any stored
  `localStorage` preference from a prior toggle click, not just new sessions, so nobody can
  still be on light mode after this ships. `ThemeToggle.tsx` (the sun/moon button) deleted
  outright; its two call sites in `Navbar.tsx` (desktop nav, mobile menu) removed rather than
  disabled. `next-themes` itself stays wired (still handles the `class` attribute on `<html>`
  cleanly with `suppressHydrationWarning`) rather than being ripped out — `forcedTheme` is the
  documented way to lock a `next-themes` app to one theme, and no other code in the app calls
  `useTheme()`, so there was nothing else to migrate off it.
  `--color-*` custom properties under `:root` (globals.css, ADR-002's original light palette)
  are now unreachable dead CSS, left in place rather than deleted — `.dark` is the only class
  `next-themes` will ever apply, so removing `:root`'s overrides changes nothing observable.
- **Mobile.** Already dark-only in practice (`MaterialApp.router` hardcodes
  `themeMode: ThemeMode.dark` in `main.dart`); `AppTheme.light` in
  `apps/mobile/lib/core/theme/app_theme.dart` was already unused dead code before this change
  and remains so — no mobile behavior change, noted here only for completeness.
- **Consequences.** No schema/API change. Purely a web UI removal; `pnpm typecheck`/`pnpm test`
  re-run clean (no other file referenced `ThemeToggle`).

## ADR-041: Leaflet must be dynamically `import()`-ed inside `useEffect`, never at module top level

- **Context.** A production Vercel build failed outright: `/login` — a page that never renders
  a map — crashed while prerendering with `ReferenceError: window is not defined`, deep inside
  `leaflet`'s own module code. Root cause: `LocationPicker.tsx` and `PartnersMap.tsx` (ADR-036)
  both did `import L from "leaflet"` at the top of the file. Leaflet's source touches
  `window`/`document` at *import* time (browser feature detection), not just when its APIs are
  called. `"use client"` does not protect against this — Next still server-renders client
  components once to produce the initial HTML, so their imports execute in Node during that
  pass. `/login` doesn't import either map component directly, but Turbopack's chunking grouped
  the leaflet dependency into a chunk shared broadly enough that prerendering `/login` pulled it
  in anyway — so the blast radius of a top-level browser-only import isn't limited to the pages
  that obviously use it.
- **Fix.** In both files, the static `import L from "leaflet"` became `import type * as
  LeafletTypes from "leaflet"` (type-only, erased at compile time — zero runtime cost) plus a
  `const L = (await import("leaflet")).default` *inside* the mount `useEffect`, guarded the same
  way the rest of the effect already was (`if (cancelled || !containerRef.current || ...)
  return`). Everything that used to run at module scope (marker icon construction, map/tile-layer
  setup) moved inside that same async callback so it only ever executes in the browser, after the
  dynamic import resolves. `PartnersMap.tsx`'s second effect (redraws markers on `pins`/`center`
  change) now reads the loaded Leaflet instance from a ref instead of the module-level binding.
  `leaflet/dist/leaflet.css` in the root layout is unaffected — CSS has no `window` access and was
  never the problem.
- **Consequences.** No API/schema change. Verified by actually reproducing the failure locally
  (`pnpm --filter web build`, which failed identically pre-fix) rather than trusting
  `typecheck`/`test` alone — neither would have caught this, since it's a Node-runtime execution
  bug during static prerendering, not a type or unit-test-level issue. Confirmed clean after the
  fix (`/login` now prerenders as static content) and `pnpm test` still 123/123. **General rule
  going forward**: any browser-only library that runs code at import time (maps, canvas/WebGL
  libs, anything reading `navigator`/`window` outside a function body) must be loaded via dynamic
  `import()` inside an effect/event handler in this app — never a static top-level import, even
  inside a `"use client"` file — since Next.js still executes that import during SSR/prerender.

## ADR-042: SOS "browse active alerts" switches from same-city text matching to a GPS radius around the viewer

- **Context.** `GET /api/sos/alerts` decided who could see an active alert with an exact,
  case-sensitive match on a freely-typed `city` string — both the sender's city (typed once when
  sending an alert) and the viewer's city (typed via "Set city") had nothing forcing them to agree
  on spelling or capitalization. "Jaipur" vs "jaipur" (or a stray trailing space) silently excluded
  an otherwise-matching alert, with no error anywhere to explain why — reported live: an alert sent
  from one account wasn't visible browsing from another. A same-turn fix trimmed and
  case-insensitive-matched the comparison, which closes the exact-casing bug but not the deeper
  problem: this was the only place in the whole SOS surface still relying on manual city text at
  all. SOS *dispatch* (notifying nearby riders when an alert is created,
  `findNearbyAroundPoint`, real PostGIS) and `/api/partners/nearby` (ADR-036, plain Haversine)
  already do real GPS-radius matching — asked to bring "browse active alerts" in line with those
  instead of continuing to patch the city-text approach.
- **Replaced with a GPS radius, not a city dropdown.** Considered picking a city from a dropdown
  (still city-based, just not free text) but a same-city match still doesn't mean "nearby" — a
  rider near a city border, or someone visiting, could be a few km from an active alert in the
  neighboring city and never see it, or two riders 400km apart in the same enormous city's
  metro area would both see each other's alerts. Radius matches what "nearby" actually means.
- **Plain Haversine, not PostGIS**, matching `/api/partners/nearby`'s reasoning exactly — active
  alert volume is small enough that fetching every `ACTIVE` alert and filtering/sorting in JS
  (new shared `packages/database/src/lib/geo.ts` `haversineDistanceMeters`, extracted from
  `partner.repository.ts`'s local copy since this is now a genuine second use) is simpler than a
  PostGIS column, unlike the high-write `rider_location` table. 25km radius, same as
  `/api/partners/nearby`.
- **One-shot GPS fix, not the opt-in `rider_location` continuous-sharing table.** Tying "browse
  alerts" to `rider_location` would require the viewer to have previously turned on live location
  sharing (a separate, unrelated opt-in feature) just to see nearby SOS alerts — plausibly
  reproducing the exact "not visible" symptom for anyone who hadn't. A one-shot fix (same
  permission prompt already required to *send* an SOS) has no such dependency.
- **`city` itself is untouched** — still required at alert creation (`sosAlertCreateSchema`, now
  also server-side-trimmed so a stored value can't itself carry stray whitespace), still stored,
  still the display fallback everywhere a human-readable location is shown (SMS/WhatsApp/email
  text, both platforms' alert cards). Only *who gets to see the alert while browsing* changed.
- **API.** `GET /api/sos/alerts?lat=&lng=` replaces `?city=`; `400 { error: "LOCATION_REQUIRED" }`
  replaces `CITY_REQUIRED` for non-admin callers missing either. ADMIN behavior is unchanged —
  still sees every active alert network-wide with no location filter at all.
- **Web**: `/dashboard/sos`'s "Active Alerts" tab gate switched from a city text input to a
  "Share my location" button (`navigator.geolocation`, same pattern as `NearbyPartnersPanel.tsx`).
  **Mobile**: the app-bar "Set city" dialog became a "Share my location" action using the same
  `Geolocator` permission flow `SendSosSheet._captureLocation` already uses to send an alert;
  `sosActiveAlertsCityProvider` (`String?`) replaced by `sosActiveAlertsLocationProvider`
  (`({double latitude, double longitude})?`).
- **Consequences.** Backend typecheck (9/9 packages) and vitest (123/123) clean; `flutter analyze`
  clean, `flutter test` all passing (2 new: repository lat/lng query-param encoding, provider
  delegation with the new params). Not done: live-tested with two real devices/accounts in this
  environment — worth the user's own end-to-end smoke test given this is a safety-critical path.

## ADR-043: Membership payment moves from a client-trusted dummy `paymentId` to real, server-verified Razorpay orders

- **Context.** `POST /api/membership/purchase` activated a membership on nothing more than a
  client-supplied `paymentId` string — `PaymentModal.tsx` (web) and `membership_screen.dart`
  (mobile) both ran an explicitly-labeled "simulated checkout" (fake card form, 1.4s delay,
  `DUMMY-<uuid>`), an intentional, documented placeholder (`.docs/PROJECT.md`'s non-goals:
  "Real payment processing (Razorpay is env-documented, not wired)"). Asked to get this properly
  prepared for real Razorpay integration. Found and fixed in the same pass, unrelated to payments
  directly: `/membership`'s active-plan display only ever set `successPlan` in local component
  state right after a purchase completed — reloading the page or just revisiting it later reset
  that to nothing, so someone who'd already paid saw "Get Started" on every plan again as if
  nothing had ever been purchased (`/dashboard/membership`, a separate page, already fetched
  `GET /api/membership/active` correctly — this bug was isolated to the marketing/purchase page).
- **Two-step flow, not a single trusted callback.** `POST /api/membership/checkout` creates a
  Razorpay order first, priced server-side from `MembershipPlan.price` (never a client-supplied
  amount) via the new `RazorpayService.createOrder`. `POST /api/membership/purchase` then
  requires Razorpay's own three-part callback (`razorpayOrderId`/`razorpayPaymentId`/
  `razorpaySignature`) and verifies `HMAC-SHA256(orderId|paymentId, keySecret) === signature`
  (Razorpay's documented algorithm, `timingSafeEqual` — not `===` — since this is exactly the
  kind of secret comparison a short-circuiting string compare can leak through timing) before a
  membership is ever created. The purchase route never trusts what the client *says* Razorpay
  told it; it independently confirms the signature itself.
- **Dev-mode fallback is a server-side gate, not a client opt-out.** `RazorpayService.isConfigured()`
  (`RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` both set) decides which shape `/purchase` accepts — a
  bare `paymentId` only works while Razorpay isn't configured at all. This preserves today's
  simulated-checkout experience exactly as it already worked (this environment has no live
  Razorpay credentials — both env vars stay blank), with zero behavior change until real keys are
  added, but means an old/unpatched client can't keep using the dummy path once they are: the
  moment credentials exist, every purchase requires a real verified signature, automatically, no
  separate migration step or feature flag needed.
- **Web wired end-to-end**: `PaymentModal.tsx` calls `/checkout` first; dev-mode
  (`razorpayConfigured: false`) renders the pre-existing fake card form completely unchanged;
  real mode dynamically loads `checkout.razorpay.com`'s script (new CSP script-src/connect-src/
  frame-src entries, Razorpay's own documented domains) and opens their Checkout modal against
  the server-created order. **Mobile is not wired to real Razorpay in this pass** — doing so
  needs the `razorpay_flutter` plugin, a real native-dependency add (Android/iOS config, similar
  scope to the earlier Google Maps attempt this session before it was swapped for Leaflet), out
  of scope here. Mobile keeps using the simulated flow, which — by the server-side gate above —
  will start failing with a clear `PAYMENT_VERIFICATION_REQUIRED` error the moment real keys are
  configured, not silently. `membership_screen.dart`'s comment documents this explicitly so it
  isn't a surprise later; purchase would need to move to web until mobile gets real checkout.
- **Schema.** `UserMembership.razorpayOrderId String?` (additive, hand-written migration,
  applied — zero drift confirmed), kept alongside the existing `paymentId` for support/
  reconciliation once a purchase is a real, verified payment rather than a dummy string.
- **Consequences.** Cannot be live-tested end-to-end in this environment — no real Razorpay
  account/credentials exist here, so the actual order-creation/checkout-modal/signature-
  verification round trip is unverified beyond code review and the dev-mode path. `.docs/PROJECT.md`'s
  non-goal line updated. Backend typecheck (9/9) and vitest clean after `pnpm install` picked up
  the new `razorpay` dependency.

## ADR-044: Partner "Emergency Assistance Dashboard" — dedicated mobile UI + real SOS eligibility filtering

- **Context.** A logged-in Partner (service-provider) account saw the exact same mobile app as a
  Renter — same 5-tab nav, same generic SOS screen. Asked to give Partners a purpose-built
  Emergency Assistance Dashboard: richer push content, dedicated request/accept/confirm screens, a
  Home with live stats, a role-specific bottom nav (Home/Requests/Active/Messages/Profile), and a
  prominent Available/Offline toggle. Two things found during research reshaped scope:
  1. The "provider accepts → waiting for rider confirmation → rider confirms → assistance
     confirmed" handshake already exists in the backend generically (`SOSAlertResponse`
     OFFERED→ACCEPTED, `SOSSession` ACTIVE→…→COMPLETED). This ADR adds partner-specific
     *presentation* on top of that exact mechanism, not a new state machine.
  2. `resolveServiceProviders()` (`escalation.application.ts`) had a real bug: when the strict
     verified+type-matched partner search came up empty, it broadened to *any* verified partner —
     "better to reach an unverified/general-type partner than nobody." This is exactly why a
     fuel-delivery partner could receive a medical emergency. Removed; this is a genuine
     production behavior fix, not just new UI.
- **Eligibility (fixes the bug above).** `Partner` gains `isAvailable` (default `false` — opt-in,
  no surprise pings for existing partners) and `isGeneralResponder` (default `false`, partner
  self-service via `PUT /api/partner/profile`). New `partnerMatchesAlertType(partner, alertType)`
  (`safety-location/domain/partner-mapping.ts`): categories with a mapped partner type
  (`BIKE_BREAKDOWN/FLAT_TYRE/BATTERY_ISSUE→MECHANIC`, `FUEL_EMPTY→FUEL_DELIVERY`) require a
  type match; categories with no mapping (`ACCIDENT/MEDICAL/LIFE_THREATENING/LOST/OTHER`) require
  `isGeneralResponder`. `resolveServiceProviders` now: `findEligibleForAlert` (25km plain-Haversine,
  same radius/approach as ADR-036/ADR-042) → filter by `partnerMatchesAlertType` → exclude anyone
  already at capacity (1 concurrent active `SOSSession` as helper, via
  `findActiveHelperUserIds`) → **no broaden-on-empty fallback**. `tickEscalation`'s existing
  unconditional `SERVICE_PROVIDERS → ADMIN` timeout advancement still guarantees an alert never
  reaches nobody (ADR-030) — removing the fallback doesn't reopen that gap, it just stops
  papering over "nobody eligible" with "notify someone wrong instead."
  `offerHelp` (`session.application.ts`) gained an additive `opts.requireAvailableAndCapacity`
  flag — existing renter/nearby-rider callers pass nothing and are fully unaffected; the
  `POST /api/sos/alerts/[id]/offer` route now passes it when `session.user.role === "PARTNER"`,
  belt-and-suspenders against a partner's own client racing the dispatch-side filter.
- **Push content.** `dispatchToRecipient` (`fan-out.application.ts`) branches by
  `recipient.role === "SERVICE_PROVIDER"`: title `"🚨 Emergency Assistance Needed"`, body
  `"<Category> reported near you\n📍 <distance> away\n<city>"` (new `humanizeSosType()`
  Title-Case helper). Renter/nearby-rider push copy is unchanged. `resolveServiceProviders` now
  also returns `distanceMeters` per recipient for the first time (previously unset), which is
  what makes distance appear in the notification body.
- **New read model, not new lifecycle.** `partner-dashboard.application.ts` (new, kept separate
  from `session.application.ts` deliberately — this is a read model, not offer/session state):
  `getDashboard` (active/today/completed/rating, composing the previously-unexposed
  `emergencyResponseCount`/`helperRatingAvg`/`helperRatingCount` reputation fields),
  `listNearbyOpenRequests` (eligible + open + unassigned alerts within 25km),
  `listActiveAssistance` (this partner's current `SOSSession`s as helper). New routes:
  `PATCH /api/partner/availability`, `GET /api/partner/sos/{dashboard,nearby,active}` — all
  `requireRole("PARTNER")`.
- **Mobile: role branch, not a parallel route tree.** `app_router.dart` watches
  `authControllerProvider.select((s) => s.user?.role == 'PARTNER')` and branches only the `/` and
  `/sos/:id` builders (`PartnerHomeScreen`/`PartnerSosRequestScreen` vs
  `HomeScreen`/`SosDetailScreen`), plus two new routes (`/partner/requests`, `/partner/active`)
  inside the existing `ShellRoute`. `app_shell.dart` picks between two tab sets and renders the
  new `PartnerAvailabilityBanner` (🟢 AVAILABLE / ⚫ OFFLINE) persistently above the body on every
  partner screen — deliberately not confined to Home, since offline is exactly the state where a
  partner most needs a constant reminder they won't be paged. `partner_sos_request_screen.dart`
  derives its Needs-response/Waiting-for-rider/Confirmed/Unavailable state entirely from the same
  `sosAlertDetailProvider`/`sosOffersProvider` `sos_detail_screen.dart` already polls — zero new
  polling, zero risk of drifting from what a rider/nearby-helper sees for the same alert.
  `sos_detail_screen.dart` itself is unmodified (only its private `_typeLabels` map was hoisted
  into `sos_model.dart`'s shared `sosTypeLabels`, reused by both screens).
- **Consequences.** Backend: `pnpm turbo run typecheck` (9/9) and `pnpm exec vitest run`
  (124/124, including a new test asserting a `FUEL_DELIVERY`/non-general-responder partner is
  never dispatched a `MEDICAL`/`ACCIDENT` alert) clean; migration applied, zero drift. Mobile:
  `flutter analyze` clean, `flutter test` passing. Not done: live two-account smoke test (a
  MECHANIC partner should not receive a MEDICAL alert unless `isGeneralResponder` is on) — same
  "worth the user's own end-to-end test" caveat every SOS-dispatch change this session has
  carried. Existing partners all start `isAvailable: false` — they will receive zero SOS pings
  until they open the app and flip the toggle on, a deliberate rollout choice, not a bug.

## ADR-045: SOS audit remediation — PII redaction, persisted decline, web Partner Dashboard, rider SOS opt-out

- **Context.** A capability audit of the SOS system (ADR-028 through ADR-044) found the core
  offer/accept/session/escalation lifecycle solid but flagged concrete gaps: any member within
  browse radius could see a reporter's exact phone/email/GPS before anyone was assigned; a
  service provider declining a request had no server-side effect (pure local UI dismissal); the
  Partner Emergency Assistance Dashboard (ADR-044) existed on mobile only; and a rider had no way
  to stop being paged for SOS without also going invisible to their own "share my location"
  reciprocity. This ADR closes exactly those gaps. **One item in the audit was itself wrong**,
  corrected here: offer auto-expiry-on-accept was already implemented (`acceptOffer` in
  `sos-session.repository.ts` already flips every other `OFFERED` response on an alert to
  `EXPIRED` inside the same transaction that assigns the helper) — no code changed for that part,
  only a regression test added to lock it in.
- **PII redaction.** New `packages/services/.../domain/pii-redaction.ts`: `isPrivilegedViewer`
  (reporter, assigned helper, or admin) and `redactAlertForViewer`, applied by
  `sos.application.ts`'s `getActiveAlerts`/`getAlertById` — both now take a required
  `viewer: {userId, isAdmin}` and null `userPhone`/`userEmail`/`latitude`/`longitude`/
  `placeName`/`area`/`formattedAddress` for anyone else. `city` and a newly-added
  `distanceMeters` (the Haversine distance `getActiveAlerts` already computed for radius
  filtering, previously discarded before returning) stay visible so a redacted list is still
  usable for deciding whether to respond. A new `RawSOSAlertDTO` type (same module) represents
  the always-non-redacted shape every internal consumer (dispatch, sessions, the partner
  dashboard) actually works with — the public `SOSAlertDTO`'s `userEmail`/`latitude`/`longitude`
  became nullable to represent the redacted wire shape, and this split keeps that nullability
  from leaking into code that never sees a redacted alert.
- **Persisted decline.** New `SOSResponseStatus.DECLINED` enum value — a responder's own
  "not interested" signal, written via `session.application.ts`'s new `declineAlert` into the
  same `SOSAlertResponse` table offers already use (same `[alertId, responderId]` uniqueness,
  same repository file). New `POST /api/sos/alerts/[id]/decline`. Declining never notifies the
  reporter or writes a timeline event — deliberately a private signal, matching what silently
  not-offering already meant, just now remembered so `listNearbyOpenRequests` (the partner
  "Nearby Requests" list) excludes it going forward via a new `findRespondedAlertIds` batch
  lookup.
- **Real bug found and fixed while wiring decline into mobile/web parity, not part of the
  original audit list.** `partner_sos_request_screen.dart`'s "waiting for rider" state was
  derived from `GET /api/sos/alerts/[id]/offers` — but that route is reporter/admin-only
  (`403 FORBIDDEN` for anyone else), so a partner could never actually detect their own pending
  offer through it; the screen was silently stuck showing "Needs Response" forever after a
  successful accept. Fixed by tracking the offer locally from `offerHelp`'s own response instead
  (the same pattern `sos_detail_screen.dart` already used, for the same reason) — applied on both
  mobile and the new web page from the start.
- **Web Partner SOS Dashboard.** New `/partner/sos` (availability toggle, stats, nearby/active
  previews) and `/partner/sos/[id]` (Accept/Decline → Waiting → Confirmed → Unavailable) pages —
  a separate page tree from `/partner/*`'s existing pages and from the generic
  `/dashboard/sos/[id]`, not a modification of either, mirroring mobile's own strategy of a
  dedicated screen rather than touching the generic rider-facing flow. Zero new backend routes:
  reuses the 4 existing ADR-044 `/api/partner/*` routes as-is, plus the new decline route above.
  New `PartnerAvailabilityToggle`/`ReceiveSosAlertsToggle` components mirror the existing
  `RiderLocationToggle`'s fetch/PUT/button pattern; styling reuses `/dashboard/sos*`'s existing
  Tailwind classes (`red-500`/`#ffaa00`/`bg-accent`/`text-success`) — no new design tokens.
- **Rider SOS opt-out.** New `RiderLocation.receiveSosAlerts Boolean @default(true)` — sibling
  column to the existing `sharingEnabled`, same model, same 1:1-with-user shape. **Default `true`**
  (the opposite of ADR-044's `Partner.isAvailable` default-`false`) because every existing rider
  already receives SOS pings today; defaulting `false` would silently cut off dispatch for the
  whole existing user base, which nothing asked for. Enforced inside `findNearbyAroundPoint`'s
  raw SQL (`rider-location.repository.ts`) as a second, independent `AND` clause alongside
  `sharingEnabled` — `escalation.application.ts` needed no changes, it just keeps consuming
  whatever the port returns. Deliberately does **not** affect `findNearby`/browsing nearby riders
  — being pageable for emergencies and being browsable for company are different concerns. New
  `GET/PUT /api/rider-location/sos-opt-out`, new `ReceiveSosAlertsToggle` (web, on
  `/dashboard/settings`) and a second `Switch` row on `nearby_riders_screen.dart` (mobile),
  alongside — not replacing — the existing sharing toggle.
- **Tests.** New `packages/services/.../safety-location.e2e.test.ts` — full-flow tests (create →
  dispatch → offer → accept → complete → resolve chained in one test, against stateful in-memory
  port fakes, not one-off per-function mocks) covering rider→rider, rider→service-provider,
  provider eligibility, accept/reject, multiple responders + assignment locking, decline, PII
  redaction by viewer, full session completion, and escalation tier ordering. This repo has no
  Playwright/Cypress/browser-test harness anywhere (checked before writing these) — Vitest
  against mocked ports is the only test paradigm that exists here, so "end-to-end" here means
  full-flow application-layer tests, not browser tests; introducing a browser-test harness was
  out of scope. These tests prove the *application layer's* orchestration is correct, not that
  the real Postgres transaction inside `acceptOffer` is race-safe under genuine concurrency (that
  property is already implemented and untouched here; verifying it independently would need a
  real-database integration test this repo doesn't currently support).
  **Found and fixed a real bug in the test suite itself while writing these**: importing
  `sampleAlert`/`emptyRepos`/etc. directly from `safety-location.test.ts` caused Vitest to
  re-execute that file's entire existing suite as a side effect of the import, corrupting shared
  mock-call bookkeeping across the two "runs" (2 spurious failures). Fixed by extracting those
  factories into a new non-test `safety-location.test-support.ts` (not `*.test.ts`, so Vitest
  never treats it as its own suite) that both test files import from instead; each test file
  keeps its own `vi.mock(...)` calls, since Vitest only hoists/applies those when called directly
  in the file that needs them.
- **Consequences.** Backend: `pnpm turbo run typecheck` (9/9) and `pnpm exec vitest run`
  (133/133, 15/15 files) clean; 2 new hand-written migrations applied, zero drift; OpenAPI
  inventory regenerated (125→127 routes). Mobile: `flutter analyze` clean, `flutter test` (110/110)
  passing — no new mobile-side tests were required since the changed logic is entirely
  server-side; the null-safety ripple through `SOSAlert.latitude`/`longitude`/`userEmail` and the
  decline wiring were verified by the existing suite plus `flutter analyze`. Not done, same
  caveat as every SOS-dispatch change this session: a live two-account smoke test (confirm a
  non-assigned browser truly can't see phone/email/exact coordinates; confirm an opted-out rider
  genuinely stops receiving SOS pushes).

## ADR-046: Service Provider registration/dashboard audit — mobile role staleness, unguarded Rider surfaces

- **Context.** A user-reported audit: a brand-new phone number couldn't register as a Service
  Provider, and once registered, Partners were seeing the Rider's Red/Amber SOS-creation UI
  instead of the Partner Dashboard built for exactly that in ADR-044/045. Both symptoms traced to
  gaps that predate this ADR, not the ADR-044/045 dashboard work itself, which was already correct
  where it was reachable.
- **Root cause 1 (mobile, the actual registration bug).** `PATCH /api/user/complete-phone-signup`
  correctly flips the new account's DB role `RENTER -> PARTNER`, but `signup_screen.dart`'s
  `_verify()` never refreshed the app's own `authControllerProvider` state afterward — it kept the
  `role: RENTER` snapshot from the OTP-verify response a moment earlier (every brand-new account
  starts `RENTER` before the role step runs). `app_router.dart`'s `isPartner` branch (Home,
  bottom-nav tab set, `/sos/:id`) reads that same local state, not the DB, so a freshly-registered
  Partner kept seeing the full Rider experience — Home, tabs, and (via the unbranched `/sos` route,
  root cause 2) the Red/Amber creation screen — until an unrelated `refreshSession()` call
  happened to fire (only wired into `partner_onboarding_screen.dart`'s save path, and only when the
  "Full name" field was non-empty) or the app restarted. Fixed: `signup_screen.dart` now calls
  `refreshSession()` unconditionally right after `completePhoneSignup` succeeds; the onboarding
  save path's own `refreshSession()` call is now also unconditional (previously gated on `name`
  being non-empty), as defense-in-depth for the same screen's reuse as a profile editor (see below).
  This is why "the role wasn't set correctly" appeared to be true from the UI even though the
  server-side role assignment (`UserService.completePhoneSignup`) was, and remains, correct.
- **Root cause 2 (mobile, defense-in-depth).** `app_router.dart` branched `/` and `/sos/:id` by
  role (ADR-044) but left the bare `/sos` route — the Rider SOS *creation* screen
  (`SosScreen()`) — unbranched. Not reachable from any Partner-side nav/button today, but reachable
  via a typed URL, a stale bookmark, or `notification_deep_link.dart`'s own `alertId == null`
  fallback. Fixed: branched the same way, routing a Partner to `PartnerRequestsScreen` instead.
- **Root cause 3 (web, defense-in-depth).** `middleware.ts` gated `/partner` and `/admin` against
  the wrong role but never gated `/dashboard` — the Rider dashboard, including SOS creation at
  `/dashboard/sos` — against `PARTNER`. Not reachable from the Partner-aware `Navbar.tsx` (its
  "Dashboard" link is already role-correct) under normal use, but reachable directly, e.g. the
  homepage Hero's SOS CTA (unconditional, any logged-in role) or a bookmark. Fixed: `PARTNER`
  visiting any `/dashboard/*` path is now redirected to `/partner`, mirroring the existing
  `isPartnerRoute`/`isAdminRoute` pattern. ADMIN is deliberately exempt (unchanged — admins get the
  Rider experience outside `/admin` by existing design, see `lib/role.ts`).
- **Root cause 4 (backend authorization gap, both platforms).** `GET/POST /api/sos/alerts` — the
  Rider SOS browse/create surface — only ever checked `requireMembership()`, with no role
  exclusion. A Partner account could create or browse the unfiltered Rider SOS feed by calling the
  API directly, bypassing every UI-level separation above. Fixed: both methods now 403 a `PARTNER`
  caller. Confirmed safe to add: the Partner Dashboard (web `/partner/sos*`, mobile
  `partner_dashboard/*`) never calls this bare route — it uses `/api/partner/sos/*` for
  listing/stats and the singular `GET /api/sos/alerts/[id]` (untouched) plus `/offer`/`/decline`
  for the accept flow, all left exactly as they were.
- **Confirmed already correct, no change needed.** SOS eligibility filtering
  (`partnerMatchesAlertType`, verified/available/capacity/radius — ADR-044) — a Service Provider
  already only ever sees eligible requests via `/api/partner/sos/nearby`. `/partner/*` (web) and
  the mobile Partner tab set/availability banner were already correctly role-gated server- and
  client-side. Existing-Partner login (web and mobile) was already correct — an existing account's
  OTP-verify response already carries its real DB role, so there was never a staleness window
  there; only the brand-new-signup path (role changes *during* the session) was affected.
- **Partner Profile parity (the session's other ask).** Web's Partner Profile section already had
  everything asked for — Notifications (global bell), business-details edit-and-save
  (`/partner/settings` → `PartnerSettingsForm.tsx`, reusing the same `PartnerBusinessFields` the
  signup/onboarding forms use). Mobile's `ProfileScreen` was shared, unbranched, and Rider-only
  (Rider Details/Wishlist/Membership/Service-Providers tiles, no business-profile editor at all)
  — a Partner had no way to fix their shop details after onboarding short of re-running onboarding
  itself, which didn't exist as a re-entrant flow. Fixed: `ProfileScreen` now branches into
  `_RiderProfileSection`/`_PartnerProfileSection`; the Partner section adds a "Business Profile"
  tile (verification-status subtitle) that reuses `PartnerOnboardingScreen` as an editor —
  `initialProfile` (new, optional) pre-fills it from `GET /api/partner/profile` and swaps its
  copy/navigation (`Save changes` + pop, vs. `Save & continue` + go-home) into edit mode, the same
  reuse pattern web's own `/partner/settings` already established (one form, two callers). No new
  backend route: same `PUT /api/partner/profile` onboarding always used.
  `PartnerProfileSummary` (mobile) widened from a 5-field dashboard-only summary to mirror
  `PartnerProfileDTO` in full, since the edit form needs the fields the dashboard never read
  (city/address/contacts/government ID) — the server already returned them, only the mobile model
  hadn't caught up. The persistent `PartnerAvailabilityBanner` (ADR-044) already covers
  Available/Offline from every partner screen, so it wasn't duplicated into Profile too.
- **Explicitly not changed.** The `/welcome -> /login -> "no account, sign up instead" -> /signup`
  detour (ADR-014, both platforms) for a genuinely new number was investigated and found to work
  correctly end-to-end (the `selectedRole` cookie/provider survives the detour) — confusing on
  first encounter, but not a functional bug, and not touched here to avoid re-litigating an
  explicit prior product decision. SOS business logic (eligibility, escalation, offer/accept/
  session lifecycle) is untouched — every fix above is an authorization/state-freshness gap around
  that logic, not a change to it. The Rider flow is untouched: no Rider-facing file was modified
  except adding one role-aware branch to a Partner/Admin-only middleware check and one notification
  link (both no-ops for Rider sessions).
- **Consequences.** Backend: `pnpm turbo run typecheck` (9/9) and `pnpm exec vitest run`
  (133/133, 15/15 files) clean, no schema changes. Mobile: `flutter analyze` clean (0 issues),
  freezed/json codegen regenerated for the widened `PartnerProfileSummary`. Not done: a live
  two-account test actually walking a brand-new number through registration on a real device —
  same caveat as every prior SOS/Partner change in this project; verify this one especially
  closely given it's precisely the flow that was reported broken.

## ADR-046b: Rider ⇄ Service Provider dual capability — one account, application/verification workflow

- **Context.** `User.role` was a single exclusive enum (`RENTER | PARTNER | ADMIN`).
  `UserService.becomePartner` atomically flipped `role: RENTER → PARTNER` **and** instantly
  granted full Partner capability in the same call, refusing outright if the account was already
  `PARTNER`. A Rider who became a Partner stopped being a Rider — lost `/dashboard`, got bounced
  by ADR-046's middleware gate — with no review step and no way back. Required instead: one
  account, Rider capability always on, Service Provider capability layered on top only after
  admin approval, switchable, never destructive of the other.
- **Three concerns, previously conflated into one field, now separated.**
  1. **Account tier** — `User.role` (`RENTER`/`ADMIN`), untouched, still exclusive. `PARTNER`
     remains a valid enum value (Postgres enum values are awkward to drop and nothing needs it
     gone) but is retired as a *meaning* — new applications never set it, and the migration
     backfills every existing `PARTNER`-role account back to `RENTER`.
  2. **Partner capability** — new `Partner.verificationStatus PartnerVerificationStatus` (`DRAFT
     | PENDING_VERIFICATION | MORE_INFORMATION_REQUIRED | APPROVED | REJECTED | SUSPENDED`;
     `NOT_APPLIED` is never stored — synthesized at the API boundary when no `Partner` row
     exists at all). `Partner.isVerified` is kept (not replaced) and stays in sync — `true` iff
     `verificationStatus === APPROVED`, written in the same transaction as every status change —
     specifically so every pre-existing SOS-eligibility/nearby-partner query that already read it
     needed **zero changes**. New `User.partnerStatus PartnerVerificationStatus?`, a denormalized
     copy registered as a Better Auth `additionalFields` entry exactly like `role`/`accountStatus`
     (`packages/auth/src/server.ts`), so `session.user.partnerStatus` is cheaply available to
     every route guard and to `apps/web/middleware.ts` without a join.
  3. **Active UI mode** — which dashboard (`/dashboard` vs `/partner`) a *capable* account
     currently wants to see. Reused, not duplicated: web's pre-auth `selectedRole` cookie
     (`lib/role.ts`, previously only "which forms does /signup show") now doubles as the
     post-auth mode switch; mobile's equivalent moved from an ephemeral `StateProvider` to a
     persisted `AppPreferences.activeMode` (`shared_preferences`, same pattern as
     `hasSeenIntro`). **Security principle, enforced throughout:** mode is client-supplied and
     fine for *routing* (which screen renders, where a redirect lands) but never trusted for
     *authorization* — every real access decision re-checks server-verified `partnerStatus`.
- **Application/verification workflow (self-service side).** `PUT /api/partner/profile`'s guard
  changed from `requireRole("PARTNER")` to `requireSession()` — any account can start a DRAFT;
  writable only while `DRAFT|MORE_INFORMATION_REQUIRED|REJECTED` (409
  `NOT_EDITABLE` otherwise, via `partnerRepository.upsertPartnerProfileIfEditable`). New
  `POST /api/partner/application/submit` (`DRAFT|MORE_INFORMATION_REQUIRED →
  PENDING_VERIFICATION`, validates business name/type/city present) and
  `POST /api/partner/application/reapply` (`REJECTED → DRAFT`, clears the rejection reason,
  keeps every field as an editable starting point). New `GET /api/partner/application`
  (session-only, works for every state including `NOT_APPLIED`) is the one read both platforms'
  "Become a Service Provider" screens poll.
- **Admin verification workflow.** `PATCH /api/admin/partners/[id]` replaced its old
  `{isVerified: boolean}` toggle with `{action: "APPROVE"|"REJECT"|"REQUEST_INFO"|"SUSPEND"|
  "RESTORE", reason?}` — `adminRepository.transitionPartnerVerification` validates the transition
  against the current status (409 if illegal, mirroring the transactional-status-check style
  `sos-session.repository.ts` already established), writes `verificationStatus`/`isVerified`/
  `reviewedAt`/`reviewedByUserId`/`reviewNote` and syncs `User.partnerStatus` in one
  transaction, fires an applicant notification (4 new `NotificationType` values —
  `PARTNER_APPLICATION_APPROVED|REJECTED|INFO_REQUESTED|SUSPENDED` — through the existing
  `NotificationService.notify()`, reached via a new `AdminNotificationPort`/adapter following the
  same cross-module pattern `trust-safety`'s `TrustNotificationPort` already uses), and the route
  still calls the existing `logAdminAction()` for the audit trail — **no new table**; `AuditLog`'s
  freeform `action`/`metadata` already fit. New `GET /api/admin/partners/[id]` (detail: profile +
  owning user + that `AuditLog` slice as "verification history" — `AuditLog.userId` has no FK, so
  actor names are resolved via a small batched follow-up `User` lookup, not an `include`). New
  `/admin/partners/[id]` page renders the state-appropriate action buttons with a reason-prompt
  modal for every action but `APPROVE`.
- **Authorization.** New `evaluatePartnerCapability` in `identity-access`'s
  `access.application.ts` (`SessionSnapshot` gained `partnerStatus`), mapped by new
  `requireApprovedPartner()` (`apps/web/lib/require-role.ts`) — replaces every
  `requireRole("PARTNER")` under `/api/partner/**` (9 route files) and the `/partner/*` layout
  gate. `apps/web/middleware.ts`: `/partner/*` now hard-gates on server-verified
  `partnerStatus === "APPROVED"` (capability, not role); `/dashboard/*` redirects away only when
  `activeMode === "PARTNER"` **and** capable (UX routing, not a security gate — a dual-capability
  account in Rider mode is completely unaffected); entering either section while capable
  implicitly syncs the mode cookie to match, same as the explicit "Switch Mode" control.
  **`forbidPartner()`, added in ADR-046 to block Partners from `/api/sos/alerts`, is removed** —
  under dual-capability there's no such thing as an account with no Rider standing, so a capable
  Service Provider must still be able to raise/browse their own SOS as a Rider; the Partner
  Dashboard already never links there. **Correctness fix, required, not optional:**
  `POST /api/sos/alerts/[id]/offer`'s `opts.requireAvailableAndCapacity` gate changed from
  `session.user.role === "PARTNER"` to `session.user.partnerStatus === "APPROVED"` — without this,
  every backfilled ex-`PARTNER` account (now `role: RENTER`) would have silently skipped the
  stricter verified/available/type/capacity gate the moment the migration landed, applied
  regardless of the caller's mode preference since a capable account offering help is always held
  to the partner-grade bar.
- **Migration & backfill (one PR, additive + one data backfill).** New migration
  `20260809120000_partner_capability_model`: `PartnerVerificationStatus` enum, `Partner` gains
  `verificationStatus`/`rejectionReason`/`reviewNote`/`submittedAt`/`reviewedAt`/
  `reviewedByUserId`/`profilePhotoUrl`/`shopPhotoUrls`/`identityDocumentUrl`/
  `businessDocumentUrl`, `User` gains `partnerStatus`, `NotificationType` gains the 4 new values.
  Backfill: every existing `Partner` row gets `verificationStatus = isVerified ? APPROVED :
  PENDING_VERIFICATION`; every `PARTNER`-role `User` gets `role = RENTER` and `partnerStatus`
  synced to match — existing partners keep full capability and their verified state, and regain
  Rider access. **Not applied to the live database in this session** — written and reviewed only;
  applying a migration that rewrites existing account roles/data warrants the user's own
  go-ahead, consistent with how prior data-mutating migrations in this project were handled.
- **Web UI.** New `/dashboard/become-provider` (single entry point, renders by `status`: intro +
  form for `NOT_APPLIED`/`DRAFT`/`MORE_INFORMATION_REQUIRED`, read-only status for
  `PENDING_VERIFICATION`, reason + re-apply for `REJECTED`, reason-only for `SUSPENDED`, redirects
  to `/partner` once `APPROVED`) — reuses `PartnerBusinessFields`, the same form
  signup/onboarding/settings already use. Linked from `dashboard/layout.tsx`'s nav and from
  `dashboard/settings`, replacing the old `BecomeServiceProviderAction` component (deleted — it
  called the now-retired `POST /api/user/become-partner`, a sign-out-and-reverify instant
  upgrade). Mode switch added to `Navbar.tsx`'s user dropdown (`switchActiveMode()`, new server
  action in `role-actions.ts`, server-verifies capability before allowing `PARTNER` mode).
  `/welcome`→`/signup`→`/login` are otherwise unchanged mechanically — picking "Service Provider"
  no longer calls anything that flips role, it only seeds which onboarding path the client
  redirects to post-verify. `partner-onboarding/page.tsx` (the signup-time form) now submits for
  verification and lands on the status page instead of redirecting straight to the
  (now capability-gated) `/partner`. `PATCH /api/user/complete-phone-signup` dropped its
  `becamePartner` role-upgrade branch entirely — a brand-new phone-OTP account is always
  `RENTER`, full stop.
- **Mobile.** New `become_provider_screen.dart` mirrors the web page's state machine, reusing
  `PartnerOnboardingScreen` (already reusable as an edit form via `initialProfile` since ADR-046)
  for the field-editing step; its create-mode save now routes to `/become-provider` instead of
  Home. `profile_screen.dart`: Rider section gains a "Become a Service Provider" tile (hidden once
  approved); a mode-switch button appears whenever `partnerStatus == 'APPROVED'`.
  `app_router.dart`/`app_shell.dart` swap `isPartner` from `user?.role == 'PARTNER'` to
  `resolveActiveMode(partnerStatus, storedMode) == 'PARTNER'`. New `PartnerHistoryScreen`
  (`/partner/history`, linked from Active screen's app bar) for Completed Assistance/Assistance
  History, backed by the new `GET /api/partner/sos/history`.
- **Explicitly deferred, not built this pass.** Identity/business document and shop-photo
  *uploads* — the schema/validation/DTOs accept the URLs (`profilePhotoUrl`, `shopPhotoUrls`,
  `identityDocumentUrl`, `businessDocumentUrl`, meant to reuse the existing image-only
  `POST /api/upload`) but neither platform's application form has upload UI wired to them yet;
  the admin detail page already renders links for these fields whenever they're present. No new
  mobile-side unit tests were added for the new repository methods (`getApplication`/
  `submitApplication`/`reapply`) — covered by `flutter analyze` clean + full-suite pass, not
  dedicated coverage.
- **Consequences.** Backend: `pnpm turbo run typecheck` (9/9), `pnpm exec vitest run` (133/133,
  15/15 files) clean; OpenAPI inventory regenerated (127→130 routes: +4 new
  `/api/partner/application*`/`/api/partner/sos/history`, −1 retired `/api/user/become-partner`,
  net +3 plus the pre-existing `GET /api/admin/partners/[id]`). Mobile: `flutter analyze` clean
  (0 issues), `flutter test` (110/110), freezed/json codegen regenerated for `UserModel`
  (`partnerStatus`), `PartnerProfileSummary` (full `PartnerProfileDTO` mirror), new
  `PartnerApplication`/`PartnerHistorySession` models. **Not done**: the migration has not been
  applied to any live database in this session (see above) — nothing in this ADR is live until
  that happens; a full two-account walk (apply → admin approves/rejects → mode switch → confirm
  neither capability is ever lost) on a real deployment, same caveat as every prior SOS/Partner
  change in this project.

### Follow-up: mobile mode-switch tightened to match web's server-verified authorization

- **Gap.** Mobile's `switchActiveMode()` flipped the local mode straight from whatever
  `partnerStatus` happened to already be cached, with no fresh server check — unlike web's
  `switchActiveMode()` server action, which re-reads `session.user.partnerStatus` via a fresh
  `getServerSession()` before allowing `PARTNER` mode. Every actual Partner-only *API call* was
  always safe (each one re-checks capability server-side independently), but the mode-switch
  action itself — the thing that decides which 5-tab set renders — trusted a value that could be
  stale (e.g. an admin suspends the account mid-session; the device hasn't refreshed yet).
- **Fix.** `switchActiveMode(ref, mode)` now, when switching *to* `'PARTNER'`, calls
  `AuthController.refreshSession()` first — the same `GET /api/auth/get-session` Better Auth
  endpoint web's `getServerSession()` reads, so this is the same authorization source, not a
  parallel one. That single field (`partnerStatus === 'APPROVED'`) is sufficient proof of
  authenticated + has a Partner row + approved + not suspended/rejected, since
  `transitionPartnerVerification` is the only writer and those are the only states that value can
  hold. Returns a `SwitchModeResult` (`success | notApproved | networkError`) instead of `void`:
  the local mode/persisted preference only ever change on `success`; `notApproved` routes to
  `/become-provider`; `networkError` leaves the mode untouched and surfaces a retry message.
  Switching back to `'RIDER'` is unchanged — no server round-trip, since every account already
  has baseline Rider capability.
- **Already-correct, confirmed not new work.** `resolveActiveMode(partnerStatus, storedMode)`
  already ignored a stored `'PARTNER'` preference whenever `partnerStatus` wasn't `APPROVED` —
  so a since-suspended/rejected account that still has `storedMode: 'PARTNER'` on disk
  auto-demotes to Rider tabs the moment `partnerStatus` gets refreshed (which the tightened
  switch path now guarantees happens on every attempt to switch into Partner mode). New tests:
  `test/features/auth/role_provider_test.dart` (6 cases — NOT_APPLIED/DRAFT/PENDING/
  MORE_INFO/REJECTED all resolve RIDER, APPROVED respects/defaults correctly, SUSPENDED demotes).
- **Not automated-test-covered**: `switchActiveMode`'s async orchestration itself (the
  `AuthController.refreshSession()` call + result branching) — exercising it would need mocking
  `AuthController`'s full dependency graph (repository + push service); verified by direct code
  trace instead of a harness built for this one function. `flutter analyze` clean, full
  `flutter test` suite (116/116 — 110 pre-existing + 6 new) passing.

## ADR-047: ADR-046b migration applied live; orphaned-account repair; fixed-number OTP bypass; 5 seed personas

- **Context.** A request to "correct the Service Provider model" turned out, on inspection, to
  already be correctly designed and built — ADR-046b landed the exact one-account
  Rider+Service-Provider dual-capability model two days earlier, confirmed still intact at `HEAD`
  (three intervening commits touched SOS internals/mobile files, never reverted it). What remained
  was closing the gap between "designed and built" and "live and testable": the migration had
  never been applied, `seed.ts` still contradicted the model it was meant to demonstrate, and no
  test-OTP mechanism existed for the spec's `TEST_RIDER_PHONE`/`TEST_SERVICE_PROVIDER_PHONE`
  requirement.
- **Migration applied — and found already applied.** Running `prisma migrate status` reported
  "up to date"; querying `_prisma_migrations` directly showed
  `20260809120000_partner_capability_model` had a real `finished_at` (2026-08-09T17:55:47Z) — it
  had already been run in an earlier session, just never marked as such in `TASKS.md`/ADR-046b
  (both said "not applied," and this ADR's own predecessor entry above has been corrected in
  place rather than left stale).
- **Bug found that the migration's own backfill couldn't have caught.** ADR-046b's backfill
  UPDATE only reaches `User` rows with a matching `Partner` row (`WHERE p."userId" = u."id" AND
  u."role" = 'PARTNER'`). Querying live data turned up 8 accounts with `role: PARTNER` and **no**
  `Partner` row at all — 7 real phone-signups (`phone-XXXXXXXXXX@bikie.local`, consistent with
  earlier dev/test sessions on this pre-launch app) plus the seeded `partner@bikie.app`. These
  were never reachable by the backfill's join and were left stranded: legacy role, `partnerStatus:
  null`, no `Partner` row to build an application on top of. Repaired (explicit user go-ahead,
  separate from the pre-approved migration itself) with a one-off `role → RENTER` UPDATE scoped
  exactly to that `LEFT JOIN ... WHERE Partner.id IS NULL` set — matching what ADR-046b's own
  migration would have produced had a `Partner` row existed. No `Partner` row was invented for
  them; they simply regain a clean `NOT_APPLIED` starting point.
- **`seed.ts` had the identical bug ADR-046b was written to prevent.** Line 69 still did
  `data: { role: "PARTNER" }` for the demo partner account with no `Partner` row created —
  contradicting ADR-046b's own schema comment that `PARTNER` is a legacy value no longer assigned.
  Fixed, and used as the seed vehicle for the spec's 5 required test personas rather than adding
  5 parallel new accounts: `admin@bikie.app` (Admin, unchanged) and `rider@bikie.app` (plain
  Rider, unchanged) already covered 2 of the 5; `partner@bikie.app` became the **Verified Service
  Provider** persona (`Partner.verificationStatus: APPROVED`, `isVerified: true`, `isAvailable:
  true`, `isGeneralResponder: true` — SOS-eligible out of the box); two new accounts,
  `provider-draft@bikie.app` and `provider-pending@bikie.app`, cover the **Draft** (profile
  created, capability active, nothing submitted — the spec's "active without verification" rule)
  and **Pending Verification** states respectively.
- **Fixed-number OTP bypass (`TEST_RIDER_PHONE`/`TEST_SERVICE_PROVIDER_PHONE`/`TEST_OTP`),
  backend-only by explicit user decision.** New `identity-access/domain/test-otp-bypass.ts`:
  `isTestOtpBypassEnabled()` is a hard `NODE_ENV !== "production"` check with no override;
  `isTestBypassPhoneNumber()` matches against comma-separated lists in either env var (E.164
  normalized via the existing `toE164Phone`); `matchesTestOtpCode()` compares against a single
  `TEST_OTP`. Wired into two places: `otp-verify.application.ts`'s `verifyLoginOtp` checks this
  *before* the existing `otpEcho.recall()` dev-bypass — a match returns immediately (success or
  failure) without ever calling `msg91NativeOtp.verify`/`msg91WidgetVerify`, so a wrong-code guess
  against a test number can never fall through and spend a real MSG91 verification attempt.
  `otp-send.application.ts`'s `sendNativeLoginOtp` (mobile's native send path) skips MSG91 for a
  test number entirely and returns `{ ok: true, provider: "test-bypass" }` — no `DevOtpStore`
  round-trip needed since the code is fixed and already known. **Deliberately independent of
  `SHOW_OTP_TOAST`/`DevOtpStore`**: that mechanism generates a random per-session code for manual
  toast-based QA; this one is a fixed, predictable credential for named personas in automated/API
  testing — different purpose, same production-lockout guarantee.
  **Web UI intentionally left untouched** (explicit user decision): making the browser login page
  itself accept these numbers would require the client bundle to know the test phone list (even
  dead-code-eliminated in production builds via a `NODE_ENV` check), which was judged unnecessary
  surface for a testing convenience — mobile app and direct API/curl calls already exercise the
  same shared `POST /api/auth/phone-number/verify` endpoint MSG91-free. Continues through the
  *normal* `signUpOnVerification`/`callbackOnVerification` path unchanged, so a test number's
  first login genuinely creates/logs in an ordinary `User` row exactly as a real OTP verification
  would — no separate account type, no bypassed authorization rule.
- **Verified live, not just unit-tested.** Started a real dev server against the live Neon DB and
  drove the full flow with `curl`: brand-new signup via `TEST_RIDER_PHONE` + fixed `TEST_OTP`
  (skips MSG91, creates an ordinary `RENTER`), re-login with the same number (same `User.id`,
  confirming it's a login not a re-signup), `TEST_SERVICE_PROVIDER_PHONE` signup → `GET
  /api/partner/application` (`NOT_APPLIED`) → `PUT /api/partner/profile` (creates `DRAFT`, no
  membership/verification required, confirming spec's "active without verification" rule) → `POST
  /api/partner/application/submit` (`PENDING_VERIFICATION`) → a verified-only route
  (`PATCH /api/partner/availability`) correctly rejecting with `PARTNER_NOT_APPROVED` → admin
  email/password login → `PATCH /api/admin/partners/[id]` `{action: "APPROVE"}` → the same
  session (no re-login) immediately passing the previously-rejected availability call. This
  confirms sections 4/6's core rule end-to-end: profile creation/submission needs no verification,
  a named high-trust action does, and approval takes effect on the existing session.
- **Explicitly out of scope, by explicit user decision.** Document/shop-photo upload UI (ADR-046b
  already deferred this; fields exist, no widget on either platform — unchanged). Live two-device
  SOS fan-out / mode-switch-UI / availability-affects-dispatch testing — same caveat as every
  prior SOS-related ADR in this project, not verifiable without a real browser/device session.
- **Consequences.** `pnpm turbo run typecheck`: 8/9 packages clean (`@bikie/services` has one
  pre-existing `razorpay.service.ts` type error, confirmed present on `master` before this work
  via `git stash`, unrelated to anything touched here). `pnpm exec vitest run`: 138/138 passing,
  15/15 files (was 133/133 — 5 new tests for the bypass, covering accept/reject/production-lockout
  on verify and skip-MSG91/non-test-number-unaffected on send). `.env.example` documents the 3 new
  vars under a dedicated "TEST-ONLY" block; real dev-only values added to `apps/web/.env.local`.

## ADR-048: SOS dispatch corrected to Uber/Ola-style simultaneous Rider+Provider dispatch, with pre-assignment PII redaction extended to every outbound channel

- **Context.** A request to rebuild SOS as an "Uber/Ola-style assistance dispatch" turned out,
  after inspecting the actual implementation rather than assuming a rewrite was needed, to already
  have nearly every piece described: `SOSResponseStatus` (`OFFERED→ACCEPTED`/`DECLINED`/
  `WITHDRAWN`/`EXPIRED`), a transactional accept that atomically locks assignment and auto-expires
  every other pending offer (`sos-session.repository.ts`'s `acceptOffer`, `WHERE
  assignedHelperId IS NULL`), persisted declines that never resurface, env-configurable
  radius/timeout escalation (not hardcoded in Flutter), a full assistance-session lifecycle
  (arrival → in-progress → complete → rating), participant-gated chat auto-created on assignment,
  and role-distinct notification copy. None of that was rebuilt. Three real gaps were found and
  fixed, one of which is a genuine dispatch-ordering/product decision made explicitly with the
  user rather than inferred:
- **Dispatch ordering corrected: Service Providers no longer wait behind two full rider tiers.**
  Previously, `escalation.application.ts` treated `SERVICE_PROVIDERS` as a *fourth, later* tier
  (`NEARBY_RIDERS_COMMUNITY → NEARBY_RIDERS_GENERAL → SERVICE_PROVIDERS → ADMIN`), reached only
  after the community tier's window AND every radius-widening step of the general rider tier had
  already timed out — with default env values, up to ~20 minutes before a mechanic could be
  notified about a `BIKE_BREAKDOWN`, even though a professional is an obviously better match than
  a random nearby rider for that category. Corrected, per explicit user decision, to dispatch both
  responder pools *together*: `resolveServiceProviders` now takes the same widening `radiusMeters`
  the nearby-rider search uses (previously a fixed, unrelated 25km) and is called alongside
  `resolveNearbyRiders` in both `seedEscalation` (the very first round, regardless of whether that
  round is the community or general rider subset) and every `tickEscalation` radius-widening step.
  `SOSEscalationTier`'s `TIER_ORDER` shrinks to `[NEARBY_RIDERS_COMMUNITY, NEARBY_RIDERS_GENERAL,
  ADMIN]` — `SERVICE_PROVIDERS` is never assigned by this module anymore (the enum value itself is
  left in the schema; dropping it needs a migration for zero behavioral gain). `ADMIN` remains the
  sole terminal tier, reached once radius is maxed with neither a rider nor a provider having
  accepted — the "SOS must never reach nobody" guarantee (ADR-030) is unchanged. A provider already
  notified at a smaller radius is excluded from later widening ticks via a new `excludeUserIds`
  param on `resolveServiceProviders` (deduping on the partner's own account, not on the generated
  recipient rows — needed because a partner's secondary contact-person phone has no `userId` of
  its own to dedupe by via the existing `findNotifiedUserIdsForAlert` set, and would otherwise be
  re-SMS'd on every subsequent radius step).
- **PII redaction (ADR-045) extended from the in-app browse API to every dispatch channel,
  per explicit user decision.** ADR-045's `redactAlertForViewer`/`isPrivilegedViewer` only ever
  governed `GET /api/sos/alerts`'s JSON payload. The actual SMS/WhatsApp/email dispatch text
  (`dispatch-message.ts`) and the in-app/FCM push body for nearby riders both independently built
  their content straight from the unredacted `RawSOSAlertDTO` — sending the reporter's exact phone
  number, exact GPS, a live map pin, and (over WhatsApp) a native location card to *every* nearby
  rider and every eligible Service Provider, before any of them had been assigned. Fixed by
  applying the same `redactAlertForViewer` function at the one shared boundary all of those
  channels already pass through — `fan-out.application.ts`'s `dispatchToRecipient` — gated on a
  new `isCandidateResponder(role)` check (`NEARBY_RIDER`/`SERVICE_PROVIDER` only; the reporter's
  own emergency contacts, emergency-services number, and platform admins are trusted/designated
  recipients, unaffected). `dispatch-message.ts`'s `buildTextBody`/`buildEmailHtml` widened their
  parameter type from the always-non-null `RawSOSAlertDTO` to the nullable-field `SOSAlertDTO`
  (a `RawSOSAlertDTO` is structurally a subtype, so unredacted call sites needed no changes) and
  made every GPS/map-link line conditional on `latitude`/`longitude` being present, with a
  "shown once you're assigned" note replacing them when absent. WhatsApp's native location-card
  send is skipped outright for a redacted recipient — there's no partial/approximate version of an
  exact-GPS location card worth sending. `userName`/`city`/`type`/`description` stay visible on
  every channel (unchanged from ADR-045's original policy) — enough to judge whether an alert is
  worth responding to, without exposing how to find or contact the reporter pre-assignment.
- **New: outstanding responders are told when someone else is assigned.** The transactional accept
  already auto-expired every other pending `OFFERED` response in the same commit, but nothing told
  those responders — they'd only find out by refreshing. `sos-session.repository.ts`'s
  `acceptOffer` now also captures those responder IDs (queried immediately before the bulk
  `EXPIRED` update, inside the same transaction) and returns them alongside the session;
  `session.application.ts`'s `acceptOffer` notifies each one ("This assistance request has already
  been assigned to another responder"), distinct from the winner's own "You're confirmed" message.
  Port/adapter/e2e-fake signatures updated to match (`SosSessionRepositoryPort.acceptOffer` now
  returns `{ session, expiredResponderIds }`, not a bare session).
- **Confirmed already correct, no change needed**: assignment locking (atomic transaction, race
  loses cleanly with `AlreadyAssignedError`), decline persistence and non-resurfacing, offer
  auto-expiry semantics, the full assistance-session status machine and its ownership rules
  (helper drives arrival/in-progress, rider drives completion), participant-gated chat creation,
  role-distinct push copy (Service Provider gets category/distance/city framing, not the generic
  Red/Amber Alert copy), admin visibility (the existing `/admin/sos` feed plus drill-in via the
  same session-detail page riders use, since admin already bypasses every ownership check —
  no new admin-specific route was needed), and the SOS↔Trip separation (a `SOSSession` never was,
  and remains, a wholly different model from `Trip`).
- **Explicitly out of scope, by the user's own instruction**: no rewrite of SOS's core models or
  session lifecycle; no changes to membership, verification, community, or messaging.
- **Consequences.** `pnpm turbo run typecheck`: 8/9 clean (same pre-existing unrelated
  `razorpay.service.ts` error as ADR-047). `pnpm exec vitest run`: 141/141 passing, 15/15 files —
  net +8 new/rewritten tests covering simultaneous dispatch (both at `seedEscalation` and on a
  widening `tickEscalation` tick), the corrected terminal-tier transition (straight to `ADMIN`,
  no `SERVICE_PROVIDERS` stop), pre-assignment PII redaction across SMS/email text for both
  responder roles vs. an unredacted emergency contact, and the new "already assigned" notification.
  Not verified in this environment: a live two-device dispatch race, real FCM delivery, and
  cross-city/cross-radius leakage under real GPS data — same caveat as every prior SOS-dispatch
  ADR in this project.

## ADR-049: Service Provider CAPABILITY decoupled from verification — `partnerStatus === "APPROVED"` was gating the wrong thing

- **Context.** ADR-046b built the correct *shape* (one account, Rider always on, Partner
  capability layered on top) but wired every actual gate — `requireApprovedPartner()` on all 11
  `/api/partner/**` routes, web's `resolveActiveMode`/`switchActiveMode`/`middleware.ts`, and
  mobile's `resolveActiveMode`/`switchActiveMode` — to `partnerStatus === "APPROVED"`. That's
  verification, not capability. Concretely broken: a Service Provider with verification `PENDING`
  could not toggle Available/Offline, view their own dashboard, manage bikes/bookings/reviews, or
  see nearby SOS requests — every one of those blocked by the same APPROVED-only check, directly
  contradicting the product rule "Service Provider ≠ Verified Service Provider." The one place
  `APPROVED` was the *correct* gate — `POST /api/sos/alerts/[id]/offer`'s stricter
  `requireAvailableAndCapacity` check, a genuinely high-trust safety-critical action — was already
  right and is untouched by this ADR.
- **Schema decision: no migration.** The obvious-looking fix (a separate `Partner.profileStatus`
  Draft/Completed/Active column, decoupled from `verificationStatus`) turned out to be solving a
  problem that doesn't exist: `partnerProfileSchema` already requires `businessName`/`type`/`city`
  on every save, so any persisted `Partner` row is already "complete" by construction — a
  `profileStatus` column would never differ from "row exists or not." Per explicit user decision,
  capability is instead derived entirely from existing data: **a `Partner` row exists
  (`partnerStatus` is non-null) AND `verificationStatus !== "SUSPENDED"` AND active membership.**
  `DRAFT`/`PENDING_VERIFICATION`/`MORE_INFORMATION_REQUIRED`/`REJECTED`/`APPROVED` all grant full
  capability — `SUSPENDED` is the one deliberate admin trust/safety action that revokes it too,
  not just the verification badge. This satisfies every scenario in the product spec, including
  verification being genuinely optional (a profile can sit at `DRAFT` forever, never submitted,
  and still operate), with zero migration risk.
- **Two capability checks, by design, not an accident.** `evaluatePartnerCapability`
  (`identity-access/application/access.application.ts`) is now `async` — it checks the profile
  condition above, then calls `ports.membership.hasActiveMembership()`, matching the product
  spec's explicit "Active Service Provider membership" requirement. This is what gates every
  actual `/api/partner/**` call and the deliberate "Switch to Service Provider Mode" action (web
  `switchActiveMode` server action, mobile `switchActiveMode` in `role_provider.dart` — both now
  call the membership check too, mobile via the existing `membershipRepositoryProvider.getActive()`
  same one `/membership` already uses). A second, deliberately cheaper `hasPartnerCapabilitySync`
  (session-only, no membership DB call) exists for paths evaluated on *every* request/render —
  `middleware.ts`'s `/partner/*` gate, `resolveActiveMode` (web `lib/role.ts` and mobile
  `role_provider.dart`), the Navbar mode-switch button visibility, `PartnerLayout`'s own
  server-side guard — matching the exact precedent Rider membership already sets: reaching
  `/dashboard` has never checked membership either, only specific actions do. The tradeoff this
  accepts: an account whose membership lapses while already in Partner mode isn't instantly kicked
  back to Rider tabs on next render, only blocked on its next `/api/partner/**` call or its next
  attempt to *switch into* Partner mode — the same latency Rider membership lapses already have.
- **Renamed for honesty.** `requireApprovedPartner()` → `requirePartnerCapability()`
  (`apps/web/lib/require-role.ts`) — the old name was actively misleading once verification
  stopped being the gate. The wire error code stays `PARTNER_NOT_APPROVED` (minimizing client-side
  string-matching churn across web/mobile) but its message changed from "This requires an approved
  Service Provider application" to "This requires an active Service Provider profile," since the
  old text was simply now false. `MEMBERSHIP_REQUIRED` (an existing, separate reason) is returned
  when the profile condition passes but membership doesn't, so a client can route the user
  correctly (to `/become-provider` vs. `/membership`) instead of collapsing both failures into one
  message.
- **Every remaining `partnerStatus === "APPROVED"` capability check found and corrected**:
  `apps/web/lib/role.ts` (`resolveActiveMode`), `apps/web/lib/actions/role-actions.ts`
  (`switchActiveMode`, now also membership-checked via `evaluatePartnerCapability`),
  `apps/web/middleware.ts` (`isCapableServiceProvider`, renamed from `isApprovedPartner`),
  `apps/web/app/(main)/partner/layout.tsx` (its own duplicate server-side guard),
  `apps/web/components/layout/Navbar.tsx` (mode-switch button visibility),
  `apps/web/components/chat/NotificationsTab.tsx` ("Open SOS dashboard" link target), and mobile's
  `role_provider.dart` (`resolveActiveMode`/`switchActiveMode`) +
  `profile_screen.dart` (`isCapableServiceProvider`, mode-switch result handling). All 11
  `/api/partner/**` route files renamed their import from `requireApprovedPartner` to
  `requirePartnerCapability`.
- **Superseded (ADR-050): the one `APPROVED` gate.** This ADR deliberately left `POST
  /api/sos/alerts/[id]/offer`'s `partnerStatus === "APPROVED"` check in place as "the one
  legitimately verification-gated action." Per explicit product decision, that gate was removed
  too: verification is a trust badge, not a permission-to-operate gate, and an unverified but
  capable, available, type-matched provider can accept assistance requests. See ADR-050.
- **Consequences.** `pnpm turbo run typecheck`: 8/9 clean (same pre-existing unrelated
  `razorpay.service.ts` error). `pnpm exec vitest run`: 152/152 passing, 15/15 files — 11 new
  tests covering the full capability matrix (no profile / SUSPENDED / each non-suspended
  verification status × membership on/off) for both `evaluatePartnerCapability` and
  `hasPartnerCapabilitySync`. Mobile: `flutter analyze` clean, `flutter test` 113/113 (1
  pre-existing test rewritten — it had asserted the old, incorrect DRAFT/PENDING/REJECTED→RIDER
  behavior as if it were correct). Not verified in this environment: a live PENDING-verification
  Service Provider walking through dashboard/availability/bikes/messages end-to-end in a real
  browser/device session, and a live membership-lapse-mid-session scenario — same caveat as every
  prior architecture change in this project without a browser/device harness available.

## ADR-050: Final Service Provider model — profile creation IS capability (no admin approval); unverified providers can accept SOS

- **Context.** The final product spec makes two corrections to the model built by ADR-046b/049:
  1. There must be **no admin approval between "Service Provider profile exists" and "provider
     operates."** The old onboarding copy and flows still described the discarded
     "submit application → admin reviews → capabilities activate" model, even though the backend
     capability engine (ADR-049) had already landed the correct rule.
  2. **Verification must not gate SOS acceptance.** ADR-049 deliberately kept
     `POST /api/sos/alerts/[id]/offer` gated on `partnerStatus === "APPROVED"` as "the one
     legitimately verification-gated action." The product rule is that verification is a trust
     badge — never a permission-to-operate gate — so an unverified but capable, available,
     type-matched provider must be able to accept assistance requests.
- **Decision 1 — capability stays derived (ADR-049), UI/flow corrected to match.**
  - Web `/dashboard/become-provider`: NOT_APPLIED/PENDING copy no longer claims admin approval is
    required; the page routes anyone with capability (any non-null, non-SUSPENDED `partnerStatus`)
    straight to `/partner` instead of only `APPROVED` users.
  - Web `/dashboard/settings`: removed "Complete a short application and an admin will review it."
  - Web `/partner-onboarding`: no longer auto-submits for verification on save; saving lands the
    user on the provider dashboard, not a "status" page. Verification is a separate, optional,
    explicit "Get Verified" action (new `PartnerVerificationBanner` on the partner home shows
    ✓ BIKIE VERIFIED / ⚠ Unverified Provider / Pending / Rejected states and links to it).
  - Mobile: `become_provider_screen.dart` and `profile_screen.dart` copy corrected — a non-verified
    profile reads "Unverified Provider", not the misleading "Verification pending"; the stale
    freezed/json codegen was regenerated so the app compiles.
- **Decision 2 — verification removed from the SOS acceptance gate.**
  - `partner.repository.ts` `findEligiblePartnersNearPoint`: dropped the `isVerified: true`
    filter; eligibility is now `verificationStatus !== "SUSPENDED"` + `isAvailable` +
    `isGeneralResponder`/type-match + not at capacity.
  - `safety-location` `getEligibilityFields` port/adapter: returns `verificationStatus` (enum)
    instead of the derived `isVerified` boolean, so the gate can distinguish SUSPENDED (revokes
    capability) from merely-unverified (does not).
  - `session.application.ts` `offerHelp`: `requireAvailableAndCapacity` now fails only when the
    profile is missing or SUSPENDED, offline, category-mismatched, or at capacity.
  - `apps/web/app/api/sos/alerts/[id]/offer/route.ts`: opts in whenever
    `partnerStatus != null && !== "SUSPENDED"` (was `=== "APPROVED"`).
  - `partner-dashboard.application.ts` `listNearbyOpenRequests`: same eligibility, so unverified
    providers see and accept nearby requests. The `NOT_VERIFIED` wire reason is retained as a
    legacy code path (now only reachable for missing/SUSPENDED profiles) to avoid client churn.
- **Consequences.** Verification now purely affects the trust badge and any *future*
  verified-only privileges — nothing in the provider platform or SOS flow blocks on it. New tests:
  unverified-provider-accepts-SOS plus reshaped eligibility mocks. Validation: 9/9 backend
  typecheck, 163/163 vitest (15 files), web `next build` clean, `flutter analyze` clean,
  `flutter test` 113/113. Not verified in this environment (as always): real-device/two-account
  end-to-end SOS acceptance by an unverified provider against a live deployment.

## ADR-051: Service Provider gets its own membership — decoupled from the Rider membership; admin category control; mobile UX fixes

- **Context.** Four mobile UX bugs were reported in the Service Provider app (slow logout,
  missing back navigation on Messages, a silently-broken Business Profile tile, and the
  availability toggle rendering under the phone's status bar), alongside two product corrections:
  1. `evaluatePartnerCapability` (ADR-049) required an active **Rider** `UserMembership` before a
     Service Provider profile could operate — but Riders and Service Providers are different
     roles with different plans/pricing; Service Providers don't have a membership feature of
     their own to buy, yet were being asked to subscribe to the Rider one. Explicit product
     decision: give Service Providers their **own** membership — a separate, admin-managed plan
     (yearly by default, admin sets price; 0 = free) — and gate capability on that instead.
  2. Admin could not set/change a provider's service category (`Partner.type`) — only the
     provider could self-edit it.
- **Decision 1 — mobile UX fixes** (`apps/mobile`):
  - `auth_controller.dart`'s `signOut()` now fires-and-forgets the push-token unregister step
    (mirrors the pre-existing `forceLogout()` pattern) instead of awaiting it on the critical
    path; `profile_screen.dart`'s sign-out button gained a busy/disabled state.
  - `/messages` and `/messages/:id` moved from top-level `GoRoute`s into the `ShellRoute` in
    `app_router.dart`, matching every other bottom-nav destination — fixes both the missing back
    arrow (the screen was previously the un-poppable root of its own stack whenever reached via
    the bottom-nav tab) and the bottom nav disappearing on that screen.
  - `profile_screen.dart`'s `_PartnerProfileSection` "Business Profile" tap handler gained
    try/catch/loading state — a thrown `ApiException` (e.g. the capability 403 this ADR's
    Decision 2 also fixes) previously failed with zero visible symptom.
  - `app_shell.dart`'s Scaffold body (availability banner + tab content) is now wrapped in
    `SafeArea(top: true, bottom: false, ...)` — it was the one appbar-less Scaffold in the app not
    already doing this, so the availability toggle rendered under the status bar/notch.
- **Decision 2 — separate Partner Membership** (new, fully independent of the Rider
  `MembershipPlan`/`UserMembership` system):
  - Schema: `PartnerMembershipPlan`/`PartnerMembership`/`PartnerMembershipStatus` (migration
    `20260811100000_partner_membership_model`), mirroring the Rider shape field-for-field but a
    genuinely separate table/enum — `price` of `0` is a first-class free tier, `durationDays`
    defaults to 365 but stays admin-configurable per plan.
  - **Backfill in the same migration**: every existing non-`SUSPENDED` `Partner` row is granted an
    ACTIVE membership against a seeded "Standard (Legacy)" free plan with a ~100-year window, so
    no currently-capable provider is locked out the instant this ships — same precedent as ADR-047's
    account-repair backfill for a prior breaking capability change.
  - `evaluatePartnerCapability` (`identity-access` module) now reads a new `PartnerMembershipPort`
    instead of the Rider `MembershipPort`; `evaluateMembership` (Rider trip-booking gate) is
    untouched — the two systems share zero types/tables/ports beyond mirroring the same shape.
  - New routes mirroring the Rider membership API 1:1: `GET/POST /api/partner-membership/{active,
    plans,checkout,purchase}`, `GET/POST /api/admin/partner-membership/plans`,
    `PATCH/DELETE /api/admin/partner-membership/plans/[id]`. A free plan (server-side price `0`,
    never a client-supplied flag) skips Razorpay entirely in both `checkout` and `purchase`.
  - Web UI: `/admin/partner-membership` (reuses `MembershipPlansManager`, parameterized with a
    `basePath` prop rather than forked), `/partner/membership` (reuses `PaymentModal`,
    parameterized with `checkoutUrl`/`purchaseUrl` props for the same reason). `switchActiveMode`'s
    `MEMBERSHIP_REQUIRED` redirect now goes to `/partner/membership`, not `/membership`.
  - Mobile: new `features/partner_membership/` (model/repository/providers/screen) mirroring
    `features/membership/`; `role_provider.dart`'s `switchActiveMode` and `profile_screen.dart`'s
    membership-required handling repointed at it.
- **Decision 3 — admin sets a provider's category.** New `PATCH /api/admin/partners/[id]/type`
  (kept as a dedicated route rather than folded into the existing verification-decision endpoint,
  which has its own action/reason schema and audit semantics), wired through the standard 4-layer
  administration module, audit-logged as `UPDATE_PARTNER_TYPE`. Web `/admin/partners/[id]` gained
  a "Category" card. The `partnerTypeEnum` used by onboarding/settings/admin/the public nearby-
  partners filter was consolidated into one shared export in `partner.schema.ts` so the four never
  drift apart.
- **Decision 4 — "Switch to Rider Mode" hidden once in Partner mode, dual-capability model
  otherwise untouched.** Explicit product decision: keep the ADR-046b/047/048/049 dual-capability
  architecture (separate `User`/`Partner` tables, SOS dispatching to both pools, the additive
  Rider→Partner "Become a Service Provider" flow) fully intact — only the UI path *from* Partner
  mode *back to* Rider mode is removed. `Navbar.tsx`'s mode-switch button and mobile's
  `_ModeSwitch` now render only when **not** currently in Partner mode; `evaluatePartnerCapability`,
  `resolveActiveMode`, `switchActiveMode`'s authorization logic, `hasPartnerCapabilitySync`, and
  SOS dispatch are unchanged. The pre-auth `Footer`/`SwitchRoleLink` marketing toggle (used by
  logged-out visitors on `/welcome`, unrelated to an authenticated session's mode) was deliberately
  left alone — collapsing it into this rule would have hidden it for anonymous Partner-marketing
  visitors too.
- **Consequences.** Backend: `pnpm turbo run typecheck` 9/9 clean, `pnpm exec vitest run` 167/167
  passing (15/15 files) — new coverage for `evaluatePartnerCapability` reading the Partner port
  (not the Rider one) and for the new admin plan CRUD. `pnpm openapi:generate` re-run (132 → 139
  routes). Mobile: `flutter analyze` clean, `flutter test` 113/113. Not verified in this
  environment: a live browser/device walkthrough of the new membership purchase flow (free and
  paid), and the backfill migration has not been applied to the live Neon DB yet — needs explicit
  go-ahead before running against shared state, same posture as every prior schema change in this
  project.

## ADR-052: Cron jobs claim before they act — closing a duplicate-notification race in SOS escalation and auto-resolve

- **Context.** A full audit of BIKIE's background-processing architecture (all `/api/cron/*`
  routes, `vercel.json`, SOS escalation/dispatch/session logic, membership expiry, idempotency)
  found the event-driven SOS paths (create, dispatch, accept, decline, cancel) already correctly
  synchronous and, in `acceptOffer`, already correctly transactional (an atomic conditional
  `updateMany({ where: { assignedHelperId: null, status: "ACTIVE" } })` claim, `AlreadyAssignedError`
  on conflict). The two cron-driven paths were not: `tickEscalation`
  (`GET /api/cron/sos-escalate`) and `autoResolveStaleAlerts` (`GET /api/cron/sos-resolve`) both
  queried candidate alerts, ran their notification/cascade side effects, and only updated state
  (`nextEscalationAt`, `status`) at the very end. Two overlapping invocations of either route (a
  slow SMS/WhatsApp call outlasting the 1-minute schedule, a retry, or simply the endpoint being
  hit twice) could both select the same alert and both notify — duplicate SMS/WhatsApp/email/push,
  duplicate `SOSTimelineEvent` rows, and a race on the final state write. No test existed for
  either scenario, or for the cron routes' `Authorization: Bearer <CRON_SECRET>` guard itself.
  Also found: Rider/Partner membership expiry needs no cron at all — both are evaluated lazily at
  query time (`status: ACTIVE AND endDate >= now()`), so there's no lag to fix. `vercel.json`'s
  cron schedules (`sos-escalate` every 1 min, `sos-resolve` every 5 min,
  `rider-location-cleanup` every 15 min) exceed Vercel Hobby's once-per-day cron limit — a
  billing/plan decision left to the user, not changed here.
- **Decision.** Give both cron paths an atomic claim-before-act step, mirroring `acceptOffer`'s
  existing pattern — a conditional `UPDATE ... WHERE ...` scoped to one alert, never a
  transaction held across the whole request:
  - `sos.repository.ts`: `claimAlertForEscalation(alertId, dueBefore, lockMs = 120_000)` —
    atomically re-verifies `status: ACTIVE, assignedHelperId: null, nextEscalationAt <= dueBefore`
    and stamps `nextEscalationAt` to "now + 2 minutes" (not cleared to `null`) so a crash mid-tick
    self-heals within 2 minutes instead of leaving the alert permanently stuck — preserving
    ADR-030's guarantee. Returns `true` only if this call performed the claim.
  - `sos.repository.ts`: `claimStaleAlertForResolve(alertId)` — atomically transitions one alert
    `ACTIVE -> RESOLVED`, returns `true` only if this call performed the transition. Replaces the
    old `bulkResolve(alertIds[])`, which resolved everything in one unconditional batch at the end
    instead of per-alert, first.
  - `escalation.application.ts`'s `tickEscalation` now claims first; a `false` claim is a no-op
    with **no separate cleanup call** — the old defensive `if (alert.assignedHelperId) { ...
    updateEscalationState(null) }` branch is removed, since (a) it operated on the cron query's
    possibly-stale in-memory snapshot rather than the DB, so it could never actually fire via the
    real cron→tick call path, and (b) `acceptOffer`'s transaction already clears
    `nextEscalationAt` itself the moment it sets `assignedHelperId`, so there's nothing left to
    clean up once a claim fails for that reason.
  - `sos.application.ts`'s `autoResolveStaleAlerts` now claims each stale alert first, then
    cascades (cancel dangling session, timeline record, notify) only for alerts it actually
    claimed, parallelized across alerts instead of a sequential loop.
  - New tests: `safety-location.test.ts` — concurrent-claim-fails-safely cases for both
    `tickEscalation` and `autoResolveStaleAlerts` (no notify/timeline/state-write when the claim
    is lost), plus a claim-succeeds case for each. New `apps/web/app/api/cron/cron-auth.test.ts`
    — valid secret, invalid secret, missing secret, and a plausible-but-wrong bearer token,
    against all 3 cron routes (`@bikie/services` mocked out so this file only exercises the auth
    guard, not business logic already covered elsewhere). `vitest.config.ts`'s `include` widened
    to pick up `apps/web/app/api/cron/**/*.test.ts` — no route-handler test existed anywhere in
    `apps/web` before this.
  - **Decision 2 (follow-up, same audit) — a completed session now resolves its alert
    immediately.** Mapping the current `SOSStatus`/`SOSSessionStatus`/`SOSEscalationTier` state
    machine against a proposed richer lifecycle (`DISPATCHING → ESCALATING → ASSIGNED → HELPING →
    COMPLETED`, with `CANCELLED`/`FALSE_ALARM`/`EXPIRED`/`RESOLVED` as distinct terminal states)
    found that the current model already implements nearly all of it — just denormalized (one
    `SOSStatus.ACTIVE` value covers `DISPATCHING`/`ESCALATING`/`ASSIGNED`, with the real state
    carried in `escalationTier`/`assignedHelperId`; `HELPING`/`COMPLETED` already exist as the
    child `SOSSession`'s own status). One genuine gap: `updateSessionStatus(..., "COMPLETED")`
    (rider-only, both platforms) only ever updated the session — nobody resolved the parent
    `SOSAlert`. A successfully-completed SOS sat at `status: ACTIVE` until the 120-minute
    `sos-resolve` cron eventually caught it and mislabeled it `reason: "auto-resolve-timeout"` —
    indistinguishable after the fact from an alert nobody ever responded to. Fixed in
    `session.application.ts`: the `COMPLETED` branch now also calls `ports.sosAlerts.resolveAlert`
    and records a `SOS_RESOLVED` timeline event with `metadata: { reason: "session-completed" }`,
    giving `EXPIRED`-vs-`RESOLVED` outcomes a real, queryable distinction without adding a new
    `SOSStatus` enum value. New test assertion in `safety-location.test.ts` (reputation-wiring
    describe block) covers it.
- **Consequences.** No new infrastructure — everything stays inside the existing Prisma/Postgres
  connection, no Redis/queue required for this specific fix (Upstash Redis remains optional,
  already-existing, SOS-dispatch-idempotency infra per ADR-029, unrelated to this change).
  `bulkResolve` is removed (superseded by `claimStaleAlertForResolve`, called per-alert instead of
  in a final batch) — every call site and test mock updated in the same change. Full test suite
  (184 tests, 16 files) and `apps/web` typecheck/`next build` verified clean. Not addressed here,
  by design: `vercel.json`'s Hobby-plan cron-frequency conflict (a billing decision), and the
  minor UX rough edge where a stale `OFFERED` `SOSAlertResponse` row from an earlier tier/radius
  isn't proactively expired when a tick advances — `acceptOffer`'s existing atomic claim already
  makes a late accept on it fail cleanly with "no longer available," so this is cosmetic, not a
  correctness bug, and wasn't touched per "don't change SOS business rules absent a real bug."

## ADR-053: Rider/Service Provider `accountType` — mutually exclusive, set once at registration, changed only by admin-approved request

- **Context.** The dual-capability model (ADR-046b through ADR-051) let one account hold Rider
  capability (always on) and Service Provider capability at the same time, switchable via a
  client-routing cookie/preference never trusted for authorization. This was carefully refined
  across 6 ADRs, but it was the wrong business model: Service Provider is a distinct business/
  provider type (puncture shop, mechanic, towing, roadside assistance), not something every
  Rider can casually toggle into. It also had a concrete bug: picking "Service Provider" at
  `/signup` with a phone number that already had a Rider account silently logged the user into
  their existing Rider account and dropped their stated intent with zero explanation
  (`onVerify`'s `exists === true` branch never looked at `selectedRole`); `/login` had the
  opposite bug — it force-signed the user back out with a generic error. An initial plan to fix
  this with a self-service "Change Account Type" switch (with an active-engagement guard against
  switching mid-SOS/booking/ride) was scoped, partially built, and then explicitly rejected in
  favor of a simpler model: **one mobile number = one account, one `accountType`, chosen once at
  registration, changed only through an admin-reviewed support ticket** — never a bare API call,
  never instant, never user-triggered.
- **Decision.**
  - **Schema**: new `AccountType` enum (`RIDER | SERVICE_PROVIDER`) and `User.accountType`
    (`@default(RIDER)`), migration `20260811130000_account_type_model` backfills every existing
    account from what the old `resolveActiveMode(partnerStatus)` formula would have resolved to
    — zero behavior change for any account on deploy day. `partnerStatus` is **not renamed** —
    it already only ever meant verification/trust status at every write site; it's just no
    longer read as a capability/routing signal anywhere. `evaluatePartnerCapability`
    (`identity-access`) now checks `accountType === "SERVICE_PROVIDER"` first, before
    `partnerStatus`/membership — a Rider account with a *historical* Partner profile from a
    prior stint must not operate as a provider.
  - **Registration is the one free choice.** `PATCH /api/user/complete-phone-signup` applies
    `accountType` — but only within a 10-minute window of account creation
    (`UserService.completePhoneSignup`'s `SIGNUP_WINDOW_MS` guard), so this endpoint can never
    become a delayed self-service switch against an established account even though it's a bare
    authenticated API call.
  - **`AccountTypeChangeRequest`** (new model, migration `20260811140000_account_type_change_request`)
    — a support ticket: `currentType`/`requestedType` (snapshotted at submission so the request
    stays meaningful if a later request changes the live value first), `reason`,
    `supportingInfo`, `status` (`PENDING | MORE_INFORMATION_REQUIRED | APPROVED | REJECTED`),
    `adminRemarks`, `reviewedBy`/`reviewedAt`. One open request per user at a time
    (`findOpenRequestForUser`). `AccountTypeRequestService.review`'s `APPROVED` path atomically
    writes the new `User.accountType` in the same transaction as the request's own status
    (`accountTypeRequestRepository.reviewRequest`) — the only non-registration code path that
    ever changes it. Every decision notifies the applicant (`ACCOUNT_TYPE_CHANGE_APPROVED/
    REJECTED/INFO_REQUESTED`, new `NotificationType` values) and, at the API route layer, writes
    an `AuditLog` entry via the existing `logAdminAction` helper — same pattern
    `PATCH /api/admin/partners/[id]` already uses for verification decisions.
  - **User-facing**: `/account-type-request` (web) and the mobile `AccountTypeRequestScreen`,
    both reachable from Profile → Help & Support regardless of current account type — submit a
    request, see it pending, see history. **Admin-facing**: `/admin/account-type-requests` (list,
    status-filterable) → `/admin/account-type-requests/[id]` (full detail: requester, current vs.
    requested type, reason, supporting info, previous requests from the same user,
    Approve/Reject/Request-more-information with remarks) — mirrors `/admin/partners/[id]`'s
    existing verification-decision UI pattern exactly.
  - **Mismatch handling** (the bug this whole ADR traces back to): both `/signup` and `/login`
    now compare the account's real `accountType` against what was picked at `/welcome`. A match
    routes to that dashboard as before. A mismatch shows "This mobile number is already
    registered with BIKIE as a Rider/Service Provider — Continue as X / Contact Support to
    change account type" — never silently discarded (the old `/signup` bug), never a forced
    sign-out (the old `/login` bug). Mobile mirrors this on `login_screen.dart`; mobile's
    `signup_screen.dart` needed no equivalent fix — it already pre-blocks existing phone numbers
    before ever sending an OTP, so the mismatch case is structurally unreachable from mobile
    signup.
  - **Closed a consistency gap found while wiring this up**: `PUT /api/partner/profile` was
    `requireSession()`-only — any authenticated Rider could still call it directly and create a
    Partner profile, bypassing the entire request/approval system. Now gated on
    `accountType === "SERVICE_PROVIDER"`. `/partner-onboarding` (web) and its equivalent mobile
    screen gained the same client-side guard (redirects a Rider to `/account-type-request`
    instead of letting them fill out a form that would 400 on submit). `/partner/layout.tsx`
    gates on `accountType` first, then falls back to `/partner-onboarding` (not a dead-end
    `/login` redirect) for the edge case of a freshly-approved Service Provider with no profile
    yet. The old self-service `/dashboard/become-provider` (web) and `/become-provider` (mobile)
    — whose entire premise ("any Rider can start a Provider application") no longer holds — are
    now thin redirects for any stale bookmark/deep link, not deleted outright (avoids a dead
    404/500 for anyone with an old link).
  - **Navigation**: `middleware.ts`, `Navbar.tsx`, `role_provider.dart`, `app_shell.dart`,
    `app_router.dart` all read `accountType` directly now — `resolveActiveMode`,
    `switchActiveMode`, the `activeMode` device preference (`AppPreferences`), and the
    `SwitchModeResult` enum are deleted outright, not just deduplicated, since there's no "mode"
    left to resolve once `accountType` is single-valued and server-authoritative.
  - **Verification stays untouched.** `Partner.verificationStatus`
    (`DRAFT/PENDING_VERIFICATION/MORE_INFORMATION_REQUIRED/APPROVED/REJECTED/SUSPENDED`) and the
    entire admin verification-decision flow (ADR-046b/049/050) are unchanged — accountType
    answers "which BIKIE experience does this account use," verification answers "has this
    profile been reviewed," and they were already independent concerns.
- **Consequences.** A real regression was caught and fixed during this work: importing
  `isServiceProviderAccountType` from `@bikie/services`' barrel into `middleware.ts` pulled
  Node-only code (message-crypto's `crypto`, razorpay) into the Edge Middleware bundle — fixed by
  inlining the one-line check directly in `middleware.ts`, matching the file's existing
  discipline around avoiding heavy imports (same reasoning as its local `getSession` helper
  avoiding the `better-auth` server import). No new infrastructure. Full test suite (199 tests,
  18 files, including new coverage for `AccountTypeRequestService` and the request API routes),
  `apps/web` typecheck/`next build`, and `flutter analyze`/`flutter test` (112 tests) all verified
  clean. Not addressed here: a bulk migration tool for admins to bypass the request flow for mass
  corrections (not requested, and every case so far is a single misregistered user).

## ADR-054: Docker production build must not require Postgres reachable at image-build time

- **Context.** Production Postgres moved from Neon (always internet-reachable, including during a
  Vercel/Docker build) to a `postgres` Docker Compose service, which only exists once
  `docker compose up` starts it — it is never running during `docker compose build`. `next build`
  was failing at "Generating static pages" with `P1001 Can't reach database server at postgres`
  while prerendering `/api/categories`. Root cause: fixed-path (non-`[slug]`) `GET` route handlers
  that set `export const revalidate = <number>` with no other dynamic signal (no `headers()`/
  `cookies()`/`request.url`/`request.headers` access) are treated by Next 16's classic ("previous
  model," no `cacheComponents` flag — this repo doesn't set it) route-segment-config algorithm as
  ISR-eligible, which requires generating the initial static snapshot once during `next build`,
  invoking the route's own Prisma-backed service call in the process. This is unrelated to the
  `@prisma/adapter-neon` vs. `@prisma/adapter-pg` split (ADR-004) — `createPrismaAdapter`
  (`packages/database/src/adapter.ts`) already auto-detects the right adapter from the connection
  string and was already correctly using `PrismaPg`/`pg.Pool` for the non-Neon URL; `pg.Pool`
  doesn't open a connection at construction, only on first query, so the adapter code was never
  the problem — only the *timing* of when that first query ran (build vs. request) was.
- **Decision.**
  - Audited all 81 `GET` route handlers under `apps/web/app/api`. Only 9 fixed-path routes were
    both DB-backed and had no dynamic signal: `categories`, `bikes`, `bikes/featured`,
    `partner-membership/plans`, `membership/plans`, `trips`, `destinations`,
    `destinations/popular`, `testimonials`. Every other DB-backed route already calls
    `requireSession`/`requireRole`/`requireMembership` (→ `headers()`) or reads
    `request.headers`/`request.url`/`req.nextUrl` directly (rate-limit-by-IP routes, query-param
    routes), which already forces per-request dynamic rendering — those were never at risk and
    were left untouched. The 4 dynamic-segment siblings (`bikes/[slug]`, `bikes/[slug]/reviews`,
    `trips/[slug]`, `destinations/[slug]`) define no `generateStaticParams`, so `dynamicParams`
    (default `true`) already defers their first render to request time regardless of `revalidate`
    — also left untouched, since forcing them dynamic too would be exactly the "blindly add
    `force-dynamic` everywhere" anti-pattern this fix was explicit about avoiding.
  - The 9 affected routes were switched from `export const revalidate = N` to
    `export const dynamic = "force-dynamic"`. This is a real, acknowledged trade-off, not a free
    fix: these routes lose their in-process ISR caching (previously up to 5 minutes stale) and now
    query Postgres on every request. Chosen over the alternative (`unstable_cache`-wrapping each
    service call to keep data-level caching while still avoiding build-time execution) because it
    is a one-line, low-risk, easily-audited change with an identical response contract, versus a
    multi-file change touching cache-tag invalidation on every admin mutation path for those same
    entities (category/bike/destination/testimonial/plan CRUD) — out of scope for a
    production-unblocking fix. Re-introducing `unstable_cache`-based data caching for these routes
    is a legitimate follow-up if DB load in production warrants it.
  - Removed `DATABASE_URL`/`DIRECT_URL` from the Dockerfile builder stage's `ARG`/`ENV` and from
    `docker-compose.yml`'s `build.args` — no route handler touches the DB during build anymore, so
    baking a DB credential into the build stage serves no purpose (and needlessly invalidated
    Docker/Turbo build caching on every credential rotation). `prisma.config.ts` already has a
    harmless localhost fallback for exactly this case (`prisma generate` never needs a reachable
    DB, only `migrate`/`db push` do), confirming this was already the intended design. Also
    dropped both vars from `turbo.json`'s `build` task `env` list for the same reason. Left
    `BETTER_AUTH_SECRET`/`BETTER_AUTH_URL`/`NEXT_PUBLIC_APP_URL`/`MESSAGE_ENCRYPTION_KEY` as
    build-time `ARG`/`ENV` unchanged — no evidence they're needed only for DB-dependent
    prerendering, and removing them wasn't required to fix this bug.
  - `docker/entrypoint.sh` already runs `npx prisma migrate deploy` at container **startup**,
    before `pnpm --filter web start` — i.e., safe, non-destructive migrations already happen after
    `docker compose up`, once Postgres is actually reachable. No change needed; confirmed as
    already the correct pattern rather than something this fix had to add.
- **Consequences.** `pnpm build --filter=web` now completes with `DATABASE_URL` pointing at an
  unreachable host (verified: 162/162 pages generated, all 9 fixed routes correctly marked `ƒ`
  dynamic in the build output), matching the real `docker compose build` environment. No schema,
  API response shape, auth behavior, or business logic changed. `apps/web` `tsc --noEmit` clean.
  Not addressed here: restoring ISR-level ("< 5 min stale, no DB hit") caching for the 9 affected
  routes via `unstable_cache` — deferred as a performance follow-up, not a build-correctness
  requirement.

## ADR-055: `User.role` mirrors `accountType`; session values must be republished after any Prisma write

- **Context.** A phone signup that selected **Service Provider** produced an account that
  `/admin/users` rendered as `Account Type: SERVICE_PROVIDER` / `Role: RENTER`, and logging into
  it eventually hit a 500. Two independent defects were tangled together here, and separating
  them mattered because the obvious "fix the middleware" reflex would have addressed neither.
  - **(1) The role.** ADR-046b decoupled `role` from Service Provider capability and ADR-053
    restated it as "every account is RENTER and stays that way", so `role: RENTER` on a
    SERVICE_PROVIDER account was, strictly, working as specified. But the specification had aged
    badly. `UserRole` still carries `PARTNER`; `/admin/users` displays and edits `role` as a
    first-class column; `adminRepository.updateUserRole("PARTNER")` still creates a `Partner`
    row, so the value was never actually retired; and `permissionsForRole` grants `fleet:manage`
    to `PARTNER` only — so the frozen-`RENTER` rule quietly denied Service Providers the one
    permission that names their job. A field the admin UI presents as the account's identity
    cannot be permanently wrong about it.
  - **(2) The 500.** Not caused by `role` at all. `/partner/**` *page* routing gates on
    `accountType` + `partnerStatus` (`proxy.ts`, `partner/layout.tsx`), while every
    `/api/partner/**` *route* additionally requires an active Service Provider membership
    (`requirePartnerCapability`, ADR-051). That gap is intentional — a provider has to get inside
    the dashboard to reach `/partner/membership` and buy one. But six server components fetched
    their own data with a bare `getJson`, so the resulting 403 became an unhandled throw:
    `apps/web/lib/api.ts` → `throw new Error("Request to /api/partner/dashboard failed with
    status 403")` inside `PartnerOverviewPage`, rendered by Next as a 500 error page. Every
    brand-new Service Provider hit this on their first visit to their own dashboard.
  - **(3) Found while verifying the fix.** `secondaryStorage` (ADR-032's Upstash store) is not
    only a rate-limit counter: `internalAdapter.findSession` returns the entire cached
    `{ session, user }` document and never touches Postgres. Better Auth keeps that coherent for
    its own writes by calling `refreshUserSessions` inside `updateUser` — but ADR-053 deliberately
    made `accountType` a server-only field written through Prisma repositories, which bypasses
    that hook. So in production the signup wrote the correct row and left the session reporting
    `accountType: "RIDER"`; `/partner-onboarding`'s client-side guard then bounced the new
    Service Provider to `/account-type-request`. Invisible in local dev, where Upstash is unset
    and `findSession` falls through to the DB join.
- **Decision.**
  - **`role` is a derived mirror of `accountType`**, not an independent field. `SERVICE_PROVIDER
    → PARTNER`, `RIDER → RENTER`, `ADMIN` always preserved (it outranks both, and admins keep the
    Rider experience outside `/admin` by design). Written in the *same statement* as
    `accountType` at all three write sites, so the two cannot drift: `setAccountType`
    (registration), `adminRepository.updateUserAccountType` (admin panel), and
    `accountTypeRequestRepository.reviewRequest`'s APPROVED branch. `updateUserRole` closes the
    loop from the other direction (PARTNER ⇒ SERVICE_PROVIDER, RENTER ⇒ RIDER).
    **`role` remains authorization-inert**: `evaluatePartnerCapability` still gates on
    `accountType` + profile + membership, exactly as ADR-049/051/053 specified. Verified safe:
    every `requireRole()` call in the repo asks for `"ADMIN"`, and `PARTNER_PERMISSIONS` is a
    strict superset of `RENTER_PERMISSIONS`, so no account loses anything.
  - **`getJsonOrFallback`** (`apps/web/lib/api.ts`) replaces the bare `getJson` in the six
    capability-gated partner server components. It falls back **only** on 401/403 — a 500 from a
    genuinely broken upstream still propagates, so an outage can't hide behind an empty state.
    `getJson` now throws a typed `ApiError` carrying the status to make that distinction
    possible. Deliberately *not* fixed by adding a membership check to `proxy.ts` /
    `partner/layout.tsx`: that would lock a new provider out of the very dashboard containing the
    "buy a membership" page.
  - **`GET /api/partner/profile`** moves from `requirePartnerCapability` to
    `requireSession` + an `accountType === "SERVICE_PROVIDER"` check (ADMIN also allowed, for
    support). Reading your own business profile can't require a membership you haven't bought
    yet — `PUT` had always been ungated on membership for exactly that reason, and this `GET` was
    the inconsistent one.
  - **`refreshCachedUserSessions(userId)`** exported from `@bikie/auth`, called at the API route
    layer after every write that changes a session-exposed `User` column:
    `PATCH /api/user/complete-phone-signup`, `PATCH /api/admin/users/[id]`, and the APPROVED
    branch of `PATCH /api/admin/account-type-requests/[id]`. It re-reads the row and republishes
    it into each cached session blob, and is a no-op when `secondaryStorage` is unconfigured.
    Lives in `packages/auth` because that package already depends on `@bikie/database`; the
    reverse import would be a cycle. Called from the route layer rather than the repository for
    the same reason — repositories must not know about auth.
  - **Seed corrected.** The three Service Provider personas were only ever given a `Partner` row
    and a `partnerStatus`; they never set `accountType`. The live database only looked right
    because ADR-053's backfill migration had patched it after the fact — a freshly seeded DB
    produced provider personas that `proxy.ts` routed as Riders. They now set `accountType` and
    `role` explicitly.
- **Data.** 6 existing `SERVICE_PROVIDER` accounts carried `role: RENTER`; 0 `RIDER` accounts
  were mismatched and the 1 `ADMIN` is untouched by design. Corrected by a one-shot idempotent
  `UPDATE` (see CHANGELOG), not a migration: this is a one-time data repair of rows created
  before the write paths were fixed, and the schema itself is unchanged. Every affected user must
  sign out and back in (or be refreshed) for the corrected `role` to reach their cached session.
- **Consequences.** `partnerStatus` and `accountStatus` are written by other repositories
  (`syncPartnerStatus`, the moderation ban/suspend paths) that are **not** yet wired to
  `refreshCachedUserSessions` — the same staleness applies to them, pre-dates this ADR, and is
  left as follow-up rather than widened into this change. Verified: `tsc --noEmit` clean across
  all 8 packages, 199/199 tests pass, `next build` succeeds, and all changed files lint clean
  (the repo's 48 pre-existing `react-hooks` lint errors are untouched).

**2026-10-23 — Full re-audit of signup/account-creation/redirection (requested after a reported
"signed up as Service Provider, sometimes landed on the Rider page" and "deleted account,
re-signed-up, sometimes wrong experience").** Traced the whole chain end to end: `accountType`'s
one write path (`setAccountType`, always written atomically with `role` in the same statement —
confirmed no other writer exists besides this and `adminRepository.updateUserAccountType`, both
reviewed above), `completePhoneSignup`'s signup-window/placeholder-name guard (mobile and web both
check the response and explicitly error rather than silently proceeding on failure — not a
fire-and-forget), `proxy.ts`/mobile's `app_router.dart` redirect (both read live, server-authoritative
`accountType` off the current session/auth state, never a client flag or previous route), and
`adminRepository.deleteUser`'s hard-delete (cascades everything, including `Partner` — `onDelete:
Cascade`) vs. anonymize path (phone/email cleared, so a real re-signup always creates a genuinely
new row — no risk of inheriting the old row's accountType). Most of this was already solid, largely
because of the ADR-055 fix above. **One real, confirmed gap found and closed**: `deleteUser`'s
`Session` deletion goes through raw Prisma (`tx.session.deleteMany`/cascade), not Better Auth's
adapter, so it never touched the Upstash `secondaryStorage` cache the way ADR-055's own
`refreshCachedUserSessions` does for an *update* — a device still holding a deleted/anonymized
account's session token could keep resolving a stale cached session (with the pre-deletion
`accountType`) until that cache entry's own TTL happened to expire, bypassing the now-correct
Postgres state (row gone, or `accountStatus: BANNED`). Fixed with a new
`invalidateCachedUserSessions(userId)` (`packages/auth/src/server.ts`) — reads the user's session
tokens from Postgres *before* deletion, then calls Better Auth's own
`internalAdapter.deleteSessions(tokens)` (confirmed directly against the installed `better-auth`
package: this is the one adapter method that clears both the DB rows and the matching
`secondaryStorage` entries together, unlike a second raw Prisma delete) — wired into
`DELETE /api/admin/users/[id]` *before* `AdminService.deleteUser` runs. A no-op today in this exact
deployment (`UPSTASH_REDIS_REST_URL`/`TOKEN` are unset on the VPS's `apps/.env` as far as this audit
could confirm from the repo side — though the very existence of ADR-055's fix implies Upstash has
been configured in this production environment before), but correct and necessary the moment it is.
Also hardened mobile's `signup_screen.dart`: the "this phone already has an account" branch of
`_verify()` previously navigated to `/` unconditionally with no accountType check at all (web's
signup page already had this exact guard — a "mismatch" screen); added the same defensive
re-check (sign back out + explicit error, never silently route into the wrong experience) for the
narrow race where a number becomes existing between `_sendCode()`'s up-front existence check and
the verify call completing. New tests: `UserService.completePhoneSignup` (7 cases — applies/refuses
per the signup-window+placeholder-name guard, NOT_FOUND), the admin delete/patch route (6 cases —
invalidate-before-delete ordering, 401/404/ADMIN_PROTECTED, refresh-on-change). `vitest` 399→412.

## ADR-056: Service Provider membership is Rs 99/month, non-mandatory at onboarding, and actually enforced at SOS accept/dispatch

- **Context.** Product direction: creating a Service Provider account/profile must never require
  immediate payment, but *operating* as one (SOS, availability, fleet, bookings) must require an
  active Rs 99/month membership, with a non-blocking "explore first" path in between. Auditing the
  existing ADR-051 Partner Membership system (plans/checkout/purchase/active — all already built)
  against that requirement found it was structurally correct but functionally incomplete in four
  independent ways:
  1. **No Rs 99/month plan existed.** The only PartnerMembershipPlan row in production was
     legacy-free-partner-plan (price 0, durationDays 36500) — the one-time grandfather clause from
     20260811100000_partner_membership_model's migration, for accounts that already had
     capability the day ADR-051 shipped. It was left isActive: true, so findAllActivePlans() (and
     therefore GET /api/partner-membership/plans) offered it to everyone, including a brand-new
     signup — a free-forever loophole, not a Rs 99/month business.
  2. **Onboarding skipped the membership step entirely.** PUT /api/partner/profile succeeding
     sent the user straight to /partner (router.push("/partner") in partner-onboarding/page.tsx);
     the membership screen existed only as a sidebar nav item a provider had to go find. No
     "Subscribe / Skip for Now" moment ever happened.
  3. **Non-subscriber dashboard was silent, not explanatory.** ADR-055 (same day, prior fix in
     this session) had already made the six capability-gated /partner/** pages degrade gracefully
     on a MEMBERSHIP_REQUIRED 403 instead of 500ing — but "gracefully" meant zeroed stats and
     generic empty states, indistinguishable from a genuinely idle active provider. The product
     ask ("show what they're missing, not a blank screen") was still unmet.
  4. **The membership check existed at the profile-capability layer (evaluatePartnerCapability,
     ADR-051) but nowhere in the SOS accept/dispatch path itself** — a genuine authorization gap,
     not a display one. findEligiblePartnersNearPoint (dispatch fan-out — who gets notified of a
     new SOS alert) filtered only on verificationStatus != SUSPENDED and isAvailable, never
     membership. offerHelp's requireAvailableAndCapacity branch (the actual "ACCEPT" gate,
     POST /api/sos/alerts/[id]/offer) checked profile-not-suspended + available + type-matched +
     not-at-capacity — also never membership. A non-member Service Provider could not reach
     /partner/sos (page-level requirePartnerCapability already blocked that), but a direct POST to
     the offer endpoint with a known alert ID — a forwarded link, or a membership that expired
     after dispatch already happened — would have succeeded. This is the one finding in this ADR
     that's a real security/business-rule gap, not a UX one.
- **Decision.**
  - **Pricing**: one active plan, "Service Provider Membership", Rs 99 / durationDays: 30. Seeded
    idempotently in prisma/seed.ts (matches the existing Rider-plan seeding pattern) — matched on
    name, not "table empty", since the migration's backfill already inserted a row.
    legacy-free-partner-plan is flipped to isActive: false in the same seed step: its FK'd
    PartnerMembership rows (the accounts grandfathered at ADR-051 launch) stay valid — nothing
    about an existing membership changes — it simply stops being offered to anyone new. **Not yet
    applied to the live database** — creating a plan row and deactivating another is a direct
    production data write outside what this session's tooling permits unattended; the exact
    idempotent script is provided in the CHANGELOG entry for manual execution, matching the
    posture ADR-053 and prior ADRs in this file already established for this class of change.
  - **Onboarding order.** partner-onboarding/page.tsx now routes to
    /partner/membership?onboarding=1 instead of /partner directly. ?onboarding=1 only swaps in
    "Your Service Provider profile is ready…" framing copy — every other behavior, including
    "Skip for Now" (new — routes to /partner), is identical whether the page is reached from
    onboarding or the sidebar later. The profile write itself remains completely ungated on
    membership (requireSession + accountType check only, per ADR-055) — this is ordering of
    screens, never a new gate.
  - **Non-subscriber dashboard**: new PartnerActivationCard (/partner, the main dashboard) —
    self-fetches GET /api/partner-membership/active (session-only, always callable), renders
    nothing once a membership is active, otherwise shows the profile-ready message, which
    features are locked, which parts of the account already work, and a Subscribe CTA — never a
    gate, the zeroed stats and every nav item stay reachable underneath it. Lighter
    MembershipRequiredNotice (same self-fetch, one line + Subscribe link) added to the six
    capability-gated sub-pages (fleet, bookings, reviews, analytics, payouts, SOS). Two real bugs
    fixed along the way, not just messaging gaps: partner/fleet/page.tsx did
    setBikes(bikesData.bikes) on the raw JSON body with no res.ok check — a 403's
    {error, message} body has no bikes key, so setBikes(undefined) crashed the very next render
    (bikes.length) client-side; and partner/sos/page.tsx's nearby/active fetches used
    data.requests ?? [] / data.sessions ?? [], which silently turned a 403 into "No open requests
    near you right now" / "You're not assisting anyone right now" — indistinguishable from a
    genuinely idle active provider. Both now check res.ok and branch on it.
    PartnerAvailabilityToggle.tsx (web) now pre-emptively renders a locked/disabled state via the
    same self-fetch instead of only failing after a click with a generic "Something went wrong" —
    PATCH /api/partner/availability was already server-side gated (requirePartnerCapability);
    this is UX, the gate is unchanged.
  - **SOS enforcement, server-side, both layers.** New
    PartnerDispatchPort.hasActivePartnerMembership (safety-location module; deliberately
    duplicates identity-access's PartnerMembershipPort method rather than importing it, to avoid
    a cross-module dependency for one boolean read — same underlying PartnerMembership table
    either way). Used in two places: (1) findEligiblePartnersNearPoint (packages/database) now
    filters candidates on user.partnerMembership.some({status: ACTIVE, endDate: {gte: now}}) — a
    non-member is never dispatched an SOS alert at all, not just blocked from accepting one,
    since being paged about an emergency you're not entitled to respond to is itself the wrong
    experience; (2) offerHelp's requireAvailableAndCapacity branch (session.application.ts)
    re-checks membership directly and returns a new MEMBERSHIP_REQUIRED reason (mapped to 403 at
    POST /api/sos/alerts/[id]/offer, same status class as NOT_VERIFIED) — belt-and-suspenders
    against the direct-call case dispatch filtering alone can't cover. A plain Rider "I'm Coming"
    offer (opts omitted entirely) never reaches either check — confirmed by a new regression test
    (safety-location.e2e.test.ts) — this is Partner-membership-specific, not a new condition on
    every SOS offer.
  - **Mobile parity + one real bug found and fixed.** Audited apps/mobile against every point
    above. PartnerMembershipScreen had no "Skip for Now" at all — added, context.go('/').
    PartnerHomeScreen and PartnerAvailabilityBanner got the same self-fetch
    (activePartnerMembershipProvider, already existed) activation-card/locked-state treatment as
    their web counterparts. Found a genuine navigation bug while tracing the onboarding path:
    PartnerOnboardingScreen._save()'s non-edit-mode branch called
    context.go('/become-provider') — a screen whose entire remaining job, per its own doc
    comment, is redirecting a SERVICE_PROVIDER-accountType account straight back to
    /partner-onboarding (written for the ADR-046b application-review model BecomeProviderScreen
    predates and ADR-053 superseded). A brand-new provider who just filled out and submitted the
    onboarding form was landing back on a blank copy of the same form instead of progressing —
    not a cosmetic gap, a broken flow. Fixed by pointing that call at /partner-membership
    directly, mirroring web's /partner/membership redirect. POST /api/sos/alerts/[id]/offer's new
    MEMBERSHIP_REQUIRED reason surfaces through the existing ApiException.isMembershipRequired
    (already present, reading the shared {error, message} envelope — no mobile-side parsing
    changes needed); partner_sos_request_screen.dart's accept handler gained a "Subscribe"
    snackbar action for that specific case. Confirmed kApiBaseUrl defaults to production
    (https://bikie.app, override only via explicit --dart-define) — mobile is not pointed at a
    stale/local API. Confirmed no hardcoded membership booleans anywhere in apps/mobile
    (activePartnerMembershipProvider is the only source, always server-fetched). **Not run**:
    flutter analyze / flutter test — no Flutter SDK available in this execution environment;
    changes were verified by full manual read-through of every edited file plus cross-reference
    against the existing provider/routing patterns, not by the toolchain. Flagged to the user as
    an environment limitation, not silently skipped.
- **Data.** No existing PartnerMembership rows are affected — the grandfathered legacy
  memberships (6 accounts, see ADR-055's audit) keep working exactly as before; only new
  purchases are affected by the plan-activation change. The plan-seeding step itself has not been
  run against production (see above) — .docs/CHANGELOG.md carries the exact idempotent script.
- **Consequences.** evaluatePartnerCapability (identity-access) and the new SOS-path membership
  check (safety-location) now independently read the same PartnerMembership table through two
  separate, intentionally-duplicated port methods — accepted rather than unified behind a shared
  module dependency, consistent with this codebase's existing module-boundary discipline (see
  ADR-051's own note on PartnerMembershipPort vs. the Rider MembershipPort). Verified:
  tsc --noEmit clean across all 8 packages, 201/201 tests pass (2 new: a member-vs-non-member
  offerHelp case and a plain-Rider-never-checked-membership regression guard), next build
  succeeds, and every changed web file lints clean.

## ADR-057: SMS/WhatsApp OTP channel toggle; mobile release builds move to MSG91's Widget SDK

- **Context.** Requested: an explicit SMS/WhatsApp toggle on OTP screens (MSG91 also offers
  WhatsApp delivery), and — per the request's literal spec — mobile adopting `sendotp_flutter_sdk`
  with `OTPWidget.initializeWidget/sendOTP/retryOTP/verifyOTP`. Before touching code, the existing
  ADR-034 MSG91 integration was inspected in full (send/verify application layer, both adapters,
  rate limiting, dev-bypass, both platforms' login/signup screens) — it already matched nearly
  every requirement in the request (widget SDK on web with the exact widget ID/token already live
  in `apps/web/.env`, server-side `verifyAccessToken` re-verification, one-account-per-number,
  account-type mismatch screens, rate limiting, a `NODE_ENV`-gated dev bypass). Two things were
  not resolvable from the code alone and were confirmed against MSG91's public docs
  (docs.msg91.com, pub.dev) before implementing, rather than guessed:
  1. **MSG91's channel selection lives only on `retryOtp`/`retryOTP`, never on the first send.**
     Confirmed for both the JS widget (`window.sendOtp(identifier, success, failure)` — no third
     argument) and the Flutter SDK (`OTPWidget.sendOTP({'identifier': ...})` — no channel key).
     Only the retry/resend call takes a channel: JS widget string codes `'SMS-11'` /
     `'VOICE-4'` / `'EMAIL-3'` / `'WHATSAPP-12'`; Flutter SDK numeric codes `11`/`4`/`3`/`12` for
     the same four. (The JS widget hook already in this codebase had `retryOtp("text", ...)` —
     an unverified placeholder per its own comment at the time it was written; corrected to the
     confirmed `'SMS-11'`/`'WHATSAPP-12'` codes here.) Consequence: there is no way to make the
     *first* OTP go out on WhatsApp without the default-channel send firing too — asked the user
     directly rather than picking silently, given the cost/UX tradeoff (see Decision below).
  2. **MSG91's native server-to-server OTP API** (`control.msg91.com/api/v5/otp`, what
     `msg91-native-otp.adapter.ts` calls, and what mobile used exclusively before this change) is
     the older, simpler product — WhatsApp delivery is consistently described in MSG91's docs as
     available "for mobile number as a contact point" via the Widget product, never confirmed for
     this native API. Also asked the user directly, since committing mobile to the Widget SDK is
     an architecture change (client gets a token, backend re-verifies it) with real security-model
     implications, not just a dependency bump.
  Both questions were put to the user rather than resolved unilaterally, given this is a live
  production auth system. Answers: **(1)** the toggle applies from the very first send —
  send-then-auto-retry-on-the-chosen-channel, accepting that the phone may receive both an SMS
  and a WhatsApp message once (same code, MSG91 bills for both deliveries) when WhatsApp is
  picked. **(2)** mobile release builds adopt `sendotp_flutter_sdk`, replacing the native-API send
  path for real devices.
- **Decision.**
  - **`OtpChannel` (`"sms" | "whatsapp"`)** — new on both platforms, mirrored 1:1: web's
    `apps/web/lib/use-msg91-widget.ts` / `OtpChannelToggle.tsx`; mobile's new
    `msg91_otp_repository.dart` (`enum OtpChannel`) / `otp_channel_toggle.dart`. `sendOtp(...,
    channel)` on both platforms: fire the default-channel send, and if `channel === "whatsapp"`,
    immediately follow with a `retryOtp`/`retryOTP` call on the WhatsApp channel code — the
    send-then-auto-retry pattern from the question above, implemented identically on both
    platforms since both hit the same MSG91 Widget product now.
  - **Mobile release builds**: new `Msg91OtpRepository` (`apps/mobile/lib/features/auth/data/`)
    wraps `sendotp_flutter_sdk` — `sendOtp`/`retryOtp`/`verifyOtp`, mirroring
    `use-msg91-widget.ts`'s shape exactly. `verifyOtp` returns MSG91's access token, which
    `AuthRepository.verifyOtp` forwards unchanged as the `code` sent to the existing, *unchanged*
    `POST /api/auth/phone-number/verify` — the same endpoint mobile always used, the same
    shape-based discriminator (`NATIVE_OTP_SHAPE`) that already existed in
    `otp-verify.application.ts` to tell a native numeric code from an opaque widget token,
    written for exactly this eventuality even though mobile hadn't used it before. **Zero backend
    changes were needed for verify** as a result — the server-side trust boundary
    (`msg91-widget-verify.adapter.ts`'s `verifyAccessToken`) already applied uniformly to
    whichever platform's token showed up.
  - **Mobile debug builds keep the pre-ADR-057 backend-proxied native-API flow**, gated on
    Flutter's `kDebugMode` (`AuthRepository.sendOtp`/`resendOtp`). This is not a hedge or
    unfinished migration — it's required: MSG91's real widget rejects a fake code before our
    backend ever sees it, so `TEST_RIDER_PHONE`/`TEST_SERVICE_PROVIDER_PHONE`/`TEST_OTP`
    (`test-otp-bypass.ts`) and the `SHOW_OTP_TOAST` dev-bypass — both explicitly required to keep
    working, per the request — can only function through a path our own backend controls. The two
    flows structurally cannot share one code path once mobile's real send goes client-side; kept
    as two, selected automatically by build mode, never a runtime toggle. The WhatsApp option is
    disabled in the app's toggle UI while on this path (SMS/native-API only), with a tooltip
    explaining why.
  - **Widget credentials on mobile**: `kMsg91WidgetId`/`kMsg91WidgetTokenAuth`
    (`app_config.dart`), same values as web's `NEXT_PUBLIC_MSG91_WIDGET_ID`/
    `NEXT_PUBLIC_MSG91_WIDGET_TOKEN_AUTH`, safe to embed in the binary by the identical reasoning
    (MSG91 scopes a widget by domain/app in its own dashboard, not by keeping this pair secret).
    `MSG91_AUTH_KEY` — the genuinely secret credential used for server-side `verifyAccessToken` —
    remains exactly where it already was: server-only, never referenced by either client.
    Override via `--dart-define=MSG91_WIDGET_ID=...`/`MSG91_WIDGET_TOKEN_AUTH=...` for a
    non-production widget, mirroring `kApiBaseUrl`'s existing override pattern.
- **Consequences / open risk, reported rather than silently worked around, per the request's own
  instruction to do so:**
  - `sendotp_flutter_sdk` has published exactly two versions (0.0.1, 0.0.2) and its public docs
    show the *call* shape, not the *response* shape. `Msg91OtpRepository`'s `_extractReqId`/
    `_extractToken` parse defensively across several plausible key names rather than assuming
    one, and every failure path converts to a generic `ApiException` message rather than
    surfacing the SDK's raw text. **Live-device confirmed 2026-08-20** (real mobile OTP send
    failing in the field, `"IPBlocked"` shown to the user): MSG91's widget API returns **HTTP 200**
    with `{"type": "error", "message": "<reason>"}` on rejection — a normal, non-throwing
    response, not a 4xx/5xx (same "always-200, read the body" quirk `sms.adapter.ts` already
    documents for the plain sendsms API). `_extractReqId` had no `type === "error"` guard (unlike
    `_extractToken`, which already had one) and `retryOtp` didn't inspect its response at all, so
    an `"IPBlocked"`/any-other-rejection response was silently read as a *successful* `reqId` (or
    silently swallowed on the WhatsApp-channel retry) — the SDK's raw error text ended up on
    screen not because it was deliberately surfaced, but because the send was wrongly treated as
    having succeeded and a *later* call failed differently. Fixed: both methods now check
    `type === "error"` (a new shared `_isErrorResponse` helper) before reading `message` as a
    success value, restoring the documented intent that failures always surface the same generic
    `ApiException` message, never MSG91's raw text.
  - **Separately, a real MSG91-side configuration gap, not a code bug:** the shared `BIKIEOTP`
    widget (id `366865617643373439363036`, used by both platforms) has **`"mobileIntegration": 0`**
    in its live MSG91 config (`GET .../getWidgetProcess`, read-only, no OTP sent) — `sendotp_flutter_sdk`'s
    own README states this must be enabled for the SDK to function. Web is unaffected because the
    browser `<script>` widget is a separate MSG91 product path (domain-restricted, not
    integration-flag-gated). A probe against `sendOtpMobile` with this widget's real credentials
    (invalid identifier, no real OTP triggered) returned an anomalous 302 redirect to a different
    host (`otpwidget.msg91.com`) carrying an internal auth-bypass JWT, ultimately erroring —
    consistent with MSG91 routing non-integration-enabled mobile calls through a gated path. User
    is enabling "Mobile Integration" on the existing widget via MSG91's dashboard directly (an
    additive setting per MSG91's docs — doesn't alter anything the browser widget relies on); no
    code or widget-ID change needed on either platform once that's done.
  - The `'text'` → `'SMS-11'` channel-code correction on web's `retryOtp` is a behavior change to
    an already-live code path (previously used for plain SMS resend, no WhatsApp option existed).
    Also needs a live end-to-end test — nothing here is unit-testable, since both send/verify legs
    talk to MSG91 directly from the browser/app.
  - `flutter analyze` / `flutter test` were assumed unavailable (no `flutter` on the shell tool's
    PATH — same as when ADR-056 was written) until a `pubspec.yaml` edit here triggered the IDE's
    own Dart/Flutter extension to run `pub get` in the background, which surfaced the SDK's real
    location (`C:\Users\ADMIN\Documents\flutter sdk\flutter`, not on PATH but present on disk).
    Both were then run for real, directly against that path: `flutter analyze` found exactly one
    issue, pre-existing and unrelated (`partner_onboarding_screen.dart`'s `http` import, present
    before this change) — zero issues in any file this ADR touched. `flutter test` passed all 112
    tests, including the existing `AuthRepository.sendOtp`/`verifyOtp` cases exercising the
    `kDebugMode` branch exactly as predicted. `flutter build apk --debug` was also attempted, for
    a full native compile check beyond static analysis — it failed, but at Gradle/Java toolchain
    initialization (`Java 25.0.2` incompatible with this project's pinned `Gradle 8.12`, before
    compiling a single source file), a pre-existing environment configuration gap unrelated to
    `sendotp_flutter_sdk` or any file this ADR touched — not attempted to fix here, out of scope.
  - Web-side changes verified normally: `tsc --noEmit` clean, changed files lint clean, existing
    vitest suite unaffected (this change touches no backend logic — `otp-verify.application.ts`'s
    discriminator, the actual thing making mobile's new flow work, was already covered by
    `identity-access.test.ts` before this change and needed no modification).

## ADR-058: Rider membership purchase sends the DLT-approved "BIKIE_Sub" SMS confirmation

- **Context.** MSG91 has a second, already-DLT-approved transactional SMS template beyond the
  SOS-alert one this codebase already used (`MSG91_TEMPLATE_ID`, `sms.adapter.ts`): "BIKIE_Sub"
  (Sender ID `KSHIDL`, template ID `1077368990007493633`), fixed text `Hello Rider
  ##alphanumeric##; Welcome to BIKIE Community, You are successfully subscribed for BIKIE annual
  Membership, your membership will be renewed on ##alphanumeric## as Noted by KSHIDL`. Requested:
  send it whenever a user subscribes. The template's own copy — "annual Membership" — only
  describes the **Rider** membership plan (₹99/365 days); the Service Provider plan is ₹99/*month*
  as of ADR-056, so this template is factually wrong for it and was never wired to that purchase
  path. A separate template would be needed if Service-Provider-specific SMS confirmation is ever
  wanted, never this one (India's TRAI DLT content firewall requires an exact match to a
  registered template's fixed text, so "annual" can't be dynamically swapped for "monthly" at
  send time either).
- **Decision.**
  - **`SmsPort.send`** gained an optional third `templateId` parameter, overriding the adapter's
    configured default (`MSG91_TEMPLATE_ID`) for this one call — every previously-existing caller
    (SOS alerts) is unaffected, since omitting it preserves the exact prior behavior. Needed
    because the adapter previously assumed one single DLT template for the whole app; a second
    template requires a second ID reachable per-call, not a second hardcoded default.
  - **New `MSG91_MEMBERSHIP_SUB_TEMPLATE_ID`** env var (`.env.example`, `apps/web/.env` — the
    real value from the DLT dashboard screenshot). Same `MSG91_SENDER_ID`/`MSG91_AUTH_KEY` as
    every other MSG91 send — only the template ID differs, matching how `MSG91_OTP_TEMPLATE_ID`
    already coexists with `MSG91_TEMPLATE_ID` for the same reason.
  - **`SMSService.sendMembershipSubscribed(phoneNumber, name, renewalDate)`** builds the exact
    template text with `name` and a formatted `renewalDate` filling the two `##alphanumeric##`
    slots, and passes the new template ID through to `sms.send`.
  - **`MembershipService.purchaseMembership`** calls it once the membership row is created,
    reading `phoneNumber`/`name` via `userRepository.findById`. Fire-and-forget with its own
    `.catch` — mirrors `AccountTypeRequestService.review`'s established pattern in this codebase:
    a notification failure must never fail an otherwise-successful purchase. Skipped entirely
    when the user has no `phoneNumber` on file (should not happen for a phone-signup account, but
    the email/password admin path exists — see ADR-055's own note on this). **Never wired into
    `PartnerMembershipService.purchaseMembership`** — see Context above.
- **Consequences.** New tests: `communications.test.ts` confirms an explicit `templateId`
  overrides the adapter's default and that omitting it still falls back to `MSG91_TEMPLATE_ID`
  (SOS alerts unaffected); new `membership.service.test.ts` confirms the SMS fires with the right
  arguments, is skipped without a phone number, and never propagates a failure into the purchase
  response. `tsc --noEmit` clean across services/database/web, 206/206 tests pass (5 new),
  `next build` succeeds.

## ADR-059: SOS dispatch SMS moves to the DLT "BIKIE_SR" template; a real DLT-compliance gap found; new vehicle-registration field; SMS capped to nearest 10

- **Context.** Requested: a third DLT SMS template — "BIKIE_SR" (Sender ID `KSHIDL`, fixed text
  `Hello Riders/Service Providers, Rider ##alphanumeric##, with Vehicle registration number is
  ##alphanumeric## having some emergency situation at ##alphanumeric## ;Please reach out to Rider
  to Provide Moral support and Adequate help, as noted by Kiesh India`) — sent to nearby riders and
  Service Providers when someone raises an SOS, capped to 10 recipients when more are nearby.
  Investigating where SOS dispatch actually sends SMS today (`fan-out.application.ts`'s
  `dispatchToRecipient`, called from both `fanOut` and `escalation.application.ts`) surfaced a
  real, pre-existing production bug: every SOS SMS — to nearby riders, Service Providers,
  emergency contacts, and admins alike — has been going out as `buildTextBody`'s free-text,
  multi-line body (role hint, distance, maps links, GPS coordinates) with only
  `MSG91_TEMPLATE_ID` as its DLT tag. That text does not, and structurally cannot, match any
  single fixed DLT template — India's TRAI content firewall requires an exact match, not "close
  enough." This SMS has very likely been silently rejected by MSG91 on every send since the SOS
  feature shipped; the failure was caught into `summary.errors` (visible only in the create-alert
  API response's `dispatch.errors` array and server logs), never surfaced anywhere a human would
  actually see it. The user's own "BIKIE_SR" template is the fix for the two roles it's addressed
  to; emergency contacts/admins remain on the broken free-text path, since no approved template
  exists for that copy — flagged as a known, separate, still-open gap rather than silently
  patched over by reusing "BIKIE_SR" for a role it doesn't address.
  - **Data gap found and resolved via explicit user decision, not assumed:** the template needs a
    Vehicle Registration Number, and nothing in BIKIE captured one anywhere — not on
    `RiderProfile` (which has `vehicleType`/`vehicleBrand`/`vehicleModel`, ADR-014, but no
    registration number), not on `SOSAlert`, not on `Bike`. Asked the user rather than inventing a
    source or shipping a permanent `"N/A"` placeholder to real SMS recipients; asked separately
    whether the "cap to 10" applies to SMS only or the whole dispatch (push/WhatsApp/email too),
    since those questions have materially different risk (a data-model change touching two
    platforms' onboarding forms, vs. a behavior change to the escalation system other ADRs have
    carefully tuned). The user's clarifying-question response was not captured by the tool UI and
    they said to continue; both were resolved by explicit reasoning here rather than silently
    guessed, so the tradeoffs are on record: **(1)** add `vehicleRegistrationNumber` to
    `RiderProfile`, mirroring the existing three vehicle fields' pattern exactly (optional,
    settable from onboarding/Settings, most riders will leave it empty — same posture ADR-044
    already established for its siblings) rather than adding a field to the time-pressured
    SOS-creation flow itself. **(2)** cap SMS only — in-app push/WhatsApp/email are unaffected by
    the cap, since under-notifying on those channels has real safety cost and neither is
    per-message billed; SMS is both.
- **Decision.**
  - **New `RiderProfile.vehicleRegistrationNumber`** (migration `20260820090000_rider_vehicle_registration_number`,
    additive/nullable, no backfill), threaded through the exact same points as the sibling
    `vehicleType`/`vehicleBrand`/`vehicleModel` fields: `rider-profile.repository.ts`
    (`RiderProfileRow`/`toDTO`/`RiderProfileInputData`/`sharedFields`),
    `RiderProfileDTO`/validation schema, the web onboarding form + `RiderDetailsSettings`
    (`RiderProfileExtraFields.tsx`'s `VehicleDetailsFields`), and mobile's
    `RiderProfileInput`/`rider_onboarding_screen.dart`. Also joined into `sos.repository.ts`'s
    alert query alongside the other three vehicle fields (`ALERT_USER_INCLUDE`), exposed on
    `SOSAlertDTO` as `riderVehicleRegistrationNumber`, and — since it's already fetched — also
    surfaced directly in both platforms' SOS detail UI next to the existing vehicle
    type/brand/model line, not only inside the SMS text.
  - **`buildSmsTemplateBody(alert)`** (`dispatch-message.ts`) — the "BIKIE_SR" template's exact
    fixed text, `"N/A"` fallback for an unset vehicle registration (never an empty string, which
    risks the DLT filter rejecting the whole message for not matching `##alphanumeric##` at all).
    `dispatchToRecipient` uses it, with `MSG91_SOS_HELP_TEMPLATE_ID`, only for
    `NEARBY_RIDER`/`SERVICE_PROVIDER` recipients on the SMS channel specifically; every other
    channel (WhatsApp/email/in-app) and every other role keep their existing, richer bodies
    unchanged.
  - **`SmsPort.send`'s `templateId` parameter** (already added in ADR-058) is what makes per-call
    DLT template selection possible here too — no further port changes needed.
  - **`markSmsEligibility(recipients, limit = SOS_SMS_RECIPIENT_LIMIT)`** (`fan-out.application.ts`,
    limit defaults to 10) sorts the combined nearby-rider + Service-Provider candidate array by
    `distanceMeters` ascending and marks only the nearest `limit` `smsEligible: true` (rest
    `false`) — a new immutable-copy function, not a mutation. New `SOSRecipient.smsEligible?:
    boolean` field (`undefined`/`true` = eligible) read by `dispatchToRecipient`'s SMS branch;
    every other channel ignores it entirely. Applied at all three places `escalation.application.ts`
    builds a combined candidate batch before dispatch (`seedEscalation`'s `toNotify`, and both of
    `tickEscalation`'s `fresh` arrays) — per-dispatch-batch, not a lifetime-per-alert counter, so a
    later radius-widening tick gets its own fresh 10 among newly-eligible candidates. Emergency
    contacts/admins/emergency-services recipient lists are never passed through this function —
    the cap doesn't apply to them (small, fixed-size, not the "nearby pool" concern this addresses).
- **Consequences.** New tests in `safety-location.test.ts`: `buildSmsTemplateBody` matches the
  registered text exactly (including the `"N/A"` fallback and redacted-aware location), and
  `markSmsEligibility` picks the nearest N, doesn't mutate its input, treats a missing
  `distanceMeters` as farthest, and defaults to a limit of 10. Existing PII-redaction test
  (`dispatch PII redaction`) still passes unmodified — its assertions (`riderText` excludes exact
  GPS/phone, includes the rider's name) hold identically true of the new template text. `tsc
  --noEmit` clean across database/types/validation/services/web; 213/213 backend tests pass (7
  new); `next build` succeeds. Mobile: `flutter analyze` — 1 issue, pre-existing and unrelated
  (`http` not declared as a direct dependency in `partner_onboarding_screen.dart`); `flutter
  test` — 112/112 pass, no regressions.
  - **Toolchain bug hit and worked around, not silently absorbed:** this machine's Flutter SDK
    (3.47.0 / Dart 3.13.0) is newer than the `analyzer` package `build_runner` resolves
    (`pubspec.lock` pinned `analyzer: 7.6.0`), and `analyzer`'s AST-to-summary linker has no case
    for a newer Dart syntax node (`DotShorthandPropertyAccess`) — `dart run build_runner build`
    crashes (`Exception: Missing implementation of visitDotShorthandPropertyAccess`) partway
    through regenerating `.freezed.dart`/`.g.dart`, after its first step has already deleted all
    44 of them, leaving the mobile app uncompilable until it finishes or is reverted. `flutter pub
    upgrade` only moved the lock to `analyzer: 7.7.1` (still too old — build_runner's own
    constraint blocks a jump to the fixed `14.x` line, which would need major-version bumps of
    `build_runner`/`freezed`/`json_serializable` themselves) and, separately, pulled in a new
    native-assets transitive dependency (`objective_c`) whose build hook broke outright on this
    machine's path; both were reverted rather than pursued further, since a multi-major dependency
    upgrade to fix codegen tooling is out of scope for a one-field change. **Actual fix applied:**
    hand-patched the two affected generated files
    (`rider_profile_model.freezed.dart`/`.g.dart`, `sos_model.freezed.dart`/`.g.dart`) to add the
    new field at every site `freezed`/`json_serializable` would generate it (getter, `copyWith`
    call signature and both implementations, constructor param, field, `toString`, `==`,
    `hashCode`, JSON to/from) — mechanical, since freezed's output is fully deterministic per
    field, and verified via `flutter analyze` (no new errors) plus the IDE's own Dart analysis
    server surfacing real-time type errors while each site was being patched. This is a stopgap:
    the next time someone runs `build_runner` on a machine with a compatible `analyzer`, it will
    regenerate these files from source and silently supersede the hand patch — nothing to clean up
    later. The other 42 previously-tracked generated files were untouched (confirmed via
    `git status`/`git diff` showing zero diff on them after two separate accidental
    `--delete-conflicting-outputs` deletions this session, both restored via `git checkout HEAD --
    <path>` before being hand-patched).
  **Not fixed here, flagged as follow-up:** emergency-contact/admin SOS SMS remains on the
  free-text body that likely fails MSG91's DLT filter — needs its own approved template before
  it's actually fixable, and applying "BIKIE_SR" to a role it doesn't address would be worse than
  the current silent failure, not better.

## ADR-060: Cron routes were fully implemented but nothing scheduled them in production — `docker-compose` cron service added

- **Context.** Asked "will we get a cron error in future" — a forward-looking question that
  turned out to have a present-tense answer. ADR-052 (2026-08-11) hardened the three
  `/api/cron/*` routes (`sos-escalate`, `sos-resolve`, `rider-location-cleanup`) for concurrency
  safety and flagged one unresolved item: `vercel.json`'s Hobby-plan cron-frequency cap (once/day)
  is too coarse for `sos-escalate` (needs ~1min) and `sos-resolve` (needs ~5min). Re-investigating
  that item now surfaces something more fundamental: **this app was never actually deployed to
  Vercel at all.** `.github/workflows/deploy.yml` SSHes into a self-hosted VPS and runs
  `docker compose build web && docker compose up -d --no-deps web` — a single-service Compose
  stack with no cron mechanism of any kind. `vercel.json` at the repo root is inert leftover
  config from an earlier deployment plan; it does nothing on the actual host. Net effect: all
  three cron routes have been fully implemented, tested, and documented since ADR-030/044/052 —
  and **none of them have ever been triggered automatically in production.** SOS alerts that
  don't find a nearby responder at their *initial* radius have no path to widen further or
  eventually reach admins on timeout; stale alerts never auto-resolve; stale rider-location
  sharing never auto-disables. This is a live safety-feature gap, not a hypothetical future one.
- **Decision.** Added a fourth, minimal service to `docker-compose.yml`: `cron`, built from a new
  `docker/cron/` image (Alpine + busybox `crond`, no heavier scheduler needed for three periodic
  HTTP calls). It runs alongside `web` in the same Compose stack, so it ships and redeploys with
  everything else — no separate VPS-side setup, no new external dependency/account.
  - **Schedule** (`docker/cron/entrypoint.sh`, written into `/etc/crontabs/root` at container
    start): `sos-escalate` every 1 minute, `sos-resolve` every 5 minutes,
    `rider-location-cleanup` every 15 minutes — matching the frequencies already documented in
    `PRODUCTION_INTEGRATIONS.md` and `API.md`, just finally actually running them.
  - **Reaches `web` over the internal Compose network** (`http://web:3000`, the service name and
    the container's own listen port — see `docker-compose.yml`'s existing `PORT: "3000"`), not
    the public `bikie.app` domain. Never depends on DNS, the reverse proxy, or TLS being up —
    matters for a scheduler whose whole job is noticing when something else has gone wrong.
  - **Same secret, no new credential to provision**: `CRON_SECRET` comes from the identical
    `env_file: ./apps/.env` the `web` service already reads — the same value `/api/cron/*` already
    requires via `Authorization: Bearer`.
  - **The secret never appears in the crontab file or in `crond`'s own execution log.** `crond -l
    2` (needed so job runs are visible via `docker logs`, not just crond's own lifecycle) logs the
    literal command line it executed for each job. Putting the curl call with its bearer token
    directly in the crontab would have leaked the secret into container logs on every single tick.
    Instead, the crontab only ever invokes `/usr/local/bin/run-cron.sh <route-name>` — a separate
    script that reads `CRON_SECRET` from its own environment (inherited from the container,
    exactly like the crontab's own environment is) at execution time. `crond` only ever logs the
    script name and argument.
- **Consequences.** No code/business-logic changes — the cron *routes* were already correct
  (ADR-052's atomic-claim work stands unchanged); this is purely deployment infrastructure closing
  a gap between "implemented" and "actually running." `.docs/TASKS.md`'s ADR-052 follow-up item is
  closed (differently than originally framed — not a Vercel plan upgrade, since Vercel was never
  in the picture). **Not verified in this environment**: no Docker available here to actually
  build/run the `cron` image or confirm `web` receives its traffic — needs a real deploy plus a
  `docker logs` check on the VPS (`docker compose logs cron` should show a job line every minute).
  If a different deployment target is ever adopted later (e.g. an actual move to Vercel, or a
  Kubernetes CronJob), this `cron` service becomes redundant and `vercel.json`'s existing (still
  unused) `crons` gap would need revisiting instead — noted here so a future reader doesn't assume
  both mechanisms are simultaneously required.

## ADR-061: `requireMembership()` was gating Service-Provider SOS actions against Rider membership — added `requireSosAccess()`

- **Context.** Reported: a Service Provider could see an SOS request in "Nearby Requests" but
  clicking into it returned "This is a BIKIE Membership perk, join a plan to continue" — the exact
  copy `toResponse()` (`apps/web/lib/require-role.ts`) reserves for the Rider `Membership` upsell —
  despite the provider holding an active, completely separate Partner Membership (ADR-051 already
  established these as two independent systems). Tracing it: `GET /api/sos/alerts/[id]` (the alert
  detail fetch both `sos_detail_screen.dart`/`PartnerSosRequestScreen` on mobile and
  `/dashboard/sos/[id]`/`/partner/sos/[id]` on web call) was gated by `requireMembership()`, whose
  `evaluateMembership()` (`identity-access/application/access.application.ts`) reads only
  `MembershipPort.hasActiveMembership` — the Rider table — and admins aside, denies everyone else
  outright. A pure Service-Provider account (never a Rider member, correctly so under the
  dual-capability model, ADR-053) fails this unconditionally, regardless of its own Partner
  membership status. The same gate turned out to sit on nearly every SOS action a helper performs:
  `POST .../offer` (a Service Provider's "ACCEPT" reuses this endpoint per the FINAL PRODUCT
  MODEL), `.../decline` ("typically a partner browsing Nearby Requests" per its own doc comment),
  `.../offers/[offerId]/withdraw`, and the active-session `GET`/`.../status` routes — every one of
  these already had its own internal ownership/capability logic layered on top
  (`requireAvailableAndCapacity`, `SOSSessionService`'s per-action ownership checks), but none of
  that mattered because `requireMembership()` rejected the request before any of it ran.
- **Decision.** Added `evaluateSosAccess()` to the identity-access module: same session/admin-
  bypass fast paths as `evaluateMembership()`, but branches on `accountType` (ADR-053) before
  picking which membership system to read — Service Provider sessions check
  `PartnerMembershipPort.hasActivePartnerMembership` (plus the existing non-`SUSPENDED` profile
  check `evaluatePartnerCapability` already applies), everyone else keeps reading the Rider
  `MembershipPort`, unchanged. Added `requireSosAccess()` (`require-role.ts`) as the route-level
  wrapper, mirroring `requireMembership()`'s shape exactly but resolving the `toResponse()` context
  ("rider" vs "partner") from whichever branch was actually evaluated, so the denial copy always
  matches the caller's own membership system. Swapped `requireMembership()` → `requireSosAccess()`
  on exactly the routes a helper (Rider community-responder *or* Service Provider) can hit:
  alert detail, offer, the deprecated `respond` alias, decline, withdraw-offer, session detail, and
  session status. Left every reporter/admin-only or Rider-only route (create/cancel/resolve an
  alert, accept/reject one of several offers, rate a completed session, list an alert's offers,
  the nearby-partners lookup) on `requireMembership()` — those actions are never performed by a
  Service Provider account, so branching them would be undefended surface for no benefit.
- **Consequences.** Both platforms share the identical fix with zero client-side changes needed for
  the underlying bug, since mobile and web's partner SOS screens already call these same
  `/api/sos/**` routes (ADR-044/045's explicit "no separate partner backend flow" design paying
  off here). Mobile's existing `ApiException.isMembershipRequired` → "Subscribe" snackbar action
  now fires with the correct Service-Provider message instead of the Rider one; web's parallel
  `/partner/sos/[id]` page previously had no equivalent handling at all (a failed ACCEPT there
  just fell through to a generic "Something went wrong" toast) — added the same Subscribe-link
  treatment for parity. Verified with `pnpm -w run test` (214/214 passing, no test relied on the
  old rider-only behavior for any of the swapped routes) and a clean `tsc --noEmit` on both
  `@bikie/services` and `apps/web`. Not yet manually smoke-tested against a live database with an
  actual Service-Provider test account (`partner@bikie.app`) clicking through a real SOS alert on
  either platform — recommended before considering this fully closed.

## ADR-062: A partner's own offer was invisible everywhere once made — added a "Pending Responses" list, and Home/Requests/Active all surface SOS now

- **Context.** Reported: on the Service Provider side, an SOS request wasn't visible on Home,
  wasn't visible on the Requests tab, and wasn't visible on the Active tab either — checked all
  three, found nothing. A live-database read (`packages/database`, direct Prisma query against
  production) traced the exact case: partner "ritedh" (MECHANIC, available, `verificationStatus:
  DRAFT` — correctly still operational per ADR-049) is 3.9km from an open `BIKE_BREAKDOWN` alert
  and matches it by every rule `partnerMatchesAlertType`/`listNearbyOpenRequests` applies — but an
  `SOSAlertResponse` row already exists for that exact `[alertId, responderId]` pair, status
  `OFFERED`, created 9 days earlier. `listNearbyOpenRequests`'s `responded` filter (ADR-045)
  correctly excludes it from "Nearby Requests" — that filter's entire job is to stop an
  already-answered alert from reappearing as if it were new. But the rider never accepted or
  rejected that offer, so no `SOSSession` was ever created, meaning "Active Assistance"
  (`listActiveSessionsForHelper`, which only reads `SOSSession` rows) never picks it up either.
  Result: the instant a partner taps Accept, their own request vanishes from every list in the
  app until a rider acts on it — which, per this production data, can simply never happen. The
  only place the pending state was ever visible was the specific alert's own detail screen
  (`PartnerSosRequestScreen`/`/partner/sos/[id]`), and only within the *same app session* that made
  the offer — `_myOffer` was tracked purely as local widget state (ADR-045's own comment: `GET
  /api/sos/alerts/[id]/offers` is reporter/admin-only, so the original design never expected to
  need this from anywhere else). Reopening the alert later, or opening it fresh from a
  notification, re-derived `needsResponse` (Accept/Decline) as if no offer had ever been made,
  since `myOffer` was `null` again — a second Accept tap would then 409 with `ALREADY_RESPONDED`.
- **Decision.** Added `SOSAlertResponse`-status `OFFERED` as a first-class, independently visible
  state: `listPendingOffersForResponder` (`sos-session.repository.ts`) returns this partner's own
  offers still awaiting the rider, scoped to alerts still `ACTIVE`/unassigned (an offer whose alert
  already resolved is not "pending" anymore, just stale). Wired through the existing
  `SosOfferRepositoryPort` → `PartnerDashboardApplication.listPendingOffers` →
  `SOSSessionService.listPendingOffers` → new `GET /api/partner/sos/pending` route, mirroring
  `/nearby` and `/active`'s exact shape (`PartnerPendingOfferDTO`, `@bikie/types`). Surfaced on
  both platforms:
  - **Mobile Home** — new "Waiting for Confirmation" preview section (mirrors the existing
    "Nearby Requests"/"Active Assistance" sections), linking to the Active tab.
  - **Mobile Active tab** — now shows two sections, "Waiting for Confirmation" (pending offers)
    above "Confirmed" (the existing `SOSSession` list) — the natural home for this state, since
    tapping an entry opens the same `/sos/{id}` detail screen either way.
  - **Mobile Requests tab** — a compact banner ("You have N responses waiting for rider
    confirmation") linking to Active, so a partner checking Requests isn't left thinking their
    offer silently vanished.
  - **`PartnerSosRequestScreen`/`/partner/sos/[id]` (web)** — `_resolveMyOffer` (mobile) / a
    dedicated `useEffect` (web) now falls back to this same pending-offers list to seed
    `myOffer`/`_myOffer` on cold open, fixing the "shows Accept/Decline again for an alert already
    offered on" bug at its actual source, not just the visibility gap.
  - **Web Overview page** (`/partner`) — previously showed zero SOS content at all (only fleet
    stats); added `PartnerSosPreview`, a client-side glance (confirmed sessions, pending offers,
    then nearby requests, first 3 total) linking to `/partner/sos`, matching what mobile's Home
    tab has always shown. `/partner/sos` itself gained the matching "Waiting for Confirmation"
    section between "Nearby Requests" and "Active Assistance".
- **Consequences.** No change to the offer/accept/session state machine itself — this is purely a
  new read path plus two UI bugs (stale local `myOffer` state, and Web Overview's total absence of
  SOS content) fixed at the same root cause. `pnpm openapi:generate` re-run for the new route (143
  routes now, from 142). Verified with `pnpm -w run test` (214/214) and a clean `tsc --noEmit` on
  `@bikie/services` and `apps/web`; mobile verified via `flutter analyze`/`flutter test` after
  regenerating freezed/json codegen for the new `PartnerPendingOffer` model. Not yet manually
  smoke-tested against the live "ritedh" account that surfaced this bug — recommended next.

## ADR-063: A deep-linked notification tap could exit the app on back-press; a rider's own open SOS alert had no visible home on either dashboard

- **Context.** Two reports while testing ADR-062 live. First: opening Notifications as a Service
  Provider and pressing the hardware back button closed the app entirely instead of returning to
  the previous screen. Traced to `main.dart`'s push-tap handler: a notification tapped while the
  app was killed resolves to a route (`/notifications`, `/sos/:id`, etc. — `notification_deep_
  link.dart`) and calls `router.go(next)`, which — by design, per its own comment ("the app never
  renders Home first") — replaces the *entire* navigation stack with just that one screen. Since
  none of these deep-link targets are nested inside the app's `ShellRoute`, there was nothing left
  in the stack once that screen was open; Android's default for an empty Navigator stack is to
  exit the app rather than fall back to any screen. Second: after sending an SOS alert, a rider
  had no reliable way back to it — the only paths were the one-time "View Alert" button on the
  send confirmation (easy to dismiss without tapping) or the SOS tab's full nearby-community list
  (which requires sharing location and mixes in everyone else's alerts, unlike a "my alerts" view).
- **Decision.**
  1. `main.dart`'s deep-link listener now does `router.go('/')` then `router.push(next)` instead
     of a bare `router.go(next)` — landing on Home first, then pushing the actual target on top,
     so the target screen is still what's shown (deep link kept its promise) but back-press now
     has Home to return to instead of nothing.
  2. Added a "my own open alerts" read, independent of location-sharing state: `getActiveAlertsForReporter`
     (repository) → `SosAlertRepositoryPort.getActiveAlertsForReporter` → `SosApplication.getMyActiveAlerts`
     → `SOSService.getMyActiveAlerts` → new `GET /api/sos/alerts/mine` (`requireMembership`, no
     `lat`/`lng` needed). Surfaced as a banner on both dashboards' Home page — mobile's rider
     `HomeScreen` (`_MyActiveSosAlertBanner`, right where the "SOS leads Home" panic cards already
     live) and web's `/dashboard` (`MyActiveSosAlertBanner.tsx`) — linking straight to the alert's
     own detail page when one is open, hidden otherwise.
- **Consequences.** The back-button fix applies to every deep-linked entity (`sos_alert`,
  `sos_session`, `Trip`, `conversation`, the generic `/notifications` fallback), not just
  Notifications — all of them shared the same unguarded `go()` call. The new "my alerts" read
  is a plain additive query (`status: "ACTIVE", userId`), no schema change, and reuses the exact
  redaction/DTO path `getActiveAlerts`/`getAlertById` already go through. `pnpm openapi:generate`
  re-run for the new route (144 routes, from 143). Verified with `pnpm -w run test` (214/214),
  `tsc --noEmit` clean on `@bikie/services`/`apps/web`, and `flutter analyze`/`flutter test`
  (112/112) after a full `flutter clean` + fresh `flutter build apk --debug` (also the concrete
  fix for a still-open, separate issue this same session: an interrupted `build_runner` run had
  left several generated Dart files deleted mid-regeneration, which had gotten committed as-is —
  restored from the prior commit and hand-completed the one new class's generated code, since the
  code-gen toolchain itself currently crashes on this SDK/analyzer version mismatch).

## ADR-064: Formalizing the RED/AMBER severity split on Service Provider dispatch — confirmed correct, documentation/tests brought in line with the code

- **Context.** A full audit of SOS dispatch was requested: verify from the actual code (not
  documentation) exactly who receives an SOS alert, compare against the intended rule ("every SOS
  reaches both eligible nearby Riders and eligible nearby Service Providers"), and fix any
  mismatch. The audit found the code already enforces a narrower, severity-conditional version of
  that rule — `resolveServiceProviders` (`escalation.application.ts`) returns zero candidates
  outright when `deriveSeverity(alert.type) === "EMERGENCY"`, and the same gate is independently
  applied to the partner-facing browse list (`listNearbyOpenRequests`,
  `partner-dashboard.application.ts`). This exact behavior was implemented and tested earlier in
  the same working session, on an explicit prior instruction: *"when the rider request for the red
  alert emergency then you have to send that alert to the riders only for community support not to
  the service provider."* Presented with the discrepancy against this audit's literal "always
  both" framing, the outcome was to **keep the existing behavior** — the RED/AMBER split is the
  actual, intended business rule, not a bug, and "both" in the original ask was always scoped to
  AMBER/ASSISTANCE alerts. Two real gaps surfaced during the audit, unrelated to the dispatch logic
  itself: (1) `.docs/SOS.md`, this project's authoritative SOS spec, described Service Providers as
  going out "together" with riders unconditionally, with no mention anywhere of the RED exclusion
  — a reader would reasonably conclude every alert reaches both; (2) `.docs/API.md`'s description
  of `POST /api/sos/alerts` was stale in a different way, still describing the *pre*-ADR-047 model
  ("same-city partners are reached later, as the SERVICE_PROVIDERS escalation tier") that the
  actual "together, at every radius step" behavior replaced; (3) the severity gate itself had never
  had a dedicated ADR — the code comments loosely cite "ADR-047," but that number belongs to an
  unrelated earlier decision (the ADR-046b migration/orphaned-account repair), a copy-paste-era
  mislabel now impossible to silently correct without leaving the trail this entry provides; (4)
  the severity gate was verified only on the automatic-dispatch path (`escalation.test.ts`
  coverage) — the parallel browse-list path (`listNearbyOpenRequests`) had zero test coverage of
  its own copy of the same gate.
- **Decision.** No production code changed — this ADR is the formal record of a decision already
  live in the codebase, correcting the process gap (a real behavior change shipped without one)
  rather than the behavior itself. Concretely: (1) rewrote `.docs/SOS.md`'s intro, §2 "Alert
  kinds," §3 create-sequence, and §4 staged-escalation section (prose + both Mermaid diagrams) to
  state the RED/AMBER split explicitly everywhere Service Provider dispatch is mentioned, replacing
  every unqualified "together"/"regardless" claim; (2) rewrote `.docs/API.md`'s `POST
  /api/sos/alerts` row to describe the actual current fan-out (contacts + tier-1 riders +
  tier-1 AMBER-only providers, together, ADR-047) instead of the stale pre-ADR-047 tier-fallback
  description; (3) added two unit tests for `listNearbyOpenRequests`'s severity gate (RED excluded
  even for an otherwise-eligible general-responder partner; AMBER included for a type-matched
  partner), mirroring the existing `tickEscalation` coverage's shape exactly.
- **Consequences.** Zero runtime/behavior change — `pnpm -w run test` 216/216 (214 prior + 2 new).
  Every doc claim about SOS dispatch now traces to a real, dated ADR instead of a mislabeled one.
  Future readers of `.docs/SOS.md`/`API.md` can no longer reasonably conclude RED alerts reach
  Service Providers.

## ADR-065: P0 security fixes from the Community/Provider-location audit — message-send authorization, conversation locking, ride-detail privacy

- **Context.** A full functional/security audit (companion to ADR-064) of Rider Community and
  Service Provider location found three P0 gaps, all confirmed directly from code, not
  documentation: (1) `sendMessage` (`messages.application.ts`) had no conversation-membership
  check at all — any authenticated user who obtained or guessed a `conversationId` could post
  into a Ride Room chat they were never part of; (2) `Conversation.isLocked` existed and was
  surfaced in DTOs, but `sendMessage` never checked it, so a moderator-locked conversation still
  silently accepted new messages; (3) `GET /api/trips/[slug]` — deliberately public for discovery
  — returned the exact meeting-point coordinates and the full approved-member roster to any
  caller, authenticated or not, before they'd ever joined or been approved.
- **Decision.**
  1. `sendMessage` now checks `ports.store.isParticipant` first and returns `NOT_FOUND` (not a
     distinguishable `FORBIDDEN`) for a non-participant — the same shape `getMessages` already
     used on read, so probing a conversation id can't confirm it exists. No admin bypass added
     (unlike `getMessages`' moderation-view path) — there's no prior precedent for an admin
     injecting messages into a conversation they aren't part of.
  2. Added `isConversationLocked`/`setConversationLocked` to `message.repository.ts` (the same
     underlying write `moderation.repository.ts`'s admin-lock path uses, duplicated rather than
     cross-imported so rides-community's own port doesn't depend on the trust-safety module) and
     wired the read side into `sendMessage` as a `403 LOCKED` check.
  3. Added `redactTripDetailForViewer` (`rides-community/domain/visibility.ts`), mirroring
     `redactAlertForViewer`'s existing SOS pattern (ADR-045) exactly rather than inventing a new
     privacy rule: `meetingPoint`/`meetingLat`/`meetingLng`/`members` are nulled/omitted for any
     viewer who isn't the organizer, an approved member, or an admin. General discovery fields
     (title, dates, price, seats, organizer name) stay public — the route's own public/
     unauthenticated design is preserved, only the sensitive subset is gated. Removed the route's
     `revalidate = 60` ISR hint, since a per-viewer response must never be cached and served to a
     different viewer.
- **Consequences.** `TripService.getBySlug` gained an optional `viewer` parameter
  (`{userId, isAdmin}`, defaulting to unauthenticated) — the one call site (`GET /api/trips/[slug]`)
  was updated; nothing else called it. Verified both platforms already null-guard
  `meetingLat`/`meetingLng` (no crash risk) and neither renders `members` outside the
  already-correctly-gated Ride Room, so no client-side UI changes were needed for the redaction
  itself. Added 10 new tests (3 messaging, 7 rides-community) covering participant/lock rejection,
  successful send, and redaction for bystander/unauthenticated/organizer/member/admin viewers.
  `pnpm -w run test` 226/226, `tsc --noEmit` clean on `@bikie/services`/`@bikie/database`/
  `apps/web`, `flutter analyze`/`flutter test` unaffected (112/112) since no mobile code changed
  for this ADR.

## ADR-066: Rider-facing "Nearby Service Providers" map — reused existing Leaflet/flutter_map + OpenStreetMap infrastructure, no Google Maps

- **Context.** Requested a map showing nearby Service Providers, explicitly ruling out Google Maps
  or any paid map subscription. Before writing anything, confirmed via a codebase audit
  (companion to ADR-064) that this infrastructure already exists almost in full: web already had
  `leaflet` installed and two working OSM-tile components (`LocationPicker.tsx`,
  `PartnersMap.tsx`); mobile already had `flutter_map`/`latlong2`/`geolocator` and a working
  `PartnersScreen` with its own `FlutterMap`; both already called the real
  `GET /api/partners/nearby` endpoint with a working "find providers near me" flow
  (`NearbyPartnersPanel.tsx` on web). The only gaps against the ask: markers carried no
  category/availability/distance detail (only a bare name), nothing filtered out offline or
  lapsed-membership providers, and nothing stated that a pin is a business location rather than a
  live position.
- **Decision.** Extended rather than replaced the existing components (no new map package on
  either platform):
  1. `PartnersMap.tsx`'s `PartnersMapPin` gained optional `typeLabel`/`isAvailable`/
     `distanceMeters`; markers switched from a bare `.bindTooltip(name)` to `.bindPopup(...)` with
     that detail plus a "Business location, not live GPS" line. Mobile's `PartnersScreen` markers
     gained a `GestureDetector` opening a `showModalBottomSheet` with the same information (no
     popup plugin needed — core Flutter widgets only).
  2. Added an opt-in `eligibleOnly` query param to `GET /api/partners/nearby` (threaded through
     `findPartnersNearPoint` → the partners module's port/application/service → the validation
     schema), applying the exact same eligibility rule SOS dispatch already uses
     (`isAvailable` + an active `PartnerMembership`). Defaults to off, so the endpoint's other
     existing behavior (a general public directory that shows an offline partner with a badge
     rather than hiding them) is unchanged for any caller that doesn't ask for it. Both
     `NearbyPartnersPanel.tsx` and mobile's `PartnersScreen` now pass `eligibleOnly=true`.
  3. Added the "business location, not live GPS" disclaimer in three places per platform: the
     panel/screen's intro copy, a caption under the map, and inside every marker's detail popup.
- **Consequences.** `PartnerService.findNearby`'s `options` type gained `eligibleOnly?: boolean`
  end to end (repository → port → application → service → validation → route); no repository-level
  test added (this codebase has no existing direct-Prisma-repository test harness — verified via
  `tsc --noEmit`, which is clean across `@bikie/database`/`@bikie/validation`/`@bikie/services`/
  `apps/web`). `pnpm -w run test` 226/226, `flutter analyze` clean (one pre-existing unrelated
  info-level lint), `flutter test` 112/112. **Confirmed and delivered without Google Maps or any
  paid map provider** — OpenStreetMap tiles via Leaflet (web) and flutter_map (Android) end to
  end, exactly as requested. Not yet addressed (out of this ADR's scope): the SOS "Share
  Mechanic/Fuel Contact" quick-action query (`findPartnersNearPointForDispatch`) still has no
  availability/membership filter — flagged in the original audit, not part of the map ask.

## ADR-067: Ride cancellation lifecycle implemented — schema enum and code both existed, nothing ever triggered the transition

- **Context.** The Community audit (ADR-064's companion report) found `TripStatus.CANCELLED` and
  dashboard "Cancelled"/"Completed" tabs already existed, but zero code anywhere ever set a
  `Trip.status` to `CANCELLED` — there was no cancel endpoint at all. `getRideStatsForUser`'s
  `ridesCancelled` field (already returned by the API) counts `TripParticipant.status ===
  "CANCELLED"` (an individual leaving a ride) — a different, already-working concept, left
  untouched.
- **Decision.** Added the missing lifecycle end to end, reusing every adjacent piece that already
  existed rather than inventing new ones:
  - `cancelTrip(tripId)` (repository): `UPDATE ... WHERE status = 'UPCOMING'` — a conditional
    update, not a plain one, mirroring `approveParticipantAtomically`'s existing idempotency
    pattern; returns the row count so a double-submit or a cancel racing a completion both read
    back as `NOT_UPCOMING` rather than silently double-processing.
  - `TripApplication.cancelTrip(slug, userId, isAdmin, reason?)`: organizer-or-admin only: on
    success, locks the Ride Room conversation (new `ConversationLookupPort.setLocked`, backed by
    the same underlying write moderation's admin-lock uses) and posts a system message
    announcing it *before* locking (visible in history); notifies every approved member and every
    still-pending requester (the latter has no other way to learn the ride they applied to is
    gone) via a new `TRIP_CANCELLED` notification type — added to `NotificationType` (`@bikie/
    types`) and to both hand-duplicated copies of that union that already existed
    (`notification.repository.ts`'s `NotificationTypeValue`, the Postgres `NotificationType` enum
    itself) and to both Android-notification-channel mappings that already existed and already
    carried an explicit "keep in sync" comment (`push-channel.ts` and Flutter's
    `push_channels.dart`) — routed into the existing `ride_channel`, not the default one.
  - `POST /api/trips/[slug]/cancel` (web) + `TripRepository.cancelTrip` (mobile) — both call the
    identical shared endpoint. Added a "Cancel Ride" control to both platforms' organizer-facing
    trip detail view (web: inline two-step confirm in `RideActionsPanel.tsx`; mobile: a native
    confirmation `AlertDialog`), since neither had one.
  - Discovery automatically excludes a cancelled ride once this ships — `findTrips`' existing
    `status: "UPCOMING"` default filter already did the right thing, it just never had a
    `CANCELLED` row to exclude before now. The dashboard's "Cancelled" tab
    (`dashboard/trips/page.tsx`) was already correctly wired to bucket by `status` client-side —
    also just never had a real row to show.
  - **Incidental fix, found while checking migration status for this work**: a *prior* session's
    migration (`20260820090000_rider_vehicle_registration_number`, ADR-059) had been committed to
    the repo but never actually applied to the live database — `RiderProfile.vehicleRegistrationNumber`
    genuinely did not exist as a column, `prisma migrate status` confirmed it directly against the
    live DB. Purely additive/nullable, so applied it together with this work's own new migration
    (`ALTER TYPE "NotificationType" ADD VALUE 'TRIP_CANCELLED'`) via `prisma migrate deploy`, then
    regenerated the Prisma client. Flagging here since it was a live, latent gap (any query
    explicitly selecting that column would have failed with a real SQL error) unrelated to this
    ADR's own scope — same "committed but never deployed" failure mode as ADR-060's cron gap.
- **Consequences.** Added 6 new `cancelTrip` application tests (not-found, forbidden, admin
  override, the idempotency 0-rows case, full success path asserting lock+system-message+
  notifications+actor-dedup, and the no-conversation-yet case) plus 3 new mobile repository tests.
  `pnpm openapi:generate` re-run for the new route (145 routes, from 144). `pnpm -w run test`
  232/232, `tsc --noEmit` clean across every touched package, `flutter analyze` clean (one
  pre-existing unrelated info lint), `flutter test` 115/115. Not yet addressed: rescheduling still
  has no notification/validation (P2, separate item), and pending `TripParticipant` rows on a
  cancelled trip are left as-is rather than explicitly transitioned — harmless since
  `evaluateJoinRequest`'s trip-status check already blocks any further action on them.

## ADR-068: P2 fixes from the Community audit — destination filter, reschedule validation/notification, leave-ride notification, rate limiting

- **Context.** Closing out the remaining items from the ADR-064 audit, in the requested priority
  order.
- **Decision.**
  1. **Destination filter.** `findTrips`' `destination` filter matched only the legacy relational
     `destination.slug` link, which ADR-037 stopped populating at ride creation (organizers now
     type a freeform `destinationName`) — the filter had been matching zero post-ADR-037 rides.
     The filter dropdown still legitimately offers the curated catalog as a list of place names,
     so the fix resolves the selected slug to that destination's display name and matches
     `destinationName` case-insensitively against it, OR'd with the legacy relational link for any
     trip that still has one.
  2. **Reschedule validation.** `createTripSchema`/`updateTripSchema` gained a shared
     `refineDateOrder` check (`endDate` must be after `startDate`) — but a partial update can
     change just one date, which the schema alone can't validate against the trip's own other
     date. `TripApplication.update` now re-derives the effective start/end (incoming value or the
     trip's current one) and rejects `INVALID_DATES` if still inverted. Also added
     `SEATS_BELOW_APPROVED`: shrinking `seatsTotal` below the already-approved count is now
     rejected outright (previously it silently left `seatsLeft` inconsistent — more "left" than
     the new total allowed, while still letting new riders join past the organizer's actual
     intent). `seatsLeft` is now explicitly recomputed alongside any `seatsTotal` change.
  3. **Reschedule notification.** A date change now sends a direct `TRIP_RESCHEDULED` notification
     to every approved member (excluding the organizer), not just a system chat message they might
     not have open — mirroring the pattern ADR-067's cancellation notification already
     established. A non-date field edit keeps the existing chat-message-only behavior unchanged.
  4. **Leave-ride notification.** Leaving an APPROVED spot now also notifies the organizer directly
     (reused the existing generic `"SYSTEM"` notification type rather than adding a new enum value
     for a single, low-frequency event) — previously only a system chat message existed, easy to
     miss. Withdrawing a still-`PENDING` request (never occupied a seat) still doesn't notify,
     matching the existing scope of the seat-related side effects.
  5. **Rate limiting.** Added `enforceRateLimit` to `POST /api/trips` (10/hour) and
     `POST /api/trips/[slug]/requests` (20/10min) — both previously unlimited despite the same
     utility already guarding message-send and SOS-alert-create elsewhere in the codebase.
- **Consequences.** `TRIP_RESCHEDULED` added to `NotificationType` (`@bikie/types`, the
  hand-duplicated `notification.repository.ts` copy, the Postgres enum via a new migration, and
  both Android-channel mappings) — same four-places pattern ADR-067's `TRIP_CANCELLED` addition
  established. Added 9 new tests (destination filter has no direct unit — covered by the
  `findTrips` repository function's own behavior, not separately mocked — the rest: 7 for
  `update()`'s validation/reschedule paths, 2 for `leaveRide`'s new notification). `pnpm -w run
  test` 241/241, `tsc --noEmit` clean on every touched package, `flutter analyze`/`flutter test`
  115/115 (no mobile code touched — every P2 fix is server-side and reached identically by both
  clients through the same endpoints). **Found but out of this ADR's scope**: mobile has no
  edit/reschedule UI at all (no `updateTrip` method, no edit screen) — the reschedule fix is
  fully correct and reachable from web today, but a mobile organizer currently has no way to
  reschedule a ride in the first place. Flagged for a decision, not built unprompted, since it's a
  new mobile feature rather than a fix to something that already existed there.

## ADR-069: Membership purchase — payment idempotency + one-active-membership guard + a production dev-mode gate

- **Context.** A pre-implementation audit of the ADR-043/051 Razorpay flow (requested, read-only)
  found three real gaps, none of which needed the webhook / payment-ledger / mobile-SDK work that
  belongs to ROADMAP Milestone 4:
  1. `POST /api/membership/purchase` and `POST /api/partner-membership/purchase` create a
     membership row on every successful call with **no idempotency** — the signature check is
     stateless, so replaying the same valid `{razorpayOrderId, razorpayPaymentId,
     razorpaySignature}` (a re-fired Razorpay callback, a double-submit) mints a second membership.
  2. Nothing stopped a user who already holds an active membership from buying another and
     stacking a second active row.
  3. While `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` are unset, the simulated-checkout fallback
     activates a membership from a **client-supplied dummy `paymentId`** with no verification.
     That is intended for dev/preview (ADR-043), but there was no guard preventing it from also
     granting free memberships in a production deploy where the keys were simply forgotten.
- **Decision.**
  - **DB is the idempotency authority.** `UserMembership.paymentId` / `.razorpayOrderId` and the
    `PartnerMembership` equivalents are now `@unique` (nullable — Postgres permits many NULLs, so
    free-tier and grandfathered `legacy-free-partner-plan` rows are untouched). Hand-written
    migration `20260830100000_membership_payment_idempotency`, four `CREATE UNIQUE INDEX`
    statements, matching the ADR-043 hand-migration precedent. Every existing seed/backfill row
    inserts NULL for both columns, so index creation does not conflict with current data.
  - **Service layer checks first, repo recovers from the race.** `MembershipService`/
    `PartnerMembershipService.purchaseMembership` now (a) if a payment reference is supplied, look
    it up via the new `membershipRepository.findByPaymentReference` and return that existing row
    as `{ ok: true, membership }` (idempotent replay — no new row, no re-fired confirmation SMS);
    (b) otherwise reject with `{ ok: false, reason: "ALREADY_ACTIVE" }` when
    `getActiveMembership` is non-null. `createMembership` additionally catches a `P2002` unique
    violation (two concurrent purchases of the same payment) and returns the winner's row.
  - **Discriminated-union result, not an exception** — mirrors `BookingService.create`. The
    routes map `reason: "ALREADY_ACTIVE"` → `409 { error: "ALREADY_ACTIVE_MEMBERSHIP" }`.
  - **`RazorpayService.isDevFallbackAllowed()`** = `process.env.NODE_ENV !== "production"`. All
    four checkout/purchase routes now return `503 { error: "PAYMENTS_UNAVAILABLE" }` instead of
    the simulated path when Razorpay is unconfigured **and** `NODE_ENV === "production"`. A
    Service Provider **free** plan (`price 0`) is checked before this gate and still activates
    with no payment in any environment.
- **Consequences.**
  - `purchaseMembership`'s return type changed from `UserMembershipDTO` /
    `PartnerMembershipDTO` to the `{ ok }` union — only the two purchase routes and the service
    tests consume it; both routes updated, `membership.service.test.ts` updated, new
    `partner-membership.service.test.ts` added (9 membership-purchase tests total, 6 of them
    new; full suite 241→247 passing across 20 files, `tsc --noEmit` clean on
    `web`/`@bikie/services`/`@bikie/database`).
  - **Not a full "one active membership" lock.** Two *simultaneous* first-time purchases with
    *different* payment ids by the same user still both pass the `getActiveMembership` check and
    create two rows — the unique indexes are on the payment identifiers, not `userId`. A
    `userId`-scoped partial unique index (`WHERE status = 'ACTIVE'`) would close it but collides
    with the future renewal/upgrade flow (Milestone 4), so it was left out deliberately. The
    service check covers the real-world case (sequential double-submit, revisiting the page).
  - **Migration not applied here** — no DB credentials in this environment; the file is ready,
    same "applied on explicit user go-ahead" caveat as every prior migration.
  - Membership expiry was reconfirmed as out of scope — ADR-052 already closed it (evaluated
    lazily at query time, no cron). The Razorpay webhook, a payments ledger table, and mobile
    native checkout remain unbuilt Milestone-4 items (see the audit).

## ADR-070: Membership billing — one immutable invoice per activation, unified `/api/billing/*`, HTML receipt

- **Context.** After the ADR-069 hardening, an audit against a full production-ready payment
  spec found the membership flow had no persisted **payment/invoice record** — the
  `UserMembership`/`PartnerMembership` rows carried a `paymentId`/`razorpayOrderId` but nothing
  captured *what was charged* (amount, plan name, duration, membership window, payer identity),
  no receipt number, no history endpoint, and no viewable/downloadable receipt. Everything else
  the spec asked for already existed and was **reused unchanged**: DB-backed dynamic plan config
  (`price`/`durationDays`/`isActive` + admin CRUD is the single source of truth — no `₹99` or
  duration literal anywhere in checkout logic), server-side order pricing, HMAC signature
  verification, ADR-069's `paymentId`/`razorpayOrderId` unique indexes + `ALREADY_ACTIVE` guard +
  `isDevFallbackAllowed()` production gate, and the ADR-058 Rider confirmation SMS.
- **Decision.**
  - **One `MembershipInvoice` table for both account types** (chosen over mirrored
    `User…`/`Partner…` invoice tables) — `accountType` column, a nullable `@unique`
    `userMembershipId`/`partnerMembershipId` (exactly one set), and a full **purchase-time
    snapshot**: `planName`, `amount` (`Decimal`), `currency`, `durationDays`,
    `membershipStartDate`/`membershipEndDate`, `customerName`, `customerPhone`. These are written
    once and never re-derived — an admin later editing a plan's price or duration leaves every
    historic invoice and membership untouched. `receiptNo` is `BIKIE-<year>-<6-digit sequence>`,
    unique, minted with a short retry loop on collision.
  - **Idempotent creation.** `paymentId` and `razorpayPaymentId` are each `@unique` on the
    invoice too, and `createInvoice` pre-checks by membership id / payment id and swallows a
    `P2002` race — so a replayed `/purchase` (already returning the existing membership per
    ADR-069) also yields exactly one invoice. Invoice creation lives in the membership services,
    right after `createMembership`, before the SMS.
  - **SMS trigger point unchanged, now with a persisted marker.** The Rider "BIKIE_Sub" DLT SMS
    still fires only after activation, Rider-only, fire-and-forget (a delivery failure never
    rolls back the purchase). It now runs *after* the invoice is written and stamps
    `MembershipInvoice.confirmationSmsSentAt` **only on a non-failing send** — a persisted
    "sent exactly once" marker that also leaves failed sends discoverable for a future retry
    job. Replays and `ALREADY_ACTIVE` rejections never reach the SMS. Service Provider purchases
    still send no SMS (the template's fixed text is annual-specific, the SP plan is monthly —
    ADR-058); they get an invoice but not a notification until a separate DLT template exists.
  - **Free-tier activation still gets a ₹0 invoice** so billing history is uniform; no payment
    refs, no SMS. The existing free Service Provider flow is otherwise untouched.
  - **Receipt = server-rendered HTML, no PDF library.** `GET /api/billing/invoices/[id]/receipt`
    returns a self-contained printable HTML document built from the stored snapshot
    ("Save as PDF" from the browser print dialog; renders in a mobile webview). Chosen over
    adding a PDF dependency / widening the image-only Cloudinary upload path — "reuse existing
    infra, no unnecessary external services".
  - **Unified read API, IDOR-safe.** `GET /api/billing/history` (the caller's own invoices,
    newest first) and `GET /api/billing/invoices/[id]` (+ `/receipt`) — every method scoped to
    `session.user.id`; a non-existent id **and** another user's id both return `404` (the
    service yields `null` for both), so ids can't be probed.
  - **Web** — a shared `BillingHistory` component on `/dashboard/membership` and
    `/partner/membership`, "View receipt" opening the HTML route. **Flutter** — a read-only
    `features/billing/` (history list + native receipt view) against the same APIs; models are
    plain classes with manual `fromJson` (this toolchain's `build_runner` is broken, and these
    are read-only DTOs). Native `razorpay_flutter` checkout was **not** added — still
    Milestone-4, cannot be built/tested here.
- **Consequences.** New migration `20260830120000_membership_invoice` (additive; new enum +
  table + 3 FKs; **generated, NOT applied** — same "apply on explicit go-ahead" rule as every
  migration). `MembershipService`/`PartnerMembershipService.purchaseMembership` now also write an
  invoice and (Rider) stamp the SMS marker — return type is unchanged from ADR-069.
  `isUniqueViolation` was extracted to `packages/database/src/lib/prisma-errors.ts` (was
  duplicated in the two membership repos by ADR-069). Backend 247→261 tests, `tsc --noEmit`
  clean on every package, `next build` green (3 new `ƒ` routes), `flutter test` 115→119,
  `flutter analyze` clean except one pre-existing unrelated `http`-import info. **Still
  Milestone-4 / not built:** Razorpay webhook + async reconciliation (a checkout the browser
  never confirms back leaves no invoice — synchronous verification only), a refund flow
  (`InvoiceStatus.REFUNDED` exists in the enum, unused), a confirmation-SMS retry job (the
  `confirmationSmsSentAt IS NULL` marker is in place for one), and mobile native checkout.

## ADR-071: Phase scoping — WhatsApp hidden (kept dormant), Admin removed from the Flutter app

- **Context.** Two explicit product-scope calls, actioned after a full audit (which confirmed
  the change surface is small — see that audit for the complete inventory):
  1. **WhatsApp is out of the current phase.** It must not appear in any user-facing flow now,
     but the plumbing may be added back in a later phase, so nothing is deleted — only hidden and
     isolated. Audit finding: WhatsApp is already **dormant in SOS dispatch** (the adapter's
     `isConfigured()` is `false` with no Meta/Twilio creds, so `fan-out.application.ts` never
     calls `.send()` — it only ever pushes a `wa.me` click-to-send *link string* into the
     response). The only **live** WhatsApp surface was the OTP delivery-channel toggle, plus
     several copy strings that *claimed* SOS notifies via WhatsApp when it does not.
  2. **The Flutter app is Rider / Service Provider only.** Admin is web-only going forward. Audit
     finding: mobile has **no** admin routes, screens, dashboard, navigation, or `/api/admin/*`
     calls — the entire admin footprint was one login-fallback label ("Admin or existing
     email?"), a doc comment, and a defensive `me?.role == 'ADMIN'` branch on the SOS detail
     screen.
- **Decision.**
  - **WhatsApp — OTP toggle:** gated behind a single flag — `WHATSAPP_OTP_ENABLED` (const,
    `apps/web/components/auth/OtpChannelToggle.tsx`) and `otpWhatsAppChannelEnabled` (mutable
    top-level, `apps/mobile/.../widgets/otp_channel_toggle.dart`), both `false`. While `false`,
    SMS is the only channel and the control renders nothing (no choice to present). The
    `OtpChannel` type/enum and the widget `retryOtp("WHATSAPP-12")` path are left **intact and
    dormant** — re-enabling is a one-line flip.
  - **WhatsApp — copy:** "WhatsApp" removed from the SOS confirm-body strings and the RED/AMBER
    `channels` lists (web `PanicAlertCards.tsx`, mobile `send_sos_sheet.dart`) and from the
    partner Settings notification blurb. WhatsApp also dropped from the "channel not configured
    on this deployment" report line — it's intentionally out of scope, not misconfigured. The
    numeric `WhatsApp x/y` "delivered" lines are left (guarded by `whatsappAttempted > 0`, always
    0 now, self-hiding).
  - **WhatsApp — untouched (dormant):** `whatsapp.service.ts`, `whatsapp.adapter.ts` (Meta +
    Twilio + `wa.me` DEV fallback), `channel-selection.ts`, the SOS `whatsappClickToSend` link,
    every `WHATSAPP_*` / `TWILIO_WHATSAPP_*` env var name in `.env.example`. No dependency to
    remove (Meta/Twilio are raw `fetch`, no SDK).
  - **Mobile Admin / login:** mobile login is now **phone + OTP only**. The "Log in with email
    instead" fallback (an admin-adjacent path — the seeded admin has no phone number) is hidden
    behind `mobileEmailLoginEnabled` (mutable top-level, `false`) in `login_screen.dart`: the
    toggle button no longer renders, so `_mode` can never leave `'phone'`. The `_emailSignIn`
    handler, the email/password sub-form, and `AuthRepository.signIn` are left **intact and
    dormant** — flip the flag to restore access for any legacy email-only account. The
    `me?.role == 'ADMIN'` branch in `sos_detail_screen.dart` is removed — cancel / offers-list /
    session-panel are now reporter-gated and "offer help" is for any non-reporter, i.e. pure
    Rider/SP semantics. `UserModel.role` (Better Auth sends it) and `RideRoom.canManage`'s
    `role == 'ADMIN'` check (that `role` is a server-set *ride-room-scoped* value mirroring
    `packages/types`, not account detection) are left as-is.
  - **Web Admin is completely untouched** — 21 admin pages + 39 `/api/admin/*` routes unchanged.
- **Consequences.** No schema, migration, env, API-surface, or payment/membership change.
  `apps/web` `tsc --noEmit` clean; `next build` green (165/165); backend `vitest` 261/261
  (unchanged — no backend touched); `flutter analyze` unchanged (1 pre-existing unrelated
  `http`-import info); `flutter test` 119/119. Pre-existing `react/no-unescaped-entities` lint
  nit on `PanicAlertCards.tsx` line 97 (`don't`) is in `HEAD`, not introduced here. **Re-enabling
  WhatsApp later:** flip the two flags, restore the copy, and (if real delivery is wanted through
  our own adapter rather than MSG91's widget) set the `WHATSAPP_*` or `TWILIO_WHATSAPP_*` creds.

## ADR-072: Store-review sign-in — fixed-code bypass works in production for a test-number allowlist; mobile "Delete Account"; web email-login button

- **Context.** Google Play / App Store review verifies the app against the **production**
  backend and can't receive a real SMS OTP, so it needs demo credentials that sign in without
  one. The existing `TEST_RIDER_PHONE`/`TEST_SERVICE_PROVIDER_PHONE` + `TEST_OTP` bypass
  (ADR-047) was hard-gated `NODE_ENV !== "production"`, so it was useless for review. Also: the
  web "Log in with email instead" affordance was a bare text link that didn't read as a control,
  and the mobile app had no in-app "Delete Account" entry point (a Play Store requirement).
- **Decision.**
  - **`isTestOtpBypassEnabled()` (`test-otp-bypass.ts`) now returns `true` in production too —
    but only when `TEST_OTP` **and** at least one of `TEST_RIDER_PHONE` /
    `TEST_SERVICE_PROVIDER_PHONE` are explicitly set.** A prod deploy that leaves them blank has
    no bypass at all. The blast radius is exactly the allowlisted accounts (plain Rider / Service
    Provider — no admin, no real user data); the fixed code is useless without one of the exact
    numbers, which are unique and operator-chosen. Chosen over a separate
    `TEST_OTP_BYPASS_IN_PRODUCTION=true` master switch — "the vars being set is the switch" — and
    over keeping it non-prod (which would force a separate staging build for every review).
  - **Web** (`login/page.tsx` + new `lib/test-phone.ts`): a client-visible allowlist
    `NEXT_PUBLIC_TEST_RIDER_PHONE` / `NEXT_PUBLIC_TEST_SERVICE_PROVIDER_PHONE`. When the entered
    number matches, the page **skips the MSG91 widget entirely** — no send, no `verifyOtp` — and
    posts the typed code straight to `authClient.phoneNumber.verify`, which the backend accepts
    only via the `test-otp-bypass` allowlist. The *numbers* are public by design (they unlock
    only the demo accounts); `TEST_OTP` stays server-side.
  - **Mobile** (`app_config.dart` + `auth_repository.dart`): `--dart-define=TEST_RIDER_PHONE=…`
    / `TEST_SERVICE_PROVIDER_PHONE=…` (empty fallbacks; replace with the real numbers for a
    zero-flag review build, same pattern as the embedded MSG91 widget id). `sendOtp`/`resendOtp`
    short-circuit for a matching number (no widget, no `/api/otp/mobile/send`), and `verifyOtp`'s
    existing `reqId == null` path posts the typed code directly — so this works in **release**
    builds, not just debug (the pre-existing debug-only native path is unchanged).
  - **Seed** (`prisma/seed.ts`): the `rider@bikie.app` / `partner@bikie.app` demo accounts are
    the review credentials. They now get Better Auth's `phoneNumber` (+ `phoneNumberVerified`)
    set from `TEST_RIDER_PHONE` / `TEST_SERVICE_PROVIDER_PHONE` (placeholders otherwise), and the
    Service Provider gets an **ACTIVE `PartnerMembership`** so a reviewer signing in as it can
    exercise the gated features instead of hitting the "Activate ₹99/month" wall. Not run here.
  - **Mobile "Delete Account"** (`profile_screen.dart`): a destructive-styled button for both
    account types, below "Sign out". A confirm dialog states plainly that it **signs out on this
    device only and does not delete account data** (contact support for real deletion) — a
    stopgap for the Play Store requirement; wire to a real deletion endpoint when built.
  - **Web email-login link → button** (`login/page.tsx`): the "Admin or existing email account?
    Log in with email instead" text link is now a full-width outlined button. Text unchanged —
    web Admin is supported (ADR-071 only removed the *mobile* framing).
- **Consequences.** No schema or migration change. `.env.example` documents the two new
  `NEXT_PUBLIC_TEST_*` names and the new production semantics of `TEST_*`. `.env` untouched (the
  operator sets the values). One identity-access test rewritten (prod-bypass now *works* when
  configured, still absent when not) — backend `vitest` 261→262, `tsc --noEmit` clean on
  `web`/`@bikie/services`/`@bikie/database`, `next build` 165/165, `flutter analyze` unchanged
  (1 pre-existing unrelated `http` info), `flutter test` 119/119. **Security note:** production
  now has a sign-in path that doesn't touch MSG91 for the allowlisted numbers — acceptable
  because it is opt-in via env, scoped to non-privileged demo accounts, and the fixed code is
  inert without an exact allowlisted number. Rotate `TEST_OTP` / retire the numbers after a
  review cycle if desired.
- **Addendum (2026-09-02).** Two production gaps surfaced when a reviewer actually tried the
  numbers:
  1. **Accounts didn't exist.** The seed is never run in production (`SEED_DB=false`), so
     `rider@bikie.app` / `partner@bikie.app` weren't there and `phone-exists` returned
     "no account". Fix: `packages/database/prisma/patch-store-review-phones.ts` (+ `.sql` twin) —
     a scoped, idempotent script that **creates** the two accounts if missing (phone+OTP needs no
     password row) then sets `phoneNumber`/verified, `accountType`/`role`, and for the SP an
     APPROVED `Partner` row + `partnerStatus` (`partner/layout.tsx` bounces `null` to
     `/partner-onboarding`) + one ACTIVE `PartnerMembership`. Run it inside the prod `web`
     container or via `psql` in the `postgres` container.
  2. **`NEXT_PUBLIC_TEST_*` isn't in the deployed build.** Those are inlined at `next build`, and
     the VPS build args don't pass them, so `isTestPhoneNumber()` was always false on the
     deployed site → the page tried a real MSG91 send → *"MSG91 widget not ready"*. Fix:
     `GET /api/auth-helpers/phone-exists` now also returns **`testOtpBypass`** (server-side, from
     `isTestBypassPhoneNumber` — the same runtime `TEST_*_PHONE`/`TEST_OTP` env the verify hook
     uses). Web `login/page.tsx` and mobile `auth_repository.dart` + `login_screen.dart` skip
     MSG91 whenever that flag (or the pre-existing client allowlist) is set, so the build-time
     `NEXT_PUBLIC_TEST_*` / `--dart-define` allowlist is now an optimization, not a requirement.
     `UserService.phoneNumberExists` return type gains `testOtpBypass: boolean`. Mobile
     `app_config.dart` fallbacks are also filled with the two live review numbers. No schema
     change; backend `vitest` 262/262, `flutter analyze`/`flutter test` unchanged.

## ADR-073: Razorpay activated with test credentials; Standard Checkout client hardened to match Razorpay's own docs

- **Context.** ADR-043/069/070 built the full Razorpay Standard Checkout flow (server-side order
  creation, `checkout.js` + handler function, server-side `HMAC-SHA256(order_id|payment_id, secret)`
  verification, idempotency, dev-fallback gate) but it had never run — `RAZORPAY_KEY_ID` /
  `RAZORPAY_KEY_SECRET` were blank. A Razorpay **test-mode** Key ID (`rzp_test_…`) is now available;
  re-reading Razorpay's Standard Checkout integration guide surfaced a few client-side gaps.
- **Decision.**
  - **`RazorpayService.createOrder` now stamps `notes`** on the order — `{ userId, planId,
    planName, accountType }`. Both checkout routes pass it. This is what a future `order.paid`
    webhook (still the one unbuilt piece — ADR-070 §remaining) and the Razorpay dashboard need to
    reconcile a payment back to a buyer/plan without trusting the client callback.
  - **`PaymentModal.tsx`** gains, per Razorpay's guide: an `rzp.on("payment.failed", …)` handler
    so a terminal failure surfaces in our UI instead of the modal sitting silent; `theme.color`
    (BIKIE accent, literal hex — checkout runs in Razorpay's iframe); and `prefill`
    (name/email/contact from the Better Auth session, placeholder `@bikie.local`/`@bikie.app`
    emails dropped) — Razorpay's own recommendation for conversion. New optional `prefill` prop,
    wired from `/membership` and `/partner/membership` (the latter gained `authClient.useSession()`).
    A shared `prefillFromSessionUser()` helper is exported from the modal.
  - **The test Key ID is set in `apps/web/.env`** (gitignored, key IDs are public anyway); the
    **Key Secret is left for the operator** to add — `isConfigured()` needs both, so nothing
    activates until then, and the dev-fallback simulated checkout keeps working meanwhile.
  - **Not changed:** the signature-verification formula (already exactly Razorpay's), the
    order↔user↔plan *binding* (the route still trusts the client's `planId` on `/purchase` — the
    `notes` stamp is reconciliation data, not enforcement; tightening that to reject a
    plan/amount mismatch against the stored order is still the audit's P0 item, deferred with the
    webhook). No webhook. No mobile Razorpay (still Milestone-4).
- **Consequences.** No schema/migration change. `.env.example` already documented the vars.
  `tsc --noEmit` clean (`web`, `@bikie/services`); backend `vitest` 262/262; `next build` green.
  Live end-to-end (test cards, `success@razorpay` UPI) is now possible once the Key Secret is
  added — until then unverified beyond code review, same as ADR-043.

## ADR-074: Admin "delete user" falls back to anonymise-in-place when the account has history

- **Context.** `DELETE /api/admin/users/[id]` did a hard `prisma.user.delete()`. Any account that
  had authored something with a restricting FK — bookings, bike/provider reviews, organised
  rides, ride participations, SOS responses/sessions, moderation actions — threw `P2003`, caught
  and surfaced as *"This user has existing bookings, reviews, organized rides, or moderation
  history and can't be deleted. Consider suspending the account instead."* So a real rider could
  never be deleted, only suspended. Also relevant: the mobile "Delete Account" button (ADR-072)
  is a stub with no backend.
- **Decision.** `adminRepository.deleteUser` is now two-tier:
  1. **Fast path** — try the hard delete. A fresh account with no authored history still deletes
     completely (Session/Account/Wishlist/memberships/invoices/rider-profile all cascade).
     Returns `{ ok: true, anonymized: false }`.
  2. **Slow path** — on `P2003`, run a transaction that *erases in place*: delete all Sessions +
     Accounts + PushSubscriptions (kills every login method), cancel any ACTIVE
     `UserMembership`/`PartnerMembership`, then `user.update` to `name: "Deleted User"`,
     `email: deleted+<id>@bikie.invalid`, `phone`/`phoneNumber` → null, `image` → null,
     `emailVerified`/`phoneNumberVerified` → false, `accountStatus: BANNED`
     (`accountStatusExpiresAt: null` — BANNED is permanent). Returns `{ ok: true, anonymized: true }`.
     The row survives only as an anonymous attribution on the history that references it.
  - Chosen over (a) cascading the delete through every dependent table — that destroys *other*
    users' data (a review on a bike, a ride others joined) and wipes safety/audit history; and
    (b) a schema migration flipping FKs to Cascade — same destruction, plus a migration. Erasure
    -in-place is the GDPR-style "right to erasure" pattern: remove the PII, keep the anonymised
    business/audit records. No migration — reuses the existing `BANNED` moderation fast-path
    (`isAccountRestricted`) so every auth gate already rejects the account.
  - `deleteUser`'s result type drops `HAS_DEPENDENCIES`; the route maps `NOT_FOUND` → 404,
    `ADMIN_PROTECTED` → 400, and echoes `anonymized` so the admin UI can say which happened. The
    confirm dialog and success toast now explain the two outcomes.
- **Consequences.** No schema change. Admin can now delete any non-admin account. An anonymised
  account still appears in the users list as a BANNED "Deleted User" (visible on purpose — it's
  the audit trail; a future `deletedAt` column could hide it). `tsc --noEmit` clean
  (web/services/database), `vitest` 262/262. This is also the backend the mobile "Delete Account"
  button should call once it does a real deletion rather than just signing out.

## ADR-075: Mobile membership checkout — native `razorpay_flutter` SDK

- **Context.** Once real `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` are configured,
  `/api/{membership,partner-membership}/purchase` requires a signature-verified payment
  (`razorpayOrderId`/`razorpayPaymentId`/`razorpaySignature`) and rejects a bare `paymentId` with
  `PAYMENT_VERIFICATION_REQUIRED` (ADR-069). The Flutter membership screens only ever sent
  `DUMMY-<uuid>`, so **all mobile membership purchase was dead** the moment Razorpay went live —
  web had the full flow (`PaymentModal.tsx`, ADR-043/073), mobile had nothing.
- **First attempt (reverted, never released).** Host `checkout.razorpay.com/v1/checkout.js` in a
  `webview_flutter` WebView, reusing the MSG91 pattern (ADR-057). It worked for cards / netbanking
  / wallets but **Razorpay Checkout suppresses the UPI-intent option inside an embedded WebView**
  (the tap-to-open GPay/PhonePe app-switch can't run there), so UPI never appeared — a
  showstopper for an Indian payments flow.
- **Decision.** Use the official **`razorpay_flutter` native SDK** (`^1.4.0`). The native sheet
  lists UPI apps + UPI ID + QR alongside cards / netbanking / wallets, and Razorpay maintains the
  platform integration.
  - `core/payments/razorpay_checkout.dart`: `showRazorpayCheckout({order, planName, prefill}) ->
    Future<RazorpayResult>` wires a `Razorpay()` instance's `EVENT_PAYMENT_SUCCESS` /
    `EVENT_PAYMENT_ERROR` / `EVENT_EXTERNAL_WALLET` listeners to a `Completer`, then
    `razorpay.open({key: order.keyId, order_id, amount, currency, name, description, prefill,
    theme, retry})`. Sealed `RazorpayResult` (`RazorpaySuccess` / `RazorpayCancelled` /
    `RazorpayFailed`) is unchanged, so the two screens' call sites barely moved (they just drop
    the old `BuildContext` arg — the native sheet is its own activity).
  - `key` comes from the server's checkout response (`order.keyId`) — the app embeds no Razorpay
    key and needs no `--dart-define`.
  - Platform config: `AndroidManifest.xml` gets a `<queries>` entry for `scheme="upi"` (Android
    11+ package visibility so Checkout can enumerate UPI apps); `Info.plist` gets
    `LSApplicationQueriesSchemes` (`tez`, `phonepe`, `paytmmp`, `bhim`, `credpay`) for the same
    on iOS. No ProGuard rules added — the app doesn't enable R8 minification.
  - Repos: `checkout({planId}) -> RazorpayOrder?` (`null` = `razorpayConfigured: false`, the
    dev/simulated path; `503` still throws `ApiException`) and `purchase(...)` takes the Razorpay
    triple. Rider and Service Provider screens run `checkout()` → `showRazorpayCheckout` → on
    success `purchase(triple)`; `null` keeps the legacy `DUMMY-` path for local dev; the Service
    Provider free-tier (price 0) path is unchanged (`purchase(planId)` with no payment).
- **Consequences.** New native dependency (`razorpay_flutter` + transitive `eventify`); a couple
  of transitive packages (`webview_flutter`, `vector_math`) pin slightly lower to satisfy it. No
  API/schema change — the backend was already mobile-ready. `flutter analyze` unchanged (1
  pre-existing unrelated `http` info), `flutter test` 119/119, backend `vitest` 262/262. Not
  done: an `order.paid` webhook (still the ADR-073 deferral) and a plan/amount re-check on
  `/purchase`.

## ADR-076: Admin financial reporting — reads the existing `MembershipInvoice` ledger; failed-payment ledger deferred

- **Context.** `/admin/reports` was a hard-coded `<EmptyState>` "coming soon" stub — no API, no
  data, never built. There was also no admin Transactions view. The DB *does* have a payment
  ledger: `MembershipInvoice` (ADR-070) — one immutable, snapshot-per-activation receipt for both
  account types (`amount`/`planName`/`durationDays`/membership window/payer are frozen at purchase
  time, so historic figures never move when a plan's price changes). What it does **not** record
  is anything that isn't a completed activation: a Razorpay order is created in `/checkout` and
  handed to the client but never persisted, and a `payment.failed` on the client only shows a
  toast. So a failed payment (e.g. `pay_TZ6C4zkf3Iu553`) exists only in the Razorpay dashboard.
- **Decision.**
  - **Reporting + Transactions are built directly on `MembershipInvoice`** — no new table, no
    duplicate ledger, no recomputation from current plan prices. `billing.repository.ts` gains
    `listTransactionsForAdmin` (server-side pagination, filter by accountType / status / plan /
    date range, search across receiptNo / name / phone / razorpay payment+order id / paymentId,
    sort newest|oldest), `getTransactionForAdmin`, `listTransactionPlanFacets`, and
    `getRevenueReport` (revenue rolling windows + range-scoped; by account type; by plan; by
    status; membership summary from `UserMembership`/`PartnerMembership`; daily time series).
  - New flat facade `AdminBillingService` (mirrors `BillingService`), CSV via the existing
    `buildCsv` + `MAX_ADMIN_CSV_ROWS`.
  - Routes (all `requireRole("ADMIN")`, server-side): `GET /api/admin/reports`,
    `GET /api/admin/transactions`, `GET /api/admin/transactions/[id]`,
    `GET /api/admin/transactions/export`. No financial figure is reachable without an admin
    session; no Razorpay secret is ever in a response.
  - UI: `/admin/reports` rewritten (range presets + custom, summary cards, recharts revenue/txn
    time series + account-type & status pies, by-plan / by-status / by-account-type tables,
    real empty states); new `/admin/transactions` (filter bar, paginated table, detail drawer,
    Export CSV that carries the active filters). Nav gains a "Finance" group.
  - **A failed/pending/cancelled-payment ledger (`PaymentTransaction`) is deferred to a
    follow-up** — it needs a schema migration and wiring into `/checkout` (record `CREATED`),
    `purchaseMembership` (mark `SUCCESS` + link the invoice), a client `payment-failed` report
    endpoint, and ideally a Razorpay `order.paid` / `payment.failed` webhook for authoritative
    status. Until then the Payment-status report shows only `PAID` / `REFUNDED` and says so.
- **Consequences.** No schema change in this step; `MembershipInvoice.status` already carries
  `PAID` / `REFUNDED` (ADR-070). Verified against real data: revenue totals sum the frozen
  snapshot amounts (a ₹1 payment reports as ₹1, never as the plan's ₹99), Rider vs Service
  Provider split correctly, date filters / search / pagination / CSV all work, empty states
  render when a period genuinely has no rows. `vitest` 262/262, `tsc` clean across
  types/validation/database/services/web, lint adds nothing over baseline, OpenAPI inventory
  regenerated (148 → 152 routes).

**2026-10-23 — `AdminTransactionDTO` gains `paymentType`/`subscription` (next automatic debit).**
The Transactions drawer showed what was already paid but nothing about an SP subscription's next
charge. `toAdminTransaction` now takes the same `paymentType`/`subscription` the user-facing
billing history already derives (`ONE_TIME`/`INITIAL_SUBSCRIPTION`/`AUTO_RENEWAL`, the earliest
invoice per subscription = initial, every later one = renewal) ? `listForUser`'s in-memory version
only works because it fetches one user's whole history at once, which doesn't hold for the admin
list's pagination/cross-user queries, so a bulk `groupBy` finds each referenced subscription's
*globally* earliest invoice instead (a renewal on page 2 must never be mislabeled just because its
authorization charge happens to land on page 1 — regression-tested). New
`InvoiceSubscriptionStateDTO.nextPeriodEnd` (the END of the period the upcoming charge starts) is
`currentPeriodEnd + that invoice's own durationDays` — identical arithmetic to every other period
boundary already computed this way, never guessed client-side. Drawer gets an "Auto-Renewal"
section; the list gets a "Next debit" column and an AUTO-DEBIT/Subscription-payment badge, mirroring
the user-facing Payment History's identical labeling (not a separate vocabulary).

**2026-10-24 — The drawer couldn't actually answer "was the last payment successful?" — a
pending/halted subscription looked identical to a healthy one.** Closed by giving the admin the
raw detail a Rider/SP-facing view deliberately simplifies away: `InvoiceSubscriptionStateDTO`
gains `renewalCount` (total invoices on the subscription minus the one `INITIAL_SUBSCRIPTION`
charge), and a new "Auto-payment failed" banner distinct from the healthy-ON state whenever
`subscription.status` isn't `created`/`authenticated`/`active`. New
`apps/web/lib/admin-subscription-display.ts` is the admin counterpart to
`apps/web/lib/partner-subscription-display.ts` (ADR-093-era) — same cancelled-beats-payment-
problem priority, but surfaces the literal Razorpay status word and the renewal count the SP-
facing one never needs. **Consolidation while implementing this**: `detailForRow` previously ran
its own per-row `count` query for "is this the earliest invoice," duplicating the admin list's
bulk `groupBy` — now both call one `paymentTypesFor(rows)`, which also makes `renewalCount`
available everywhere (`listForUser`, `findByIdForUser`, every admin transaction reader) rather
than needing a third implementation to add it only for admin.

## ADR-077: Exactly three MSG91 DLT templates — one per SMS type, no cross-fallback, no fourth

- **Context.** `SmsPort.send(to, message, templateId?)` did `resolvedTemplateId = templateId ??
  MSG91_TEMPLATE_ID`. So any typed SMS whose own env var was unset went out under
  `MSG91_TEMPLATE_ID` with the *wrong* body → India's DLT firewall rejects a mismatched body →
  silent non-delivery, no "you forgot to set X" signal. BIKIE has **exactly three** SMS types
  and three DLT templates — OTP, membership, SOS/Amber — and there is **no** fourth "generic
  SOS" template.
- **Decision.**
  - **The adapter uses `templateId` verbatim and never substitutes another.** It no longer reads
    `MSG91_TEMPLATE_ID`. A send with no `templateId` goes out with no `DLT_TE_ID` and logs
    `[SMS][CONFIG] … no DLT template id …`. Auth stays server-only; this adapter never carries
    OTPs.
  - **OTP is untouched** — `msg91-native-otp.adapter.ts` (`MSG91_OTP_TEMPLATE_ID`,
    `control.msg91.com/api/v5/otp`, server-rendered from the registered template) is a separate
    path and was not modified.
  - **Membership** — `SMSService.sendMembershipSubscribed` resolves
    `MSG91_MEMBERSHIP_SUB_TEMPLATE_ID`; if unset it returns `{ ok: false, provider:
    "unconfigured" }` **without calling MSG91** (logged). `MembershipInvoice.confirmationSmsSentAt`
    stays null so it retries on the next purchase.
  - **SOS / Amber** — `dispatchToRecipient` sends **every** dispatch recipient's SMS (nearby
    riders / service providers AND the reporter's contacts / admins / emergency services) under
    the ONE `MSG91_SOS_HELP_TEMPLATE_ID` ("BIKIE_SR") template, body `buildSmsTemplateBody`. If
    it is unset the SMS channel is skipped per recipient (logged, recorded in the dispatch
    summary's `errors`, `smsAttempted` not incremented) — WhatsApp / email / in-app, which carry
    the richer role-aware detail and aren't DLT-gated, are untouched. The reporter's contacts
    previously got a free-text SMS on `MSG91_TEMPLATE_ID`; they now get the "BIKIE_SR" body on
    the SMS channel (full detail still reaches them on the other channels).
  - **`MSG91_TEMPLATE_ID` is deprecated.** No product SMS reads it. Only the internal
    `/admin/sms` free-text tool (`SMSService.send`) referenced it; that now sends untemplated
    (labelled `"admin-manual"`) — it is an operator tool, not a DLT-registered product SMS.
    `SMSService.sendSOSAlert` (0 callers) was removed.
- **What is unchanged.** SOS severity / eligibility / dispatch RULES and recipient resolution
  (only which template id + body the *SMS channel* uses changed); the membership dedup; SMS
  staying fire-and-forget / `.catch`-wrapped so a MSG91 failure never fails or rolls back the
  membership or SOS operation. OTP flow byte-for-byte identical. No schema change, no WhatsApp.
- **Consequences.** Final architecture: OTP→`MSG91_OTP_TEMPLATE_ID`,
  membership→`MSG91_MEMBERSHIP_SUB_TEMPLATE_ID`, SOS/Amber→`MSG91_SOS_HELP_TEMPLATE_ID`, and
  nothing else. `communications.test.ts` proves the adapter never borrows `MSG91_TEMPLATE_ID`;
  new `sms.service.test.ts`; `safety-location.test.ts` verifies the redaction policy on the
  WhatsApp channel (SMS now always uses the one template body) + a "SOS SMS skipped when
  `MSG91_SOS_HELP_TEMPLATE_ID` unset" test. `vitest` 262→269, `tsc` clean. Operator must set
  `MSG91_MEMBERSHIP_SUB_TEMPLATE_ID` and `MSG91_SOS_HELP_TEMPLATE_ID` on the VPS (and ensure
  each registered template's fixed text matches `buildMembershipSubscribedBody` /
  `buildSmsTemplateBody`); `MSG91_TEMPLATE_ID` can be removed.

## ADR-078: Service Provider flow — refresh the cached session on every `partnerStatus` write; mobile prefills Razorpay `contact` from the registered number

- **Context.** Three field-reported Service Provider bugs, all rooted in stale state, not in the
  account-type architecture:
  - **A — SP shown the Rider experience / stuck on onboarding.** `apps/mobile`'s router branches
    on `accountType` / `partnerStatus` held in the in-memory `AuthState`, refreshed only at
    cold-start `bootstrap()` and after the onboarding screens. A notification tap
    (`pushTapListenerProvider` → `pendingDeepLinkRouteProvider` → `main.dart`) navigated without
    refreshing, so a user whose account changed server-side since their last launch kept routing
    as a Rider / kept `needsPartnerOnboarding == true` from a cached `partnerStatus: null`.
  - **B — Razorpay re-asks for the mobile number.** The two mobile checkout screens passed
    `contact: user?.phone`. `UserModel` had a `phone` field that `GET /api/auth/get-session`
    never populates — Better Auth returns the phone-plugin field `phoneNumber`. So `contact` was
    always null and Razorpay's native sheet showed the empty "Enter mobile number" step.
  - **C — Paid SP fails the SOS profile check.** "This requires an active Service Provider
    profile." is `require-role.ts`'s mapping of `PARTNER_NOT_APPROVED`, which `evaluateSosAccess`
    returns for an SP session only when `partnerStatus == null || partnerStatus === "SUSPENDED"`.
    The provider's real `partnerStatus` is `APPROVED` with an active `PartnerMembership` — the
    denial comes from a **stale cached session blob** (`partnerStatus: null`); the membership
    check is never reached.
  - Root of A(server side) and C: per ADR-055, when `secondaryStorage` (Upstash Redis) is
    configured — production — `internalAdapter.findSession` serves a `{session, user}` snapshot
    from Redis; `refreshCachedUserSessions(userId)` is what re-publishes the live DB row. It was
    wired into `admin/users/[id]`, `admin/account-type-requests/[id]`, `user/complete-phone-signup`
    only — **never** into any route that writes `User.partnerStatus`. This is the exact ADR-055
    backlog item. No-op in local dev (no Upstash), which is why the DB audit showed every SP row
    consistent while production misbehaved.
- **Decision.**
  - **Call `refreshCachedUserSessions` after every `User.partnerStatus` write.** Added to
    `PUT /api/partner/profile` (first upsert creates the `Partner` row + `DRAFT`),
    `POST /api/partner/application/submit` (`→ PENDING_VERIFICATION`),
    `POST /api/partner/application/reapply` (`→ DRAFT`), and
    `PATCH /api/admin/partners/[id]` (approve/reject/request-info/suspend/restore — refreshes the
    **applicant's** session via `result.userId`). Same pattern as the three existing call sites.
  - **Mobile: refresh the session on a notification tap.** `pushTapListenerProvider` now
    `await`s `AuthController.refreshSession()` (best-effort, `try/catch` — a failed refresh must
    not swallow the deep link) before resolving the route, so a tap lands on the correct
    Rider/Service-Provider screen and an approved SP doesn't hit `PARTNER_NOT_APPROVED` from a
    cached `partnerStatus`.
  - **Mobile: `UserModel` gains `phoneNumber` (`String?`)**, parsed from the `get-session` /
    `phone-number/verify` payload. Both checkout screens now pass `contact: user?.phoneNumber`.
    When the account has no number the field is left unset (Razorpay asks) rather than
    substituting one — the backend still bills against the server-side `User.phoneNumber`
    regardless, and nothing writes the checkout `contact` back to the user. `user_model.freezed.dart`
    / `user_model.g.dart` hand-patched (build_runner is broken on this toolchain).
- **What is unchanged.** `accountType` architecture (`RIDER | SERVICE_PROVIDER`,
  server-authoritative, mutually exclusive); `evaluateSosAccess` / `evaluatePartnerCapability`
  logic (only the freshness of their input changed); SOS severity / eligibility / dispatch rules
  (AMBER → Riders + SPs, RED → Riders only); OTP send/verify; membership/payment/pricing — no new
  membership, no re-payment, no hardcoded amount; no dual-mode logic reintroduced. No schema
  change, no migration.
- **Consequences.** `tsc` clean, `next build` clean, `vitest` 269 pass, `flutter analyze` clean
  (1 pre-existing baseline), `flutter test` 119 pass. A provider whose blob was cached stale
  before this ships is reconciled by their next `partnerStatus`-affecting action, the next
  notification tap, or session expiry.

## ADR-079: MSG91 SMS — final integration audit; adapter diagnosability; SP membership needs its own DLT template

- **Context.** A full re-audit against the operator's three DLT-registered templates (OTP, the
  annual-membership "BIKIE_Sub", the SOS/Amber "BIKIE_SR"), with the exact approved bodies now in
  hand. Findings:
  - **The three-template architecture from ADR-077 is intact and correct.** OTP →
    `MSG91_OTP_TEMPLATE_ID` (separate `msg91-native-otp.adapter.ts`, **not touched**); membership
    → `MSG91_MEMBERSHIP_SUB_TEMPLATE_ID`; SOS → `MSG91_SOS_HELP_TEMPLATE_ID`. The `sms.adapter.ts`
    uses the caller's `templateId` verbatim as `DLT_TE_ID` and never substitutes another; the
    deprecated `MSG91_TEMPLATE_ID` is read by nothing except the untemplated `/admin/sms` tool.
  - **The rendered bodies already match the registered DLT text exactly** —
    `buildMembershipSubscribedBody` (`sms.service.ts`) and `buildSmsTemplateBody`
    (`safety-location/domain/dispatch-message.ts`) are character-for-character the approved
    templates, only the `##alphanumeric##` slots vary (membership: rider name + renewal date;
    SOS: rider name + vehicle reg + location). Renewal date is rendered `DD-Mon-YYYY` (hyphenated,
    no spaces) as a DLT-variable-safe choice. Exact-match tests now lock both.
  - **Membership SMS flow is correct.** Fired once from `MembershipService.purchaseMembership`
    only after the payment is verified and the `UserMembership` + `MembershipInvoice` rows are
    written; Rider-only; fire-and-forget with its own `.catch`; deduped by
    `MembershipInvoice.confirmationSmsSentAt` (conditional `UPDATE ... WHERE confirmationSmsSentAt
    IS NULL`), stamped only on a non-failing send; idempotent replay and `ALREADY_ACTIVE` both
    return before any SMS. Recipient is the authenticated `User.phoneNumber`.
  - **SOS SMS flow is correct.** `dispatchToRecipient` sends the one "BIKIE_SR" body to every
    dispatch recipient that has a phone (nearby riders/providers, emergency contacts, admins,
    emergency services alike) — no per-role body. SMS capped to the nearest
    `SOS_SMS_RECIPIENT_LIMIT` (10) candidate responders per batch; skipped per recipient (logged +
    `summary.errors`) when `MSG91_SOS_HELP_TEMPLATE_ID` is unset; WhatsApp/email/in-app unaffected.
    Severity rules unchanged — `resolveServiceProviders` still returns `[]` for a RED/EMERGENCY
    alert.
  - **Service Provider membership is monthly (₹99/mo); the "BIKIE_Sub" template says "BIKIE
    annual Membership".** `PartnerMembershipService.purchaseMembership` deliberately sends **no**
    confirmation SMS. A separate DLT-approved *monthly* Service Provider template would be
    required to notify providers — **it does not exist and this ADR does not invent one.** Until
    the operator registers one (e.g. `MSG91_PARTNER_MEMBERSHIP_SUB_TEMPLATE_ID`), SP membership
    stays SMS-silent (in-app notification + invoice still fire).
- **Decision (only change made).** `sms.adapter.ts` diagnosability, per task §13:
  - On **acceptance**, parse MSG91's `sendsms` response, log and return its request id
    (`ChannelResult.detail`), explicitly labelled *gateway acceptance, not handset delivery* —
    BIKIE does not ingest MSG91 delivery reports (DLR webhook remains out of scope; it needs a new
    route + status column).
  - On **rejection**, `classifyMsg91Failure(status, body)` front-loads the likely cause (auth key
    / sender id / DLT template mismatch / recipient number / balance) into the `[SMS] Failed …`
    log line and the returned `error`, alongside MSG91's raw body.
  - `MembershipService` logs the returned request id against the invoice id on a successful
    confirmation send.
  - `ChannelResult` gains an optional `detail?: string`. No caller is required to change.
- **What is unchanged.** OTP (send + verify, `msg91-native-otp.adapter.ts` byte-identical); the
  MSG91 endpoint (`/api/v2/sendsms`) and request shape; all three template env-var names; the
  membership dedup; SOS severity / eligibility / dispatch rules and recipient resolution;
  credentials staying server-side (`MSG91_AUTH_KEY` / `MSG91_SENDER_ID`, never in mobile/browser
  code). No schema change, no migration, no WhatsApp, no mobile Admin.
- **Consequences.** `vitest` 269→272 (+ exact-body membership lock, adapter `detail`-on-success,
  adapter failure-classification), `tsc` clean (`@bikie/services` + `web`). Operator action:
  set `MSG91_SENDER_ID=KSHIDL`, `MSG91_MEMBERSHIP_SUB_TEMPLATE_ID=1077368990007493633`,
  `MSG91_SOS_HELP_TEMPLATE_ID=1077556920001446300`, `MSG91_OTP_TEMPLATE_ID` (unchanged),
  `MSG91_AUTH_KEY`; leave `MSG91_TEMPLATE_ID` blank. A separate SP-monthly membership DLT
  template is a product decision, tracked in TASKS.

## ADR-080: Production SMS bugs — a `phone`-vs-`phoneNumber` recipient-resolution gap silencing SOS SMS; SP membership SMS wired to its own (not-yet-registered) DLT template; phone numbers masked in server logs; Razorpay confirmed one-time-payment, not recurring

- **Context.** Production testing after ADR-079 found: (1) Rider membership SMS works; (2) Service
  Provider membership SMS never arrives; (3) SOS/Amber SMS to eligible nearby recipients never
  arrives. Also asked to audit whether the membership model is a true recurring subscription.
- **Root cause — SOS SMS (the production-breaking bug).** `User` carries two phone columns:
  `phoneNumber` (Better Auth's phone-plugin field — `@unique`, set at every OTP verification, the
  number a user actually signs in with) and `phone` (a secondary mirror, synced to `phoneNumber`
  only by a `callbackOnVerification` hook in `packages/auth/src/server.ts`, and only for accounts
  that have gone through that specific callback since it was added). SOS recipient resolution read
  **only `phone`**:
  - `rider-location.repository.ts`'s `findNearbyAroundPoint` (nearby-rider pool) selected bare
    `u."phone"`, no fallback.
  - `partner.repository.ts`'s `findEligiblePartnersNearPoint` (nearby-Service-Provider pool)
    selected `user.phone`, falling back only to the partner's own `contactPerson1Mobile`, never to
    `phoneNumber`.
  For any recipient whose `phone` mirror is null or stale, `channelsForRecipient` computes
  `hasPhone: false` and the SMS (and WhatsApp) channel is silently skipped — no error anywhere,
  because from the dispatch code's point of view there was simply no phone number to send to. This
  reproduces exactly the reported symptom (eligible recipients notified in-app, never by SMS) with
  zero involvement from MSG91, DLT, or the adapter — which is also why Rider membership SMS (reads
  `User.phoneNumber` directly, per ADR-058) was unaffected. This is the same class of bug as
  ADR-078's Razorpay-`contact` fix, in a different call site.
- **Root cause — Service Provider membership SMS.** By design, per ADR-058/079:
  `PartnerMembershipService.purchaseMembership` sent **no** SMS at all — the only registered
  membership template ("BIKIE_Sub") is fixed text for an **annual** plan ("BIKIE annual
  Membership") and the Service Provider plan is **monthly**; sending that template to a provider
  would be both factually wrong and a likely DLT content-mismatch rejection. This is confirmed
  intended behavior, not a bug, but it needed to become configurable rather than a dead end.
- **Decision.**
  1. **SOS recipient phone resolution now prefers `phoneNumber`.** `findNearbyAroundPoint`'s raw
     SQL selects `COALESCE(u."phoneNumber", u."phone")`; `findEligiblePartnersNearPoint` (and the
     sibling `findPartnersNearPointForDispatch`) now also select `phoneNumber`, and
     `resolveServiceProviders` builds each `SOSRecipient.phone` from
     `p.user.phoneNumber ?? p.user.phone ?? p.contactPerson1Mobile`. No behavior change for any
     account whose `phone` was already correctly synced — this only fixes the accounts where it
     wasn't.
  2. **A dedicated, config-driven Service Provider membership SMS.** New
     `SMSService.sendPartnerMembershipSubscribed`, gated on **two** env vars:
     `MSG91_PARTNER_MEMBERSHIP_SUB_TEMPLATE_ID` (the DLT template id) and
     `MSG91_PARTNER_MEMBERSHIP_SUB_TEMPLATE_TEXT` (the exact MSG91-approved wording, with literal
     `{name}`/`{renewalDate}` placeholders the code substitutes). Neither is hardcoded — BIKIE has
     no approved SP template, and this ADR does not invent one; both must be set together or the
     send is refused (`unconfigured`, logged once, never a second time per purchase) and never
     falls back to the Rider template. Wired into `PartnerMembershipService.purchaseMembership`
     exactly like the Rider flow: fire-and-forget after the invoice is written, deduped by the same
     `MembershipInvoice.confirmationSmsSentAt`, never fails/rolls back the purchase. The moment the
     operator registers a real SP template and sets both vars, this starts sending — no further
     code change or deploy.
  3. **Phone numbers masked in every SMS-related log line.** New `maskPhone()` (keeps a leading
     `+` and the last 4 digits, masks the rest) in `communications/domain/phone.ts`, applied in
     `sms.adapter.ts`'s accept/reject/no-template/DEV logs and in `fan-out.application.ts`'s
     `summary.errors` strings (which do reach the console via `[SOS][DISPATCH][ERROR]`). The
     number actually sent to MSG91 is unchanged — only what appears in server logs.
  4. **Razorpay architecture confirmed and reported, not changed.** `RazorpayService` only ever
     calls `razorpay.orders.create` (`packages/services/src/razorpay.service.ts`) — one-time
     Orders. There is no `razorpay.subscriptions.*` call anywhere in the codebase, no webhook
     ingestion, and no `/cancel` route for either membership type. `createMembership` /
     `partnerMembershipRepository.createMembership` set `endDate = startDate + plan.durationDays`
     and nothing more ever runs against that row — membership is **one-time payment + internally
     managed expiry**, not a Razorpay-recurring subscription, and there is currently no
     auto-renewal and no cancellation flow at all (a user cannot cancel today because the feature
     doesn't exist yet, not because of a bug). Implementing "subscribe until cancelled" against
     Razorpay (UPI Autopay / e-mandate `subscriptions.create`, a `subscription.charged` /
     `subscription.cancelled` webhook, a `RazorpaySubscriptionId`/renewal-state column, a cancel
     UI) is a substantial, separately-scoped feature — explicitly NOT built here per "do not
     blindly replace the existing Razorpay flow"; tracked in TASKS/ROADMAP as its own item pending
     the user's go-ahead.
- **What is unchanged.** `accountType` architecture; SOS severity/eligibility/dispatch rules
  (radius, tiering, RED excludes Service Providers); the SOS dispatch idempotency claim (one
  fan-out per alert) and the escalation `alreadyNotified` dedup (no duplicate SMS storms on radius
  widening or cron retries) — confirmed intact, not modified; OTP; Rider membership SMS body/flow;
  pricing (no hardcoded ₹99); `MSG91_TEMPLATE_ID` still unused by any product SMS; no WhatsApp, no
  mobile Admin. **Known, unchanged gap** (reported, not fixed here): a candidate marked
  `HELPER_OFFERED` in the SOS timeline is never retried even if their SMS specifically failed
  (only whether they were *notified at all* is tracked, not per-channel delivery) — building
  per-channel retry is a separate, larger change than this bug-fix pass warranted.
- **Consequences.** `vitest` 272→280 (SP-SMS config/dedup tests, `maskPhone`), `tsc` clean across
  `@bikie/database`, `@bikie/services`, `web`; `next build` clean. No schema change, no migration.
  Operator: after deploying, verify `MSG91_SOS_HELP_TEMPLATE_ID` is actually set on the VPS (§ the
  final report's exact command) and re-test one SOS alert — the masked `[SMS][MSG91] Accepted …
  reqId=…` / `[SMS][CONFIG] … not set` / classified-failure log lines now pinpoint which stage
  failed without needing to read a raw phone number out of the log.

## ADR-081: Cap Upstash Redis retries/timeout — sign-out (and rate-limiting) was hanging 20-30s

- **Context.** Sign-out was taking 20-30+ seconds on both web and mobile, despite both platforms'
  client-side sign-out code doing nothing more than one `await authClient.signOut()` /
  `POST /api/auth/sign-out` with no other awaited work in the critical path (mobile's push-token
  unregister is already `unawaited`, per ADR from the mobile Delete-Account work). The delay was
  inside Better Auth's own library internals, invisible to a grep of app code: its stock
  `/api/auth/sign-out` handler calls `internalAdapter.deleteSession(token)`, which — because
  `packages/auth/src/server.ts` wires an Upstash Redis `secondaryStorage` for cross-instance rate
  limiting (ADR-032/055) — issues **four sequential, un-parallelized** Redis calls (get session,
  get the user's active-session list, update/delete that list, delete the token). `@upstash/redis`
  (`^1.38.0`)'s default client retries any failing/slow call up to 5× with exponential backoff
  (`Math.exp(retryCount) * 50`ms — roughly 11s of sleep alone before giving up on one call), and
  the client was constructed with no request timeout at all, so a single slow/unreachable/
  rate-limited Redis instance could stack across those 4 sequential calls into exactly the
  reported 20-30s.
- **Decision.** Construct the shared `Redis` client (`packages/auth/src/server.ts`'s `getRedis()`)
  with `retry: { retries: 1, backoff: () => 150 }` and `signal: () => AbortSignal.timeout(2000)`.
  Bounds every Redis call to ~2.15s worst case regardless of Redis's health, so a full outage now
  costs ~4 × 2.15s ≈ 8.6s worst case for sign-out instead of 20-30s+, and costs nothing when Redis
  is healthy (a normal Upstash REST round trip is tens of milliseconds). This client backs BOTH
  session deletion and Better Auth's built-in rate limiter, so sign-in/sign-up throttling checks
  get the same bound. Failing fast is strictly better here: Better Auth clears the session cookie
  unconditionally regardless of whether the Redis-side delete succeeds, so a timed-out delete
  doesn't leave the user still "signed in" — it's already best-effort bookkeeping.
- **What is unchanged.** No change to sign-out's actual behavior/response shape, no schema
  change, no change to rate-limit thresholds, no change to `RealtimeService`'s separate Redis
  client (chat/notifications — not on the sign-out path, out of scope here).
- **Consequences.** `tsc --noEmit` clean on `@bikie/auth` and `web`; `vitest` unaffected (280/280,
  no test exercised this Redis config). Confirming the actual production Upstash instance's
  health (dashboard error/latency metrics, plan limits, region, credential validity) is still
  worth doing — this change bounds the damage from an unhealthy instance, it doesn't fix an
  unhealthy instance.

## ADR-082: Service Provider membership plan never seeded in production; mobile UserModel stops silently defaulting accountType to RIDER

- Context. Two reports, investigated together since both concern the Rider/Service-Provider
  boundary. (1) A brand-new mobile Service Provider signup, after logout/login, was seen showing
  the Rider UI. (2) The Service Provider Membership screen showed the wrong/free price instead of
  the configured Rs 99/month.
- Investigation — account-type routing. Traced the complete chain end to end: Better Auth's
  phoneNumber plugin (packages/auth/src/server.ts) declares accountType as a required
  additionalFields entry with defaultValue "RIDER", so every user-shaped API response
  (get-session, phone-number/verify, sign-in/email) always serializes it — parseUserOutput's
  filterOutputFields (confirmed directly in better-auth's installed source) only ever removes a
  field marked returned:false, never adds one. setAccountType
  (packages/database/src/repositories/user.repository.ts) writes accountType+role in one
  statement. PATCH /api/user/complete-phone-signup (mobile signup's accountType-apply step)
  already calls refreshCachedUserSessions before returning, and signup_screen.dart already calls
  AuthController.refreshSession() right after, before navigating — confirmed present and correct
  (this is the ADR-055/078 fix, still intact). Confirmed in better-auth's own source that a login
  (not signup) always creates a session by re-querying the user row fresh from Postgres
  (internal-adapter.mjs's createSession, the fn callback does adapter.findOne({model:"user",
  where:[{field:"id", value:userId}]}) at session-creation time) — never a stale cached copy — so
  a second login after signup is not, by itself, a path that can return a wrong accountType.
  app_router.dart's isPartner branch already reads authControllerProvider's user.accountType
  directly (role_provider.dart's isServiceProviderAccountType), never role/partnerStatus/profile
  existence/local cache — already exactly the rule requested. login_screen.dart's pre-OTP
  mismatch check (_sendCode) and post-verify defensive check (_verify) already refuse to silently
  continue as the wrong type — a mismatch surfaces its own "Already registered as X — Continue as
  X / Contact Support" screen, never a silent Rider fallback. AppPreferences was confirmed to hold
  no cached accountType/mode at all (removed outright by ADR-053, comment documents this). One
  real gap found: UserModel.fromJson (apps/mobile/lib/features/auth/data/user_model.g.dart,
  hand-patched — build_runner is broken on this toolchain, same recurring issue as ADR-059/063)
  parsed accountType: json['accountType'] as String? ?? 'RIDER' — a silent fallback that violates
  the explicit product rule ("if accountType is missing, that's an auth/contract error, never a
  reason to guess RIDER"). Not proven to be the cause of the one reported incident (no
  field-missing response was ever observed live in this pass — the account couldn't be
  reproduced against the live DB from this environment), but it is a real, latent landmine: if a
  future response ever did omit or null the field (a partial API response, a proxy/cache
  stripping it, a future refactor), the app would silently show the wrong entire experience with
  no error at all instead of failing loudly — exactly the failure mode the product spec calls out
  by name.
- Decision (routing). user_model.g.dart's generated fromJson now requires accountType to be
  exactly "RIDER" or "SERVICE_PROVIDER" and throws a StateError otherwise (a missing, null, or
  unrecognized value) — caught by the same broad try/catch every caller already has (apiGuard,
  AuthController.bootstrap), surfacing as a normal sign-in failure instead of a silent misroute.
  The @Default('RIDER') on the source freezed annotation (user_model.dart) is left in place — it
  only affects direct Dart construction (test fixtures), not fromJson, and its doc comment is
  corrected to say so. packages/services/packages/database/packages/auth were re-verified, not
  changed — every write path, cache-refresh call site, and session-creation code path already
  matched the intended architecture (User.accountType server-authoritative, no dual-mode, no
  self-service mutation, admin-approved change requests only) and needed no fix.
- Investigation — Service Provider membership price. GET /api/partner-membership/plans
  (apps/web/app/api/partner-membership/plans/route.ts), the checkout/purchase routes, and both
  the web and Flutter UIs (_PlanCard in partner_membership_screen.dart) were all confirmed to
  render whatever PartnerMembershipPlan.price/durationDays the database actually returns — no
  hardcoded 99 anywhere in either client's pricing render path (the "Rs 99/month" strings found
  elsewhere are static marketing/upsell copy on locked-feature banners, not the purchasable plan
  card). RazorpayService.createOrder converts rupees to paise (amountRupees * 100) only for the
  Razorpay API call itself; the plan's DB price column and every DTO/model field carry plain
  rupees throughout — confirmed no unit-mismatch bug. Queried the dev Neon DB directly:
  partner_membership_plan held exactly one row — legacy-free-partner-plan (price: 0,
  durationDays: 36500, isActive: true) — and no "Service Provider Membership" row at all.
  patch-store-review-phones.ts's own plan lookup already anticipated exactly this (fall back to
  the legacy id, then to any plan, if the named plan isn't found) — corroborating evidence this
  has been the production state since ADR-056 shipped: that ADR's Rs 99/durationDays:30 seed
  logic was written into prisma/seed.ts, explicitly flagged there as "not yet applied to
  production" (seeding is disabled in prod, SEED_DB=false), and no later ADR/CHANGELOG entry ever
  confirms it was run. Root cause: a data-seeding gap, not a code bug — the UI was correctly,
  dynamically rendering the one plan that actually existed (the free legacy one, in a ~100-year
  duration), which is indistinguishable from "wrong/missing price" to the reporter.
- Decision (pricing). New packages/database/prisma/patch-partner-membership-plan.ts
  (db:patch:partner-membership-plan script), mirroring patch-store-review-phones.ts's established
  pattern exactly: idempotently creates "Service Provider Membership" (Rs 99/durationDays:30, same
  benefits list as seed.ts) if a plan by that name doesn't already exist, then deactivates
  legacy-free-partner-plan if still active — touches no other row, re-running changes nothing.
  Verified end to end against the dev Neon DB: before the patch, the plan list returned only the
  free legacy plan; after, it returns exactly the Rs 99/30-day plan; a second run reported
  "already exists" / "already isActive=false" and made no further writes. No code change was made
  to either client or to the checkout/purchase routes — they were already correct.
- Consequences. flutter analyze clean (1 pre-existing unrelated http-import info), flutter test
  119 to 124 (5 new UserModel.fromJson cases: SERVICE_PROVIDER parses, RIDER parses, throws on
  missing/null/unrecognized). tsc --noEmit clean on @bikie/database. No schema change, no new API
  route, no Razorpay behavior change. Operator action required: run
  db:patch:partner-membership-plan against production the same way db:patch:store-review was run
  (docker compose cp + docker compose exec -w /app/packages/database web pnpm exec tsx
  prisma/patch-partner-membership-plan.ts) — until then, production's Service Provider Membership
  screen keeps showing the free legacy plan on both platforms. The account-type routing incident
  itself remains unreproduced in this environment; if it recurs after this patch, the new
  StateError will surface as a visible, diagnosable sign-in failure instead of a silent Rider
  misroute, which is the concrete next debugging signal to collect.

## ADR-083: Mobile Service Provider Requests tab never captured GPS — the only setter was a button on a screen Service Providers never see

- Context. Reported: an Amber/Assistance SOS request reached the recipient's notifications but
  never appeared in their Requests tab, and the expected SMS never arrived. Traced the complete
  path (creation -> dispatch -> eligibility -> Requests query -> Flutter Requests tab -> accept ->
  SMS) against both the mobile client and the already-documented backend SOS architecture
  (SOS.md, ADR-033/044/045/047/048/052/059/064/077/079/080).
- Root cause (Requests tab). Only Service Provider accounts have a "Requests" tab at all
  (`AppShell.partnerTabs`, `/partner/requests` -> `PartnerRequestsScreen`) — a plain Rider's
  bottom nav has no equivalent (Home/Rides/Bikes/Bookings/Profile). `PartnerRequestsScreen`
  already reads the real, persistent, database-backed list
  (`partnerNearbyRequestsProvider` -> `GET /api/partner/sos/nearby` ->
  `listNearbyOpenRequests`/`findEligiblePartnersNearPoint`) — there was never a fake/local
  Requests item, and eligibility/severity filtering (RED excluded from Service Providers, type
  match or `isGeneralResponder`, availability, active membership) was already correctly enforced
  server-side and untouched by this fix. The bug: `partnerNearbyRequestsProvider` short-circuits
  to `[]` whenever `partnerLocationProvider` (an alias of `sosActiveAlertsLocationProvider`, a
  plain `StateProvider` defaulting to `null`) has no value — and the ONLY place in the entire app
  that ever wrote a value into that provider was `SosScreen`'s "Share my location" `IconButton`
  (ADR-042) — a screen that exists only in the Rider tab set (`/sos`, no equivalent route in
  `AppShell.partnerTabs`). A Service Provider account therefore had **no code path anywhere**
  that could ever populate their location, so their Requests tab (and Home's "Nearby Requests"
  preview, which reads the same provider) permanently rendered "No open requests nearby" —
  indistinguishable from a genuinely empty queue — regardless of how many real, eligible,
  database-backed SOS alerts existed. Confirmed this is mobile-only: the web Partner SOS
  dashboard (`apps/web/app/(main)/partner/sos/page.tsx`) already auto-captures the browser's
  geolocation via `useEffect(() => navigator.geolocation.getCurrentPosition(...), [])` on mount —
  no button, no user action — which is the reference behavior this fix ports to Flutter.
- Decision. New `captureOneShotLocation()` (`sos_providers.dart`) factors out the exact
  permission-check-then-fetch sequence `SosScreen._shareLocation` already used (left unmodified —
  it works correctly for Riders) into a pure, reusable async function. New
  `partnerLocationBootstrapProvider` (`partner_dashboard_providers.dart`) — watched from
  `PartnerHomeScreen` and `PartnerRequestsScreen` — calls it automatically once, mirroring web's
  mount-time auto-capture, and writes the result into the same shared
  `sosActiveAlertsLocationProvider` the Rider screen would have written to manually (one location
  state, not a second copy). Short-circuits immediately if a location is already known (never
  re-fetches or overwrites). New `partnerLocationDeniedProvider` flag distinguishes "location
  capture genuinely failed" from "no requests exist" in the empty state, mirroring web's
  `locationError` UX, with a Retry action.
- SMS investigation (no code change — confirmed, not fixed, because nothing is broken). The SOS
  SMS architecture (ADR-077/079/080) has exactly ONE SOS SMS: sent at dispatch/creation time to
  eligible `NEARBY_RIDER`/`SERVICE_PROVIDER` candidates (`fan-out.application.ts`'s
  `dispatchToRecipient`, `MSG91_SOS_HELP_TEMPLATE_ID`, the "BIKIE_SR" template) — this is the SMS
  the report says never arrived. **There is no separate "on accept" / "connection established"
  SMS anywhere in the codebase** — the product's own SOS.md and every prior ADR describe the
  dispatch-time notification as the sole SMS touchpoint; acceptance only produces an in-app
  notification to the losing responders ("already assigned to another responder", ADR-048), never
  an SMS to either party. This gap is reported, not invented around: if an accept/connection SMS
  is wanted, it needs its own scoped ADR and (per the task's own instruction) MUST reuse
  `MSG91_SOS_HELP_TEMPLATE_ID` or a newly-registered template, never a hardcoded/invented one. The
  existing dispatch-time SMS is skipped, not failed, whenever `MSG91_SOS_HELP_TEMPLATE_ID` is
  unset — logged as `[SMS][CONFIG] MSG91_SOS_HELP_TEMPLATE_ID is not set … SMS skipped` and
  recorded in the dispatch summary's `errors` (`fan-out.application.ts`) — this is the first thing
  to check server-side for the reporter's specific missed SMS; it cannot be verified from this
  environment (no access to the live/dev deployment's env vars or MSG91 dashboard).
- What was confirmed already correct, untouched. `acceptOffer`'s atomic claim (`WHERE
  assignedHelperId IS NULL`), auto-expiry of every other pending offer on the same alert, and the
  "already assigned" notification to losing responders (ADR-033/048) — server-authoritative,
  race-safe, no client-side status mutation. The Amber/Red severity split
  (`resolveServiceProviders` returns `[]` outright for RED — ADR-064) — unmodified. `User.
  accountType` remains the sole account-type signal; no dual-mode/Partner-role reintroduction.
- Consequences. `flutter analyze` clean (1 pre-existing unrelated `http`-import info), `flutter
  test` 124 to 126 (2 new — `partnerLocationBootstrapProvider`'s already-known-location no-op,
  and `partnerLocationProvider`/`sosActiveAlertsLocationProvider` sharing one state). No backend
  change, no schema change, no new API route — this was a pure Flutter client-side gap. Not
  testable in this environment: Geolocator itself has no method-channel mock anywhere in this
  test suite (matching `SosScreen._shareLocation`'s own long-standing lack of coverage), so the
  actual GPS-capture call is verified by code review + the reference web implementation, not a
  unit test. The reported missing SMS needs the operator to check the production/dev deployment's
  `MSG91_SOS_HELP_TEMPLATE_ID` and server logs for the exact `[SMS][CONFIG]`/`[SMS][MSG91]`/
  `[SOS][DISPATCH][ERROR]` line for that alert.

## ADR-084: Amber SOS SMS — verified/deduped nearest-10, structured per-recipient observability (no new architecture)

- Context. Requested: when an Amber SOS is created, SMS the nearest eligible recipients
  (Riders and/or Service Providers per existing rules), max 10, verified/deduplicated, one at a
  time, a single failure never blocking the rest, reusing `MSG91_SOS_HELP_TEMPLATE_ID` (never the
  deprecated `MSG91_TEMPLATE_ID`), immediately at creation (not waiting for acceptance), with
  observability logging and duplicate-SMS protection on retry.
- Finding — this already exists. Auditing `fan-out.application.ts`/`escalation.application.ts`
  against every numbered requirement in the task found the dispatch-time SOS SMS architecture
  (built across ADR-059/077/079/080, unmodified until this ADR) already implements almost all of
  it: `markSmsEligibility` (`SOS_SMS_RECIPIENT_LIMIT = 10`, a server-only constant no client can
  override) sorts the combined nearby-rider + eligible-Service-Provider pool by distance and caps
  SMS eligibility to the nearest 10; `dispatchToRecipient` sends each recipient's SMS as an
  independent `Promise` with its own `.then/.catch`, so one recipient's failure cannot abort or
  block any other recipient's send (`Promise.all` over independently-caught tasks); the template
  is exclusively `MSG91_SOS_HELP_TEMPLATE_ID` (`MSG91_TEMPLATE_ID` was already fully removed from
  this path in ADR-077); the SMS fires inside `seedEscalation`/`tickEscalation`, i.e. at
  dispatch/creation time, never gated on acceptance; the whole alert-creation dispatch (this SMS
  batch included) is wrapped in an existing idempotency claim keyed `sos-dispatch:{alertId}`
  (`dispatch.application.ts`), so an API/client retry of the same create-alert request replays the
  cached summary rather than re-sending; and later radius-widening cron ticks already exclude
  anyone already notified for that alert (`findNotifiedUserIdsForAlert`, backed by the
  `SOSTimelineEvent` `HELPER_OFFERED` rows written for every dispatch candidate) before they ever
  reach `markSmsEligibility` again, so a rider/provider is never re-SMS'd across ticks either.
  Requester exclusion is already structural: `findNearbyAroundPoint`'s SQL takes the reporter's
  own `userId` and excludes it (`rl."userId" != $excludeUserId`), and a Service Provider candidate
  can never *be* the Rider reporter — `accountType` is mutually exclusive (ADR-053), so the two
  pools can't overlap. No queue/job system exists for this flow (confirmed: SOS dispatch is
  synchronous inside the HTTP request, `packages/services/src/modules/platform`'s job-queue port
  defaults to in-process-sync, full async workers explicitly deferred per ADR-027/076 until
  measured need) — none was introduced here, matching the task's own "don't add an unneeded queue
  framework" instruction; the existing `Promise.all`-of-independently-caught-tasks pattern already
  satisfies "one failure doesn't stop the rest" without one.
- Decision — the two real gaps found and closed, both inside `markSmsEligibility`
  (`fan-out.application.ts`), nothing else touched:
  1. **Phone verification before capping.** Previously any candidate could occupy one of the 10
     slots regardless of whether it had a usable phone number at all — a phone-less or malformed
     (non-Indian-mobile-shaped) candidate that happened to sort closest wasted a slot a genuinely
     reachable candidate #11 could have used, and MSG91 would reject it anyway. `markSmsEligibility`
     now walks the distance-sorted list and only counts a candidate toward the limit if it has a
     phone and that phone passes the existing `isValidIndianMobile` check (already used to gate
     OTP send) — never a new validation rule.
  2. **Phone-number deduplication.** A Service Provider's own registered number and their listed
     contact-person's number can coincide; nothing previously prevented both rows from separately
     counting toward the cap (and, worse, both texting the same phone). Now deduplicated by
     `toE164Phone`-normalized number — the closer-sorted occurrence wins the slot, the later
     duplicate is never `smsEligible`.
  Both changes only affect the SMS channel's eligibility flag (`smsEligible`) — in-app/WhatsApp/
  email dispatch, the Requests-tab/notification data path, and every severity/eligibility rule
  (RED excludes Service Providers, Amber includes them) are completely unchanged.
- Observability (additive). New `logSmsDispatchStart(alertId, candidates, selected)` — one
  `SOS_SMS_DISPATCH_START sosId=… candidateCount=… selectedCount=…` line per dispatch batch
  (`seedEscalation`'s tier-1 batch and both of `tickEscalation`'s radius-widening/community-timeout
  batches), plus per-recipient `SOS_SMS_SENT sosId=… recipientUserId=… status=SUCCESS` /
  `SOS_SMS_FAILED sosId=… recipientUserId=… status=FAILED reason=…` lines inside
  `dispatchToRecipient`'s SMS branch — alongside, not replacing, the existing `[SOS][DISPATCH][*]`/
  `[SMS][*]` log lines. Never logs a raw phone number (only the recipient's internal `userId`,
  already logged elsewhere in this codebase) or any credential.
- What was explicitly NOT changed, on request. RED/Emergency alerts already receive this same
  SMS treatment for their Rider candidate pool (SMS to nearby riders isn't Amber-specific — it's
  the existing, documented behavior for every `NEARBY_RIDER`/`SERVICE_PROVIDER` candidate
  regardless of severity; only Service-Provider *dispatch itself* is excluded for RED, unchanged,
  per ADR-064) — removing rider SMS for RED would be an unrequested regression to working,
  documented behavior, so it was left alone and is called out here rather than silently altered.
  The accept/connection lifecycle, the offer/accept atomic claim, and the fact that no
  "on-accept" SMS exists (ADR-083) are all untouched. No new DLT template, no hardcoded sender
  id/auth key/template id — `MSG91_SOS_HELP_TEMPLATE_ID` remains the sole source, read from
  `process.env` exactly as before.
- Consequences. `tsc --noEmit` clean on `@bikie/services`. `vitest` 280→284 (existing
  `markSmsEligibility` fixtures updated to carry phone numbers, since a phone is now required to
  be `smsEligible`; 4 new tests: phone-less never eligible, invalid-phone never eligible + slot
  not wasted, phone-number dedup, and a 40-candidate stress case confirming the cap holds at
  exactly 10 with no client-facing override). No schema change, no new table, no queue
  introduced, no behavior change to who gets dispatched or notified in-app — only which SMS
  candidates are verified before counting toward the existing 10-recipient cap.

## ADR-085: SOS SMS sent one recipient at a time; the 10-recipient cap is per-alert, not per-batch

- Context. Two semantics from ADR-084 needed correcting against an explicit product requirement:
  (1) SMS sends across recipients ran in parallel (`Promise.all` over independently-caught
  per-recipient tasks) — the product rule is a literal sequential loop, recipient N's send fully
  completing before recipient N+1's begins; (2) `SOS_SMS_RECIPIENT_LIMIT` (10) was enforced **per
  dispatch batch** — `seedEscalation`'s tier-1 round could select up to 10, and each later
  `tickEscalation` radius-widening tick could select up to 10 *more*, newly-in-range candidates,
  for a possible 20-30 SMS across one alert's lifetime. The product rule is a hard 10 **per SOS**,
  for its whole lifecycle.
- Decision — sequential sending. New `sendSosSmsSequentially(alert, recipients, communications,
  availability, summary)` (`fan-out.application.ts`) replaces the SMS branch that used to live
  inside `dispatchToRecipient`'s per-recipient `Promise.all` fan-out. It filters to
  `smsEligible !== false` (the same gate the old inline branch used — `true`, or unset for a
  non-capped recipient like an emergency contact, both still eligible), sorts nearest-first, and
  runs a plain `for...of` loop with `await` inside — the next recipient's send provably cannot
  start before the previous one's `communications.sms.send(...)` call has resolved or rejected.
  Each iteration is wrapped in its own try/catch so one recipient's failure — thrown or returned
  as `{ok:false}` — is recorded and the loop moves on, never aborting the batch.
  `dispatchToRecipient` no longer touches the SMS channel at all; it keeps WhatsApp/email/in-app,
  which have no "one at a time" requirement and stay fully parallel. All three call sites that
  used to invoke `dispatchToRecipient` alone (`fanOut`'s emergency-contacts leg, `notifyRecipients`
  in `escalation.application.ts`, and `dispatch.application.ts`'s zero-recipient admin-escalation
  leg) now run `sendSosSmsSequentially` and the `Promise.all` of `dispatchToRecipient` calls
  concurrently *with each other* — the SMS loop and the parallel non-SMS fan-out don't share a
  channel, so there's no reason to make one wait for the other, only for SMS to serialize within
  itself.
- Decision — per-alert (not per-batch) budget. New `countSmsSelectedForAlert(alertId)`
  (`sos-timeline.repository.ts`, exposed via the existing `SosTimelineRepositoryPort`) counts how
  many *distinct* candidates have ever been marked `smsEligible` for this alert, by reading back
  the `SOSTimelineEvent` `HELPER_OFFERED` rows every dispatch batch already writes per candidate —
  no new table, no schema change. Each `HELPER_OFFERED` write now carries `metadata.sms:
  boolean` (was `markSmsEligibility`'s result, previously discarded after the batch) and
  `metadata.candidateId` (the candidate's `userId`, or a **masked** phone number — never raw —
  for a phone-only recipient with no account, e.g. a partner's secondary contact person, so the
  count still covers every SMS-eligible candidate even though not all of them have a `userId`).
  `escalation.application.ts`'s new `remainingSmsBudget(ports, alertId)` computes
  `max(0, SOS_SMS_RECIPIENT_LIMIT - countSmsSelectedForAlert(alertId))` and that value — not the
  bare constant — is what's passed as `markSmsEligibility`'s `limit` at all three call sites
  (`seedEscalation`, and both `tickEscalation` branches). Once the running total reaches 10,
  `remainingSmsBudget` returns 0, `markSmsEligibility(candidates, 0)` marks nobody eligible (its
  own loop's `eligible.size >= limit` check is true on the very first iteration), and a later
  widening tick's brand-new, otherwise-eligible candidates still get in-app/WhatsApp/email —
  simply never an SMS. `recordDispatchTimeline` (new, `escalation.application.ts`) replaced the
  old `seedEscalation`-only per-candidate `HELPER_OFFERED` loop (guarded on `r.userId`, silently
  skipping phone-only candidates) and was additionally wired into both `tickEscalation` branches,
  which previously wrote only a single per-tick summary event (`RADIUS_EXPANDED`) with no
  per-candidate record at all — needed for the running count to see every batch, not just the
  first.
- What is unchanged. Nearest-first ordering, `isValidIndianMobile` verification, normalized-phone
  deduplication, and the never-a-fourth-template rule (ADR-084) are all still enforced inside
  `markSmsEligibility` itself, untouched by this ADR. Requester exclusion, the RED/Emergency
  severity gate (Service Providers still never dispatched at all for RED — `resolveServiceProviders`
  is unmodified), the existing whole-alert-creation idempotency claim, and every non-SMS channel's
  behavior are all unchanged. `MSG91_SOS_HELP_TEMPLATE_ID` remains the sole source of the DLT
  template id, read exactly as before.
- Consequences. `tsc --noEmit` clean on `@bikie/services`/`@bikie/database`. `vitest` 284→291 (7
  new: strict-sequential-ordering via a concurrency counter, one-recipient-failure-doesn't-stop
  the-rest for both a returned failure and a thrown error, 15-candidates→exactly-10-SMS and
  5-candidates→exactly-5-SMS through `seedEscalation`, a later widening tick sending **zero**
  more once the budget is already spent, and a later tick getting only the *remaining* budget
  — 2, not a fresh 10 — when an earlier batch already spent 8). A real regression was caught and
  fixed mid-change: `dispatch.application.ts`'s admin-escalation leg (the ADR-030 zero-recipient
  fallback) called `dispatchToRecipient` directly, so removing SMS from that function without
  also adding `sendSosSmsSequentially` there would have silently stopped admin escalation from
  ever sending SMS — caught by two now-updated pre-existing tests failing, not missed silently.
  No schema migration (the new `metadata` fields ride on the existing `Json` column), no queue,
  no new DLT template.

## ADR-086: Membership confirmation SMS audit — code confirmed correct end to end; added structured MEMBERSHIP_SMS_* observability

- Context. A production report: a membership payment succeeds and the membership activates, but
  the confirmation SMS never arrives. Audited the complete Rider and Service Provider flows
  against the actual code (not documentation) end to end: purchase route → signature verification
  → `purchaseMembership` → `UserMembership`/`PartnerMembership` creation → `MembershipInvoice`
  creation → `SMSService.sendMembershipSubscribed`/`sendPartnerMembershipSubscribed` →
  `sms.adapter.ts` → MSG91 → `confirmationSmsSentAt`.
- Finding — every layer traced is already correct, confirmed by both code inspection and the
  pre-existing test suite (which already covers nearly every case this audit's own task list
  asked for):
  - `POST /api/membership/purchase` / `POST /api/partner-membership/purchase`
    (`apps/web/app/api/**`) verify the Razorpay HMAC signature server-side *before* calling
    `purchaseMembership` at all — a client's claimed "payment succeeded" is never trusted alone.
  - `MembershipService.purchaseMembership`/`PartnerMembershipService.purchaseMembership` fire the
    confirmation SMS only after the membership row **and** the `MembershipInvoice` are both
    successfully created, fire-and-forget (`.then/.catch`, never `await`ed into the response) so a
    delivery failure can never fail or roll back an already-successful purchase.
  - The recipient number is `user.phoneNumber` (Better Auth's authoritative phone-plugin field,
    set at every OTP verification) — never the secondary, not-always-synced `user.phone` mirror
    (the exact bug class ADR-080 already fixed for SOS dispatch; this path was never affected by
    it, since it always read `phoneNumber`).
  - `SMSService.sendMembershipSubscribed` resolves `MSG91_MEMBERSHIP_SUB_TEMPLATE_ID`;
    `sendPartnerMembershipSubscribed` resolves `MSG91_PARTNER_MEMBERSHIP_SUB_TEMPLATE_ID` **and**
    `MSG91_PARTNER_MEMBERSHIP_SUB_TEMPLATE_TEXT` — neither ever falls back to the other's template
    (confirmed: the SP path has its own dedicated test asserting the Rider sender is never
    called). A missing template id/text returns `{ok:false, provider:"unconfigured"}` without
    calling MSG91 at all — logged once, not on every purchase attempt at error severity.
  - `confirmationSmsSentAt` is stamped (`billingRepository.markConfirmationSmsSent`, an
    `updateMany` guarded on `confirmationSmsSentAt: null` — idempotent) only on a non-failing
    send; a failed or unconfigured send leaves it `null`. A replayed payment reference
    (`findByPaymentReference`) returns the existing membership *before* the SMS block is ever
    reached, so a genuine retry cannot double-send. **Known, already-documented limitation,
    unchanged by this audit**: because the replay path returns early, there is currently no active
    job that re-attempts a *previously failed* send on a later retry — the `confirmationSmsSentAt
    IS NULL` marker exists for exactly that purpose (per ADR-070) but nothing currently consumes
    it; a confirmation-SMS retry job remains a Milestone-4 backlog item, not a new bug.
  - `sms.adapter.ts` masks the phone number in every log line, distinguishes MSG91 gateway
    acceptance from actual handset delivery (there is no DLR ingestion, by design, unchanged), and
    never logs `MSG91_AUTH_KEY` or any other credential.
  - Given every one of these was already correct and already test-covered, **no code bug was
    found** — per the task's own instruction not to make changes when the code is already
    correct, none of the above was altered.
- Decision — the one legitimate gap: observability. There was no way to trace *this specific
  purchase's* SMS outcome from server logs using one grep-able identifier — the existing log
  lines were prefixed `[MembershipService][purchaseMembership]`/
  `[PartnerMembershipService][purchaseMembership]` with no structured fields. Added the requested
  structured lines to both `membership.service.ts` and `partner-membership.service.ts`:
  `MEMBERSHIP_SMS_DISPATCH_START`, `MEMBERSHIP_SMS_GATEWAY_ACCEPTED`, `MEMBERSHIP_SMS_FAILED`,
  `MEMBERSHIP_SMS_UNCONFIGURED`, `MEMBERSHIP_SMS_ALREADY_SENT`, `MEMBERSHIP_SMS_SKIPPED` (no phone
  on file) — each carrying `userId`, `invoiceId`, `membershipId` (on dispatch-start),
  `accountType`, a **masked** phone (`maskPhone`, never the raw number), the template **env var
  name** (never MSG91's numeric template id, kept as an extra margin of caution even though a DLT
  template id isn't itself a credential), and MSG91's request id (`msg91ReqId`) when accepted.
  `UNCONFIGURED` logs at `console.log`, not `console.error` — matching the SP path's pre-existing,
  intentional behavior (the underlying `resolveSmsTemplateId`/`sendPartnerMembershipSubscribed`
  already log the missing-var error once; re-logging it at error severity on every single purchase
  attempt until the operator configures it would be noise, not a real, actionable, new failure).
- Root cause of the reported production symptom — cannot be a code defect given the above, so it
  is necessarily one of the categories the task itself listed, verifiable only against the actual
  production server (not reproducible or checkable from this environment):
  1. **`MSG91_MEMBERSHIP_SUB_TEMPLATE_ID` (Rider) and/or `MSG91_PARTNER_MEMBERSHIP_SUB_TEMPLATE_ID`
     + `MSG91_PARTNER_MEMBERSHIP_SUB_TEMPLATE_TEXT` (Service Provider) unset in the production
     `apps/.env`** — the single most likely cause, and the exact gap ADR-079/080 already flagged
     as "Pending (operator)" in `.docs/TASKS.md` before this audit. The code's own behavior in
     this state (refuse cleanly, log `MEMBERSHIP_SMS_UNCONFIGURED`, leave
     `confirmationSmsSentAt` null) is indistinguishable from "SMS silently didn't arrive" to an
     end user, which matches the report exactly.
  2. **The production `web` container is running code older than ADR-058/070/077/080** (i.e., a
     `git pull` + `docker compose build web && docker compose up -d --no-deps web` was never run
     after those commits landed) — would also produce "membership activates, no SMS," with no
     error at all if the deployed code predates the SMS wiring entirely.
  3. **The `MembershipInvoice`/idempotency migrations were never applied to the production
     database** — `20260830100000_membership_payment_idempotency` and
     `20260830120000_membership_invoice` both exist in this repo (confirmed on disk) and
     `docker/entrypoint.sh` already runs `prisma migrate deploy` on every container boot, so this
     self-heals on the *next* deploy — but if the container has been running continuously since
     before that migration was added and hasn't been redeployed, `MembershipInvoice` creation
     itself would throw (`P2021` — table doesn't exist), which would abort `purchaseMembership`
     **before** the SMS block ever runs (a 500, not a silent SMS gap — a different, louder
     symptom, but still a real config-drift possibility to rule out).
  None of these can be confirmed or ruled out from this environment — they require reading the
  actual production server's env/deployed git SHA/`prisma migrate status`, none of which this
  environment has access to.
- Tests. 4 new: masked-phone structured-log assertions for both the Rider and Service Provider
  paths (dispatch-start + gateway-accepted lines present, the raw 10-digit number never appears
  in any logged line, the masked form does), and `UNCONFIGURED` logging at `console.log` (not
  `console.error`) for both paths, confirming no new error-level noise for an already-known
  configuration gap. `vitest` 291→295, `tsc --noEmit` clean on `@bikie/services`.
- Consequences. No schema change, no route change, no change to when/how SMS is triggered, no
  change to the fire-and-forget/idempotency/phone-source logic — everything there was already
  correct. The new structured logs are the concrete tool for the operator to actually pinpoint
  which of the three categories above is the real cause on their next purchase attempt: a
  `MEMBERSHIP_SMS_UNCONFIGURED` line names the exact missing env var; a `MEMBERSHIP_SMS_FAILED`
  line names MSG91's rejection reason; the complete absence of any `MEMBERSHIP_SMS_*` line at all
  for a purchase that definitely completed points at stale deployed code instead.

## ADR-087: SOS SMS content mismatch — a stray space before `;Please` and an unbounded, comma-filled location variable were causing MSG91/DLT Pause Code 211 rejections after gateway acceptance

- **Context.** Live production evidence (not a hunch): the app's own logs showed `SOS_SMS_SENT
  status=SUCCESS` with a real MSG91 `reqId`, yet MSG91's Reports dashboard later marked the same
  request FAILED, Pause Code 211 — "DLT Template Id missing OR API SMS content do not match the
  content added on Template." A read-only reproduction script
  (`packages/database/prisma/diagnose-sms-body.cjs`, added this investigation) rebuilt the exact
  SMS body for a real production alert from its actual DB row and diffed it, segment by segment,
  against the operator-pasted MSG91 dashboard template text. Two real, provable defects, both in
  `buildSmsTemplateBody` (`packages/services/src/modules/safety-location/domain/dispatch-
  message.ts`):
  1. **A literal extra space** between the third `##alphanumeric##` variable and the following
     `;` — code produced `...emergency situation at <location> ;Please...`, the registered
     template reads `...##alphanumeric##;Please...` (no space). A one-character static-text
     mismatch is exactly the class of thing DLT content matching rejects.
  2. **The location variable was unbounded and comma-filled.** It reused `describeLocation()`,
     which prefers the full reverse-geocoded `formattedAddress` — for the real alert inspected,
     110 characters with 6 commas (`"Vedang Height Road, Jagatpura, Jaipur Municipal Corporation,
     Sanganer Tehsil, Jaipur, Rajasthan, 303902, India"`), nothing like a short `##alphanumeric##`
     value.
  Both explain the split symptom exactly: MSG91's synchronous `/api/v2/sendsms` gateway only
  checks that a `DLT_TE_ID`/sender/auth are present and valid, accepting immediately (hence our
  own `SOS_SMS_SENT status=SUCCESS` log and a real `reqId`) — the actual TRAI/DLT content-match
  scrub happens asynchronously afterward, at the telecom/scrubber level, which is where Pause Code
  211 surfaces, invisible to the app's own synchronous response.
- **Decision.** Two changes, both confined to `dispatch-message.ts`, nothing else:
  1. Removed the stray space — `${describeShortLocation(alert)};Please reach out` (no space)
     replaces `${describeLocation(alert)} ;Please reach out`.
  2. New `describeShortLocation(alert)` — used **only** by `buildSmsTemplateBody`, never invented
     data: prefers `alert.area` (a locality/neighbourhood name from reverse geocoding, typically
     short and consistent) → `alert.placeName` (a specific road/building name, length varies more)
     → `alert.city` → the literal fallback `"your area"` if all three are empty. Commas/semicolons
     stripped (the DLT variable is alphanumeric) and hard-truncated to 40 characters as a
     guarantee, not just a preference — so the length requirement holds even for a pathologically
     long area/placeName/city, not merely in the common case.
  `describeLocation()` itself is **unchanged** — `buildTextBody` (WhatsApp), `buildEmailHtml`, and
  the in-app notification body (`fan-out.application.ts`) all keep reading the full address; none
  of them face a DLT constraint and all benefit from the richer detail. Only the SMS channel's
  variable changed.
- **What is unchanged.** `MSG91_SOS_HELP_TEMPLATE_ID` and `MSG91_SENDER_ID` (`KSHIDL`) — read
  exactly as before, never touched; no new/altered DLT template; rider name and vehicle
  registration remain the first two variables, unchanged; SOS severity/eligibility/dispatch rules;
  the sequential-SMS/per-alert-budget behavior from ADR-084/085; every non-SMS channel's content.
- **Consequences.** `vitest` 297→305 (8 new: `describeShortLocation`'s area/placeName/city
  preference order, comma/semicolon stripping, 40-char hard truncation, the "your area" ultimate
  fallback, plus `buildSmsTemplateBody` asserting the exact no-space template match, confirming it
  never emits the full address, and a dedicated ≤40-char guarantee test), `tsc --noEmit` clean on
  `@bikie/services`/`@bikie/database`. `diagnose-sms-body.cjs` updated to match (its verbatim copy
  of the builder logic) so it keeps reporting accurately post-fix. No schema change, no migration,
  no MSG91/DLT change, no SMS sent during this investigation or verification (`tsc`/`vitest`/the
  read-only diagnostic script only — confirmed no `communications.sms.send`/MSG91 call was made).
- **Follow-up hardening (same ADR, same day).** The first cut assumed `area`/`placeName` were
  always short — untrue in general (reverse-geocoded fields can themselves be long, comma-heavy
  compounds). `describeShortLocation` now runs two passes instead of pick-then-truncate: pass 1
  takes each candidate's own first comma-delimited segment (e.g. "Mansarovar Sector 7" out of
  "Mansarovar Sector 7, Near Metro Station, Jaipur") in `area → placeName → city` order and uses
  the first one that's non-empty and already ≤40 chars — so a short `area` always wins over a
  60-character `placeName`, and a long, compound `area` still yields its meaningful first
  fragment rather than nothing or a mid-word slice. Truncation is now reached only in pass 2, if
  every field's first segment is still too long. Added a coordinate fallback (real
  `latitude`/`longitude` off the alert, formatted to 4 decimals — well under 40 chars) for the
  case every human-readable field is empty; the literal `"your area"` is the final,
  unreachable-in-practice fallback (`city` is required non-empty at alert creation). Still SMS-only,
  still never invents data, still never touches `describeLocation`/WhatsApp/email/in-app,
  `MSG91_SENDER_ID`, or `MSG91_SOS_HELP_TEMPLATE_ID`. `vitest` 305→315 (10 new: the full A–H
  edge-case matrix — long compound `area`, a long `placeName` losing to a short `area`, each field
  missing individually, all-fields-long guaranteeing ≤40, commas/numbers/special characters, the
  coordinate fallback, the final literal fallback — plus one test asserting every matrix case still
  produces a template-exact, ≤40-char SMS body), `tsc --noEmit` clean. No SMS sent.

## ADR-088: SOS SMS moves from MSG91 v2 `sendsms` + `DLT_TE_ID` to the MSG91 Flow API (`v5/flow`)

- **Context.** A manually-tested MSG91 Flow API request (`POST
  https://control.msg91.com/api/v5/flow`, Flow template `6a7b54abd6f241632f0bc273`) was confirmed
  to successfully deliver SMS, as an alternative transport to the `v2/sendsms` + `DLT_TE_ID` path
  ADR-059/077/087 diagnosed repeated Pause Code 211 rejections on. Requested: switch SOS/Amber
  dispatch SMS specifically to the Flow API, leaving OTP and membership SMS (both still v2
  `sendsms` + their own `DLT_TE_ID`s) untouched.
- **Decision.**
  1. **`SmsPort` gets a second method, `sendFlow(to, templateId, variables, label?)`**
     (`communications/ports/index.ts`), alongside the existing `send(to, message, templateId?,
     label?)` — not a replacement. `templateId` here is a Flow template id, never a `DLT_TE_ID`;
     the two are not interchangeable and the adapter never mixes them.
  2. **`sms.adapter.ts` implements `sendFlow`** against `https://control.msg91.com/api/v5/flow`:
     body `{ template_id, short_url: "1", realTimeResponse: "1", recipients: [{ mobiles, ...variables }] }`
     — no `DLT_TE_ID` field anywhere. Reuses the existing `msg91Credentials()` (same
     `MSG91_AUTH_KEY`/`MSG91_SENDER_ID`/`MSG91_ROUTE` config check as `send`, though Flow doesn't
     put a sender in the body — MSG91 resolves that from the Flow template itself), the same
     `+91XXXXXXXXXX` → `91XXXXXXXXXX` phone normalization (strip leading `+`) as `send`'s `mobile`
     variable, the same `classifyMsg91Failure`/`extractMsg91RequestId` helpers (no duplicated
     auth/parsing logic), and the same DEV-fallback-when-unconfigured convention. New log lines:
     `[SMS][DEV][FLOW]`, `[SMS][MSG91][FLOW][REQUEST]` (masked phone, full variables — variable
     values are not secret, same posture as ADR-079's `[SMS][MSG91][REQUEST]`), `[SMS][MSG91][FLOW]`
     accept/reject lines. The auth key is never logged — header only.
  3. **`dispatch-message.ts` gets `buildSosFlowVariables(alert)`**, alongside (not replacing)
     `buildSmsTemplateBody`: returns `{ alphanumeric1: riderName, alphanumeric2: vehicleReg,
     alphanumeric3: describeShortLocation(alert) }` — same three values, same `"N/A"` vehicle
     fallback, same `describeShortLocation` (ADR-087's 40-char/no-comma/short-location guarantees
     carry over unchanged) — just returned as a variables map instead of composed into one string,
     since a Flow template has no pre-rendered body. Placeholder mapping
     (`alphanumeric1`/`2`/`3` = rider name/vehicle/location) matches the order requested for Flow
     template `6a7b54abd6f241632f0bc273`; **this must still be verified against that template's
     actual configured placeholder order in MSG91's dashboard** before relying on it in production
     — nothing in this codebase can confirm that mapping.
  4. **`fan-out.application.ts`'s `sendSosSmsSequentially`** now reads `MSG91_SOS_FLOW_TEMPLATE_ID`
     (not `MSG91_SOS_HELP_TEMPLATE_ID`) and calls `communications.sms.sendFlow(phone,
     smsFlowTemplateId, buildSosFlowVariables(dispatchAlert), "sos-help")` instead of
     `communications.sms.send(...)`. Same per-recipient sequential/failure-isolated behavior
     (ADR-085), same ADR-045 redaction (`redactAlertForViewer` runs before variable-building,
     unchanged), same ADR-045-city-fix behavior (`city` still prefers the server-geocoded value —
     see the `sos.application.ts` `createAlert` change earlier this engagement). If the env var is
     unset, the SMS is skipped per recipient (logged, recorded in the dispatch summary) exactly as
     before — WhatsApp/email/in-app are unaffected either way.
  5. **`buildSmsTemplateBody`/`MSG91_SOS_HELP_TEMPLATE_ID` are NOT deleted** — kept, still fully
     tested, still used by `diagnose-sms-body.cjs`, as the v2-`sendsms` fallback shape if Flow ever
     needs to be rolled back. Not read by any live SOS send path any more.
  6. **OTP and membership SMS are untouched** — both still call `communications.sms.send(...)`
     with their own DLT template ids; `SmsPort.send` and `sms.service.ts` are unmodified.
- **New env var: `MSG91_SOS_FLOW_TEMPLATE_ID`** (`.env.example`). **Confirmed NOT YET SET** in the
  local dev env (`apps/web/.env` only has the old `MSG91_SOS_HELP_TEMPLATE_ID`) — SOS SMS will log
  `[SMS][CONFIG] MSG91_SOS_FLOW_TEMPLATE_ID is not set` and skip per recipient until this is added,
  both locally and on the production server, before deploying.
- **Tests.** `communications.test.ts`: new `sendFlow` suite — exact endpoint
  (`https://control.msg91.com/api/v5/flow`), exact `template_id`, phone normalization
  (`+918946887702` → `918946887702`, no `+`/`0091`/double-`91`), variables passed through
  verbatim, no `DLT_TE_ID` anywhere in the request, auth key never appears in any log line, masked
  phone in the request log, DEV fallback, MSG91 rejection classification reused.
  `safety-location.test.ts`: `sendSosSmsSequentially` now asserts against `sendFlow` (not `send`)
  everywhere it's exercised (9 existing test sites updated, env var stub renamed); new tests
  confirm `alphanumeric3` is the short, redacted location (never the full address, never over 40
  chars), that ADR-045 redaction and the geocoded-city fix behave identically under the new
  transport, and that WhatsApp/email/in-app are unaffected. `vitest` 322→332 (10 new: 6 adapter +
  3 fan-out + 1 whitespace-lock from the same session's earlier work), `tsc --noEmit` clean. No SMS
  sent during implementation — not committed, not pushed, not deployed.

## ADR-089: Service Provider test account is payment-exempt; checkout surfaces the real purchase error

- **Context.** The Service Provider test account (9000000002) paid ₹12 but saw "Payment succeeded
  but couldn't be verified". `PaymentModal` showed that one message for *any* non-2xx `/purchase`
  response, so an already-active membership (`409 ALREADY_ACTIVE_MEMBERSHIP`), a signature
  mismatch and an inactive plan were indistinguishable.
- **Decision.**
  1. `PaymentModal` treats `ALREADY_ACTIVE_MEMBERSHIP` as success and otherwise shows the server's
     message plus the Razorpay payment id.
  2. `PartnerMembershipService.isPaymentExemptTestAccount` — true only for
     `TEST_SERVICE_PROVIDER_PHONE` numbers, under the ADR-072 enablement rule (production requires
     `TEST_OTP` + a test phone to be configured). For that account, `/api/partner-membership/checkout`
     returns the simulated mode (`razorpayConfigured: false, testAccount: true`) and `/purchase`
     activates without a verified payment (recording any payment reference sent, else a `DUMMY-`
     one); an already-active membership returns 200. Env-driven rather than a hardcoded number.
  3. `/purchase` logs `[MEMBERSHIP][VERIFY_FAILED]` with order/payment ids (never the signature).
- **Consequences.** Same blast radius as the ADR-072 OTP bypass: whoever can sign in as the test
  account can already do so with the fixed code. A test activation still writes an invoice at the
  plan price (as the existing dev-fallback path does), so revenue reports include it. Rider
  membership is not exempted. Mobile needs no change — it already activates on
  `razorpayConfigured: false`.

<!-- Branch merge (dev-prod -> master): dev-prod independently used ADR-089..092 for the four
     entries below, colliding with this branch's own ADR-089 above. Renumbered to ADR-090..093 to
     resolve the collision — content otherwise unchanged from dev-prod. -->

## ADR-090: Mobile rider Home is SOS-only; responsiveness handled by one app-wide frame plus local layout fixes

- **Context.** Product direction: the rider's landing screen should exist to start an SOS, not to
  browse the marketplace; and the app must hold up on small phones, landscape, tablets and large
  system fonts. An audit found Home led with SOS cards but followed them with a marketplace feed
  (featured bikes, destinations, testimonials) — and that rider SOS history, the nearby-alerts list
  (`/sos`) and destinations were reachable *only* from Home or a push notification. Layout risks
  were concentrated in non-scrolling bottom sheets, fixed-aspect grids, `Text` + `Spacer()` rows,
  and fixed-height intro slides.
- **Decision.**
  1. **Rider Home = one SOS button** sized from `LayoutBuilder` constraints, opening the existing
     `showSendSosSheet` unchanged (Red/Amber choice, categories, GPS, dispatch report all stay
     there). Kept on Home because they are SOS state, not secondary features: the rider's own
     active-alert banner and a compact form of the location-sharing switch (the nearby-rider
     dispatch tier depends on it). Static halo, no pulsing animation (no continuous repaint).
  2. **No new navigation surface.** Secondary entry points moved to existing places: SOS history
     and nearby alerts → Home app-bar icons (SOS-scoped, so they belong on the SOS screen);
     Destinations → a Profile tile alongside Wishlist / Service Providers; the profile-completion
     banner → a subtitle on Profile's existing "Rider Details" tile; featured bikes → the Bikes tab.
     Testimonials (marketing copy) are no longer shown in the app. Tabs unchanged.
  3. **Service Provider Home unchanged in purpose.** It is already an emergency-assistance
     dashboard; a Service Provider responds to SOS and cannot send one, so putting a send-SOS
     button there would contradict the Rider vs Service Provider rules. It got layout fixes only.
  4. **One app-wide `ResponsiveFrame`** (`core/widgets/responsive_frame.dart`) in
     `MaterialApp.builder`: centers content at max 840dp (M3 "expanded" breakpoint — phones are
     never constrained) and clamps text scale to 1.0–1.4x. Chosen over per-screen breakpoints: every
     screen is a single-column phone layout, so a capped column is the correct tablet behavior and
     costs one widget instead of touching ~40 screens. 1.4x keeps accessibility sizes meaningful
     while stopping fixed-height chrome (nav labels, chips) from clipping.
  5. **Local fixes, no new dependency**: bottom sheets wrap content in `SingleChildScrollView`;
     fixed-aspect grids become content-sized rows (`IntrinsicHeight`, small N) or
     `SliverGridDelegateWithMaxCrossAxisExtent`; `BikeCard`'s photo flexes to fill the grid cell so
     large text shrinks the photo instead of overflowing; `MediaQuery.sizeOf` where size is read
     (avoids rebuilds on keyboard inset changes).
- **Consequences.** SOS API contracts, eligibility, severity, SMS/MSG91, escalation, location and
  fan-out logic untouched; the only new side effect is Home invalidating `mySosAlertsProvider`
  when the SOS sheet closes so the active-alert banner appears immediately. `featuredBikesProvider`,
  `popularDestinationsProvider` and `testimonialsProvider` are no longer watched by Home (still
  defined). Guarded by `test/features/home/home_screen_layout_test.dart` (overflow checks across
  four screen sizes × two font scales). Not yet verified on a physical device.

## ADR-091: Versioned legal terms with immutable consent records; consent enforced in Better Auth's user-create hook

- **Context.** Users must accept the current Terms & Conditions, Privacy Policy and Legal Terms before
  an account exists, on both Rider and Service Provider signup, with the backend — not the client —
  authoritative. Legal text must be managed only from the web Admin Dashboard, never edited in place,
  and every acceptance must reference the exact immutable version accepted, surviving later versions.
  Signup is phone-OTP only: Better Auth's phone-number plugin creates the user inside
  `POST /api/auth/phone-number/verify` (`signUpOnVerification`), on web and mobile alike.
- **Decision.**
  1. **Schema** (`20260928100000_legal_terms_consent`): `LegalDocument` (one per `LegalDocumentType`,
     `currentVersionId` pointer), `LegalDocumentVersion` (`versionNumber` unique per document, status
     `DRAFT/PUBLISHED/ARCHIVED`, created/published-by admin, timestamps), `LegalAcceptance` (user,
     exact version, plus snapshots of `documentType`, `versionNumber`, `accountType`, `source`
     `SIGNUP/RECONSENT`, IP, user agent; unique per user + version). Existing `User`/`AccountType`
     reused, cuid ids, `snake_case` table names — same conventions as every other model.
  2. **Invariants in the database.** Partial unique indexes: ≤1 `PUBLISHED` and ≤1 `DRAFT` version per
     document. Triggers: a non-`DRAFT` version's content/number/publish time can never change and it can
     never be deleted (only `PUBLISHED → ARCHIVED` is allowed); `legal_acceptance` rows can never be
     updated or deleted. `LegalAcceptance.userId` is `onDelete: Restrict`, which routes such users to
     `adminRepository.deleteUser`'s existing anonymize-in-place path instead of a hard delete.
  3. **Publishing is one transaction** with a `SELECT … FOR UPDATE` on the parent document: archive the
     previous published version, publish the draft, move `currentVersionId`. A concurrent publish either
     waits on the lock or fails on the partial unique index and rolls back — never two active versions.
     Version numbers are assigned at draft creation (latest + 1) under the same lock.
  4. **Consent is enforced in `databaseHooks.user.create`**, chosen over checking in the signup screens,
     in `complete-phone-signup`, or in the auth route gate: it is the one code path every Better Auth
     account creation takes (phone OTP today; email/Google are enabled server-side too), and it fires
     only when a user is actually being created, so logins are unaffected. `before` rejects unless the
     request's `x-legal-consent-versions` header equals the current published set exactly
     (`LEGAL_CONSENT_REQUIRED` 400 / `LEGAL_VERSION_OUTDATED` 409). Headers, not body, because Better
     Auth validates and strips the verify endpoint's body. Only HTTP-originated creation is gated
     (`ctx.request` set) — server-side `auth.api.*` calls have no end user; none exist today.
  5. **Recording can't share Better Auth's transaction**, so `after` writes the acceptances and, if that
     fails, deletes the just-created user (guarded to users with no acceptances) and fails the request.
     An account never survives without its consent record.
  6. **Clients check consent before sending the OTP**, because a signup the server rejects has already
     consumed the code. The checkbox is never pre-checked; document names open the current version.
     `LEGAL_VERSION_OUTDATED` (terms published mid-signup) re-fetches, unchecks and asks again.
  7. **Re-consent is backend-only for now**: `GET /api/legal/status` compares current published versions
     with the user's own acceptances (never inferred); `POST /api/legal/accept` appends `RECONSENT`
     rows. No client prompts yet — adding a blocking prompt would immediately hit every pre-existing
     user (none have acceptance rows), which is a product decision.
  8. **Content format is plain text** (`# `/`## ` headings, blank-line paragraphs), rendered as text on
     web and mobile — no HTML, so admin-entered content can't inject markup. Public legal pages now
     render the current published version, so the site and signup can't disagree.
  9. **Seed**: the migration publishes v1 of all three documents (Terms and Privacy from the existing
     site pages verbatim; a new User Agreement that needs legal review — revise by publishing v2).
- **Consequences.** Signup on any client that doesn't send the headers now fails — web and mobile are
  updated in the same change; an older mobile build in the field will be unable to create accounts
  until updated (existing users can still log in). Admin actions are audit-logged
  (`LEGAL_DRAFT_CREATED`, `LEGAL_DRAFT_DISCARDED`, `LEGAL_VERSION_PUBLISHED`). Verified: 18 service
  unit tests, 26 migration invariant checks run against real Postgres (PGlite), mobile consent widget
  + repository tests. Not yet exercised end-to-end against a running server + database.

## ADR-092: Service Provider map location is required (GPS is not); picker opens on the device location and saves only on confirm

- **Context.** An audit of mobile Service Provider onboarding found the location picker opened on a
  zoom-5 India view with no GPS lookup, placed pins by tap only, reverse-geocoded on every tap (no
  identifying User-Agent, overwriting typed address fields, via an undeclared `package:http`), and
  labelled the map "optional". But every provider geo query — `findEligiblePartnersNearPoint` (SOS
  dispatch), `findPartnersNearPoint` (nearby providers), `findPartnersNearPointForDispatch` — filters
  on `latitude: { not: null }`, so a provider without a pin never receives an SOS and never appears
  nearby. "Optional" was not operationally true.
- **Decision.**
  1. **A confirmed map location is required** to save the Service Provider profile (new and edit),
     enforced in the mobile form. **GPS permission is not required**: denial falls back to manual
     map selection. Backend validation is unchanged (coordinates remain optional in the API) so no
     existing client or record breaks.
  2. **Confirm mode** on `LocationPickerField`, opt-in: fixed centre pin (the map centre is the
     selection — drag-to-adjust without a custom draggable marker), `MapController`, "Use current
     location", "Confirm location". Coordinates reach the form only on confirm. The default
     tap-to-place mode (ride meeting point) is unchanged.
  3. **Initial position:** saved pin (never auto-replaced by GPS) → GPS at zoom 16 via the existing
     `captureOneShotLocation` → the typed city (Nominatim search, India-only) at zoom 12 → India. A
     placeholder centre can't be confirmed until the user moves the map or locates.
  4. **Reverse geocoding** once per confirmation, through a dedicated Dio client (never the app
     client — it carries the user's bearer token) with an identifying User-Agent; fills only empty
     address fields.
- **Consequences.** New and edited provider profiles always carry coordinates the provider chose.
  Existing providers saved without a pin are unaffected until they next edit their profile (then
  they must set one); they remain invisible to SOS dispatch until they do — a follow-up prompt or
  admin report is backlog. No SOS eligibility, radius, escalation, SMS or membership logic changed.
  `serviceRadiusKm` remains unused by dispatch (separate decision).

## ADR-093: Notification permission is requested from the signed-in shell with an explanation; token registration no longer depends on it

- **Context.** Fresh Android 13+ installs showed "Notifications: Blocked". The manifest already
  declared `POST_NOTIFICATIONS`; the only runtime request was inside
  `PushRegistrationService.registerForCurrentUser()`, fired unawaited right after
  login/OTP-verify/session bootstrap — mid-navigation, with no explanation, and for a new Service
  Provider concurrently with the location dialog (Android shows one permission dialog at a time).
  A denial was never revisited in-app and there was no way to see or fix the state. Token
  registration was also skipped whenever permission was denied, so enabling notifications later in
  Settings did nothing until a restart.
- **Decision.**
  1. Permission is requested only after an in-app explanation sheet (role-aware reasons), shown by
     `NotificationPermissionGate` inside the signed-in `AppShell` — never during login, signup or
     onboarding. At most once per launch; "Not now" suppresses it for 3 days, 7 once blocked.
     *(The 3-day part is superseded by ADR-113: while the dialog can still be shown, the sheet is
     offered once every launch. The 7-day wait once blocked still holds.)*
  2. States: granted / canRequest / blocked / unsupported. "Blocked" = two recorded denials on
     Android 13+ (the OS stops showing the dialog) or notifications off on Android ≤12 (no dialog
     exists); blocked offers the app's system settings page (`Geolocator.openAppSettings`, already a
     dependency — no new package).
  3. The permission is re-checked on app resume; becoming granted registers the FCM token.
  4. `PushRegistrationService` registers the token regardless of permission (a token is valid while
     notifications are off), so enabling them in Settings takes effect immediately.
  5. Profile shows "Push notifications" status with the fix.
- **Consequences.** No manifest, channel, server or notification-type changes. The app still cannot
  force-enable notifications — a user who declines twice must use Settings, which the app now points
  to. iOS remains out of scope (ADR-035).

## ADR-094: Recurring Razorpay Subscriptions for Service Provider membership (₹99/month), additive to the existing one-time flow

- **Context.** Service Providers could only buy membership as a fixed-duration one-time purchase
  (`PartnerMembershipService.purchaseMembership`, a new `PartnerMembership` row per payment).
  Requested: a real recurring ₹99/month subscription via Razorpay Subscriptions, reusing the
  existing `hasActiveMembership`-equivalent eligibility (`status === "ACTIVE" && endDate >= now()`)
  rather than a second system — SOS dispatch (`findEligiblePartnersNearPoint`) and the
  active-membership screen (`getActiveMembership`) both already inline that exact condition.
- **Decision — extend the same `PartnerMembership` row, never replace it.**
  1. **Schema (additive).** `PartnerMembership` gains nullable `razorpaySubscriptionId` (unique),
     `razorpayPlanId`, `subscriptionStatus` (Razorpay's own lifecycle string — a different concept
     from the existing `PartnerMembershipStatus` enum, which stays the one eligibility actually
     reads), `currentPeriodStart/End`, `cancelledAt`, `lastPaymentId` — all NULL on every existing
     one-time/free/test-account row. `MembershipInvoice.partnerMembershipId` loses its `@unique`
     (a subscription accumulates one invoice per recurring charge against the same membership row;
     idempotency was always enforced by `paymentId`/`razorpayPaymentId`'s own uniqueness, never by
     this column) — `PartnerMembership.invoice` becomes `.invoices[]`. New `RazorpayWebhookEvent`
     (one row per processed webhook event id, inserted before the event is acted on — a
     unique-violation means "already handled," same insert-wins-the-race idempotency pattern
     `createMembership` already uses). Migration `20261018120000_partner_membership_subscription`
     is hand-authored (not `prisma migrate dev`'s auto-diff — this dev database's migration
     history has unrelated drift, and the diff engine also wanted to drop the hand-written PostGIS
     indexes on `rider_location`, which ADR-016 already warned is permanently invisible to it).
     **Not yet applied to any database** — `prisma generate` only, so the stack typechecks.
  2. **`razorpay.service.ts`** gains `createSubscription`/`cancelSubscription` (the official SDK's
     `subscriptions.create`/`.cancel`, `total_count: 1200` — Razorpay requires a finite cycle
     count; 100 years models "indefinite" monthly billing) and `verifyWebhookSignature` (the SDK's
     own `Razorpay.validateWebhookSignature`, keyed by a NEW, separate `RAZORPAY_WEBHOOK_SECRET` —
     never `RAZORPAY_KEY_SECRET`, which signs the checkout callback instead). `createOrder`/
     `verifyPaymentSignature` (the one-time flow) are untouched.
  3. **`partner-membership.service.ts`** gains `startSubscription`, `cancelSubscription`,
     `recordRecurringCharge`, `recordSubscriptionStatusChange`, `claimWebhookEvent` —
     `purchaseMembership` is untouched. `startSubscription` creates the Razorpay Subscription and
     a placeholder `PartnerMembership` row with `startDate === endDate === now` (so it immediately
     fails the existing eligibility check — "do not activate merely because subscription creation
     succeeded"); blocks a second subscription while one is already open (`findOpenSubscriptionFor
     User`, "created/authenticated/active/pending/halted"). `recordRecurringCharge` (webhook:
     `subscription.activated` with a payment, or `subscription.charged`) is the one write that
     flips eligibility: `status: ACTIVE, endDate: currentPeriodEnd` — the exact condition SOS
     dispatch already checks, so eligibility just works once this fires, with zero SOS code
     touched. Every successful charge gets its OWN invoice (`billing.repository.ts`'s new
     `createRecurringPartnerInvoice`, idempotent on `razorpayPaymentId` alone — deliberately NOT
     reusing `createInvoice`, whose idempotency check trusted `partnerMembershipId` as a dedup key,
     correct only under the old 1-membership-row-=-1-payment assumption). Cancellation
     (app-initiated or Razorpay-initiated) never touches `status`/`endDate` — `cancelAtCycleEnd:
     true` plus `cancelledAt` only, so the already-paid-for period rides out naturally via the
     unchanged `endDate` check, exactly like a one-time membership already does.
  4. **New routes**: `POST /api/partner-membership/subscription` (start),
     `POST /api/partner-membership/subscription/cancel`, `POST /api/webhooks/razorpay` (reads the
     RAW body — required for signature verification over the literal bytes sent — verifies, claims
     the event id, dispatches by `event` type, always 200s once understood so Razorpay doesn't
     retry forever).
     <!-- Superseded in part by ADR-115 (2026-12-25): a processing failure now releases the claim
     and answers 500 so Razorpay re-delivers the event; "always 200" still holds for every event
     that was understood and handled. -->
  5. **UI (additive, one-time flow untouched)**: web `/partner/membership` and the Flutter
     `PartnerMembershipScreen` both get a "Start Monthly Subscription" action alongside the
     existing one-time button (renamed "Subscribe" → "Pay once" on web only, to disambiguate now
     that two payment modes coexist), subscription status/next-billing-date display, a Cancel
     action, and payment-problem messaging. `/admin/partners/[id]` gets a read-only Membership
     section (Razorpay subscription/plan id, status, current period, last payment, cancelled
     date) — surfaced via a new `findLatestMembershipForUser` (unlike `getActiveMembership`, shows
     a halted/cancelled/lapsed membership too, admin-informational only, never an eligibility
     source). Fixed an unrelated pre-existing bug in the same `admin.repository.ts` return
     statement: it returned key `partner:` while the type/page have always expected `profile:`
     (would throw at render) — corrected since it was the exact line already being touched.
  6. **New env vars**: `RAZORPAY_SP_MEMBERSHIP_PLAN_ID` (a Razorpay Plan id — a different object
     from BIKIE's own `PartnerMembershipPlan` row — never hardcoded; `503 NOT_CONFIGURED` until
     set, one-time flow unaffected either way), `RAZORPAY_WEBHOOK_SECRET`.
- **What is unchanged.** Rider membership (`UserMembership`, `MembershipService`) — no recurring
  subscription was built for Riders; their ₹99/year stays the existing one-time purchase. SOS
  eligibility/escalation/radius/`findEligiblePartnersNearPoint`, MSG91/SMS, FCM/push, OTP, payment
  SMS — none of this touched any of it.
- **Consequences.** `vitest` 354→385 (`razorpay.service.test.ts` new, 11 tests;
  `partner-membership.service.test.ts` +24), `tsc --noEmit` clean (database/services/web),
  `prisma validate` clean, `next build` clean (163 routes, +3), `web lint` clean (0 new issues),
  `flutter analyze` clean, `flutter test` 178/178. Razorpay Dashboard configuration done by the
  operator: Plan `plan_Tpn09XxQUYiKjI` ("BIKIE SP Monthly Membership", ₹99, monthly) and the
  webhook (`https://bikie.app/api/webhooks/razorpay`, the six `subscription.*` events) both
  registered; both env vars set locally. **Migration not yet applied to any database; nothing
  deployed to production yet** — `startSubscription` will error against a live DB until the
  migration runs there.

## ADR-095: Recurring Razorpay Subscriptions for Rider membership (₹149/year), mirrors ADR-094

- **Context.** Supersedes ADR-094's "What is unchanged" claim that Riders stay one-time-only.
  Riders requested the same real-AutoPay subscription Service Providers got in ADR-094, but on
  their own plan/cycle — ₹149/**year**, not ₹99/month — and the two must never cross-contaminate
  (no shared Razorpay Plan, no mixed billing interval, no silent conversion of an existing
  one-time `UserMembership` into a subscription).
- **Decision — extend `UserMembership` exactly as ADR-094 extended `PartnerMembership`, then share
  what was already generic and generalize what turned out not to be.**
  1. **Schema (additive).** `UserMembership` gains the same 7 nullable fields as `PartnerMembership`
     did; `MembershipInvoice.userMembershipId` loses its `@unique` the same way `partnerMembershipId`
     did in ADR-094, for the same reason (a subscription accumulates one invoice per cycle).
     Migration `20261026000000_user_membership_subscription`, hand-authored for the same reason as
     ADR-094's (unrelated Prisma-diff drift from the PostGIS indexes, ADR-016) — applied to
     dev/staging in this change, unlike ADR-094's which shipped unapplied.
  2. **Services.** `MembershipService` gains `startSubscription`/`cancelSubscription`/
     `recordRecurringCharge`/`recordSubscriptionStatusChange`/`reconcileSubscription`/
     `adminCancelSubscription` — line-for-line the same logic as `PartnerMembershipService`'s,
     including the stale-subscription Razorpay-`paid_count`-verified retry safety that was added to
     the SP side *after* ADR-094 shipped (2026-10-25, see the "Fix: failed/abandoned subscription
     authorization" entry) — the Rider side gets that fix from day one rather than needing its own
     follow-up. Reads `RAZORPAY_RIDER_MEMBERSHIP_PLAN_ID`, a separate env var from the SP's, into a
     separate Razorpay Plan — never shared, never mixed cycles.
  3. **One webhook handler for both account types.** ADR-094's `/api/webhooks/razorpay` hardcoded
     `PartnerMembershipService`. Rather than fork the handler, new `SubscriptionWebhookRouter.
     resolveAccountType(razorpaySubscriptionId)` looks up which table (`UserMembership` or
     `PartnerMembership`) owns the id and the handler dispatches to the matching service. Same
     pattern applied to the admin reconcile/cancel routes (`/api/admin/partner-membership/
     subscriptions/{reconcile,cancel}` — URL unchanged, now account-type-agnostic underneath).
     `claimWebhookEvent`/`RazorpayWebhookEvent` stay on `PartnerMembershipService` — always were
     generic (keyed by Razorpay event id, not account type), never needed duplicating.
  4. **Found, while making this generic, that it wasn't yet.** `billing.repository.ts`'s
     subscription-aware payment-type derivation (`paymentTypeFor`/`subscriptionStateFor`/
     `paymentTypesFor`) only ever read `inv.partnerMembership` — correct while only the SP had
     subscriptions, silently wrong (would show every Rider recurring invoice as a one-time payment)
     the moment Riders got one. Generalized via a `subscriptionLinkFor` helper that checks whichever
     of `partnerMembership`/`userMembership` is present; `paymentTypesFor` now runs the same
     `groupBy`-earliest-invoice query against both FK columns and merges by membership id (cuids are
     globally unique, so no collision risk). `createRecurringPartnerInvoice` renamed
     `createRecurringInvoice` (body unchanged — it only ever took whichever FK was passed).
     Also found and fixed: the web receipt and the mobile invoice-detail screen both hardcoded
     "Monthly Auto-Renewal" on every subscription invoice; now derived from `durationDays`.
  5. **New routes**: `POST /api/membership/subscription`, `POST /api/membership/subscription/
     cancel` — same shapes as ADR-094's SP routes.
  6. **UI (additive, one-time flow untouched — Riders are explicitly never forced to convert).**
     Web `/membership` and Flutter's `membership_screen.dart` both keep the existing "Pay once"/
     "Get Started" one-time button unconditionally and add a new "Start Yearly Membership —
     ₹{price}/year" button alongside it for every non-free plan — unlike ADR-094's SP page, no
     test-account gating, since forcing existing Riders onto AutoPay was explicitly out of scope.
     Status display reuses `subscription-display.ts` (renamed from `partner-subscription-display.ts`,
     `git mv`, no logic change — the module was already generic behind a narrow structural-typing
     interface) and a new mirrored `membership_subscription_display.dart` on mobile (Dart's nominal
     typing can't reuse the SP module directly the way TypeScript's structural typing could).
  7. **New env var**: `RAZORPAY_RIDER_MEMBERSHIP_PLAN_ID` — separate from
     `RAZORPAY_SP_MEMBERSHIP_PLAN_ID`, never hardcoded in frontend. No new webhook registration
     needed — ADR-094's webhook already covers the same six `subscription.*` events for any
     subscription, regardless of which account type owns it.
- **What is unchanged.** SOS, FCM, push notifications, SMS/MSG91, Firebase, authentication, Rider
  profile/account, the Service Provider subscription architecture ADR-094 built, SP reconciliation,
  and the admin notification system — none of this feature's changes touched any of it.
- **Consequences.** `vitest` 480→565 (membership.service.test.ts gains the full
  startSubscription/cancelSubscription/listAllSubscriptions/adminCancelSubscription/
  recordRecurringCharge/recordSubscriptionStatusChange/reconcileSubscription suites, including
  duplicate-webhook and run-twice reconciliation idempotency tests not present verbatim in the SP
  file; new `subscription-webhook-router.service.test.ts`, `webhooks/razorpay/route.test.ts`,
  `receipt-html.test.ts`); `flutter test` 225→236 (new
  `membership_subscription_display_test.dart`). `pnpm --filter web run typecheck`/`build` clean,
  `web lint` 0 new issues, `flutter analyze` clean, `flutter build apk --debug` succeeded.
  `patch-rider-membership-price.ts` (99→149) applied to dev DB only. **Not yet applied to
  production**: the migration, the price patch, and `RAZORPAY_RIDER_MEMBERSHIP_PLAN_ID` (must be a
  real Razorpay Plan billing ₹149/yearly, separate from the SP's plan, on the Razorpay Dashboard
  and the production env) — unverified from this sandbox, same class of gap ADR-094 shipped with
  for the SP side. Not committed/pushed pending that gap being closed.

## ADR-096: Admin-controlled global on/off per channel for SOS notifications (push + SMS only)

- **Context.** SOS dispatch always sends FCM push AND SMS (plus WhatsApp/email) unconditionally to
  every resolved recipient — there was no admin control over this at all, anywhere. Requested: the
  ability to turn push and/or SMS off globally for SOS from the admin panel, without touching the
  shared FCM/MSG91 infrastructure every other notification type (bookings, moderation, …) also
  uses, and without touching WhatsApp/email (not asked for).
- **Decision — a new singleton settings row, read once per dispatch call and AND-ed into the
  existing channel-availability gate that `dispatchToRecipient`/`sendSosSmsSequentially` already
  honor, rather than inventing a second gating mechanism.**
  1. **Schema (additive).** New `SosNotificationSettings` — one fixed-id (`"singleton"`) row,
     `pushEnabled`/`smsEnabled` (both default `true`, matching today's always-on behavior so a
     fresh deployment with no row yet behaves exactly as before), `updatedAt`, `updatedByAdminId`.
     Migration `20261027000000_sos_notification_settings`, applied to dev/staging.
  2. **Domain (`channel-selection.ts`).** `ChannelAvailability` gains a `push` field, alongside the
     existing `sms`/`whatsapp`/`email`. `resolveChannelAvailability` takes a new, optional
     `settings` param (`{ pushEnabled, smsEnabled }`) defaulting to `{ true, true }` when omitted —
     deliberately backward-compatible so none of the ~15 existing direct test call sites across
     `safety-location.test.ts` needed touching; only the exact-shape `.toEqual` assertions did
     (they now include `push`). `sms` becomes `settings.smsEnabled && isChannelConfigured(...)`;
     `push` is simply `settings.pushEnabled` (push has no "provider configured" concept the way
     SMS/WhatsApp/email do). `channelsForRecipient` passes `push` through unchanged — its gate is
     the recipient having a `userId` at all, already checked at the one call site.
  3. **Application layer.** The three real call sites that build `availability`
     (`fan-out.application.ts`'s `fanOut`, `escalation.application.ts`'s `seedEscalation` and
     `tickEscalation`, `dispatch.application.ts`'s `fanOut` orchestrator — both its idempotent-
     duplicate short-circuit and its zero-recipients admin-escalation leg) now fetch
     `ports.sosNotificationSettings.get()` once and pass it into `resolveChannelAvailability`.
     `dispatchToRecipient`'s in-app-push branch changed from `if (recipient.userId)` to
     `if (recipient.userId && channels.push)` — the one place push is actually sent to a
     *responder* (emergency contact, nearby rider, service provider, admin fallback).
     **Deliberately NOT gated**: the reporter's own "Your SOS alert is live" confirmation push
     (`dispatch.application.ts`, sent via `ports.notifications.notify` directly, not through
     `dispatchToRecipient`) — that's feedback to the person who just triggered the alert, not a
     dispatch to someone else, and the admin toggle's purpose is controlling whether *others* get
     notified, not whether the reporter learns their own alert went out.
  4. **Port + adapter.** New `SosNotificationSettingsPort` (`get`/`update`) on `SafetyLocationPorts`,
     backed by `sos-notification-settings.repository.ts` (upsert-on-read, so the first ever read
     materializes the defaults row) and wired into the module's composition root
     (`public.ts`) exactly like every other port.
  5. **Admin surface.** `GET`/`PATCH /api/admin/sos/notification-settings` (role: ADMIN,
     `zod`-validated, audit-logged as `UPDATE_SOS_NOTIFICATION_SETTINGS`), and a new
     `SosNotificationSettingsPanel` client component on `/admin/sos` — two toggles (push, SMS)
     with live status dots and a "last changed by/when" line. No mobile UI — admin-web-only, as
     scoped.
  6. **What is unchanged.** WhatsApp/email channels (never admin-controlled — not requested);
     every non-SOS notification type's FCM push (`NotificationService.notify` itself is untouched;
     only the SOS-specific call site in `dispatchToRecipient` is gated); MSG91 for OTP/auth/non-SOS
     SMS; the reporter's own confirmation push (see above); SOS escalation tiers/radius/severity
     gating; everything about *who* gets dispatched — this only controls *how*.
- **Consequences.** `vitest` 575→575 (net same count after the OpenAPI route-inventory regen that
  a new route always requires — the actual new/changed tests: 5 in `safety-location.test.ts`
  covering settings-driven availability and a full `dispatch.fanOut` run with both channels off,
  plus 6 new in `route.test.ts` for the admin endpoint). `tsc --noEmit` clean, `next build` clean
  (171 routes, +1), `web lint` 0 new issues (the one pre-existing `any` flagged on `/admin/sos/
  page.tsx` predates this change, on a line this change didn't touch). No Flutter changes — this
  feature has no mobile surface.

## ADR-097: Rider membership is yearly-auto-debit-only for new purchases, mirrors the SP narrowing

- **Context.** ADR-095 added a real Razorpay Subscription for Riders ("Start Yearly Membership")
  *alongside* the existing one-time "Pay once" button, deliberately keeping both so an existing
  Rider's active one-time membership was never forced to convert. In practice this meant "Pay
  once" stayed the primary/first button on both web and mobile, with the new subscription option
  a secondary button below it — a real Rider testing the live app tapped "Pay once" (the obvious
  first action) and saw no auto-renewal messaging at all, because that path genuinely isn't a
  subscription. Service Provider membership had already been through exactly this narrowing on
  2026-10-24 (see the CHANGELOG/TASKS entry of that date — it predates this project's ADR numbering
  for that specific change): "Pay once" was removed entirely for a real SP, leaving the real
  monthly subscription as the only paid action, with the ADR-089 store-review/QA test account kept
  on the old path since it can't complete a real Razorpay mandate authorization. Requested: give
  Rider the identical treatment.
- **Decision — narrow Rider to one paid action for a NEW purchase, exactly like SP; an existing
  active one-time membership is untouched either way.**
  1. **New `isTestRiderAccount`** (`test-otp-bypass.ts`), mirroring `isTestServiceProviderAccount`
     exactly — checks only `TEST_RIDER_PHONE`, under the same ADR-072 enablement rule. New
     `MembershipService.isPaymentExemptTestAccount`, mirroring `PartnerMembershipService`'s own
     wrapper.
  2. **`/api/membership/checkout`** rewritten to mirror `/api/partner-membership/checkout` exactly:
     a free plan (`price === 0`) returns `{ razorpayConfigured: false, free: true }` without ever
     reaching Razorpay; the Rider test account gets `{ razorpayConfigured: false, testAccount:
     true }`; every other paid-plan request gets `403 ONE_TIME_CHECKOUT_DISABLED`. The previous
     unconditional `RazorpayService.createOrder(...)` call (which notably had never special-cased
     a free plan at all, unlike the SP route) is removed.
  3. **`/api/membership/purchase`** rewritten the same way: free activates immediately with no
     payment step; the test account activates without a verified payment (any client-sent
     reference recorded, otherwise a generated `DUMMY-TEST-ACCOUNT-` one); every other paid-plan
     request gets `403 ONE_TIME_PURCHASE_DISABLED`, including one with a *real, signature-verified*
     Razorpay payment — one-time purchase is disabled regardless of verification, matching SP.
  4. **`purchaseMembershipSchema` relaxed** to match `purchasePartnerMembershipSchema`: `planId`
     alone is now valid input (previously the schema itself required `paymentId` whenever no
     Razorpay fields were sent, a leftover from the pre-ADR-095 design where every purchase always
     carried some payment reference) — the route's own branches decide what's actually acceptable.
  5. **Web (`/membership`) and mobile (`membership_screen.dart`)**: both now compute
     `showLegacyPayOnce = !isFree && isTestAccount` (via `isTestPhoneNumber`/`app_config.dart`'s
     generic test-phone check, already shared across Rider/SP) and render either the legacy
     "Pay once"/"Get Started" button (free plans and the test account only) or, for everyone else,
     only "Start Yearly Membership — ₹{price}/year" plus an "Auto-renews automatically" label —
     byte-for-byte the same conditional structure as the SP pages/screens.
- **What is unchanged.** An existing Rider's already-active one-time `UserMembership` row — its
  `status`/`endDate` are never touched by this change, it keeps working exactly per its original
  expiry, and nothing here silently converts it into a subscription (ADR-095's explicit guarantee,
  still intact — this narrowing only affects which buttons a NEW purchase offers). Free-plan
  activation. The subscription creation/cancellation/webhook/reconciliation machinery itself
  (ADR-095) — untouched, only reached by one more path now that it's the sole paid option.
- **Consequences.** `vitest` 575→583 (2 new route test files mirroring the SP ones exactly —
  `membership/checkout/route.test.ts`, `membership/purchase/route.test.ts`, neither existed before
  this change). `tsc --noEmit` clean, `next build` clean, `web lint` 0 new issues, `flutter analyze`
  clean, `flutter test` 236/236.

## ADR-098: Self-service account deletion, gated on live Razorpay subscription state

- **Context.** Requested rule: a user cannot delete their own account while a recurring Razorpay
  Subscription (Rider or Service Provider) is still actively auto-renewing — they must cancel
  auto-renewal first; the already-paid membership period stays usable either way, only *deletion*
  is blocked. Auditing the existing deletion paths before building this found there was nowhere to
  attach the rule: the mobile "Delete Account" button (ADR-072) only ever signed the user out and
  explicitly never touched server-side data (deferred to "contact support" by design); the web
  `/delete-account` page was pure static instructions to email support. The only real deletion
  logic that existed was `AdminService.deleteUser` → `adminRepository.deleteUser`, callable only by
  an admin on someone else's account — and it had its own gap: it flips an `ACTIVE` membership's
  `status` to `CANCELLED` **locally only**, never calling Razorpay, so an admin-deleted user with a
  live mandate would keep being auto-debited with no BIKIE account left to show for it, and no way
  to self-cancel it either (the account is already banned/scrubbed by then).
- **Decision — a new self-service path with its own subscription gate, reusing (and fixing) the
  existing deletion mechanics rather than duplicating them.**
  1. **New `AccountService.deleteOwnAccount(userId)`** (`account.service.ts`) — checks both
     `membershipRepository.findOpenSubscriptionForUser`/`partnerMembershipRepository`'s equivalent.
     A subscription whose `cancelledAt` is already set is trusted without a live re-check (it's
     only ever set after a real, confirmed Razorpay cancel call succeeded — see ADR-094/095's
     `cancelSubscription`). An open, not-yet-cancelled subscription is verified against Razorpay's
     own live state via `RazorpayService.fetchSubscription` (never the possibly-stale local row
     alone, per the explicit requirement) — genuinely non-terminal there blocks deletion
     (`ACTIVE_SUBSCRIPTION`); a verification failure fails toward blocking too
     (`COULD_NOT_VERIFY_SUBSCRIPTION`), never toward risking an account vanishing while Razorpay
     could still be charging it. Once clear, delegates to `AdminService.deleteUser` — the exact
     same deletion mechanics an admin-initiated delete already uses, not a second implementation.
  2. **`AdminService.deleteUser` gains a pre-delete step**: best-effort, immediate (not cycle-end —
     there's no "use out the paid period" once the account is gone) Razorpay cancellation of any
     open subscription of either account type, before the actual delete/anonymize runs. A cancel
     failure never blocks the deletion itself (an admin must be able to remove an account
     regardless of Razorpay reachability) — only logged for manual follow-up. This closes the gap
     for BOTH the admin path and (transitively, since it delegates there) the new self-service path.
  3. **New `POST /api/user/delete-account`** — authenticated (`requireSession`, never role-gated),
     always acts on `session.user.id`, never a client-supplied id. Mirrors `DELETE /api/admin/
     users/[id]`'s `invalidateCachedUserSessions` step. Maps `ACTIVE_SUBSCRIPTION` → `409`,
     `COULD_NOT_VERIFY_SUBSCRIPTION` → `503`, `ADMIN_PROTECTED`/`NOT_FOUND` passed through from the
     underlying result (an admin self-deleting is already impossible — `deleteUser` itself refuses
     to remove an `ADMIN` role account).
  4. **Web**: `/delete-account` (the existing Play Store–required public policy page) stays fully
     reachable logged-out — a new `DeleteAccountSection` client component renders only when
     `getServerSession()` finds a session, with its own confirm dialog (`useConfirm`) and a
     `409`-aware error message surfaced from the route's `message` field.
  5. **Mobile**: `_DeleteAccountButton` (`profile_screen.dart`) rewritten from "signs out only" to
     a real call through a new `AccountRepository.deleteAccount()`, catching `ApiException` and
     toasting its `message` on a block, otherwise signing out on success — same confirm-dialog
     pattern already used elsewhere in this file (e.g. `_ActiveMembershipCardState._cancel`).
- **What is unchanged.** The actual hard-delete-vs-anonymize decision and mechanics
  (`adminRepository.deleteUser`'s fast/slow path) — untouched, only gained a pre-step.
  Cancellation's own behavior (ADR-094/095) — already matched every requested rule exactly before
  this change; nothing there needed modifying. An admin can still force-delete a user with a live
  subscription (no block added to the admin path — only the Razorpay-cancel step), since blocking
  a moderation/abuse-removal action on subscription state would be a worse outcome than the
  (now-fixed) stale-debit risk it used to carry.
- **Consequences.** `vitest` 583→600 (new `account.service.test.ts` — 7 tests, `admin.service.test.ts`
  — 5 tests, neither existed before since both were pure facades until now; `route.test.ts` — 4
  tests; OpenAPI route-inventory regenerated for the new route, 170→171). `tsc --noEmit` clean,
  `next build` clean, `web lint` 0 new issues, `flutter analyze` clean, `flutter test` 236/236.

## ADR-099: Mechanic Marketplace & Rider Community Groups — backend foundation (RETROSPECTIVE)

> **This entry is retrospective.** It documents an architecture that was already designed and
> implemented (commit `2cd6ba8`, 2026-11-06) before being written up here — it is not a record of
> a decision approved in advance of the work, unlike every other entry in this file. It exists so
> the two features have an ADR at all, and so the "no ADR number found" gap this documentation
> consolidation pass surfaced doesn't persist. The owner explicitly authorized backend-only work
> for both features, with UI milestones gated on a separate review — that authorization and scope
> boundary is recorded here for the same reason.

- **Context.** An audit (triggered by a request to "connect Service Provider services with Rider
  Communities") found that Rental was already fully connected end-to-end, but two assumed-existing
  features did not exist at all: a Mechanic service marketplace (Partners of type `MECHANIC`
  listing services Riders could request), and Rider-facing Community group creation/joining
  (`Group`/`GroupMember` existed only for admin-seeded communities, ADR-011 having explicitly
  deferred user-facing creation). The owner authorized both as new feature development, not
  "integration," and scoped the first milestone to backend-only: Prisma migration, ports/
  application/repositories, API routes, and tests — explicitly **not** Flutter UI, and explicitly
  **not** to be committed/pushed/deployed by the agent itself (it was committed separately,
  outside that session, by the repository owner).
- **Decision — Mechanic Marketplace** (`packages/services/src/modules/mechanic-marketplace/`):
  - New models `MechanicListing` and `MechanicServiceRequest` (+ `MechanicRequestStatus` enum:
    `PENDING/ACCEPTED/REJECTED/IN_PROGRESS/COMPLETED/CANCELLED`), following the same ports/
    application/infrastructure/public.ts hexagonal shape as every other module in this codebase
    (modeled directly on `rides-community`).
  - **Price snapshot**: `MechanicServiceRequest.quotedPrice` is copied from the listing's price
    exactly once, at submission time, and never re-derived — a later price change or deactivation
    on the listing cannot retroactively alter an existing request's quoted price.
  - **Soft-delete only**: listings are deactivated (`isActive: false`), never hard-deleted, so
    every historical request (with its frozen price) survives a listing being pulled from
    discovery. Deactivated listings are excluded from both search and direct-by-id lookup for
    Riders, but remain visible to the owning Partner via their own listings view.
  - **All-or-nothing location visibility**: a request's rider-supplied latitude/longitude is
    either fully visible (to the request's own Rider, or the Partner who owns the listing) or the
    entire request detail call returns `null` — never a partially-redacted object. This mirrors the
    SOS alert redaction pattern (ADR-045/048) rather than inventing a second redaction convention.
  - **Atomic lifecycle transitions**: `transitionStatus` is a conditional `updateMany({ where: {
    id, status: fromStatus }, data: {...} })`, the same "claim before you act" pattern as every
    other concurrency-sensitive write in this codebase (see `.docs/ARCHITECTURE.md`'s Database
    architecture section) — a lost race returns a `NOT_FOUND`-shaped result and the caller never
    double-notifies. Role ownership: the Partner drives `ACCEPTED`/`REJECTED`/`IN_PROGRESS`/
    `COMPLETED`, the Rider drives `CANCELLED`, matching the equivalent SOS session rule.
- **Decision — Rider Community Groups** (`packages/services/src/modules/community/`):
  - Extends the pre-existing `Group`/`GroupMember` models (added `message`/`decidedAt` columns to
    `GroupMember`) rather than introducing new ones. Reuses the pre-existing admin-only
    `createGroupAdmin`/`updateGroupAdmin`/`deleteGroupAdmin` functions by wrapping them with
    Rider-facing ownership checks, rather than reimplementing group CRUD — admin-seeded communities
    are completely unaffected by this change.
  - **Leave→rejoin safety**: `GroupMember`'s pre-existing `@@unique([groupId, userId])` constraint
    is what makes an upsert-based `upsertMembership` safe — leaving sets `status: REMOVED` (the row
    is never deleted), rejoining upserts the same row back to `PENDING`/`APPROVED`, so there is no
    duplicate-membership-row path.
  - **Public-only discovery**: `findPublicGroups` is the only discovery path and hard-filters
    `isPrivate: false` — a private group is never returned by search, only reachable by direct link
    for an existing member/invite flow.
  - **Atomic membership decisions**: `decideMembership` (OWNER/MODERATOR approving or rejecting a
    join request) is the same conditional-update CAS pattern — a decision that loses the race
    returns `ALREADY_DECIDED`, and the notification-on-transition rule means a retried/duplicate
    decision call never double-notifies the requester.
  - **Owner cannot be removed**: `removeMember` explicitly rejects removing the group's own
    `OWNER` (`CANNOT_REMOVE_OWNER`) — ownership transfer is a deliberately separate, not-yet-built
    action.
- **What this milestone explicitly does not include.** No Flutter screens, no web Rider-facing
  pages (`/groups`, `/mechanics`, or equivalent) — confirmed absent by direct source search on both
  platforms as of this documentation pass. No independent confirmation that the hand-written
  migration (`20261103000000_mechanic_marketplace_and_community/migration.sql`) has been *applied*
  to the production database — `docker/entrypoint.sh` runs `prisma migrate deploy` on every
  container boot (see `.docs/ARCHITECTURE.md`), so it should auto-apply on the next real deploy if
  it hasn't already, but this was not checked against the live VPS as part of this pass. No
  real-device or production verification of any kind, since there is no client UI yet to verify.
- **Consequences.** Two new test files (`mechanic-marketplace.test.ts`, `community.test.ts` — 15
  and 14 tests respectively at the time of writing, covering the price-snapshot, soft-delete,
  atomic-transition, and location-redaction rules above) were part of the same commit and pass as
  part of the full suite. See `.docs/FEATURES.md` for the current-behavior writeup and
  `.docs/PROJECT_STATUS.md` for this feature's up-to-date implementation/deployment status —
  **do not mark this feature "done"** on the strength of this ADR alone; it documents architecture,
  not deployment or UI completion.

## ADR-101: Service Provider features follow the service they offer; owners drive the booking lifecycle

- **Context.** `Partner.type` (RENTAL, MECHANIC, ...) was collected at onboarding but gated
  nothing except mechanic listings. Any provider type could list bikes, no provider could edit
  one, and only an admin could change a booking's status, so rental bookings sat at PENDING or
  CONFIRMED forever. The mobile app had no fleet or booking screens at all.
- **Decision.** One map, `partnerFeaturesForType` (`rentals-bookings/domain/partner-features.ts`):
  RENTAL → `SOS` + `FLEET`, MECHANIC → `SOS` + `MECHANIC_LISTINGS`, others → `SOS`. Exposed as
  `features` on `GET /api/partner/profile` so the app and the server can't disagree. Only
  creating a new bike checks `FLEET`; managing bikes a provider already owns does not, so no
  existing provider is locked out of bikes listed before this rule.
- **Booking transitions** live in `domain/booking-transitions.ts` (owner: PENDING→CONFIRMED/
  CANCELLED, CONFIRMED→ACTIVE/CANCELLED, ACTIVE→COMPLETED; renter: PENDING/CONFIRMED→CANCELLED)
  and are applied with one conditional `updateMany` scoped by bike owner or booking user (ADR-052).
- **Not changed.** Verification is still not a capability gate (ADR-049/050): unverified
  providers' bikes stay public and bookable. Admin's booking override is untouched. The mobile
  bottom tab bar is unchanged; fleet is reached from Home.
- **Deferred (needs a migration and owner approval).** `Bike.isActive` to pause a bike or hide
  one with booking history instead of deleting it; more than one service per provider.

<!-- Renumbered from ADR-101 when branches claude/project-thread-yxi35m (rental fleet) and
     claude/project-thread-hort8e (login/session) were combined on 2026-12-13; both had taken 101.
     The rental-fleet entry kept 101. -->
## ADR-102: Login and session hardening — phone-bound MSG91 verify, durable sessions, no logout on network errors

- **Date.** 2026-12-13. **Status.** Implemented on branch `claude/project-thread-hort8e`; unit-tested
  only, **not deployed, not verified on a device or against production**.
- **Context.** Three field reports from the owner: (1) a phone login could end up in the account of
  a different number; (2) Service Provider (and Rider) accounts were signed out "after some time";
  (3) Razorpay asked for mobile/email again.
- **Decision 1 — MSG91 widget verify fails closed.** `verifyLoginOtp` previously accepted a
  verified widget access token whenever MSG91's reply carried no recognizable phone field (ADR-034
  had left this "not yet load-bearing"). A token verified on number A could therefore sign in to
  number B — reachable in normal use too, because the mobile app's MSG91 WebView keeps one widget
  session across "Change number". A verified token now must carry a phone that matches the claimed
  number, or the login is rejected. The adapter logs the reply's field names (never values) when no
  phone is found. **Deploy risk:** if MSG91's live reply never contains the number in `mobile`,
  `identifier` or `message`, every widget (release-build/web) login will fail; check one live
  login's server log (`[MSG91-WIDGET][VERIFY]`) on staging or right after deploy.
- **Decision 2 — sessions are stored in Postgres, Redis is a cache.** With `secondaryStorage` set
  and no `storeSessionInDatabase`, Better Auth 1.6 kept sessions only in Upstash, so any eviction or
  flush signed everyone out, and `invalidateCachedUserSessions` (which reads Postgres) revoked
  nothing. `session.storeSessionInDatabase: true` fixes both. Per the owner (2026-12-13: a signed-in user must
  stay signed in until they log out), `expiresIn` is raised from the 7-day default to 365 days,
  sliding (each day of use pushes expiry another 365 days out via `updateAge`), so only a year of
  not opening the app, explicit sign-out, admin ban/suspend or account deletion ends a session. No migration — the
  `session` table already exists. Sessions created before the change live only in Redis and keep
  working until they expire.
- **Decision 3 — the app only signs out on a real session rejection.** `AuthController.bootstrap()`
  used to map every failure (offline, timeout, 5xx) to `unauthenticated`, dropping a valid session
  onto the login screen. Network/5xx errors are now retried twice and then shown on the splash
  screen with a Retry button, token kept. `AuthInterceptor` only clears the token on a 401 for the
  token that is still stored (not a stale request from before a fresh login), and never for the
  sign-in/sign-up/phone-number/OTP endpoints.
- **Razorpay (no code change).** Re-confirmed the 2026-11-25 finding: the hosted `short_url` page
  cannot be prefilled (Razorpay: `notify_info` "will not be prefilled in the checkout as per the
  government guidelines"). The fix is operational — set `RAZORPAY_SUBSCRIPTION_CHECKOUT_MODE=native`
  on the server after testing in Razorpay test mode; the app already supports it. Phone-only
  accounts have a placeholder email that is deliberately not sent, so Razorpay will still ask
  them for an email.

## ADR-103: Membership offers & campaigns — one free-membership offer engine (M1)

**Date**: 2026-12-14. **Status**: implemented on `app-release-fixes`, unit + local-Postgres tested,
**not deployed, migration not applied to any shared database**.

**Context.** The client wants free trials, launch offers (first N users), promo codes, camps with QR
codes and Super-Admin free memberships for both Riders and Service Providers, all managed from the
admin panel, before an event. Rules: no card/UPI mandate during the free period, never auto-charge,
no fake invoices, no stacking, one trial per account, limits enforced atomically, paid memberships /
Razorpay plans / mandates untouched.

**Decision.**
- **One engine.** A single `Offer` table (`kind` TRIAL | LAUNCH_OFFER | PROMO_CODE | CAMPAIGN) plus
  `OfferRedemption` (unique `offerId+userId`). All kinds share `OfferService` eligibility and the
  atomic claim in `offerRepository.claimOffer`.
- **M1 offers only grant FREE membership.** A claim creates an ordinary `UserMembership` /
  `PartnerMembership` row (so every existing eligibility check, SOS rule and the public-bike filter
  work unchanged) against a hidden zero-price plan (`free-offer-rider-plan` /
  `free-offer-partner-plan`, `isActive=false`), with the new `source` column (TRIAL, LAUNCH_OFFER,
  PROMO_CODE, CAMPAIGN, COMPLIMENTARY; existing rows default to PAID). No Razorpay call, no
  invoice. When it ends the app simply offers the normal paid plan. %/₹ discounts are deferred to M2
  (they need Razorpay Offers created in the Razorpay Dashboard and passed as `offer_id`).
- **No stacking.** A claim or grant is refused while the user has any active membership of their
  account type; Super Admin can extend a free one instead. Only `source != PAID` rows can be
  extended or revoked; PAID rows and their billing dates are never written by this code.
- **Concurrency.** Each claim/grant runs in a transaction holding a per-user
  `pg_advisory_xact_lock`; the participant limit is one conditional `UPDATE ... WHERE
  redeemedCount < maxRedemptions` (plus a DB `CHECK`), and the unique index blocks double claims.
- **Calendar rule.** DAYS = exact 24h multiples from the claim instant; MONTHS = calendar months
  in IST (UTC+05:30), same wall-clock time, day clamped to month end. End dates are snapshotted on
  the membership and redemption rows; editing an offer never moves them.
- **"New user"** = account created on/after the offer start (or offer creation if no start).
- **Super Admin** = ADMIN whose email is in `SUPER_ADMIN_EMAILS` (fail-closed). Only Super Admin
  can create/edit offers and grant/extend/revoke; any ADMIN can view. Every write is audit-logged
  with a reason where the client required one.
- **Campaign QR** points to the public page `/c/<CODE>` (excluded from the proxy login gate),
  which counts page visits and store-button clicks and tells the user to enter the code in the app.
  Install attribution (Play Install Referrer, deep links) is M2.
- **Expiry reminders**: daily cron `membership-expiry-reminders` (10:00 IST) notifies free members
  3 days before the end, once per membership (claim-before-send flag).

**Known limits.** A user who deletes their account and signs up again with the same phone can claim
a trial again (redemptions cascade-delete with the user). Bulk grants, SP-funded rider coupons,
staff roles, analytics dashboards and discount promos are M2.

## ADR-104: Immediate admin escalation no longer stops radius widening

**Status:** Accepted (2026-12-15). Amends ADR-030's immediate-escalation path; ADR-033/047 radius
ladder unchanged.

**Context.** `dispatch.application.ts` escalated to admins at once when the starting radius found
no emergency contact, emergency-services contact or nearby rider (ADR-030), and also set
`escalationTier = ADMIN`, `nextEscalationAt = null`. `ADMIN` is terminal, so the 5 km → 20 km
widening never ran: outside dense areas, riders and Service Providers beyond 5 km were never
notified (production, 2026-12-15: four breakdown alerts went `NO-RECIPIENTS`; an eligible partner
8.4 km away was never reached). Separately, radius-step de-dup read only the in-app Notification
table, which has no row for a candidate reached only by SMS/WhatsApp/email (push channel disabled
per ADR-096, or `notify()` failed), so such a candidate could be re-alerted on every step.

**Decision.**
- When nobody is found at creation, admins are still alerted immediately, but the escalation state
  written by `seedEscalation` is left as is: the cron ticker (`/api/cron/sos-escalate`, every
  minute, reading the persisted `nextEscalationAt`) keeps widening to `SOS_RADIUS_MAX_KM`.
- Widening stops only when the alert is accepted (`acceptOffer` sets `assignedHelperId`, which
  the escalation claim excludes), resolved, marked false alarm or cancelled — never because
  someone was merely notified.
- A dispatched Service Provider counts as a responder (defers the immediate admin alert) only for
  non-EMERGENCY types. ACCIDENT / MEDICAL / LIFE_THREATENING never count providers, so admins
  are always told at once when no rider/contact is found.
- De-dup: `findNotifiedUserIdsForAlert` is the union of Notification rows and the
  `HELPER_OFFERED` timeline `candidateId`s, which are written for every dispatched candidate on
  every channel.
- If the radius reaches the max with no acceptance, the terminal step alerts admins again (a
  second, "still unanswered" alert — accepted) and stops scheduling.

## ADR-105: iOS push through FCM (same pipeline as Android)

**Status:** Accepted (2026-12-17). Supersedes ADR-035's "iOS out of scope". Verified end to end on a
physical iPhone: token registered (`push_subscription.platform = IOS`) and a test push delivered.

**Decision.** iPhones use the existing FCM pipeline (`firebase-admin` multicast, `push_subscription`,
`PUT /api/notifications/push-token`) — no direct-APNs sender, no second notification system.
- **Firebase:** one APNs Authentication Key (Key ID `398BM6882R`, Team `3CN9327FP4`) uploaded for
  both development and production. The `.p8` lives only in Firebase, never in the repo or `.env`.
- **App:** `Runner.entitlements` (`aps-environment`, rewritten to production on App Store export),
  `remote-notification` background mode, `GoogleService-Info.plist` registered as a Runner resource
  (the file itself stays gitignored — every Mac that builds iOS needs its own copy). The push-token
  request sends `platform: IOS`.
- **AppDelegate:** configures Firebase natively, calls `registerForRemoteNotifications()` itself —
  with the UIScene / implicit-engine template `firebase_messaging` never triggered it, so no APNs
  token ever arrived — and re-sets the APNs token with type `.unknown`, because the plugin derives
  sandbox/production from the build configuration (a release build signed for development got a
  sandbox token labelled production, which APNs drops). `[Push][native]` NSLog lines remain for
  diagnosis (FCM token logged as a 12-char prefix only).
- **Registration:** waits up to ~15 s for the APNs token (was 2.5 s) and logs `[Push]` outcomes
  instead of swallowing them.
- **Server:** an `apns` override per type (`apnsOverridesForType`): `sound: default`, priority 10 for
  SOS/ride/chat, 5 otherwise. `interruption-level: time-sensitive` is not set — needs Apple's Time
  Sensitive entitlement, not requested.

## ADR-106: `/welcome` defaults a fresh install to Sign-up, not Log-in

**Status:** Accepted (2026-12-22). Supersedes ADR-014's `/welcome` → `/login` bullet.

**Decision.** A fresh install's two role cards (`I'm a Rider` / `Service Provider`) on
`apps/mobile/lib/features/onboarding/presentation/welcome_screen.dart` now route to `/signup`
instead of `/login`. Reasoning: the overwhelmingly common first action after installing the app
is creating an account, not signing into an existing one — defaulting to `/login` meant every new
user had to find and tap the "Sign up" link buried inside the login screen before they could even
start onboarding. The third, separate link ("Already have an account? Log in") is unchanged and
still routes to `/login` — a returning user's path is untouched. `selectedRoleProvider` is set
identically before either navigation, so `signup_screen.dart` still preselects the chosen role
exactly as `login_screen.dart` did. No web-side change — `apps/web/app/welcome/page.tsx` is a
visually-mirrored but functionally separate flow, out of scope here; not part of this request.

## ADR-107: Be Findable (Rider location sharing) is no longer gated behind a membership

**Status:** Accepted (2026-12-22). Supersedes ADR-016's "Gated behind `requireMembership()`,
matching the existing SOS 'membership perk' precedent" bullet.

**Decision.** Riders no longer need an active membership to use Be Findable — location sharing
and the "receive SOS alerts" preference are now available to any authenticated Rider. Reporting or
responding to an SOS alert itself (`requireSosAccess()`, `evaluateSosAccess`, `/api/sos/**`) is
unaffected and remains membership-gated — "being findable" and "participating in SOS" are
different asks, and only the former was in scope for this change.
> **Partially superseded by ADR-108** (2026-12-22): this ADR's own fix opened a gap — SOS
> dispatch never filtered Riders by membership either, so once Be Findable itself needed no
> membership, a membership-less Rider could be paged for an alert and then refused when trying to
> respond. ADR-108 resolves it by making *responding* free too; *sending* an alert stays
> membership-only, unchanged.
- **Server:** `requireMembership()` was swapped for a new `requireRiderSession()`
  (`apps/web/lib/require-role.ts`) on all three `/api/rider-location/**` routes (`route.ts` —
  location ping; `consent/route.ts` — the sharing toggle; `sos-opt-out/route.ts` — the separate
  "receive SOS alerts" preference, ADR-045). `requireRiderSession()` keeps the login check
  (`requireSession()`/`evaluateSession()`) but drops the membership read entirely, while still
  rejecting a Service Provider account via `isServiceProviderAccountType()` — removing membership
  without that account-type check would have let a Service Provider account newly populate its own
  `rider_location` row and leak into Rider-to-Rider SOS search, which was never the intent.
- **Mobile:** the locked "🔒 NOT FINDABLE / Activate ₹149/year membership" branch in
  `rider_findability_banner.dart` was deleted outright — the toggle now always renders for a
  signed-in Rider, with no membership read in that widget at all.
- **New one-time prompt:** since the toggle is no longer forced in front of every Rider via the
  membership upsell, a separate one-time explainer (`apps/mobile/lib/core/widgets/be_findable_prompt.dart`,
  `BeFindablePromptGate`, wired into `AppShell` alongside `NotificationPermissionGate`) now offers
  Be Findable once per account, Rider-only, with an explicit "Enable" button — mirrors
  `NotificationPermissionGate`'s shape but is a true one-time flag
  (`AppPreferences.hasShownBeFindablePrompt`), not a re-prompt-interval timestamp, and never fires
  if sharing is already on. It never turns sharing on by itself — only the Rider's own tap does,
  via the same `RiderFindabilityService.enable()` the Home banner's switch already uses.
- **Not changed:** no plan/pricing data, no Razorpay webhook/replay behavior, and — *at the time
  this ADR shipped* — no change to `evaluateSosAccess`/`requireSosAccess()`. **Superseded by
  ADR-108** (2026-12-22): Rider SOS participation (viewing/responding) is no longer
  membership-based either; Service Provider participation is unaffected.

## ADR-108: Riders view/respond to SOS for free — only sending stays membership-gated

**Status:** Accepted (2026-12-22). Partially supersedes ADR-107's "Not changed" bullet and its
decision paragraph above.

**Decision.** ADR-107 removed the membership requirement for Be Findable (location
sharing/dispatch eligibility) but deliberately left SOS *participation* (`evaluateSosAccess()`)
membership-gated for Riders — reasonable at the time, but it created a live contradiction: SOS
dispatch (`findNearbyAroundPoint`) has never filtered Riders by membership, only by
`sharingEnabled`/`receiveSosAlerts`/freshness/radius, so once Be Findable itself needed no
membership, a Rider with no active membership could be selected into the dispatch pool, receive a
push/SMS/WhatsApp/email page for a nearby SOS alert (consuming one of its 10 SMS slots), and then
be refused with `403 MEMBERSHIP_REQUIRED` the moment they tried to actually view or act on it.
Resolved by extending the free-for-Riders principle to cover *responding*, not just *being found*:
- **`evaluateSosAccess()`'s Rider branch no longer checks membership at all**
  (`packages/services/src/modules/identity-access/application/access.application.ts`) — any
  logged-in, non-restricted Rider is `ALLOWED` outright. Session/`ACCOUNT_RESTRICTED` checks are
  unchanged and still run first. The Service Provider branch is completely untouched — still
  requires an approved, non-suspended profile and an active Partner membership, exactly as before.
- **Sending an alert stays membership-only, unchanged** — `POST /api/sos/alerts` calls
  `requireMembership()`/`evaluateMembership()` directly, a separate gate this ADR never touches.
  Every other reporter-side action on an already-sent alert (`cancel`, `resolve`, listing/
  accepting/rejecting offers on *your own* alert, `mine`, the post-completion `rating`, and
  `sos/partners`) also still calls `requireMembership()` directly and is unaffected — consistent,
  since reaching any of those already implies the caller paid to send the alert in the first
  place. <!-- Superseded by ADR-109 (2026-12-22) for `cancel`/`resolve`/offers list/accept/reject
  specifically: those five still read `requireMembership()` as described, but that turned out to
  wrongly deny the alert's own assigned helper (if membership-less) or its sender (if their
  membership lapses after sending, while the SOS is still open) — ADR-109 swaps those five to
  `requireSosAccess()`. `mine`, `rating`, and `sos/partners` are unaffected and still exactly as
  described here. -->

- **`GET /api/sos/alerts`** (the nearby-alerts *browse* list, not just the by-id detail route)
  was swapped from `requireMembership()` to `requireSosAccess()` — browsing to find an alert to
  respond to is part of the same free-for-Riders path as opening one directly; it was the one
  route on this path still missed by ADR-107.
- **Mobile:** removed a now-dead membership-upsell branch in `sos_screen.dart` (the Rider SOS
  tab's error state) that could never fire again.
- **Web:** `apps/web/app/(main)/dashboard/sos/page.tsx` previously blocked its *entire* page —
  the New Alert form, the Active Alerts browse/respond list, and the separate Nearby Help places
  lookup — behind one client-side `isMember` check hitting `/api/membership/active`, duplicating
  (and now contradicting) the server gate. Replaced with: the Active Alerts tab always renders
  (no membership check); the New Alert tab passes a real `PanicGateState` to `PanicAlertCards`
  (mirroring `PanicButtonSection.tsx`'s existing pattern) so it shows its own built-in
  "membership-required" card instead of a full-page block; the Nearby Help tab keeps its own
  membership upsell, unchanged (ADR-016 — a different, still-paid feature, out of scope here).
- **Not changed:** Nearby Help/Places (ADR-016) and `GET /api/riders/nearby` (the social "browse
  nearby riders" screen) both remain membership-gated — this ADR covers SOS participation only.

## ADR-109: Closing ADR-108's two residual gaps — RED alerts reaching Service Providers, and a free helper/lapsed sender unable to close out their own SOS

**Status:** Accepted (2026-12-22). Partially supersedes ADR-108's "Sending an alert stays
membership-only, unchanged" bullet (see the inline note there).

**Context.** ADR-108 made SOS *participation* free for Riders by widening `requireSosAccess()`'s
reach, including swapping `GET /api/sos/alerts` (the browse list) onto it. A follow-up audit asked
two targeted questions about what that widening, plus pre-existing routes already on
`requireSosAccess()`, actually allows:

1. **Can a Service Provider with an active membership list, open-by-ID, or offer help on a RED/
   EMERGENCY alert?** ADR-064 says they never should — RED alerts are excluded from Service
   Provider dispatch (`resolveServiceProviders`) and from their own "Nearby Requests" browse list
   (`listNearbyOpenRequests`) entirely. Confirmed **yes, this was possible** — three ways:
   - `GET /api/sos/alerts` (`requireSosAccess()` since ADR-108) → `SOSService.getActiveAlerts`
     had no severity filter of its own, so a Service Provider's general browse list included RED
     alerts.
   - `GET /api/sos/alerts/[id]` (already on `requireSosAccess()` before ADR-108) →
     `SOSService.getAlertById` had the same gap — a RED alert's ID alone (e.g. a forwarded link)
     was enough to open it.
   - `POST /api/sos/alerts/[id]/offer` (already on `requireSosAccess()` before ADR-108) →
     `SOSSessionService.offerHelp`'s `requireAvailableAndCapacity` branch has no severity check at
     all; its only category check, `partnerMatchesAlertType`
     (`domain/partner-mapping.ts`), has no RED-type entries in `TYPE_BY_ALERT_TYPE`
     (ACCIDENT/MEDICAL/LIFE_THREATENING all fall through to `isGeneralResponder`), so a
     general-responder partner's offer on a RED alert was never blocked anywhere in the write
     path.
2. **Can a free Rider assigned as the SOS helper use every action the app shows them, including
   `resolve`? Can a sender whose membership lapses mid-SOS still view offers, accept/reject help,
   cancel, and resolve it?** Confirmed **no, for both**, but only because of the *route* gate, not
   the service: `resolve`, `cancel`, `offers` (list), `offers/[offerId]/accept`, and
   `offers/[offerId]/reject` were all still on `requireMembership()` (a Rider-membership-only
   read) per ADR-108's own "unaffected" bullet — while `SOSService.resolveAlert`/`cancelAlert` and
   `SOSSessionService.listOffers`/`acceptOffer`/`rejectOffer` already enforce reporter-or-
   assigned-helper-or-admin (resolve) / reporter-or-admin (the other four) ownership internally,
   with no membership read inside any of them. `getSession` (session detail) and
   `updateSessionStatus` (HELPER_ARRIVED/IN_PROGRESS/COMPLETED/CANCELLED) were already correctly
   on `requireSosAccess()` — unaffected either way.

**Decision.**
- **RED-alert exclusion, option (a) from the earlier audit kept: block it on the server, for
  general reads, not just dispatch.** Extended `AlertViewer`
  (`packages/services/src/modules/safety-location/application/sos.application.ts`) with
  `isServiceProvider: boolean`, and added `isRedAlertHiddenFromServiceProvider(alert, viewer)` —
  true when the viewer is a Service Provider, not an admin, not the alert's own reporter, and
  `deriveSeverity(alert.type) === "EMERGENCY"`. `getActiveAlerts` filters it out of the list;
  `getAlertById` returns `null` (surfacing as the route's existing `404 NOT_FOUND`, not a
  distinct error — this avoids confirming a RED alert's existence to an ineligible viewer, the
  same posture `listNearbyOpenRequests` already has by simply never listing it). Both call sites
  (`apps/web/app/api/sos/alerts/route.ts`, `.../[id]/route.ts`) now pass
  `isServiceProvider: isServiceProviderAccountType(session.user)`. `offerHelp`
  (`session.application.ts`) gained a direct `deriveSeverity(alert.type) === "EMERGENCY"` check
  inside its `requireAvailableAndCapacity` branch, returning `FORBIDDEN` — placed after the
  existing `alert.userId === responderId` self-offer check, so a Service Provider's own
  self-reported alert was already unreachable there regardless (you cannot offer help on your own
  alert, Rider or Service Provider). Riders and admins are completely unaffected by all three
  changes. **Deliberately out of scope:** `declineAlert`/`withdrawOffer` have no equivalent
  severity check added — the audit's three explicit questions were list/open-by-ID/offer only; a
  Service Provider cannot reach decline/withdraw through the UI without first opening the alert
  (now blocked), and a direct-by-ID decline call leaks no information back to the caller either
  way. Flagged, not silently fixed, if broader defense-in-depth is wanted later.
- **Closing-action routes swapped from `requireMembership()` to `requireSosAccess()`:**
  `apps/web/app/api/sos/alerts/[id]/resolve/route.ts`, `.../cancel/route.ts`,
  `.../offers/route.ts` (GET), `.../offers/[offerId]/accept/route.ts`, and
  `.../offers/[offerId]/reject/route.ts`. No service-layer logic changed — each of the five
  already enforces the correct ownership boundary internally (confirmed by reading
  `sos.application.ts`/`session.application.ts` directly), so relying on `requireSosAccess()` +
  that existing check is exactly as safe as the identical pattern ADR-108 already established for
  the list/detail/offer/decline/withdraw/session routes. This does **not** grant any role a new
  capability — cancel/offers-list/accept/reject remain reporter-or-admin only (a helper never had
  these, and still doesn't); only `resolve` was ever helper-accessible, and that was already true
  inside `resolveAlert` itself, just unreachable through the route. `rating`, `mine`, and
  `sos/partners` are unaffected and stay on `requireMembership()` (not part of either audited
  question).
- **Mobile:** fixed a pre-existing, unrelated display bug found while re-reading
  `rider_findability_banner.dart` for this work — `needsPermission` (sharing preference persisted
  on, but the OS location permission has since been revoked) rendered the bold label as
  `'FINDABLE'` instead of `'NOT FINDABLE'`, even though the subtitle and color already correctly
  signaled the problem. Ported from a pending, unrelated stash (`stash@{0}` on `master`, "Phase C
  mobile bug fixes") as a single hunk — the stash itself was left intact, not applied/dropped, for
  its other unrelated fixes to be resumed separately later.

**Consequences.** `pnpm -w run test` 758/758 (752 prior + 6 new: one `offerHelp` RED-alert-block
unit test, one `safety-location.e2e.test.ts` list/detail RED-alert-hiding test, and a new
`apps/web/app/api/sos/alerts/[id]/resolve/route.test.ts` with 4 cases — this repo's first
route-handler-level test for an SOS route, added because this specific gap lived entirely at the
route-gate choice, invisible to any service-layer test). `flutter test` 1204/1204 (1203 prior + 1
new, the findability-label regression test). `tsc --noEmit` clean on `apps/web`/
`packages/services`, `next build` succeeds, `flutter analyze` clean on every touched file. Nothing
exercised on a real device or a deployed backend. The `20261214000000_membership_offers`
migration remains unapplied to any shared database, unrelated to this ADR.

## ADR-110: "SOS sent successfully" lied — a fake (0,0) coordinate, a PII leak over SSE, and a Redis call that could silently swallow real dispatch

**Status:** Accepted (2026-12-23).

**Context.** The owner reported that an SOS sent from both a Rider and a Service Provider test
account (each on a free 3-month grant) showed "sent successfully" but no SOS push/notification
ever arrived. Reading `app-release-fixes` directly (not a different, unrelated branch's prior
audit, which was independently re-verified against this branch's actual code rather than trusted
as-is) confirmed three real, independent bugs, all reachable from this exact symptom:

1. **A failed GPS capture could still "succeed" by sending `(0, 0)`.** Web's `PanicAlertCards.tsx`
   and mobile's `send_sos_sheet.dart` both let the user type a city as a *substitute* for a GPS
   fix, then sent `latitude: location?.lat ?? 0, longitude: location?.lng ?? 0` (web) /
   `latitude: _lat ?? 0, longitude: _lng ?? 0` (mobile) when no fix existed. `(0, 0)` ("null
   island") is a real point in the Gulf of Guinea — the nearby-rider/Service-Provider radius
   search then matches nobody real, while the UI still reports success with no indication
   anything is wrong.
2. **The SOS broadcast leaked full PII to every signed-in user, not just admins watching the live
   feed.** `apps/web/app/api/sse/route.ts`'s `GET` only checked for *any* authenticated session —
   not role, not membership, not proximity — before draining the `global` Redis broadcast channel
   verbatim into that connection's stream. `POST /api/sos/alerts` pushes the **raw**, unredacted
   alert (name, phone, email, exact GPS) onto that same channel. The channel isn't admin-only:
   `ChatArea.tsx`'s `useSSE()` hook already opens an `/api/sse` connection for ordinary chat
   notifications, so any Rider or Service Provider with the Chat screen open received every other
   user's raw SOS PII the instant it fired — trivially readable via DevTools or a one-line
   `new EventSource('/api/sse').addEventListener('sos_alert', console.log)`, with no special
   access needed. This breaks ADR-045's redaction rule, which the REST endpoints
   (`getActiveAlerts`/`getAlertById`) already enforce correctly — the realtime path was simply
   never wired into it.
3. **An unguarded Redis call, run before the real dispatch, could silently cancel it.**
   `POST /api/sos/alerts` called `await RealtimeService.publishGlobal("sos_alert", alert)` (no
   `.catch`) **before** `SOSDispatchService.fanOut(alert).catch(...)` — the actual call that pages
   nearby riders/Service Providers/emergency contacts. If the broadcast's underlying
   `redis.rpush`/`ltrim`/`expire` calls threw for any reason (a live but transiently failing or
   misconfigured Upstash instance — the no-op path only triggers when the env vars are entirely
   unset), the whole `POST` handler would throw before `fanOut` ever ran, while the alert row was
   already committed to the database one line earlier. Net effect: the request could still return
   an error to a confused user, or — depending on exactly where the throw landed relative to the
   response — leave an alert that looks sent but reached nobody, with no record of why.

**Decision.**
- **No fabricated coordinate, ever.** Both clients now require a real GPS fix before `Send` is
  enabled at all; the typed city is optional descriptive context only, never a coordinate
  substitute. Web: `PanicAlertCards.tsx`'s `handleSend()` returns an error if `!location`
  ([PanicAlertCards.tsx:319](apps/web/components/shared/PanicAlertCards.tsx#L319)); the render
  section replaced the old "type your city" fallback with a "Retry location" action; the Send
  button is `disabled={sending || !category || !location}`
  ([PanicAlertCards.tsx:544](apps/web/components/shared/PanicAlertCards.tsx#L544)). Mobile:
  `send_sos_sheet.dart`'s `_handleSend()` requires `_lat != null && _lng != null`
  ([send_sos_sheet.dart:170](apps/mobile/lib/features/sos/presentation/send_sos_sheet.dart#L170)),
  reusing the widget's already-existing "Try again"/"Open Settings" retry UI rather than building
  a new one; the Send button adds `|| lat == null` to its disabled condition
  ([send_sos_sheet.dart:454](apps/mobile/lib/features/sos/presentation/send_sos_sheet.dart#L454)).
  Deliberately **no Prisma migration** — `latitude`/`longitude` stay required in
  `sosAlertCreateSchema`; the fix is "never let the client send a fake value," not "make the field
  optional," which would also need a PostGIS-query change and owner-approval-gated schema work for
  no real benefit.
- **Redact at the realtime emit boundary, per connection.** Added
  `SOSService.redactAlertForRealtimeViewer(alert, viewer)`
  ([sos.service.ts](packages/services/src/sos.service.ts)), a thin wrapper around the existing
  `isPrivilegedViewer`/`redactAlertForViewer` (ADR-045) the REST routes already use.
  `apps/web/app/api/sse/route.ts`'s drain loop now calls it for every `sos_alert` event before
  emitting ([route.ts:50-51](apps/web/app/api/sse/route.ts#L50-L51)), using that connection's own
  `userId`/`isAdmin` — full detail for the reporter, the assigned helper, or an admin; everyone
  else gets phone/email/exact-location/address nulled, same as the REST endpoints. The broadcast
  itself still carries the raw alert (unchanged) — redaction happens once, per viewer, right
  before the bytes leave the server, not by trying to maintain multiple pre-redacted copies of one
  shared Redis list.
- **Real dispatch can never be pre-empted by the broadcast.** Reordered
  `apps/web/app/api/sos/alerts/route.ts`'s `POST` handler so `SOSDispatchService.fanOut(alert)`
  (already wrapped in `.catch`) runs **before**
  [RealtimeService.publishGlobal(...)](apps/web/app/api/sos/alerts/route.ts#L86), and wrapped the
  broadcast in its own `.catch` that only logs. A Redis failure on the broadcast now degrades the
  admin live feed/SSE convenience silently; it can no longer affect, delay, or abort the actual
  notification path or the HTTP response.

**Consequences.** `pnpm -w run test` 767/767 (758 prior + 9 new: 2 mobile-equivalent-logic web
tests are covered by the disabled-button/no-fallback code path itself, no web component test
harness exists in this repo to add one to — see below; 2 new `apps/web/app/api/sos/alerts/
route.test.ts` cases for dispatch-before-broadcast and dispatch-survives-broadcast-failure; 3 new
`apps/web/app/api/sse/route.test.ts` cases for redacted/reporter/admin SSE viewers; 4 new
`packages/services/src/sos.service.test.ts` cases for the new facade method). Mobile: `flutter
analyze` clean, `flutter test` 1206/1206 (1204 prior + 2 new, `send_sos_sheet_test.dart`'s
disabled-until-GPS and sends-real-coordinates cases). `tsc --noEmit` clean on `apps/web`/
`packages/services`, `next build` succeeds. **Deliberately not added:** a React Testing
Library-style test for `PanicAlertCards.tsx` itself — no component-level test exists anywhere in
`apps/web/components` today, and introducing that harness (jsdom, `navigator.geolocation`
mocking) for one component would be a new, unestablished test-layer convention, out of proportion
for this fix; the equivalent logic is covered on mobile instead, where that convention (fake
`GeolocatorPlatform`) already exists (`location_fix_test.dart`). Nothing in this ADR was exercised
on a real device, a deployed backend, or against a live Redis instance — only unit/widget-level
mocks. The reported "no SOS notification arrived" symptom most directly implicates bug 1 (the
"sent successfully" UI was confirmed shown); bugs 2 and 3 are real, independently-confirmed
issues on the same code path, fixed together per explicit instruction, not newly discovered from
the owner's own test run.

## ADR-111: Five more confirmed-but-unfixed gaps — stale cached bans, a receipt-numbering
collision, an open redirect, broken "My Rides" tabs, and public pages blocked from logged-out
visitors/crawlers

**Status:** Accepted (2026-12-23).

**Context.** While pushing ADR-110's SOS fixes, five additional, independent issues raised
earlier in the same review pass (flagged but deliberately left unfixed pending owner direction)
were approved for fixing, starting with the session-cache one:

1. **Ban/mute/suspend/restore never refreshed cached sessions.**
   `packages/services/src/modules/trust-safety/application/moderation.application.ts`'s four
   mutators each call `ports.moderation.setAccountStatus(...)` — a raw Prisma write, not Better
   Auth's `updateUser` — but none called `refreshCachedUserSessions` afterward. Per the rule this
   repo already documents for exactly this class of bug (ADR-055/078/082,
   `.docs/ARCHITECTURE.md`'s "Session values are a cached snapshot" note), a moderated user's
   already-cached session kept its stale `accountStatus: ACTIVE` snapshot — and `evaluateSession`'s
   moderation fast-path reads that cached value — until the cache entry's own TTL expired on its
   own (sessions last 365 days). A banned user could keep using the app indefinitely if their
   session happened to already be cached.
2. **A deleted user's cascade-deleted invoice could permanently break receipt numbering for
   everyone.** `packages/database/src/repositories/billing.repository.ts`'s `nextReceiptNo()`
   computed `BIKIE-<year>-<count + 1>`. `MembershipInvoice.userId` cascade-deletes on user
   deletion (`schema.prisma`); deleting any user whose invoice wasn't the most recent of the year
   left a numbering gap, so the next `count + 1` landed on a number that already belonged to a
   later, still-existing invoice. Since `createInvoice`'s 6-attempt retry loop recomputes the
   identical input every time (the failed `create` never changes `count`), every attempt collided
   identically and the whole purchase flow threw `"could not allocate a unique receipt number
   after 6 attempts"` — for any user's next purchase, not just the deleted one's.
3. **Login's `?next=` redirect was a confirmed open redirect.**
   `apps/web/app/(auth)/login/page.tsx` read `next` from the URL with no validation at all and
   assigned it straight to `window.location.href` in five places (OTP-verify ADMIN/non-ADMIN
   branches, email-sign-in ADMIN/non-ADMIN branches, and the post-mismatch "Continue as X"
   handler). A crafted login link (`/login?next=https://evil.example/phish`) could silently
   redirect a user to an attacker's site immediately after a real, successful login.
4. **`/dashboard/trips` ("My Rides") tabs never switched.**
   `apps/web/app/(main)/dashboard/trips/page.tsx` still destructured `searchParams` the
   pre-Next-16 synchronous way (`{ searchParams }: { searchParams: { tab?: string } }`) instead of
   the `Promise<...>` + `await searchParams` form every sibling dashboard page
   (`dashboard/bookings/page.tsx`, `explore-bikes/page.tsx`) already uses correctly on this
   codebase's Next 16.2.10. `searchParams.tab` was always `undefined`, so `activeTab` always fell
   back to `"UPCOMING"` no matter which tab link was clicked.
5. **Logged-out visitors and crawlers couldn't reach `/`, `/robots.txt`, `/sitemap.xml`, or
   `/faq`.** `apps/web/proxy.ts`'s matcher's negative-lookahead exclusion list named `welcome`,
   `login`, `signup`, the legal pages, and `c/`, but not the home page (root `/`), `robots.txt`,
   `sitemap.xml`, or `faq` — and `proxy()` itself unconditionally redirects any session-less,
   cookie-less request to `/welcome`. Neither Googlebot nor a first-time visitor carries the
   `SELECTED_ROLE_COOKIE`, so every one of those genuinely public routes was redirected away
   instead of served, breaking SEO crawlability and first-visit access to the marketing site.

**Decision.**
- **Refresh the cache at the route layer, matching the existing pattern exactly.** Added
  `refreshCachedUserSessions(id)` (from `@bikie/auth`) to all four moderation route handlers —
  [ban/route.ts:22](apps/web/app/api/admin/moderation/users/%5Bid%5D/ban/route.ts#L22),
  [mute/route.ts:20](apps/web/app/api/admin/moderation/users/%5Bid%5D/mute/route.ts#L20),
  [suspend/route.ts:20](apps/web/app/api/admin/moderation/users/%5Bid%5D/suspend/route.ts#L20),
  [restore/route.ts:19](apps/web/app/api/admin/moderation/users/%5Bid%5D/restore/route.ts#L19) —
  immediately after each `ModerationService` call, the same shape already used by
  `admin/partners/[id]/route.ts` and `admin/account-type-requests/[id]/route.ts`. Not placed in
  `packages/services` itself: `@bikie/auth` already depends on `@bikie/services` (confirmed via
  both packages' `package.json`), so the reverse import would be a dependency cycle — this has to
  live at the route/transport layer, same as every other caller of this function in the codebase.
- **Mint the next receipt number from the highest surviving suffix, not a row count.**
  [`nextReceiptNo()`](packages/database/src/repositories/billing.repository.ts#L209) now reads
  `findFirst({ orderBy: { receiptNo: "desc" } })` and parses that row's numeric suffix instead of
  `count()`. A gap left anywhere but the very end of the year's sequence no longer collides; a
  genuine concurrent-write race still retries correctly, since each of `createInvoice`'s 6 attempts
  re-reads the (by then updated) max. The existing 6-digit zero-padding keeps lexicographic
  `receiptNo` ordering equal to numeric ordering, so `ORDER BY receiptNo DESC` reliably finds the
  true max.
- **Validate `next` against a same-origin, path-only allowlist.** New
  [`safeNextPath()`](apps/web/lib/safe-next-path.ts) rejects anything that doesn't start with a
  single `/` — specifically also rejecting `//host` and `/\host`, both of which browsers still
  resolve as protocol-relative, off-origin navigation despite starting with what looks like a safe
  character. All five `window.location.href = nextUrl || ...` sites in
  `apps/web/app/(auth)/login/page.tsx` now route through it; an unsafe or absent `next` falls back
  to the pre-existing default (`/admin`, `/dashboard`, or `/partner`), never to the raw unsafe
  value.
- **Await `searchParams` like every sibling page already does.**
  [`dashboard/trips/page.tsx`](apps/web/app/(main)/dashboard/trips/page.tsx#L13) now declares
  `searchParams: Promise<{ tab?: string }>` and does `const { tab } = await searchParams;` before
  reading `tab`, matching `dashboard/bookings/page.tsx`'s existing correct pattern exactly.
- **Add the four missing public routes to the proxy matcher's exclusion list.**
  [`proxy.ts`'s `matcher`](apps/web/proxy.ts#L106) gained `$` (root/home, matched only when nothing
  follows the leading `/`), `robots.txt`, `sitemap.xml`, and `faq`, alongside the existing
  `welcome|login|signup|...` list. Verified by compiling the exact matcher string into a `RegExp`
  and checking it against representative paths: `/`, `/robots.txt`, `/sitemap.xml`, `/faq`,
  `/welcome`, `/login`, and `/c/<code>` are now excluded (public, no redirect), while
  `/dashboard`, `/dashboard/trips`, `/partner`, and `/admin` are unaffected and remain gated.

**Consequences.** `pnpm -w run test` 784/784 (all prior + 17 new: 8 across the four new
moderation-route test files for the session-refresh behavior and its negative cases, 1 new
billing-repository case proving a receipt gap from a deleted user's invoice no longer collides, 8
in the new `apps/web/lib/safe-next-path.test.ts`). `tsc --noEmit` clean on `apps/web` and
`packages/database`. No dedicated test was added for `dashboard/trips/page.tsx` or `proxy.ts`
itself — neither is importable under this repo's `vitest.config.ts` include globs
(`packages/**/src/**`, `apps/web/app/api/**`, `apps/web/lib/**` only; no page-component or
middleware test convention exists anywhere in this codebase to extend), so both were verified by
direct inspection plus, for `proxy.ts`, compiling its exact matcher string into a `RegExp` and
checking representative paths as described above — not unit-tested in the ordinary sense. Nothing
in this ADR was exercised against a live/deployed environment; `next build` was re-run after
these five changes and succeeded (an earlier draft of this entry said it had not been re-run yet;
corrected 2026-12-23). No Prisma migration — the receipt-numbering fix is query logic only, no
schema change.

## ADR-112: Ask for the location permission at least once after install/login — Riders and Service Providers

**Status:** Accepted (2026-12-23). Changes how ADR-107's Rider prompt ends; ADR-107's rule that
Be Findable is never turned on without a tap still holds.

**Context.** The owner asked that a new install or a fresh login asks for the location permission
at least once, for both roles. Checking the code showed three ways the system dialog was never
shown:

1. **Rider who tapped "Not now"** on the one-time Be Findable sheet (ADR-107). The sheet was the
   only place a Rider could reach the dialog without opening SOS, Nearby Riders or Partners.
2. **Rider whose account already had Be Findable on** — a reinstall, or a new phone.
   `BeFindablePromptGate` skipped the sheet because sharing was on, and
   `RiderFindabilityService.restore()` deliberately never requests. The Home banner then showed
   "NOT FINDABLE — Location permission is off" until the Rider happened to tap Fix. This is the
   most likely case for anyone testing with an existing account.
3. **Service Provider with GPS off on first launch.** `partnerLocationBootstrapProvider` already
   asks on Home, but `getLocationFix()` returned `servicesOff` before reaching the permission
   step, so the dialog never appeared.

The ask matters for more than Be Findable: since ADR-110 the SOS Send button stays disabled until
a GPS fix exists, so a permission still undecided at the moment of an emergency costs time.

**Decision.**
- **Riders:** after the Be Findable sheet logic, `BeFindablePromptGate` asks for the location
  permission once per app launch when the OS still allows the dialog (`canRequest`). Skipped when
  the Rider tapped Enable (that path already showed the dialog; `showBeFindablePrompt` now returns
  `true` for it), when the permission is granted or blocked, and for Service Providers. If granted,
  it calls `restore()`, so an account with Be Findable already on resumes sharing immediately.
  It never turns sharing on.
- **Service Providers:** unchanged trigger (Home's own bootstrap — a second request from the gate
  would race it), but `getLocationFix()` now asks for the permission on Android even while
  Location Services are off, and still reports `servicesOff` afterwards. iOS keeps the old order,
  since iOS shows no app prompt while Location Services are off.
- **Once per launch, not a persisted once-per-install flag.** Android Auto Backup can restore
  SharedPreferences on reinstall (`android:allowBackup` is not set, so it defaults to on), which
  would silently skip a persisted "already asked" flag on exactly the reinstall case this fixes.
  The OS itself bounds repeats: Android stops showing the dialog after a second denial, and iOS
  after the first.

**Consequences.** A Rider who taps "Not now" on the Be Findable sheet now sees the system location
dialog right after it. A Rider who denies may see it once more on the next launch before Android
stops showing it. The `getLocationFix()` order change affects every caller on Android (SOS send,
SOS screen and detail, Nearby Riders, Partners, Service Provider onboarding and requests): with
GPS off and the permission undecided, the dialog now appears before the "Location Services are
off" message. 7 new widget tests in `be_findable_prompt_test.dart`. Not verified on a real device.

## ADR-113: Notification permission is offered every launch until decided, and first-launch prompts take turns

**Status:** Accepted (2026-12-23). Supersedes ADR-093's 3-day "Not now" wait; ADR-093's 7-day
wait once the permission is blocked still holds.

**Context.** On the `12.0.6+18` test build the owner saw the location dialog (ADR-112) but no
notification prompt. `NotificationPermissionGate` kept a persisted "last shown" date and skipped
the sheet for 3 days after showing it once. That date lives in SharedPreferences, which survives
an install over an earlier build, and Android Auto Backup can restore it after a reinstall
(`android:allowBackup` is not set, so it defaults to on). The location ask is per launch and has no
such date, which is why one appeared and the other did not. Not confirmed on the device itself
(no phone was connected over adb); this is the most likely cause from the code. Separately, on a
Rider's first launch the notification sheet, the Be Findable sheet and (since ADR-112) the
location dialog all fired in the same frame and stacked on top of each other, which made it easy
to dismiss the notification sheet without reading it.

**Decision.**
- While Android can still show the dialog (`canRequest`), the explanation sheet is offered once
  every launch, with no persisted wait. Android bounds the repeats: after two recorded denials the
  state becomes `blocked`, and the "open Settings" sheet then waits 7 days between offers, as
  before.
- `BeFindablePromptGate` waits for the notification prompt to finish (`waitForNotificationPrompt`)
  before showing the Be Findable sheet or the location dialog. Order on a Rider's first launch:
  notifications, then Be Findable, then location. The notification gate marks itself busy before
  its first `await`, so the wait is reliable even though both gates start in the same frame.
  Service Providers are not affected: their location ask stays on the Home screen.

**Consequences.** A Rider or Service Provider who taps "Not now" on the notification sheet sees it
again on the next launch until they answer the system dialog. The Be Findable sheet still uses a
persisted once-per-install flag (unchanged), so it can also be skipped after an update or a
backup restore; the location ask after it is per launch and is not. Tests: the two 3-day tests in
`notification_permission_test.dart` were replaced by three that match the new rule, plus one
ordering test in `be_findable_prompt_test.dart`. Not verified on a real device.

## ADR-114: Four SOS fixes — resolve closes the session, escalation messages carry the reporter, finished sessions are final, cold-start push taps aren't lost

**Status:** Accepted (2026-12-23).

**Context.** Four issues from the same review that produced ADR-110/111, each confirmed by reading
the code (not reproduced on a device or in production):

1. **Resolving an alert left the helper "busy" for good.** `SOSService.resolveAlert` resolved the
   alert but never closed the helper's session. `findActiveHelperUserIds` counts any open session
   toward a helper's capacity, so that helper was skipped by every later dispatch
   (`escalation.application.ts`) and refused when offering help (`session.application.ts`).
   `cancelAlert` and the auto-resolve cron already closed sessions; this path didn't.
2. **Escalation messages after the first round said "undefined needs help".**
   `findAlertsDueForEscalation` returned bare `SOSAlert` rows with no `user`, while
   `tickEscalation`/`fan-out` read `userName`/`userEmail` from the DTO. An `as any` in
   `repositories.adapter.ts` hid the mismatch from `tsc`. The radius-widening ticks — the case
   where nobody responded quickly — sent SMS/push/email without the reporter's name or contact.
3. **A finished session could be changed again.** `updateSessionStatus` didn't check the
   session's current status. Cancelling an old session (a stale screen, a late tap) ran the
   CANCELLED side effect that clears the alert's `assignedHelperId` — which by then could belong
   to a newer helper on their way.
4. **A push tap that launched a closed app was lost.** `bootstrapPushNotifications` runs before
   `runApp()` and added the `getInitialMessage()` tap to a broadcast stream nobody was listening
   to yet; broadcast streams drop such events. The app opened on Home instead of the SOS alert.
   Local notifications drawn while the app was open and tapped after it closed were never read
   at all (`getNotificationAppLaunchDetails`).

**Decision.**
1. `resolveAlert` now completes the alert's open session (`COMPLETED`, not `CANCELLED`: the rider
   can still rate the helper, and CANCELLED would clear `assignedHelperId`, the record of who
   helped). It does not record a reputation assist; that stays on the rider's own "Completed"
   action. Separately, every open-session query (`findActiveHelperUserIds`,
   `countActiveSessionsForHelper`, `listActiveSessionsForHelper`) now also requires the session's
   alert to be `ACTIVE`. This frees helpers already stuck by past resolves without a data
   migration; their old sessions stay in the table with their old status.
2. `findAlertsDueForEscalation` includes the reporter (`ALERT_USER_INCLUDE`) and maps through the
   same `toDTO` as `getAlertById`; the `as any` is removed so `tsc` checks the port type again.
3. `updateSessionStatus` returns `SESSION_CLOSED` (HTTP 409) for a COMPLETED or CANCELLED session,
   admins included. The repository's CANCELLED side effect now uses
   `updateMany({ where: { id, assignedHelperId: session.helperId } })`, so an older session can
   never unassign a different helper (the "claim before you act" pattern, ADR-052). Web and mobile
   error maps show "This assistance session has already ended."
4. The launch tap is kept in `push_bootstrap.dart` (`takeLaunchNotificationTap`) and handled once
   by `pushTapListenerProvider` right after it subscribes. Both sources are read: FCM's
   `getInitialMessage()` and `getNotificationAppLaunchDetails()` for local notifications.

**Consequences.** Fixes 1–3 are server-side and need a production deploy (merge to `master`); fix
4 needs a new APK. Sessions already left open by past resolves are not rewritten; they just stop
counting as busy and drop off the helper's Active list. Tests: 7 new in `safety-location.test.ts`,
4 new in `sos-session.repository.test.ts`, 1 new `sos.repository.test.ts`, 1 new
`sos/sessions/[id]/status/route.test.ts`, 2 new in `notification_deep_link_test.dart`. Not
verified on a device or against a live database.

## ADR-115: A failed Razorpay webhook is retried instead of lost; a lapsed, previously-paid Service Provider can subscribe again

**Status.** Accepted, 2026-12-25. Supersedes ADR-094's "always 200s once understood" for the
processing-failure case only.

**Context.** Two confirmed payment gaps from the audit:
1. `POST /api/webhooks/razorpay` claims the event id (`RazorpayWebhookEvent` row) before
   processing it, then answered 200 even when processing threw. Razorpay's retry of that event
   hit the dedup gate and did nothing, so a paid renewal that failed once (database blip, deploy
   restart) never extended the membership. Service Providers had a manual admin "reconcile"
   recovery; Riders had none.
2. `PartnerMembershipService.startSubscription` refused any open subscription whose live Razorpay
   `paid_count` was above 0 with `SUBSCRIPTION_ALREADY_EXISTS`. A Service Provider who had paid
   before, whose AutoPay then failed every renewal retry (`halted`), and whose membership had
   lapsed, could not start a new subscription. The same refusal hit a subscription Razorpay had
   already ended (`cancelled`/`completed`/`expired`) when the webhook that said so never arrived:
   the local row still looked open, and cancelling it again failed, so the user was stuck.

**Decision.**
1. On a processing failure the route now calls `PartnerMembershipService.releaseWebhookEvent`
   (new `razorpayWebhookRepository.releaseEvent`, a `deleteMany` on the event id) and answers
   **500**, so Razorpay delivers the event again and it is processed from scratch. Re-running is
   safe: `recordSubscriptionCharge` sets `endDate` to Razorpay's `current_end` (absolute, not
   additive) and `createRecurringInvoice` is idempotent on `razorpayPaymentId`. If releasing also
   fails, the route still answers 500 and logs `SUBSCRIPTION_WEBHOOK_RELEASE_FAILED` with the
   subscription id, so an operator can recover it with the admin reconcile action. A bad
   signature or body still gets 400; an understood event that needs no work still gets 200.
2. `startSubscription` (Service Provider only), after `getActiveMembership` has already confirmed
   there is no active membership, now treats a previously-paid open subscription by its live
   Razorpay status:
   - `cancelled`/`completed`/`expired`: it can never charge again. Our row's
     `subscriptionStatus` is synced to the live status and a fresh subscription starts. No cancel
     call is made.
   - `halted`: it is cancelled immediately (`cancelAtCycleEnd: false`) and our row marked
     cancelled before a fresh subscription starts, because a halted subscription can resume at
     its next cycle and charge twice. If the cancel call fails, it stops with
     `SUBSCRIPTION_CREATE_FAILED` and creates nothing.
   - `active`/`pending`/`authenticated`: still `SUBSCRIPTION_ALREADY_EXISTS`. Razorpay may still
     be charging it (a `pending` retry can succeed at any moment), or has charged and our row
     hasn't caught up; replacing it could double-charge.
3. The Rider `MembershipService.startSubscription` is **not** changed: the Rider AutoPay
   subscription path is frozen until Razorpay Support explains `auth_attempts: 0`. No Rider
   subscription has ever completed a charge, so no Rider can currently reach the paid-and-halted
   state this fixes.

**Consequences.**
- A webhook whose processing fails for a lasting reason (a code bug) is now retried by Razorpay
  for its retry window instead of being dropped silently. Watch the logs for repeated
  `SUBSCRIPTION_WEBHOOK_FAILED` lines for the same event id.
- A retried status-only event can arrive after a newer event and overwrite `subscriptionStatus`
  with an older value. It never touches `status`/`endDate`, so access is unaffected.
- A Service Provider whose renewal is `pending` (Razorpay still retrying the charge) still sees
  "cancel it first". That case is unchanged.
- No grace period was added at renewal: access still ends exactly at `endDate`, even if the
  renewal charge lands a little later. That is a separate product decision, still open.
- No schema change or migration. Tests: 4 new/changed in `webhooks/razorpay/route.test.ts`, 10
  new in `partner-membership.service.test.ts`. Not verified against Razorpay or a live database;
  no real payment or webhook replay was made.

## ADR-116: Rental Phase 1 — listing status, publish rule, owner-blocked dates, private bike papers, admin hide

**Status.** Accepted, 2026-12-28 (owner approved Phase 1 and its four defaults). Code on branch
`rental-phase-1`. The migration `20261228000000_rental_listing_phase1` is **not applied to any
shared database**; it was applied and checked only on a throwaway local Docker PostGIS database.

**Context.** The rental marketplace (FEATURES §2) let a Service Provider list a bike in one form
and it went straight to riders. There was no way to save an unfinished listing, pause a bike,
block days for servicing, keep the bike's papers, or for BIKIE to take a bad listing down short of
deleting it. Bike detail showed no rental rules (deposit aside). Riders could book any number of
days. The owner's "BIKIE Rental: end-to-end plan" asked for these as Phase 1, with an explicit
rule that BIKIE does **not** approve listings: owners publish, admins can only hide.

**Decision.**
1. **Listing status** — new enum `BikeListingStatus` (`DRAFT`, `LIVE`, `PAUSED`, `HIDDEN`) on
   `Bike.listingStatus`, default `LIVE`, so every existing bike stays exactly as it was.
   `publicBikeWhere` (search, featured, cities, destinations, detail, booking) now also requires
   `LIVE` and no expired insurance/PUC/permit; the owner's own list and the admin list are not
   filtered.
   - Owner moves (`PATCH /api/partner/bikes/:id` with `listingStatus`): DRAFT→LIVE (publish),
     LIVE↔PAUSED, LIVE/PAUSED→DRAFT. DRAFT→PAUSED is refused (409 `INVALID_STATUS_CHANGE`),
     because DRAFT→PAUSED→LIVE would otherwise skip the publish check. Each move is a conditional
     `updateMany` from the status just read ("claim before you act", ADR-052); a lost race
     answers 409 `STALE`.
   - `HIDDEN` is admin-only: the owner can't set it, and can't move a hidden bike (409
     `HIDDEN_BY_ADMIN`); they still see BIKIE's reason (`hiddenReason`) and can edit it.
   - A client that sends no `listingStatus` (older apps, the web Fleet page) creates `LIVE` bikes
     with no publish check, exactly as before.
2. **Publish rule** (`missingForPublish`, `listing-rules.ts`): name, brand, category, city,
   price per day, **at least 4 distinct photos** (main + gallery) and a **registration number**.
   It runs when creating with `LIVE` and when moving DRAFT→LIVE (422 `LISTING_INCOMPLETE` with the
   `missing` fields). It does not run when resuming a paused bike or when editing a live bike's
   fields, so the existing one-photo bikes keep working (owner default 2). A draft still needs the
   NOT NULL basics (name, brand, category, city, price, main photo) because those columns are
   required; drafts are "saved but not public", not empty shells.
   <!-- Superseded in part by ADR-120 (2026-12-29): photos are no longer part of the publish rule
   or of the NOT NULL basics (a new listing's imageUrl is ""), and make/model/category can come
   from the shared bike model list. -->
3. **Rental rules on the bike** — new nullable columns `registrationNumber`, `modelYear`,
   `fuelType`, `transmission`, `color`, `kmLimitPerDay`, `extraKmRate`, `lateChargePerHour`,
   `maxRentalDays`, `helmetCount`, `deliveryCharge`, `pricePerWeek`, `pricePerMonth`, and
   `minRentalDays` (NOT NULL, default 1). `POST /api/bookings` refuses a length outside
   `[minRentalDays, maxRentalDays]` with 400 `RENTAL_DAYS_OUT_OF_RANGE`. The rider bike page
   shows deposit, rental length, km limit and extra-km rate, late charge and delivery charge.
   `registrationNumber` is never sent to riders. `pricePerWeek`/`pricePerMonth` are stored and
   accepted by the API but **not used for pricing and not shown** anywhere yet; pricing stays
   `pricePerDay × days` until a later phase decides how longer rentals are charged.
4. **Owner-blocked dates** — new table `BikeBlock` (`startDate`, `endDate`, `reason`). The client
   sends whole calendar days (`YYYY-MM-DD`, both inclusive); they are stored as `[midnight IST,
   midnight IST after the last day)`, the same half-open shape bookings use, so one overlap rule
   (`start < otherEnd && end > otherStart`) covers both. Days in the past and ranges over 365
   days are refused. Adding a block locks the `Bike` row (`SELECT … FOR UPDATE`, same lock as
   `createBookingIfAvailable`) and refuses a range overlapping any non-cancelled booking (409
   `OVERLAPS_BOOKING`); `createBookingIfAvailable` checks blocks inside the same lock, so a block
   and a booking can't both win the same days.
5. **Private bike papers** — new enum `BikeDocumentType` (`RC`, `INSURANCE`, `PUC`, `PERMIT`) and
   table `BikeDocument` (one per type per bike, `@@unique([bikeId, type])`). Files go to
   Cloudinary as `type: "authenticated"` (not publicly reachable) under
   `bikie/private/bike-documents`; APIs return only a 5-minute signed link (`viewUrl`), never the
   stored id or a permanent URL. Insurance, PUC and permit need an expiry day; it is stored as the
   next India midnight. Papers are **not** needed to publish (owner default 3), but once an
   uploaded insurance/PUC/permit expires, the bike drops out of `publicBikeWhere` until it is
   replaced. Uploads accept JPEG, PNG, WebP or PDF up to 10 MB, checked by content, not the
   client's label (the mobile app uploads photos only; it has no file-picker dependency for PDFs).
   The 15-day expiry reminder is deferred to Phase 2 with booking notifications (owner default 3).
6. **Admin hide, no approval step** — `PATCH /api/admin/bikes/:id/visibility` `{hidden: true,
   reason}` sets `HIDDEN` with `hiddenAt`/`hiddenReason`/`hiddenByUserId`; `{hidden: false}` puts
   a hidden bike back to `LIVE` (409 `NOT_HIDDEN` otherwise). Both are audit-logged
   (`HIDE_BIKE`/`UNHIDE_BIKE`), as is every admin read of a bike's papers
   (`GET /api/admin/bikes/:id/documents`, `VIEW_BIKE_DOCUMENTS`). The admin bikes page shows the
   new reasons a bike is off the app (Draft, Paused, Hidden by BIKIE, Paper expired).
7. **Delete vs pause** — a bike with bookings still can't be deleted (409 `HAS_BOOKINGS`); the
   message and the mobile app now offer Pause instead.

**Consequences.**
- One additive, hand-written migration: 2 enums, 18 `Bike` columns, 2 tables, 3 indexes, 2
  foreign keys with `ON DELETE CASCADE`. Existing rows get `LIVE` and `minRentalDays = 1`; nothing
  is dropped or rewritten. Verified from an empty database on local Docker PostGIS, including the
  still-unapplied `20261214000000_membership_offers`; `prisma migrate diff` afterwards showed no
  drift other than the known `rider_location` indexes (ADR-016).
- Riders on an older app build see no difference except that paused, draft, hidden and
  expired-paper bikes disappear and blocked days can't be booked. Owners on an older app can
  still add and edit bikes (always LIVE) but can't see or change the new status.
- `vitest.config.ts` gained the web app's `@/` path alias, so route tests can import real
  `apps/web/lib` helpers instead of mocking every one.
- Not verified on a shared database, a real phone, or Cloudinary's authenticated delivery; the
  signed-link behaviour is from Cloudinary's documented `private_download_url`, untested here.
- Known, unchanged in Phase 1 (from the Phase 0 report): no booking notifications at all; a
  `PENDING` booking blocks its dates until someone acts on it; no past-date or own-bike guard on
  `POST /api/bookings`; wishlist doesn't use `publicBikeWhere`; partner ID documents uploaded at
  onboarding are still public Cloudinary URLs; the web `BookingCard` is a "coming soon" stub that
  adds a 5% tax line the server never charges.

## ADR-117: Rental Phase 2 — real pickup/return times, server price quote, busy calendar, 2-hour accept window, booking notifications, scheduled rental job

**Status.** Accepted, 2026-12-29 (owner approved Phase 2 and its five defaults). Code on branch
`rental-phase-1`, on top of ADR-116. The migration `20261229000000_rental_booking_phase2` is **not
applied to any shared database**; it was applied and checked only on the throwaway local Docker
PostGIS database used for ADR-116.

**Context.** After ADR-116 a rider still booked whole days with no time, saw no calendar (the
server refused an overlap only after "Confirm"), and got a price the app computed itself; the web
`BookingCard` was a stub with a 5% tax the server never charged. Nobody was notified about any
booking. A `PENDING` request held its dates until the owner acted, so an owner who never opened the
app blocked the bike forever. `POST /api/bookings` accepted past dates and an owner's own bike.

**Decision.**
1. **Pickup and return are real instants.** Bookings stay half-open `[start, end)`. New clients
   send date-times; older app builds keep sending whole days (midnight to midnight, India time),
   which still work (owner default 4). Each started 24 hours is one rental day: 25 hours is 2 days
   (owner default 1; `rentalDaysBetween`, unchanged).
2. **One evaluator for quote and booking** (`evaluate` in `booking.application.ts`): window sanity
   (`checkBookingWindow`: end after start; pickup not before today, India time, so an older app's
   "today at midnight" still works; at most 365 days ahead), own bike, and the ADR-116 min/max
   rental days. `POST /api/bookings/quote` (public; with a session it also flags the caller's own
   bike) returns days, daily rate, rental total, deposit, delivery charge (shown only, owner
   default 3), "pay at pickup" total, the rules and the cancellation text, plus `available` and
   `unavailableReason`. `POST /api/bookings` runs the same checks before the locked insert. New
   refusals: 400 `IN_THE_PAST`, 400 `TOO_FAR_AHEAD`, 409 `OWN_BIKE`, 400 `LICENCE_NOT_CONFIRMED`
   (only when `licenceConfirmed: false` is sent; older apps send nothing and are not refused).
3. **Price snapshot.** A booking stores `dailyRate`, `rentalDays`, `securityDeposit`,
   `rulesSnapshot` and `licenceConfirmedAt` at creation, so a later price or rule change by the
   owner doesn't touch existing bookings. `totalPrice` stays the rent only (deposit separate).
4. **Busy calendar.** `GET /api/bikes/:slug/availability` returns merged busy spans (non-cancelled
   bookings and owner blocks) from today for 396 days — times only, never who booked. The mobile
   date picker greys out fully busy days and the sheet names a partial clash before the rider taps
   Confirm; the web card does the same. Search takes optional `pickupAt`/`returnAt` (both or
   neither) and then returns only bikes free for that whole window and whose min/max rental days
   fit it.
5. **Accept window.** A `PENDING` request gets `acceptBy` = 2 hours from creation, or the pickup
   time if that is sooner; a pickup already passed (older app, "today") gets the full 2 hours
   (owner default 2). Accepting after `acceptBy` is refused (409, conditional update with
   `acceptBy IS NULL OR acceptBy > now`). The scheduled job cancels expired requests with
   `cancelReason = TIMEOUT`, which frees the dates.
6. **Cancel reasons, no new statuses.** The five booking statuses are unchanged (older apps keep
   working). A cancelled booking now carries `cancelReason` (`RIDER_CANCELLED`, `OWNER_DECLINED`,
   `OWNER_CANCELLED`, `NO_SHOW`, `TIMEOUT`), an optional owner note (200 chars), and
   `cancelledAt`. Owner "cancel" on a `PENDING` booking is recorded as declined, on a `CONFIRMED`
   one as cancelled. `NO_SHOW` is owner-only, only from `CONFIRMED`, and only after the pickup
   time (conditional `startDate <= now`).
7. **Pay at the shop.** `paymentMethod` defaults to `PAY_AT_SHOP` and `paymentStatus` to `UNPAID`;
   `POST /api/partner/bookings/:id/paid` lets the owner record payment for a
   confirmed/active/completed booking (conditional, 409 otherwise). No money moves in the app.
8. **Shop details only after confirmation.** The rider's booking DTO includes the shop (name,
   address, city, phone, coordinates) only for `CONFIRMED`/`ACTIVE` bookings; the app shows Call
   and Directions.
9. **Notifications** (in-app + push through the existing `NotificationService`, nine new
   `NotificationType` values): new request or instant booking (owner), accepted, declined,
   cancelled by either side, request expired (both), pickup reminder 24 hours before (both;
   skipped when the booking was made less than a day before pickup), return reminder 2 hours
   before (rider), late return 30 minutes after the return time (both), admin hid a bike (owner,
   with the reason), and a bike paper expiring within 15 days (owner; ADR-116's deferred
   reminder). A failed notification is logged and never fails the booking action. Time-of-day
   return and late notices are skipped for older apps' whole-day bookings, which have no real
   return time.
10. **Scheduled rental job.** `GET /api/cron/rental-tick` (`CRON_SECRET`), every 5 minutes from
    the existing cron container. Each send is claimed first with a conditional update on its own
    timestamp column (`pickupReminderAt`, `returnReminderAt`, `lateNoticeAt`,
    `BikeDocument.expiryReminderAt`; ADR-052), so overlapping runs never double-send. Replacing a
    paper clears its reminder stamp.
11. **Screens.** Mobile rider sheet: date range picker with busy days greyed, pickup and return
    times, server price breakdown, licence tick, Confirm enabled only when all checks pass. Bikes
    tab: optional dates chip. Bookings tab: times, accept-by, cancel reason, deposit, shop block.
    Provider bookings: five tabs (New, Upcoming, On ride, Completed, Cancelled) with counts,
    accept-by countdown, overdue flag, Accept/Decline with an optional note, no-show, Mark paid.
    Web: the bike page `BookingCard` books for real (no tax line), and the rider's
    `/dashboard/bookings` shows the same details. The web provider bookings page is still
    read-only; provider actions are in the app.

**Consequences.**
- One additive, hand-written migration: 9 `NotificationType` values, 3 enums, 14 `Booking`
  columns, 1 `BikeDocument` column, 3 indexes. Existing bookings keep their values; new columns
  are null or take their defaults (`PAY_AT_SHOP`, `UNPAID`). Nothing is dropped or rewritten.
  Applied on local Docker PostGIS on top of ADR-116's migration; `prisma migrate diff` afterwards
  showed only the known `rider_location` indexes (ADR-016).
- Not covered in Phase 2: weekly/monthly prices (still daily rate × days), delivery to the
  rider's address, shop opening hours, a rental licence number, online payment, deposits held in
  the app, hourly rentals.
- `docker/cron/entrypoint.sh` is baked into the cron image, and the deploy workflow rebuilds only
  `web`: the cron image must be rebuilt on the VPS once after this deploys, or `rental-tick`
  never runs.
- Not verified on a shared database, a real phone, or with real push/cron on the VPS.

## ADR-119: Rental Phase 3 — pickup code, handover and return (odometer, fuel, one extra cost), final bill, provider earnings, admin booking detail

<!-- ADR-118 is reserved for the UAT environment draft on branch `uat-setup` (paused, not committed). -->

**Status.** Accepted, 2026-12-29 (owner approved Phase 3 and its eight defaults). Revised the same
day, before anything was committed: the owner asked to keep it small — no photos (server storage)
and no automatic late/extra-km charges; the shop enters one extra cost itself. This entry
describes the revised version; see ADR-120 for the matching listing change. Code on branch
`rental-phase-1`, on top of ADR-116 and ADR-117. The migration
`20261230000000_rental_handover_phase3` is **not applied to any shared database**; it was applied
and checked only on a throwaway local Docker PostGIS database.

**Context.** After ADR-117 the provider app's "Hand over bike" and "Mark returned" only changed
the status. Nothing proved the right rider took the bike, nobody recorded km or fuel, the late
notice had no charge behind it, and the deposit was never recorded. The rider never saw a final
bill. The plan's bar for Phase 3: a real booking reaches `COMPLETED` and the rider can review it.

**Decision.**
1. **Pickup code.** A booking gets a random 4-digit code (`crypto.randomInt`) when it becomes
   `CONFIRMED`, whether instantly or on accept. Only the rider sees it, and only while
   `CONFIRMED`; partner lists and the admin view never carry it. Bookings already confirmed
   before this change get a code from the migration, and `GET /api/bookings` fills any still
   missing (never overwriting one).
2. **Handover needs the code (owner default 1).** `POST /api/partner/bookings/:id/handover`
   (JSON) takes the code, the rider's licence number, odometer km, fuel level, the deposit
   collected (defaults to the booking's deposit) and an optional note. No photos.
   `PATCH /api/partner/bookings/:id` to `ACTIVE` or `COMPLETED` now answers 409 "Update the
   BIKIE app…", so an older provider app can't skip the code. Rentals haven't launched, so no
   real shop is affected.
3. **Wrong codes lock the form (owner default 2).** Each try is claimed first by one conditional
   SQL update that counts it before the code is compared (ADR-052), so parallel tries can't get
   more than 5. The 5th wrong try locks handover for 15 minutes (429); after the lock the count
   starts again. A right code clears the count. Codes are compared in constant time.
4. **No photos (replaces owner default 3).** Neither handover nor return takes photos, so nothing
   is stored on Cloudinary for a booking. Evidence for a dispute is the odometer/fuel readings,
   the licence number, the notes and the timestamps.
5. **Licence number (owner default 4).** Stored in full (uppercase, 5–20 characters), shown to the
   owner and admins only, never in the rider's own DTO.
6. **Return with one extra cost (replaces owner default 5).** `POST
   /api/partner/bookings/:id/return` (JSON) takes odometer km (not below the handover reading),
   fuel level, an optional note, an optional **extra cost** with what it is for
   (`extraChargeNote`, required when the cost is above zero), and the deposit returned (defaults
   to deposit held minus the extra cost, never below zero, never above the deposit). Nothing is
   computed automatically: the return form shows how late the bike is, km driven against the
   km limit, and the rates the rider agreed to at booking (ADR-117 snapshot), and the shop decides
   what to charge. Final bill = rent + extra cost; the deposit is not part of it. Stored as
   `Booking.extraCharge` / `extraChargeNote` (no charges table).
7. **Notifications.** Two new types: `BOOKING_STARTED` to the rider at handover (return time, and
   "use SOS in the BIKIE app" for an emergency) and `BOOKING_COMPLETED` at return (final bill, the
   extra cost and what it was for, deposit returned, "rate your ride"). Reviews stay
   `COMPLETED`-only, as before.
8. **Provider earnings (owner default 7).** `GET /api/partner/earnings?month=YYYY-MM` (India
   time; defaults to this month) totals the owner's `COMPLETED` rides returned that month (rides
   completed before Phase 3, which have no return time, count by their booked end): rent, extra
   costs, total, the unpaid part (ADR-117's "mark paid") and a per-bike list. Deposits are not
   earnings. Mobile: an Earnings tile under the rental business section.
9. **Admin booking detail, view only (owner default 8).** `GET /api/admin/bookings/:id` returns
   the booking with rider and owner contacts, licence number, timeline, money, the extra cost and
   both inspection readings. Each view writes a `VIEW_BOOKING_DETAIL` audit entry (not for a 404).
   The admin bookings page gets a Details button. There is no dispute workflow.
10. **No extend request (owner default 6).** A rider can't ask to move the return time in Phase 3.
11. **Screens.** Provider app: a handover form (code, licence, km, fuel, deposit, note) and a
    return form (late time, km driven vs allowed, agreed rates, extra cost + note, deposit,
    running bill); booking cards show the licence and the bill; the active action is renamed
    "Take back bike". Rider app and web dashboard: the pickup code on a confirmed booking,
    "return by … / SOS" while on the ride, and the bill (with any extra cost) and deposit
    returned after the ride.

**Consequences.**
- One additive, hand-written migration: 2 `NotificationType` values, 2 enums (`FuelLevel`,
  `InspectionKind`), 11 `Booking` columns (code and lock, licence, handover/return times,
  deposits, final amount, extra cost and note), 1 table (`BookingInspection`, one row per booking
  and kind: odometer, fuel, note; cascade on booking delete), and a code for existing `CONFIRMED`
  bookings. Nothing is dropped. The local check found and fixed a real bug (Postgres sent the lock
  time inside `CASE` as text until it was cast to `timestamp(3)`).
- An older provider app can't hand over or take back bikes until it's updated. Riders on older
  apps don't see their pickup code, so they need the new app (or the website) to collect a bike.
- Not covered: extend requests, a dispute workflow, deposits held or refunded through the app,
  online payment, PDF papers from the app, automatic late/extra-km charges.
- ADR-117's cron caveat still applies: the cron image must be rebuilt on the VPS once after
  deploy.
- Not verified on a shared database, a real phone, or real push.

## ADR-120: Shared bike model list, one common photo per model, no provider photos, Commuter category

**Status.** Accepted, 2026-12-29 (owner's request: "common category… list of bikes and models…
taki wohi list baki Service Providers bhi reuse kar sakein… images se hamara server nahi bharna";
choices: no photo anywhere, category icon only; a missing model is typed in under "Other").
Revised 2026-12-30, before anything was committed (owner: "icon ya photo dono ka option chaiye par
sirf ek he jisse rider dekh kar book toh kar paay jo ki common rahega jese activa 6g"): each model
can carry one common photo, shown on every listing of it; providers still upload nothing.
Supersedes ADR-116's photo part of the publish rule. Code on branch `rental-phase-1`. Migrations
`20261231000000_bike_category_commuter`, `20261231000001_bike_model_catalog` and
`20261231000002_bike_model_photo` are **not applied to any shared database**; applied and checked
only on a throwaway local Docker PostGIS database.

**Context.** Every Service Provider typed the bike's name, brand and category by hand and had to
upload at least 4 photos to publish (ADR-116). The same Activa was spelled ten ways, photos filled
Cloudinary, and there was no category for everyday commuter motorcycles (Splendor, Shine,
Pulsar), which are most of the rental fleet in India.

**Decision.**
1. **One shared list.** New table `BikeModel` (`brand`, `name`, `category` as a `BikeCategory`
   type, usual `engineCc`, `fuelType`, `transmission`, `isActive`, `sortOrder`; unique per
   brand + name). Seeded by the migration with 114 current Indian two-wheeler models from 20
   companies (Honda, Hero, TVS, Bajaj, Royal Enfield, Yamaha, Suzuki, KTM, Ather, Ola, Vida,
   Revolt, Aprilia, Vespa, Jawa, Yezdi, Harley-Davidson, Triumph, Kawasaki, BMW), every company's
   scooters included. The seed also inserts a `Category` row for each `BikeCategory` type that
   has none, so every model maps to a category.
2. **Picking a model.** `POST`/`PATCH /api/partner/bikes` accept `modelId`. With it the server
   fills name, brand and category from the list (and engine, fuel, gears unless the owner sent
   their own); `Bike.modelId` links the bike (set null if a model is ever deleted). Without it
   ("Other", and every older app) name, brand and category are sent as typed, exactly as before;
   a new bike with neither answers 400 `MODEL_REQUIRED`, an unknown or switched-off model 400
   `MODEL_NOT_FOUND`. A bike keeps a model that BIKIE later switched off.
3. **Admins keep the list.** `GET /api/bike-models` (public, active models only) feeds the
   pickers. `GET`/`POST /api/admin/bike-models` and `PATCH /api/admin/bike-models/:id` let an
   admin add a model (409 on a duplicate), correct it, or switch it off (nothing is deleted).
   Rate limited, audit-logged (`CREATE_BIKE_MODEL`, `UPDATE_BIKE_MODEL`). Admin page
   `/admin/bike-models`.
4. **Providers upload no photos; one common photo per model.** The publish rule drops the
   4-photo requirement (name, brand, category, city, price and registration number remain). Apps
   don't upload or send photos; a new bike's `imageUrl` is `""`. `BikeModel.imageUrl` (nullable)
   holds one photo per model, uploaded once by an admin on `/admin/bike-models` through the
   existing `POST /api/upload` (https links only; `""` or null removes it). The photo riders see is
   worked out when a bike is read and never copied onto the bike: its own photo (listings made
   before this ADR), else its model's, else `""`, and web and app then show the category's icon
   (scooter, electric scooter, motorcycle). One helper, `listingImageUrl` in `bike.repository.ts`,
   serves search, featured, detail, destination, wishlist, bookings, the owner's fleet and the
   admin list, so a model photo added or changed later shows on every listing of that model at
   once. The provider's form previews the photo (or icon) riders will see. The admin page asks
   for an own or licensed photo, not one copied from a manufacturer's website.
5. **Commuter category.** `BikeCategory` gains `COMMUTER` (added in its own migration, since
   Postgres can't use a new enum value in the transaction that adds it).

**Consequences.**
- Four additive migrations on this branch for Phase 3 + this ADR; nothing dropped.
- The list is a starting point, not a complete catalogue: admins add missing models; owners are
  never blocked ("Other"). A typed-in ("Other") bike has no model, so it shows the icon.
- At most one photo per model is stored on Cloudinary (about 114 today), nothing per listing.
- Not verified on a shared database or a real phone.

## ADR-121: Google Play in-app updates

**Status.** Accepted, 2026-12-30 (owner: "check karo app update available on playstore work karta
hai ya nahi jab bhi app update aata hai"). Mobile only, branch `profile-fixes`.

**Context.** The app had no update check of any kind. A new release reached users only through
Google Play's own auto-update, which depends on each phone's Play settings (often Wi-Fi only, or
off), so a fix could take days or weeks to reach people, and nothing in the app said an update
existed.

**Decision.** Use Google Play's In-App Updates API through the `in_app_update` Flutter plugin
(`com.google.android.play:app-update`). `PlayStoreUpdateChecker`, mounted once above every route,
checks on launch and on every return to the foreground. A normal update is downloaded in the
background (flexible flow) and then a "Restart" SnackBar installs it. An update published with
in-app update priority 4–5, or ignored for 7 days (`clientVersionStalenessDays`), uses the
immediate (full-screen) flow. The choice is a pure function (`decidePlayUpdateAction`) with unit
tests. Only release builds on Android run it; the API throws for installs that didn't come from
Play, and that is ignored.

**Not chosen.** A server-side "minimum app version" endpoint with our own blocking screen: it would
need a server change, a release process step to keep the number current, and it duplicates what
Play already provides. It can still be added later for a hard cut-off.

**Consequences.** Priority is set per release when it is rolled out (Play Developer API or a
publishing tool that exposes `inAppUpdatePriority`); the Play Console web UI has no field for it,
so by default every update is the background kind. Verifying the flow needs two builds on a Play
testing track (install the older one from Play, publish the newer one); a sideloaded APK can't.

## ADR-122: AutoPay page opens in a Custom Tab, not an embedded WebView or the Chrome app

**Status.** Accepted, 2026-12-30 (owner: "pehle payment options mein saare payment options aate
the, abhi sirf 2 hi kyu hai, cards and emandate… where is QR, PhonePe and other apps").
Mobile only, branch `profile-fixes`. Applied to the Service Provider screen first, then the same
day to the Rider screen at the owner's request ("dono ko thik kar do") — an explicit exception to
the Rider AutoPay freeze for this mobile change only; the frozen server code is untouched.

**Context.** Commit `2cd6ba8` (2026-11-06) moved the hosted Razorpay AutoPay page from the
browser into `InAppPaymentWebViewScreen`, an embedded `webview_flutter` WebView, to keep people
"inside BIKIE". ADR-075 had already found that Razorpay Checkout hides UPI inside an embedded
WebView. The same happened here: the page showed only card and eMandate, with no UPI apps and no
UPI ID. Before that commit the page opened in the separate Chrome app
(`LaunchMode.externalApplication`) and listed UPI, but after approving, people were left in Chrome
with no way back to BIKIE except the app switcher; that is why the owner had the WebView added.

**Decision.** Both membership screens use the default `openSubscriptionAuthorizationPage`: a
Chrome Custom Tab (`LaunchMode.inAppBrowserView`), falling back to the external browser only if a
tab can't open. It is a real browser, so Razorpay offers UPI AutoPay and UPI app hand-off works;
and it runs inside BIKIE's own task, so ✕ or Back returns straight to the membership screen (the
"Set up AutoPay" dialog says so). The page URL is
unchanged. When the person comes back, the existing resume refresh and 1-minute polling pick up
the webhook-confirmed membership.

**Not chosen.** Keeping the WebView and handling `upi://`/`intent://` links ourselves: Razorpay
doesn't render the UPI options at all there, so there is nothing to intercept. Switching the server
to in-app Checkout (`RAZORPAY_SUBSCRIPTION_CHECKOUT_MODE=native`) also lists UPI apps and prefills
phone and email, and it returns to the app on its own when the payment finishes — the best
experience — but it needs a Razorpay test-mode check first and is a production setting; it
remains the owner's option. A Custom Tab can't be closed by the app, so one tap on ✕/Back is
still needed.

**Consequences.** The Custom Tab call returns as soon as the tab opens, so "Checking your payment
status…" shows straight away and the status refresh relies on the app resuming. Which UPI apps and
methods appear is still decided by Razorpay and the account's enabled AutoPay methods. Not yet
tried on a phone.


## ADR-123: SOS visibility follows the dispatch radius — no network-wide feed, no fixed 25 km list

**Status:** Accepted (2027-01-01). Unit/route tests pass; not yet run against a live database or on a phone.

**Context.** The owner asked why an SOS reaches everyone when it should reach only active riders
within 5 or 10 km. Dispatch already works that way: `seedEscalation`/`tickEscalation` page active
riders (Be findable on, SOS alerts on, fix under 30 minutes old) from 5 km, widening 5 km every
5 minutes to 20 km, then admins. Four read paths ignored that radius:

1. `POST /api/sos/alerts` broadcast every new alert on the `global` realtime channel, which
   `GET /api/sse` drains into every signed-in web connection (the Chat screen opens one). ADR-110
   redacted phone/email/GPS, but name, type, severity, city and description still went to the
   whole network.
2. `GET /api/sos/alerts` listed every alert within a fixed 25 km of whatever `lat`/`lng` the
   client sent, with no check that the viewer was an active rider, and returned the distance to
   the metre — a few calls from different points could recover the exact location.
3. `GET /api/sos/alerts/[id]` returned the (redacted) alert and timeline to any signed-in user
   holding the ID.
4. A partner's "Nearby Requests" used a fixed 25 km, not the alert's own radius.

The assigned helper also stayed "privileged" (phone, exact GPS) after the alert was resolved.

**Decision.** One read-side rule, enforced in `sos.application.ts`: a non-admin Rider sees an alert
only if they are its reporter or assigned helper, were paged for it (`Notification` row or
`HELPER_OFFERED` timeline entry — `findAlertIdsNotifiedToUser`), already offered/declined, or are
an active rider whose **saved** rider_location is within the alert's `currentRadiusMeters`.

- Realtime: `POST` publishes with `RealtimeService.publishToAdmins`; `GET /api/sse` drops any
  `sos_alert` left on `global` for non-admin connections. The admin live feed is unchanged.
- List: `getNearbyAlertsForViewer`. A client `lat`/`lng` only refreshes the saved fix first, via
  the same `updateLocationIfSharing` write and the same `rider-location-update` rate limit as
  `PUT /api/rider-location` (over the limit, the refresh is skipped). A viewer who isn't active
  gets `200 { alerts, reason }` with `LOCATION_SHARING_OFF`, `SOS_ALERTS_OFF` or `LOCATION_STALE`
  instead of the old `400 LOCATION_REQUIRED`. Admins keep the network-wide list.
- Detail: `getAlertByIdForViewer` returns `null` (404) outside the rule. The timeline drops the
  per-candidate `HELPER_OFFERED` rows for anyone but the reporter and admins.
- Distances shown to non-privileged viewers are rounded to 500 m (minimum 500 m), in the list,
  the detail and the partner list.
- Partner "Nearby Requests": each alert is listed only within its own `currentRadiusMeters` of the
  partner's sent GPS (the query uses `SOS_RADIUS_MAX_KM`), Red filter unchanged.
- `isPrivilegedViewer`: the assigned helper is privileged only while the alert is `ACTIVE`.
- `SOS_RADIUS_START_KM` (default 5) replaces the two hard-coded 5000 m starting radii
  (`domain/sos-visibility.ts`).

No schema change: `SOSAlert.currentRadiusMeters` already exists.

**Not changed.** Who gets paged, the SMS cap, escalation timing, and Service Provider access to
alert detail (their Nearby Requests run on a live GPS fix that is never saved, so there is nothing
server-side to check them against; Red stays hidden as before). Session endpoints still show the
helper the reporter's details after completion. A client can still send a false GPS fix; the
saved-location refresh, the shared rate limit and the rounding make that slower and less precise,
not impossible.

**Consequences.** A Rider with Be findable off no longer sees nearby alerts at all (by design);
older app builds show an empty list for them, the new web and mobile builds show the reason. The
list does one query for all active alerts plus two per call for the paged/responded lookup.
Tests: `sos-visibility.test.ts` (new), updated `safety-location.test.ts` partner cases,
`apps/web/app/api/sos/alerts/route.test.ts`, `apps/web/app/api/sse/route.test.ts`, mobile
`sos_providers_test.dart`/`sos_repository_test.dart`. `pnpm -w run test` 950/950, `pnpm typecheck` clean (all 9 packages). Flutter suites not run here (no Flutter SDK).
