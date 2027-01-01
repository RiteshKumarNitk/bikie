# BIKIE — API Reference

All routes live under `apps/web/app/api/**`. Each validates input with Zod
(`@bikie/validation`) where applicable, calls a `@bikie/services` function, and returns
typed JSON. No route imports `@prisma/client` directly.

**Contract version:** the current `/api/*` surface is **stable v1** (ADR-028). Machine-readable
OpenAPI 3.1: `GET /api/openapi` or `/openapi-v1.json`. Regenerate after adding routes with
`pnpm openapi:generate`. Narrative docs below remain authoritative for request/response shapes
until schemas are fully enriched in OpenAPI. There is **no `/api/v2`** until an ADR approves a
breaking change with a consumer migration window.

## Auth

`ALL /api/auth/[...all]` — Better Auth catch-all (signup, login, session, signout).

### Phone OTP (ADR-034)

MSG91 is the OTP authority on both platforms — Better Auth only verifies by asking MSG91, then
issues the session/account as usual (find-or-create user, mark phone verified, `set-auth-token`
for mobile). The verify endpoint is shared by both platforms unchanged.

- **Web** sends/resends OTPs via the MSG91 Widget SDK directly from the browser (our backend
  never sees that leg) — see `apps/web/lib/use-msg91-widget.ts`. The widget's `verifyOtp` returns
  an opaque access token, sent as `code` below. **ADR-057**: the app also offers an SMS/WhatsApp
  channel toggle — see that ADR for the exact mechanics (MSG91's widget has no channel choice on
  the *first* send, only on `retryOtp`).
- **Mobile, release builds (ADR-057)**: sends/resends OTPs via `sendotp_flutter_sdk` (the same
  MSG91 Widget product web uses), directly from the app — our backend never sees that leg either.
  Same SMS/WhatsApp channel toggle as web, same "no channel on first send" mechanic. See
  `apps/mobile/lib/features/auth/data/msg91_otp_repository.dart`.
- **Mobile, debug builds only**: sends via `POST /api/otp/mobile/send` — `{ phoneNumber }` (E.164,
  Indian numbers only). Rate-limited (60s per-phone cooldown, 3/10min per-phone, 10/10min
  per-IP). Returns `{ success: true }` or a 4xx/5xx/429 with `{ error }`. **ADR-057**: kept
  specifically so `TEST_RIDER_PHONE`/`TEST_SERVICE_PROVIDER_PHONE`/`TEST_OTP` and the
  `SHOW_OTP_TOAST` dev-bypass keep working — MSG91's real widget would reject a fake test code
  before this endpoint ever ran, so those mechanisms only work through this path, gated on
  `kDebugMode` client-side. SMS-only; the WhatsApp toggle is disabled in the app's UI when this
  path is active.
- **Both, always** verify via `POST /api/auth/phone-number/verify` — `{ phoneNumber, code }`,
  where `code` is either MSG91's native OTP (mobile debug builds), a raw test code
  (`TEST_OTP`/`SHOW_OTP_TOAST`, dev only), or an MSG91 widget access token (web always; mobile
  release builds) — Better Auth's `verifyOTP` hook discriminates the first two from the third
  purely by shape (`NATIVE_OTP_SHAPE`, `otp-verify.application.ts`). Same response shape as
  before ADR-034 — a `token` field in the JSON body for mobile, a `set-auth-token`-equivalent
  session cookie for web.
- `POST /api/auth/phone-number/send-otp` — Better Auth's own built-in send endpoint — returns
  **410**, deliberately disabled (superseded by the send paths above).

### Mobile / Bearer Auth

The web app authenticates via Better Auth's HTTP-only session cookie. Non-browser clients
(the Flutter app) instead use **bearer tokens**, enabled via Better Auth's `bearer()`
plugin (`packages/auth/src/server.ts`) — both mechanisms work simultaneously against every
route below, no per-route changes needed.

- Sign in: `POST /api/auth/sign-in/email` with `{ email, password }`. The response includes
  a `set-auth-token` header containing the session token.
- Sign up: `POST /api/auth/sign-up/email` with `{ name, email, password }`. Same
  `set-auth-token` header on success.
- Store that header value and send it as `Authorization: Bearer <token>` on every
  subsequent request. `auth.api.getSession({ headers })` — used by every protected route via
  `requireSession()`/`requireRole()`/`requireMembership()` — resolves the session from
  either the cookie or the `Authorization` header transparently.
- Sign out: `POST /api/auth/sign-out` (clears the server-side session row; the client is
  responsible for discarding its locally stored token).

## Content (read)

| Route | Query params | Returns |
|---|---|---|
| `GET /api/bikes/featured` | `limit` (default 8, max 20) | `{ bikes: BikeSummaryDTO[] }` |
| `GET /api/bikes` | `location, category, priceMin, priceMax, brand, instantBooking, sort, page, pageSize`; ADR-117: `pickupAt` + `returnAt` (ISO date-times with offset, both or neither, return after pickup) | `{ bikes: BikeSummaryDTO[], total, page, pageSize }`. With `pickupAt`/`returnAt`, only bikes with no non-cancelled booking or owner block overlapping the window and whose min/max rental days fit it. ADR-120: `imageUrl` is the bike's own photo, else its model's common photo, else `""` (show the category icon); the same rule applies to every bike `imageUrl` below (detail, featured, destination, wishlist, bookings, partner fleet, admin bikes). |
| `GET /api/bikes/[slug]` | — | `{ bike: BikeDetailDTO }` |
| `GET /api/bikes/[slug]/availability` | — | ADR-117. Public. `{ bikeId, from, to, busy: [{ start, end }] }`: merged busy spans (non-cancelled bookings and owner blocks) from today (India midnight) for 396 days. Times only, never who booked. 404 for a bike riders can't see. |
| `GET /api/bike-models` | — | ADR-120. Public. `{ models: BikeModelDTO[] }`: the active models of the shared list (`{ id, brand, name, category, engineCc, fuelType, transmission, imageUrl, isActive }`), ordered by brand. `imageUrl` is the model's one common photo, or null (category icon). No user data. |
| `GET /api/destinations` | — | `{ destinations: DestinationSummaryDTO[] }` (all destinations, `revalidate: 300`) |
| `GET /api/destinations/popular` | `limit` | `{ destinations: DestinationSummaryDTO[] }` |
| `GET /api/destinations/[slug]` | — | `{ destination: DestinationDetailDTO }` |
| `GET /api/categories` | — | `{ categories: CategoryDTO[] }` |
| `GET /api/testimonials` | `limit` | `{ testimonials: TestimonialDTO[] }` |
| `GET /api/trips` | `tab` (upcoming/weekend/adventure/road-trip/international/guided-tour/completed), `destination` (a `Destination` slug), `difficulty`, `from`/`to` (startDate range) | `{ trips: TripSummaryDTO[] }`. ADR-068: `destination` matches the selected catalog destination's *name* case-insensitively against the freeform `destinationName` riders actually see (OR'd with the legacy relational link) — matching only the relation, as before, matched zero rides created since ADR-037 stopped populating it. |
| `GET /api/trips/[slug]` | — | `{ trip: TripDetailDTO }`. Public/unauthenticated (discovery) — but ADR-065 redacts `meetingPoint`/`meetingLat`/`meetingLng`/`members` to `null`/absent unless the caller is the organizer, an approved member, or an admin, mirroring the SOS PII-redaction pattern (ADR-045). |

## Bookings (auth required)

| Route | Method | Notes |
|---|---|---|
| `/api/bookings` | GET | Current user's bookings, `?status=` filter |
| `/api/bookings` | POST | Body: `{ bikeId, startDate, endDate, pickupCity, licenceConfirmed? }`. ADR-117: `startDate`/`endDate` are the pickup and return instants (older apps send India midnights). Computes `totalPrice` (rent only) from the bike's `pricePerDay` × days, where each started 24 hours is one day; stores `dailyRate`, `rentalDays`, `securityDeposit` and the rules at that moment. Status is `CONFIRMED` if the bike has `instantBooking`, else `PENDING` with `acceptBy` (2 hours, or pickup time if sooner). Notifies the owner. Returns `{ booking: BookingDTO }`, 201. 404 if bike not found (including a bike riders can't see: not `LIVE`, or an expired insurance/PUC/permit, ADR-116), 400 on invalid dates or validation failure, 409 if the dates overlap a booking or days the owner blocked. ADR-116: 400 `{ error: "<readable limits>", code: "RENTAL_DAYS_OUT_OF_RANGE", minRentalDays, maxRentalDays }` when the length is outside the owner's limits. ADR-117, each with `code`: 400 `IN_THE_PAST` (pickup before today, India time), 400 `TOO_FAR_AHEAD` (over 365 days), 409 `OWN_BIKE`, 400 `LICENCE_NOT_CONFIRMED` (only when `licenceConfirmed: false` is sent). |
| `/api/bookings/quote` | POST | ADR-117. **Public** (with a session it also flags the caller's own bike). Body `{ bikeId, startDate, endDate }`. `{ quote: { available, unavailableReason, rentalDays, dailyRate, rentalTotal, securityDeposit, deliveryCharge, payableAtPickup, minRentalDays, maxRentalDays, instantBooking, cancellationRule, rules } }`. Runs the same checks as `POST /api/bookings`; `unavailableReason` is one of `INVALID_DATES`, `IN_THE_PAST`, `TOO_FAR_AHEAD`, `OWN_BIKE`, `RENTAL_DAYS_OUT_OF_RANGE`, `BIKE_UNAVAILABLE`, or `null`. 400 bad body, 404 bike not found. |
| `/api/bookings/[id]/cancel` | POST | The rider cancels their own `PENDING`/`CONFIRMED` booking (409 otherwise). ADR-117: records `cancelReason: RIDER_CANCELLED` and notifies the owner. |

ADR-117: `BookingDTO` also carries `dailyRate`, `rentalDays`, `securityDeposit`, `rules`,
`acceptBy`, `cancelReason` (`RIDER_CANCELLED`/`OWNER_DECLINED`/`OWNER_CANCELLED`/`NO_SHOW`/
`TIMEOUT`), `cancelNote`, `paymentMethod` (`PAY_AT_SHOP`), `paymentStatus` (`UNPAID`/`PAID`) and
`shop` (`{ name, address, city, phone, latitude, longitude }`, only for `CONFIRMED`/`ACTIVE`
bookings in the rider's own list; `null` otherwise and in partner lists). Older bookings have
`null` for the snapshot fields.

ADR-119: `BookingDTO` also carries `pickupOtp` (the 4-digit pickup code; only in the rider's own
list and only while `CONFIRMED`, `null` everywhere else — `GET /api/bookings` fills a missing one
for a confirmed booking), `handedOverAt`, `returnedAt`, `depositCollected`, `depositReturned`,
`extraCharge` and `extraChargeNote` (the one extra cost the shop added at return and what it was
for; `null` if none), `finalAmount` (rent + extra cost; `null` until returned) and `inspections`
(`[{ kind: HANDOVER/RETURN, odometerKm, fuelLevel, note, createdAt }]`). There are no photos.

There is no single-booking `GET /api/bookings/[id]` — the list response carries everything
a detail screen needs (`hasReview`, bike summary, etc.).

## Rides (community rides — the `Trip` model internally, user-facing copy says "Ride")

Renter-organized group rides: create a ride, other members request to join, the organizer
approves/rejects, approved members get a shared group chat (an auto-created `Conversation`,
reusing the existing messaging system — see ARCHITECTURE.md). See DECISIONS.md ADR-010.

| Route | Method | Auth | Notes |
|---|---|---|---|
| `/api/trips` | POST | Membership required | ADR-068: rate-limited (10/hour). Body: `{ title, description, type, difficulty, seatsTotal, meetingPoint?, meetingLat?, meetingLng?, destinationName?, destinationId?, startDate, endDate, imageUrl?, price? }` (ADR-037: `destinationName` is organizer-typed free text, no longer required to match the curated `Destination` catalog; `destinationId` kept optional for backward compat only. `meetingLat`/`meetingLng` must be provided together. ADR-068: `endDate` must be after `startDate`). `type` ∈ `WEEKEND\|ADVENTURE\|ROAD_TRIP\|INTERNATIONAL\|GUIDED_TOUR`, `difficulty` ∈ `EASY\|MODERATE\|HARD` (default `MODERATE`), `price` defaults to `0` (free/community ride). Slug auto-generated from title (deduped with a numeric suffix). Returns `{ trip: TripSummaryDTO }`, 201. |
| `/api/trips/[slug]` | PATCH | Session, organizer only | Partial update, same fields as create. ADR-068: re-validates the effective date range against the trip's own current dates when only one of `startDate`/`endDate` is sent (`400 INVALID_DATES` if still inverted); rejects shrinking `seatsTotal` below the already-approved count instead of leaving `seatsLeft` inconsistent (`400 SEATS_BELOW_APPROVED`) and recomputes `seatsLeft` alongside any accepted `seatsTotal` change. A date change notifies every approved member directly (`TRIP_RESCHEDULED`); any other field change keeps the existing system-chat-message-only behavior. `404 NOT_FOUND` / `403 FORBIDDEN`. |
| `/api/trips/[slug]/requests` | POST | Session | ADR-068: rate-limited (20/10min). Body: `{ message? }`. 404 if trip not found, 400 if trip isn't `UPCOMING` or caller is the organizer, 400 if no seats left, 409 if already requested (PENDING/APPROVED). Re-requesting after a REJECTED/CANCELLED decision is allowed (upserts back to PENDING). Returns `{ success: true }`, 201. |
| `/api/trips/[slug]/requests` | GET | Session, organizer only | Pending requests for the ride. 403 if caller isn't the organizer. Returns `{ requests: RideJoinRequestDTO[] }`. |
| `/api/trips/[slug]/requests/mine` | GET | Session | Caller's own request status for this ride, or `{ request: null }` if never requested. |
| `/api/trips/[slug]/requests/[participantId]/approve` | POST | Session, organizer only | Atomically decrements `seatsLeft` (409 `NO_SEATS` if none left — race-safe conditional update). Creates the ride's group `Conversation` on first approval, or adds the rider to the existing one on subsequent approvals. 403 if not organizer, 400 if request already decided. |
| `/api/trips/[slug]/requests/[participantId]/reject` | POST | Session, organizer only | No seat change (rejected requests never held a seat). |
| `/api/trips/[slug]/leave` | POST | Session | Rider withdraws (PENDING or APPROVED → `CANCELLED`). If was `APPROVED`, increments `seatsLeft` back and notifies the organizer directly (ADR-068; previously only a system chat message). 400 if not currently a participant. |
| `/api/trips/[slug]/cancel` | POST | Session | ADR-067. Organizer or admin only. `{reason?}` (≤300 chars). Transitions the whole `Trip` `UPCOMING → CANCELLED` (idempotent — a second call returns `409 NOT_UPCOMING`), locks the Ride Room conversation, posts a system message, and notifies every approved member and still-pending requester. `404 TRIP_NOT_FOUND` / `403 FORBIDDEN` / `409 NOT_UPCOMING`. |
| `/api/trips/[slug]/group` | GET | Session, organizer or approved participant | Returns `{ conversationId }` for the ride's group chat — hand this to the existing `/api/conversations/[id]/messages` endpoints. 403 if caller isn't organizer/approved, 404 `NOT_STARTED` if no one's been approved yet. |
| `/api/trips/mine` | GET | Session | Extended: now returns `{ organized, joined, requested, stats }` — `requested` is rides with a caller-sent PENDING request; `stats: RideStatsDTO` is `{ ridesOrganized, requestsSent, requestsApproved, ridesCancelled, approvalRate }` (`approvalRate` is `requestsApproved / requestsSent` as a 0-100 int, `null` if no requests sent yet). |

## Reviews

| Route | Method | Notes |
|---|---|---|
| `/api/bikes/[slug]/reviews` | GET | Reviews for a bike |
| `/api/bikes/[slug]/reviews` | POST | Auth required. Body: `{ bookingId, rating (1-5), comment }`. The booking must belong to the caller, target this bike, and have `status: COMPLETED`; one review per booking (enforced by `Review.bookingId` unique constraint and checked up front). Returns `{ review: ReviewDTO }`, 201. 404 if booking not found, 403 if not eligible, 400 if already reviewed or validation fails. |
| `/api/reviews/mine` | GET | Auth required. Reviews written by the current user. |
| `/api/partner/reviews` | GET | Role: PARTNER. Reviews across all of the partner's bikes. |

## Wishlist (auth required)

| Route | Method | Notes |
|---|---|---|
| `/api/wishlist` | GET | Current user's wishlist, `{ items: WishlistItemDTO[] }` |
| `/api/wishlist/[bikeId]` | POST | Add a bike to the wishlist (idempotent upsert). `{ success: true }` |
| `/api/wishlist/[bikeId]` | DELETE | Remove a bike from the wishlist. `{ success: true }` |

## Partner (capability: approved Service Provider — ADR-046b)

Gated by `requireApprovedPartner()` (`session.user.partnerStatus === "APPROVED"`), not a role
check — any account can hold this capability alongside its baseline Rider access. See
"Become a Service Provider" below for how capability is obtained.

| Route | Method | Notes |
|---|---|---|
| `/api/partner/bikes` | GET/POST | Partner's fleet. GET rows also carry `listingStatus`, `hiddenReason`, `expiredDocuments` (ADR-116). POST: RENTAL providers only; ADR-120: send `modelId` from `GET /api/bike-models` and the server fills `name`, `brand` and `categoryId` (and `engineCc`/`fuelType`/`transmission` unless sent), or send `modelId: null`/omit it with `name`, `brand`, `categoryId` typed in ("Other", and older apps); `imageUrl`/`gallery` are optional and the apps no longer send them (a new bike's `imageUrl` is `""`); 400 `MODEL_REQUIRED` (neither), 400 `MODEL_NOT_FOUND` (unknown or switched-off model); optional `listingStatus` `DRAFT`/`LIVE` (omitted = `LIVE`, no publish check, as before) and the ADR-116 rule fields (`registrationNumber`, `modelYear`, `fuelType`, `transmission`, `color`, `kmLimitPerDay`, `extraKmRate`, `lateChargePerHour`, `minRentalDays`, `maxRentalDays`, `pricePerWeek`, `pricePerMonth`, `helmetCount`, `deliveryCharge`). 422 `LISTING_INCOMPLETE` with `missing` when publishing without the required fields (name, brand, category, city, price, registration number; ADR-120 dropped the 4-photo rule); 400 `INVALID_RENTAL_DAYS`. |
| `/api/partner/bikes/[id]` | GET/PATCH/DELETE | One of the caller's own bikes (someone else's answers 404). ADR-120: GET and the POST/PATCH responses carry `modelId`. PATCH takes any subset of the fields (`modelId` as in POST; a bike may keep a model BIKIE has since switched off) plus `listingStatus` `DRAFT`/`LIVE`/`PAUSED` (ADR-116): DRAFT→LIVE runs the publish check (422), DRAFT→PAUSED is 409 `INVALID_STATUS_CHANGE`, a bike BIKIE hid is 409 `HIDDEN_BY_ADMIN`, a lost race 409 `STALE`. DELETE: 409 `HAS_BOOKINGS` if it has bookings (pause it instead). |
| `/api/partner/bikes/[id]/blocks` | GET/POST | ADR-116. `{ blocks }` / body `{ startDay, endDay, reason? }` (YYYY-MM-DD, both inclusive, India time) → 201 `{ block }`. 400 `INVALID_DATES`/`IN_THE_PAST`/`TOO_LONG` (over 365 days), 409 `OVERLAPS_BOOKING`, 404 for a bike that isn't the caller's. |
| `/api/partner/bikes/[id]/blocks/[blockId]` | DELETE | ADR-116. Opens the dates again. |
| `/api/partner/bikes/[id]/documents` | GET/POST | ADR-116. `{ documents: [{ type, expiresAt, expired, updatedAt, viewUrl }] }`; `viewUrl` is a private link valid for 5 minutes. POST is multipart: `file` (JPEG/PNG/WebP/PDF by content, ≤10 MB), `type` (`RC`/`INSURANCE`/`PUC`/`PERMIT`), `expiresOn` (YYYY-MM-DD, last valid day; required for insurance/PUC/permit, 400 `EXPIRY_REQUIRED`). Replaces an existing paper of the same type. |
| `/api/partner/bikes/[id]/documents/[type]` | DELETE | ADR-116. Removes that paper and its file. |
| `/api/partner/bookings` | GET | Bookings across the partner's bikes. ADR-119: each also has `licenceNumber`; `pickupOtp` is always `null` here. |
| `/api/partner/bookings/[id]` | PATCH | `{ status, reason?, note? }`. Owner moves: `PENDING→CONFIRMED` (accept; ADR-117: 409 after `acceptBy`), `PENDING/CONFIRMED→CANCELLED`. ADR-119: `ACTIVE` and `COMPLETED` now answer 409 "Update the BIKIE app to hand over or take back bikes…" — use `handover`/`return` below (older apps used this route for both). ADR-117: cancelling a `PENDING` booking is recorded as `OWNER_DECLINED`, a `CONFIRMED` one as `OWNER_CANCELLED`; `reason: "NO_SHOW"` only from `CONFIRMED` after the pickup time; `note` (≤200 chars) is shown to the rider. Each move notifies the rider (start and return are silent). 409 with a readable message when the move isn't allowed now. |
| `/api/partner/bookings/[id]/paid` | POST | ADR-117. Records that the rider paid at the shop (`paymentStatus: PAID`) for a `CONFIRMED`/`ACTIVE`/`COMPLETED` booking of the caller's bike. 409 otherwise (already paid, wrong status, not theirs). |
| `/api/partner/bookings/[id]/handover` | POST | ADR-119. JSON: `otp` (4 digits), `licenceNumber` (5–20, letters/digits/space/hyphen, stored uppercase), `odometerKm`, `fuelLevel` (`EMPTY`/`QUARTER`/`HALF`/`THREE_QUARTERS`/`FULL`), `depositCollected?` (defaults to the booking's deposit), `note?` (≤300). No photos. `CONFIRMED→ACTIVE` (`{ success, status: "ACTIVE" }`), stores the handover reading, notifies the rider (`BOOKING_STARTED`). 422 `WRONG_OTP` with `attemptsLeft`; 429 `OTP_LOCKED` with `lockedUntil` after 5 wrong codes (15 minutes); 409 `OTP_NOT_READY` (no code yet: the rider should open their Bookings), `NOT_CONFIRMED`, or changed meanwhile; 400 bad fields or a body that isn't JSON; 404 not the caller's. |
| `/api/partner/bookings/[id]/return` | POST | ADR-119. JSON: `odometerKm` (not below handover), `fuelLevel`, `note?`, `extraCharge?` (≥0; the one extra cost the shop decides — late return, extra km, damage…) with `extraChargeNote` (required when `extraCharge` > 0), `depositReturned?` (≤ deposit collected; defaults to deposit − extra cost, not below 0). Nothing is charged automatically. `ACTIVE→COMPLETED`, stores the return reading, sets `finalAmount` (rent + extra cost), notifies the rider (`BOOKING_COMPLETED`). Returns `{ success, status: "COMPLETED", finalAmount, depositReturned, extraCharge }`. 400 `ODOMETER_BELOW_HANDOVER`/`EXTRA_CHARGE_NOTE_REQUIRED`/`DEPOSIT_RETURN_TOO_HIGH`/bad fields; 409 `NOT_ACTIVE` or `STALE`; 404 not the caller's. |
| `/api/partner/earnings` | GET | ADR-119. `?month=YYYY-MM` (India time; defaults to this month; 400 otherwise). `{ earnings: { month, completedCount, rentalTotal, chargesTotal (the extra costs added at return), total, unpaidTotal, byBike: [{ bikeId, bikeName, count, total }] } }` over the caller's `COMPLETED` bookings returned that month (older ones without a return time count by their end). Deposits are not included. |
| `/api/partner/dashboard` | GET | `{ stats: PartnerDashboardStatsDTO }` (previously mis-documented as `partner/analytics`) |
| `/api/partner/profile` | GET/PUT | Partner business profile (`businessName`, `type`, `city`, `description`, `addressLine`/`area`/`pincode`, `latitude`/`longitude`, `governmentIdType`/`governmentIdNumber` — ADR-036, superseding the old `aadhaarNumber` field). PUT now also accepts `isGeneralResponder` (ADR-044). **ADR-053/055**: **both GET and PUT require a session + `accountType: SERVICE_PROVIDER`** (GET also allows ADMIN, for support) — never a membership. Creating/reading your own business profile is what a provider does *before* buying a Service Provider membership, so gating either on `requirePartnerCapability` locks them out of onboarding; ADR-055 moved GET off that gate for this reason. A `RIDER`-accountType account gets `403 {error: "WRONG_ACCOUNT_TYPE"}` and must go through `/account-type-request`. PUT 409s with `{error: "NOT_EDITABLE", status}` while `PENDING_VERIFICATION`/`APPROVED`/`SUSPENDED` (must go through an explicit transition first). |
| `/api/partner/reviews` | GET | See Reviews above |
| `/api/partner/availability` | PATCH | ADR-044. `{isAvailable: boolean}` → `{isAvailable}`. Drives the mobile app's 🟢 AVAILABLE / ⚫ OFFLINE toggle — `isAvailable: false` (default) means this partner is never dispatched an SOS request regardless of type/radius match. |
| `/api/partner/sos/dashboard` | GET | ADR-044. `?lat=&lng=` optional (omitting it just reports `activeRequests: 0`). `{ stats: PartnerSosDashboardDTO }` — `activeRequests`, `todayAssistanceCount`, `completedCount`, `ratingAvg`, `ratingCount`. |
| `/api/partner/sos/nearby` | GET | ADR-044. `?lat=&lng=` required. `{ requests: PartnerNearbyRequestDTO[] }` — open (unassigned), type-eligible SOS alerts within 25km. Empty (not an error) if the partner is unverified or offline. ADR-045: also excludes alerts this partner has already offered on or declined. ADR-064: also excludes every Red/Emergency alert unconditionally — a Service Provider can never see or accept one, whether dispatched to or browsing in. |
| `/api/partner/sos/pending` | GET | ADR-062. `{ offers: PartnerPendingOfferDTO[] }` — this partner's own outstanding offers (OFFERED, not yet accepted/rejected/withdrawn/expired) on alerts still open. Invisible to `/nearby` (excluded once responded to, ADR-045) and to `/active` (no `SOSSession` exists until the rider accepts) — without this list an offer had no visible home anywhere between those two states. |
| `/api/partner/sos/active` | GET | ADR-044. `{ sessions: PartnerActiveSessionDTO[] }` — this partner's current `SOSSession`s as the assigned helper. |
| `/api/partner/sos/history` | GET | ADR-046b. `{ sessions: PartnerHistorySessionDTO[] }` — this partner's finished (COMPLETED/CANCELLED) sessions, newest first. |

### Become a Service Provider (session required — ADR-046b)

How Partner capability is actually obtained: any authenticated account (Rider by default)
fills out `PUT /api/partner/profile` (creates the row as `DRAFT`), submits it, and an admin
approves/rejects/requests-more-info/suspends it via `/api/admin/partners/[id]`. Never an
instant self-service flip — see `.docs/DECISIONS.md` ADR-046b.

| Route | Method | Notes |
|---|---|---|
| `/api/partner/application` | GET | Session-only, every verification state. `{ status: PartnerVerificationStatus, profile: PartnerProfileDTO \| null }` — `status: "NOT_APPLIED"` (never stored) when `profile` is `null`. |
| `/api/partner/application/submit` | POST | `DRAFT \| MORE_INFORMATION_REQUIRED → PENDING_VERIFICATION`. `400 INCOMPLETE` if `businessName`/`type`/`city` are missing, `409 INVALID_TRANSITION` from any other state. |
| `/api/partner/application/reapply` | POST | `REJECTED → DRAFT`, clearing the rejection reason but keeping every previously-entered field. `409 INVALID_TRANSITION` from any other state. |

## Partners (public, ADR-036)

| Route | Method | Notes |
|---|---|---|
| `/api/partners/nearby` | GET | `?lat=&lng=&type=&eligibleOnly=` (type/eligibleOnly optional) → `{ partners: NearbyPartnerRow[] }`, verified/geotagged partners within 25km, sorted nearest-first. `eligibleOnly=true` (ADR-066) additionally requires `isAvailable` + an active `PartnerMembership` — the same rule SOS dispatch uses; default (omitted) keeps the general directory behavior (shows an offline/lapsed partner with a badge rather than hiding them). No session required — IP rate-limited (20/min), not membership-gated (queries our own table, no paid external API involved). Backs the "Service providers near you" map on `/roadside-assistance` (web, `eligibleOnly=true`) and the `/partners` screen (mobile, `eligibleOnly=true`) — both Leaflet/flutter_map + OpenStreetMap, no Google Maps. |

## SOS Emergency — ADR-033 staged Community Emergency Response System

**Access (ADR-108, 2026-12-22; ADR-109, 2026-12-22):** *sending* an alert
(`POST /api/sos/alerts`) requires an active Rider membership, admins bypass. Everything else a
Rider does on SOS — browsing (`GET /api/sos/alerts`), alert detail, offering help, declining,
withdrawing an offer, the session (view/status), **and as of ADR-109 also cancelling/resolving
your own alert and listing/accepting/rejecting offers on it** — requires only a logged-in,
non-restricted Rider session, no membership (`requireSosAccess()`/`evaluateSosAccess()`). Only
`mine`, the post-completion `rating`, and `sos/partners` still read `requireMembership()`
directly and stay Rider-membership-only (reaching any of them already implies the caller sent
the alert). Service Provider participation is unaffected by any of this — still requires an
approved, non-suspended profile and an active Partner membership — **and, per ADR-064/ADR-109, a
Service Provider (other than on an alert they reported themselves) still cannot list, open by
ID, or offer help on a RED/EMERGENCY alert** through `GET /api/sos/alerts`,
`GET /api/sos/alerts/[id]`, or `POST /api/sos/alerts/[id]/offer` — closing a gap the ADR-108
widening opened on the first two of those three routes.

| Route | Method | Notes |
|---|---|---|
| `/api/sos/alerts` | GET/POST | **As of ADR-123 (see `.docs/SOS.md` §4c), GET shows a non-admin only the alerts inside each alert's current radius of their saved location (or that they were paged for), returns `{ alerts, reason }` instead of `400 LOCATION_REQUIRED`, rounds `distanceMeters` to 500 m, and POST broadcasts to the admin channel only; the 25km/`LOCATION_REQUIRED` details below are historical.** List active alerts / send a new one. Open to every membership-holding session — ADR-046b's dual-capability model means there's no such thing as an account with no Rider standing, so a Service Provider (who is always also a Rider) can still raise/browse their own SOS same as anyone; the Partner Dashboard simply never links here, using `/api/partner/sos/*` + the singular `GET /api/sos/alerts/[id]` for its own accept/decline flow instead. **GET** `?lat=&lng=` (ADR-042) — a GPS radius (25km, plain Haversine) around the caller, replacing the old `?city=` exact-string match; non-admin callers without both get `400 { error: "LOCATION_REQUIRED", message }` (ADMIN sees every active alert network-wide, unfiltered, same as before). `SOSAlertDTO` now also includes `severity` (server-derived from `type`, never client input), `escalationTier`, `currentRadiusMeters`, `assignedHelperId`, and (ADR-038) `placeName`/`area`/`formattedAddress` — a best-effort reverse-geocoded address resolved once from `latitude`/`longitude` at creation time (null if the lookup failed/timed out; every reader falls back to `city`/raw coordinates in that case). ADR-044 additionally joins `riderVehicleType`/`riderVehicleBrand`/`riderVehicleModel` from the reporter's `RiderProfile` (all nullable — most riders never fill this in). ADR-059 adds `riderVehicleRegistrationNumber` alongside them, same nullability/redaction treatment — also feeds the DLT "BIKIE_SR" SMS template's Vehicle Registration Number slot (falls back to `"N/A"` there specifically, never left blank, since an empty `##alphanumeric##` value risks MSG91's DLT content filter rejecting the whole message). ADR-045: `userPhone`/`userEmail`/`latitude`/`longitude`/`placeName`/`area`/`formattedAddress` are `null` for any viewer who is not the alert's reporter, its assigned helper, or an admin — see `.docs/SOS.md` §6. This GET also attaches a server-computed `distanceMeters` per alert now (previously computed internally for radius filtering, then discarded). **As of ADR-108 (2026-12-22), GET uses `requireSosAccess()`, not `requireMembership()`** — browsing nearby alerts to respond to no longer requires a Rider membership (a Service Provider without an active Partner membership still gets `403 { error: "MEMBERSHIP_REQUIRED" }`). **As of ADR-109 (2026-12-22), a RED/EMERGENCY alert that isn't the viewer's own is additionally filtered out of this list entirely for a Service Provider viewer** (`isRedAlertHiddenFromServiceProvider`, `sos.application.ts`) — Riders and admins see every alert in range unaffected. **POST** is unaffected — still `requireMembership()`, sending an alert stays paid — and still takes `city` (free text, stored for display only now — no longer used to decide who can see the alert); `latitude`/`longitude` remain required in `sosAlertCreateSchema` (no migration, ADR-110) — both web and mobile clients now block `Send` entirely until a real GPS fix exists, instead of silently falling back to `(0, 0)` ("null island") when capture failed, which previously still returned a "sent successfully" response while matching no real nearby recipient. **As of ADR-110 (2026-12-23), the realtime broadcast (`RealtimeService.publishGlobal("sos_alert", ...)`, feeding the admin live feed + `GET /api/sse`) now runs *after* `SOSDispatchService.fanOut` and is wrapped in its own `.catch`** — a transient Redis failure on the broadcast can no longer abort the response or silently prevent the real dispatch below, which was previously awaited with no `.catch` and ran first. Also as of ADR-110, `GET /api/sse` redacts a `sos_alert` event per-connection (`SOSService.redactAlertForRealtimeViewer`) before emitting it — the `global` broadcast channel is fanned out to every authenticated connection (any Rider/Service Provider with the Chat screen's `useSSE()` open, not just admins), so the raw alert previously reached non-privileged viewers in full, including phone/email/exact GPS. `SOSDispatchService.fanOut` itself immediately covers emergency contacts + optional `SOS_EMERGENCY_SERVICES_*` + tier-1 nearby riders (5km) **+ tier-1 eligible Service Providers at that same 5km radius, together with the riders, not a later fallback tier (ADR-047)** — **except for a Red/Emergency alert (`ACCIDENT`/`LIFE_THREATENING`/`MEDICAL`), which never resolves any Service Provider candidates at all, on this or any later radius-widening tick (ADR-064)**; only an Amber/Assistance alert reaches both pools. The old `SERVICE_PROVIDERS` escalation tier this paragraph used to describe no longer exists — see `.docs/SOS.md` §2/§4 for the full severity-gated dispatch model. Response `dispatch` still carries `channels`/`escalatedToAdmins` (ADR-030's zero-recipient guarantee, preserved — see ADR-033 for the exact trigger-shape change) and per-channel counts. |
| `/api/sos/alerts/[id]` | GET | **As of ADR-123:** `404 NOT_FOUND` for a Rider who is not the reporter/assigned helper/admin unless they were paged for the alert, already responded, or are an active rider inside its current radius; the timeline omits `HELPER_OFFERED` rows except for the reporter and admins. Alert detail + full timeline (`SOSTimelineEvent[]`). Same ADR-045 redaction as the list route above. **As of ADR-109:** also returns `404 NOT_FOUND` for a RED/EMERGENCY alert that isn't a Service Provider viewer's own (not even by direct ID / a forwarded link) — same `isRedAlertHiddenFromServiceProvider` check as the list route, so existence isn't confirmed to an ineligible viewer either. |
| `/api/sos/alerts/history` | GET | Auth required (no membership gate). Caller's past alerts, including resolved. |
| `/api/sos/alerts/[id]/offer` | POST | Helper taps "I'm Coming." Optional `{latitude, longitude, message}` — distance/ETA computed straight-line if location given. Replaces `/respond`. When the caller has a Partner profile (`partnerStatus != null` — not `role`, which no longer indicates Partner capability, ADR-053), additionally gated on: profile not admin-`SUSPENDED` (`403 NOT_VERIFIED` — despite the name, verification itself is never checked, only suspension); **active ₹99/month Service Provider membership** (`403 MEMBERSHIP_REQUIRED`, ADR-056); available; **not a RED/EMERGENCY alert** (`403 FORBIDDEN`, ADR-064/ADR-109 — `partnerMatchesAlertType` alone has no severity awareness and falls through to `isGeneralResponder` for every RED type, so this is a dedicated check, not implied by the type-match one); type-eligible (`partnerMatchesAlertType`) + not already at capacity (1 concurrent active session as helper): `409` (`PARTNER_OFFLINE`/`CATEGORY_MISMATCH`/`AT_CAPACITY`). Belt-and-suspenders — SOS dispatch fan-out (`findEligiblePartnersNearPoint`) already only notifies partners with an active membership in the first place; this is the second check for a caller who reached the alert ID some other way (forwarded link, stale membership since dispatch). |
| `/api/sos/alerts/[id]/decline` | POST | **New, ADR-045.** A responder declines without ever offering. Optional `{message?}`. Persisted (`SOSAlertResponse.status = DECLINED`) so the alert stops reappearing in that responder's own "Nearby Requests" list — does not notify the reporter or hit the timeline. `404 NOT_FOUND` / `403 FORBIDDEN` (own alert) / `409` (`ALERT_NOT_ACTIVE`/`ALREADY_ASSIGNED`/`ALREADY_RESPONDED`). |
| `/api/sos/alerts/[id]/offers` | GET | Reporter or admin only (ownership checked inside `SOSSessionService.listOffers`, not just the route). Helper name/distance/ETA/status; **phone withheld until that offer is `ACCEPTED`**. **As of ADR-109:** gate is `requireSosAccess()`, not `requireMembership()` — a reporter whose Rider membership has since lapsed can still review offers on their own already-sent alert. |
| `/api/sos/alerts/[id]/offers/[offerId]/withdraw` | POST | Helper taps "Cannot Help" on their own offer. |
| `/api/sos/alerts/[id]/offers/[offerId]/accept` | POST | Reporter or admin (ownership checked inside `SOSSessionService.acceptOffer`). The transactional assignment — `409` if another offer was already accepted (race-safe, not a silent overwrite). Creates the `SOSSession`. **As of ADR-109:** gate is `requireSosAccess()`, not `requireMembership()` — same lapsed-membership-reporter fix as `offers` above. |
| `/api/sos/alerts/[id]/offers/[offerId]/reject` | POST | Reporter or admin declines a specific offer without assigning them (ownership checked inside `SOSSessionService.rejectOffer`). **As of ADR-109:** gate is `requireSosAccess()`, not `requireMembership()`. |
| `/api/sos/alerts/[id]/respond` | POST | **Deprecated alias** for `/offer` — kept for older clients (ADR-028). |
| `/api/sos/alerts/[id]/cancel` | POST | §28 — reporter or admin cancels while dispatching (ownership checked inside `SOSService.cancelAlert`). **As of ADR-109:** gate is `requireSosAccess()`, not `requireMembership()` — a reporter whose membership has since lapsed can still cancel their own already-sent alert. |
| `/api/sos/alerts/[id]/resolve` | POST | Mark an alert resolved. **Ownership-checked** inside `SOSService.resolveAlert`: reporter, assigned helper, or admin only (fixed a real gap — previously any authenticated user could resolve any alert). **As of ADR-109:** gate is `requireSosAccess()`, not `requireMembership()` — a membership-less Rider assigned as helper, or a reporter whose membership has since lapsed, can now actually reach that ownership check instead of being refused beforehand. |
| `/api/sos/sessions/[id]` | GET | Session detail — participants (helper/rider) or admin only. |
| `/api/sos/sessions/[id]/status` | POST | `{status: "HELPER_ARRIVED"\|"ASSISTANCE_IN_PROGRESS"\|"COMPLETED"\|"CANCELLED", cancelReason?}`. Helper drives ARRIVED/IN_PROGRESS, rider drives COMPLETED, either can CANCEL, admin overrides. A session that is already COMPLETED or CANCELLED returns `409 SESSION_CLOSED`, admins included (ADR-114). |
| `/api/sos/sessions/[id]/rating` | POST | `{rating: 1-5, comment?}`. Rider only, post-COMPLETED, once. |
| `/api/sos/partners` | GET | `?city=&type=`. Backs "Share Mechanic"/"Share Fuel Contact" — verified partners of the given type, city-scoped. Now also returns `latitude`/`longitude` (ADR-036, if set) so the result renders as a map alongside the list; matching is still city-string-based, not radius-based (deliberate scope limit, see ADR-036). |
| `/api/cron/sos-resolve` | GET | Cron-only. Requires `Authorization: Bearer <CRON_SECRET>`. Auto-resolves alerts inactive for 120+ minutes, cascade-cancelling any dangling active session first. |
| `/api/cron/sos-escalate` | GET | Cron-only. Requires `Authorization: Bearer <CRON_SECRET>`. The staged-escalation ticker — widens radius / advances tier for alerts whose `nextEscalationAt` has passed. Schedule alongside `sos-resolve`. |
| `/api/cron/rental-tick` | GET | ADR-117. Cron-only (`Authorization: Bearer <CRON_SECRET>`), every 5 minutes. Cancels booking requests past `acceptBy` (`TIMEOUT`), sends pickup (24 h before), return (2 h before) and late-return (30 min after) notices, and 15-day paper-expiry reminders. Each send is claimed first, so it never goes twice. Returns the counts. |
| `/api/admin/sos/notification-settings` | GET/PATCH | Role: ADMIN. **ADR-096.** `GET` → `{ settings: { pushEnabled, smsEnabled, updatedAt, updatedByAdminId } }`. `PATCH` body: `{ pushEnabled?, smsEnabled?: boolean }` (at least one required) → global on/off for SOS push/SMS only — WhatsApp/email and every non-SOS notification type are unaffected. Audit-logged as `UPDATE_SOS_NOTIFICATION_SETTINGS`. |

## Nearby Riders (ADR-016; membership requirement partially removed by ADR-107/108)

**As of ADR-107 (2026-12-22):** `consent`, the location-ping route, and `sos-opt-out` no longer
require a Rider membership — only `requireRiderSession()` (login + correct account type).
`/api/riders/nearby` (browsing other riders) is unchanged and still requires an active Rider
membership via `requireMembership()` — ADR-107 only covered *being* findable/dispatchable, not the
social "browse nearby riders" screen. **Resolved by ADR-108 (2026-12-22):** ADR-107 briefly left a
gap — a Rider with no membership could enable sharing, be selected by SOS dispatch's
`findNearbyAroundPoint` (which has never had a membership filter), receive a push/SMS/WhatsApp/
email page, and then be refused by `requireSosAccess()` when trying to view/respond. ADR-108
removed the Rider-membership check from `evaluateSosAccess()` too, so that refusal no longer
happens — see the "SOS Emergency" section below. `/api/riders/nearby` itself is still unaffected
and still membership-gated.

| Route | Method | Notes |
|---|---|---|
| `/api/rider-location/consent` | GET/PUT | `{ enabled: boolean }`. Opt in/out of live location sharing (findable/browsable). **Login only as of ADR-107 — no membership required.** |
| `/api/rider-location/sos-opt-out` | GET/PUT | **New, ADR-045.** `{ enabled: boolean }`. Independent of `consent` above — whether this rider should be paged as an SOS dispatch candidate at all. Defaults `true`. Does not affect `/api/riders/nearby` browsing, only SOS dispatch's candidate pool (`findNearbyAroundPoint`). **Login only as of ADR-107 — no membership required.** |
| `/api/rider-location` | PUT | `{ latitude, longitude }`. Rejected with `409 { error: "SHARING_DISABLED" }` if consent isn't on. Rate-limited (~30/5min). **Login only as of ADR-107 — no membership required.** |
| `/api/riders/nearby` | GET | `?radiusKm=` (default 5, max 50). Self-joins on the caller's own fix as the search center — `409 { error: "SHARING_DISABLED" }` if the caller has no fix on file. **Still membership-required** (`requireMembership()`, unchanged by ADR-107) — a Rider with no membership sees the screen's generic error state with the `MEMBERSHIP_REQUIRED` message, not a crash. |
| `/api/cron/rider-location-cleanup` | GET | Cron-only. Requires `Authorization: Bearer <CRON_SECRET>`. Disables sharing for anyone with no fix in 30+ minutes. |

## Nearby Help / Places (membership required, ADR-016)

| Route | Method | Notes |
|---|---|---|
| `/api/places/nearby` | GET | `?lat=&lng=&type=gas_station\|car_repair\|hospital`. Server-side Google Places (New) call, Redis-cached (~1.1km grid, 10min TTL), rate-limited (10/min). |

## Notifications (auth required)

The in-app feed behind `components/chat/NotificationsTab.tsx` — found live but undocumented
here during the Milestone 8.8 mobile-parity pass (the route was added alongside the
`Notification` model in Milestone 8.1 and never listed afterward).

| Route | Method | Notes |
|---|---|---|
| `/api/notifications` | GET | `{ notifications: NotificationDTO[] }` for the current user, newest first. |
| `/api/notifications` | POST | `{ id }` marks one notification read, or `{ action: "MARK_ALL_READ" }` marks all read. `{ ok: true }`. |

`entity`/`entityId` deep-link conventions: `"Trip"` → the trip's **slug** (fixed in ADR-035;
previously stored the trip's id, which 404'd against the slug-keyed `/trips/[slug]` route on
both platforms — web's `NotificationsTab.tsx` and mobile both build the link straight from
`entityId`), `"sos_alert"` → alert id (`/sos/[id]`), `"sos_session"` → session id (mobile's
`NotificationDeepLinkResolver` resolves this to its `alertId` via `GET /api/sos/sessions/[id]`
before navigating, since there is no session-keyed route — web doesn't deep-link SOS at all,
it links to the SOS dashboard generically), `"conversation"` → conversation id, new in ADR-035
for `NEW_MESSAGE` (mobile links to `/messages/[id]`; web's `NotificationsTab.tsx` has no tap
handler for this entity yet — falls back to no link, same as any other unmapped entity).

## Push Notifications (ADR-016 web, ADR-035 Android)

| Route | Method | Notes |
|---|---|---|
| `/api/notifications/push-token` | PUT/DELETE | `{ token, platform?, deviceId?, deviceName?, appVersion? }` — `platform`/device fields are optional and additive (ADR-035); the existing web caller still sends bare `{ token }` and defaults to `platform: WEB`. PUT upserts by `token` (multi-device support falls out of this for free — one row per device per user) and flips `notificationsEnabled` back to `true`. DELETE removes by `token`. |
| `/api/firebase-config` | GET | Public Firebase Web SDK config, fetched by `public/firebase-messaging-sw.js` at load time (static files can't read `NEXT_PUBLIC_*` env vars). |

Android FCM (ADR-035) reuses this same route and `NotificationService.notify()` choke point —
no separate mobile push API. The `android.notification.channelId`/`priority` FCM fields are set
server-side per `NotificationType` (`communications/domain/push-channel.ts`) so a
background/terminated push lands in the right Android notification channel; the Flutter app
mirrors the same mapping client-side for the foreground case (`push_channels.dart`).

## Membership (auth required)

| Route | Method | Notes |
|---|---|---|
| `/api/membership/active` | GET | `{ membership: UserMembershipDTO \| null, pendingSubscription: UserMembershipDTO \| null }`. `pendingSubscription` is only ever checked (and non-null) when `membership` is `null` — a subscription that's been created but not yet webhook-confirmed charged, so the client can show "payment pending" instead of looking like nothing was attempted. Never implies activation. |
| `/api/membership/plans` | GET | Public. `{ plans: MembershipPlanDTO[] }` — all plans (renter-facing purchase flow uses this, not the admin route). |
| `/api/membership/checkout` | POST | **ADR-097** (narrowed from the original ADR-043 real-order flow, mirroring `/api/partner-membership/checkout`). Body: `{ planId }`. A plan whose server-side `price` is `0` returns `{ razorpayConfigured: false, free: true }` without ever reaching Razorpay. The Rider test account (`TEST_RIDER_PHONE`) returns `{ razorpayConfigured: false, testAccount: true }`. Every other paid-plan request from a real Rider now returns `403 { error: "ONE_TIME_CHECKOUT_DISABLED" }` — Rider membership is yearly-auto-debit-only; see `POST /api/membership/subscription` below. |
| `/api/membership/purchase` | POST | **ADR-097** (narrowed the same way). A free plan activates immediately with no payment step. The Rider test account activates without a verified payment (any client-sent `paymentId`/`razorpayPaymentId` is recorded; otherwise a generated `DUMMY-TEST-ACCOUNT-` one). Every other paid-plan request — even a real, signature-verified Razorpay payment — returns `403 { error: "ONE_TIME_PURCHASE_DISABLED" }`; a paid Rider membership only ever activates via the subscription webhook (`MembershipService.recordRecurringCharge`). **ADR-058**: on a successful free/test-account activation, fires the DLT-approved "BIKIE_Sub" SMS confirmation (fire-and-forget) — Rider-only, never sent for a Service Provider membership purchase. |
| `/api/admin/membership/plans` | GET/POST | Role: ADMIN. Same shape as above but includes inactive plans and allows creation. |
| `/api/admin/membership/plans/[id]` | PATCH/DELETE | Role: ADMIN |
| `/api/admin/membership/subscriptions` | GET | Role: ADMIN. Every Rider who has (or has ever had) a Razorpay-backed yearly subscription, most recent first — mirrors `/api/admin/partner-membership/subscriptions`. Sourced from `UserMembership` rows directly, not invoices, so a subscription created but never charged (a missed webhook) still shows up. Cancelling a row uses the existing `/api/admin/partner-membership/subscriptions/cancel` (account-type-agnostic). |

## Partner (Service Provider) Membership — ADR-051, separate from Rider Membership above

A Service Provider's own membership — different plans/pricing, admin-managed, gates
`evaluatePartnerCapability` instead of the Rider `MembershipPort`. Same shapes/semantics as the
Membership routes above, mirrored against `PartnerMembershipPlan`/`PartnerMembership` instead of
`MembershipPlan`/`UserMembership` — only the differences are called out below.

| Route | Method | Notes |
|---|---|---|
| `/api/partner-membership/active` | GET | Auth required (session only — no `accountType`/capability check, deliberately: this is what lets any `/partner/**` page ask "does this account have an active membership" before it necessarily has one). `{ membership: PartnerMembershipDTO \| null }` |
| `/api/partner-membership/plans` | GET | Public. `{ plans: PartnerMembershipPlanDTO[] }` — **ADR-056**: the live offering is one active plan, "Service Provider Membership", ₹99/`durationDays: 30`. The `legacy-free-partner-plan` row from `20260811100000_partner_membership_model`'s backfill (`price: 0`, 100-year duration) still exists and its grandfathered `PartnerMembership` rows stay valid, but it's `isActive: false` so it no longer appears here or is purchasable by a new signup. |
| `/api/partner-membership/checkout` | POST | Body: `{ planId }`. A plan whose server-side `price` is `0` (free tier) returns `{ razorpayConfigured: false, free: true }` without ever reaching Razorpay — the client purchases directly with no payment step. Otherwise identical to `/api/membership/checkout`, including the ADR-069 `503 { error: "PAYMENTS_UNAVAILABLE" }` production gate (a free plan is checked first and is never gated). |
| `/api/partner-membership/purchase` | POST | Same two body shapes as `/api/membership/purchase`, plus: if the resolved plan's server-side `price` is `0`, the membership activates immediately regardless of what the client sent (never a client-asserted "this is free" flag). **ADR-069**: same idempotent-replay, `409 ALREADY_ACTIVE_MEMBERSHIP` (the free-tier "Activate" path hits this guard too), and production `503 PAYMENTS_UNAVAILABLE` behavior as the Rider route. |
| `/api/admin/partner-membership/plans` | GET/POST | Role: ADMIN. |
| `/api/admin/partner-membership/plans/[id]` | PATCH/DELETE | Role: ADMIN. |

## Recurring Subscriptions (real Razorpay Subscription, AutoPay mandate)

Alongside the one-time checkout/purchase routes above, both account types can also start a real
Razorpay Subscription instead: Rider ₹149/**year** (`RAZORPAY_RIDER_MEMBERSHIP_PLAN_ID`), Service
Provider ₹99/**month** (`RAZORPAY_SP_MEMBERSHIP_PLAN_ID`) — two separate Razorpay Plans, never
shared, never mixed billing cycles. A membership only activates on the webhook-confirmed
`subscription.charged`/`activated` event, never on subscription creation alone. One shared
`/api/webhooks/razorpay` handler processes both account types' events (`subscription.activated`/
`charged`/`pending`/`halted`/`cancelled`/`completed`), routing to `UserMembership` or
`PartnerMembership` via `SubscriptionWebhookRouter.resolveAccountType` (looks up which table owns
the Razorpay subscription id). `startSubscription` on both services shares the same stale-
subscription retry logic: an existing open subscription is only replaced if Razorpay itself
confirms (live `paid_count`) zero charges and a non-terminal status; a verify failure fails safe
(blocks, touches nothing) rather than guessing.
For the Service Provider only, a previously-paid subscription is also replaced when Razorpay
reports it `halted` (cancelled first) or already ended (ADR-115). The webhook answers **500** when
processing an event fails, after releasing the event's dedup claim, so Razorpay re-delivers it;
400 for a bad signature or body; 200 otherwise (ADR-115).

| Route | Method | Notes |
|---|---|---|
| `/api/membership/subscription` | POST | Body: `{ planId }`. Rider-only. Creates a Razorpay Subscription against `RAZORPAY_RIDER_MEMBERSHIP_PLAN_ID`; returns the hosted AutoPay authorization page URL. Existing one-time `UserMembership` rows are untouched — this is an additive option, never an automatic conversion. |
| `/api/membership/subscription/cancel` | POST | Rider-only. Cycle-end cancellation — the mandate stops renewing but the current paid period runs out normally; never an immediate/retroactive cancel. |
| `/api/partner-membership/subscription` | POST | Same shape, Service-Provider-only, against `RAZORPAY_SP_MEMBERSHIP_PLAN_ID`. |
| `/api/partner-membership/subscription/cancel` | POST | Same cycle-end semantics, Service-Provider-only. |
| `/api/admin/partner-membership/subscriptions/reconcile` | POST | Role: ADMIN. Body: `{ razorpaySubscriptionId }`. Account-type-agnostic (despite the URL, which predates the Rider side) — resolves which account type owns the id, replays any paid invoices BIKIE is missing through the same `recordRecurringCharge` path the webhook uses. Idempotent, safe to re-run. Response includes `accountType`. |
| `/api/admin/partner-membership/subscriptions/cancel` | POST | Role: ADMIN. Same account-type resolution as reconcile above; admin-initiated cycle-end cancellation. |
| `/api/admin/partner-membership/subscriptions` | GET | Role: ADMIN. **Service-Provider-only, not yet generalized to Riders** — listing Rider subscriptions wasn't part of the scope that added the Rider side. |

## Membership billing / invoices — ADR-070

One immutable `MembershipInvoice` per membership activation (both account types), with a
purchase-time snapshot of amount/currency/plan/duration/membership-window/payer identity — a
later admin change to a plan never alters a historic invoice. Every route is scoped to
`session.user.id`; a client-supplied user id is never accepted.

| Route | Method | Notes |
|---|---|---|
| `/api/billing/history` | GET | Auth required. `{ invoices: InvoiceSummaryDTO[] }` — the caller's own membership payments, newest first, covering both account types (invoices from before an account-type change are still theirs). |
| `/api/billing/invoices/[id]` | GET | Auth required. `{ invoice: InvoiceDetailDTO }`. **`404` for both a non-existent id and an id belonging to another user** (`getInvoice` returns `null` in both cases) — invoice ids can't be probed by swapping the path segment. |
| `/api/billing/invoices/[id]/receipt` | GET | Auth required. Same invoice as an inline, printable **`text/html`** document (browser "Save as PDF"; opens in a mobile webview). Same ownership rule — a missing / someone-else's id is a plain `404`. No PDF library, no stored file — rendered on demand from the stored snapshot. |

Invoice creation is a side effect of `POST /api/membership/purchase` / `POST /api/partner-membership/purchase` (after activation, before the confirmation SMS). It is idempotent — a replayed `/purchase` yields the existing membership **and** its existing single invoice. The Rider "BIKIE_Sub" confirmation SMS fires once, after the invoice is written, and stamps `MembershipInvoice.confirmationSmsSentAt` only on a non-failing send. Service Provider purchases get an invoice but no SMS (ADR-058); a free-tier activation gets a `₹0` invoice.

## Referrals (auth required)

| Route | Method | Notes |
|---|---|---|
| `/api/referrals/me` | GET | Returns (and lazily creates) the caller's referral code, plus who they've referred. |
| `/api/referrals/link` | POST | `{ code }` — links the caller as referred by the code owner. Tracking only, no auto-reward. |

## Legal Terms & Consent (ADR-090)

Legal documents (Terms & Conditions, Privacy Policy, User Agreement) are versioned and managed only
from the web Admin Dashboard. Every edit is a new immutable version (`DRAFT → PUBLISHED → ARCHIVED`).

**Signup consent is enforced server-side**, not by these routes: the account-creating call
(`POST /api/auth/phone-number/verify` for a brand-new number — or any other Better Auth account
creation) must carry two headers, checked by the `user.create` database hook in
`packages/auth/src/server.ts`:

| Header | Value |
|---|---|
| `x-legal-consent-versions` | Comma-separated version ids — must equal `versionIds` from `GET /api/legal/current` exactly. |
| `x-legal-consent-account-type` | `RIDER` \| `SERVICE_PROVIDER` — recorded on the acceptance snapshot only; authorizes nothing. |

Missing → `400 { code: "LEGAL_CONSENT_REQUIRED", message }`. Any other set (e.g. a version published
since the user loaded the page) → `409 { code: "LEGAL_VERSION_OUTDATED", message }` — re-fetch and ask
again. No account is created in either case. If the acceptance rows can't be written, the new account
is deleted again and the call fails (`500 LEGAL_CONSENT_NOT_RECORDED`).

| Route | Method | Notes |
|---|---|---|
| `/api/legal/current` | GET | Public, `no-store`. `{ documents: CurrentLegalDocumentDTO[], terms, privacy, userAgreement, versionIds }` — every currently published version (`documentId, type, title, versionId, version, content, publishedAt`). `content` is plain text: `# `/`## ` lines are headings, blank lines separate paragraphs. |
| `/api/legal/status` | GET | Session. `{ requiresConsent, pending: CurrentLegalDocumentDTO[], accepted: [{ type, versionId, versionNumber, acceptedAt }] }` — `pending` = current versions this user has not accepted. Never infers acceptance. |
| `/api/legal/accept` | POST | Session. `{ versionIds: string[] }` — re-consent to newly published versions. Appends `RECONSENT` acceptance rows; earlier rows are untouched. `409 LEGAL_VERSION_OUTDATED` if any id is not a current published version. |

## Account Type Request (auth required, ADR-053)

"I picked the wrong account type at signup" support ticket — Profile → Help & Support. `User.accountType` is never self-service; it's set once at registration (`PATCH /api/user/complete-phone-signup`, only within a short window of account creation) and otherwise changed only by an admin approving a request here (see the admin table above). **ADR-055**: every one of those write paths also sets `User.role` in the same statement (`SERVICE_PROVIDER → PARTNER`, `RIDER → RENTER`, `ADMIN` preserved) and then calls `refreshCachedUserSessions` so the caller's session doesn't keep routing by the old value.

| Route | Method | Notes |
|---|---|---|
| `/api/account-type-requests` | GET | The caller's own requests, newest first. `{ requests: AccountTypeChangeRequestDTO[] }`. |
| `/api/account-type-requests` | POST | `{ requestedType: "RIDER" \| "SERVICE_PROVIDER", reason, supportingInfo? }`. `400 SAME_TYPE` if `requestedType` matches the caller's current `accountType`; `409 ALREADY_OPEN` if a `PENDING`/`MORE_INFORMATION_REQUIRED` request already exists — one open request per user at a time. |

## Messaging (auth required)

Real-time delivery is Upstash Redis-backed SSE for web (see below); the REST surface
underneath is plain polling-friendly JSON, which is what the Flutter app consumes (polling
every 6s, tightened to 3s for an open Ride Room thread — no SSE client, see ADR-011 in
`.docs/DECISIONS.md`). `Message` content is encrypted at rest (AES-256-GCM,
`lib/message-crypto.ts`) and decrypted transparently by every route below.

| Route | Method | Notes |
|---|---|---|
| `/api/conversations` | GET | Caller's conversations, `{ conversations: ConversationDTO[] }` |
| `/api/conversations` | POST | `{ otherUserId, subject? }` — get-or-create a conversation. Returns `{ conversation }`. |
| `/api/conversations/[id]/messages` | GET | `{ messages: MessageDTO[] }`. 404 if the caller isn't a participant. |
| `/api/conversations/[id]/messages` | POST | `{ content?, replyToId?, attachments? }` (needs at least one of `content`/`attachments`). Rate-limited (30/min). Returns `{ message }`. ADR-065: `404` (not a distinguishable 403, so probing an id can't confirm it exists) if the caller isn't a participant; `403 { error: "LOCKED" }` if the conversation is locked; `403 { error: "MUTED" }` if the sender is muted. |
| `/api/conversations/[id]/typing` | POST | `{ isTyping }` — broadcast-only (SSE `typing` event to other participants); no polling-friendly way to *read back* others' typing state, so the Flutter app can send but not display incoming typing indicators. |
| `/api/conversations/[id]/read` | POST | `{ upToMessageId }` — marks the caller's read receipt up to that message. |
| `/api/messages/[id]` | PATCH | `{ content }` — edit the caller's own message. 403 if not the sender. Returns `{ message }`. |
| `/api/messages/[id]` | DELETE | True erasure (nulls ciphertext/content), not soft-delete. 403 if not the sender. Returns `{ message }`. |
| `/api/messages/[id]/react` | POST | `{ emoji }` — add a reaction. `{ ok: true }`. |
| `/api/messages/[id]/react` | DELETE | `?emoji=` — remove the caller's own reaction. `{ ok: true }`. |
| `/api/sse` | GET | Cookie-session-based (uses `getServerSession()` directly, not the shared `requireSession()` helper — bearer-token compatibility not yet verified for this route). Opens a `text/event-stream` connection; emits `connected`/`heartbeat`/`new_message`/`message_edited`/`message_deleted`/`reaction_added`/`reaction_removed`/`message_read`/`typing`/SOS events. Not used by the Flutter app. |

## Ride Room (Organizer + Approved Riders + Admin only, ADR-011)

The collaboration hub for an approved ride, gated by one shared guard
(`assertRideRoomAccess`) on every route below. `role` in the room response (`ORGANIZER` /
`MEMBER` / `ADMIN`) tells the client whether to show manage affordances — only
`ORGANIZER`/`ADMIN` can post announcements or edit the meeting point/emergency contacts;
`MEMBER` is read-only on those. Backend is typecheck-clean but not live-tested (see
`.docs/FEATURES.md` §4); web has no shipped UI for this yet — the Flutter Ride Room screen
is the first UI consuming it.

| Route | Method | Notes |
|---|---|---|
| `/api/trips/[slug]/room` | GET | `{ room: RideRoomDTO }` — conversationId, role, isLocked, meeting point/lat/lng, emergency contacts. 404 `NOT_STARTED` if no one's been approved yet. |
| `/api/trips/[slug]/room/announcements` | GET/POST | `{ announcements: AnnouncementDTO[] }` / `{ content }` → `{ announcement }`. POST is manage-only. |
| `/api/trips/[slug]/room/announcements/[id]` | DELETE | Manage-only. `{ success: true }`. |
| `/api/trips/[slug]/room/meeting-point` | PATCH | `{ meetingPoint?, meetingLat?, meetingLng? }` — manage-only; posts a system message to the room's chat on change. |
| `/api/trips/[slug]/room/emergency-contacts` | GET/PATCH | `{ contacts: EmergencyContactDTO[] }` / `{ contacts }` (max 10, `{name, phone, relation}` each). PATCH is manage-only. |
| `/api/trips/[slug]/room/media` | GET | `?type=IMAGE\|DOCUMENT`. `{ media: MediaItemDTO[] }` — a filtered view over message attachments already shared in the room's chat, not a separate upload surface. |

There is no dedicated "members" route — the room's real member list is the same
`ConversationDTO.participants` returned by `GET /api/conversations` (filter to the room's
`conversationId`); `TripDetailDTO.members` exists in the type but is never populated by
`TripService.getBySlug`, so don't rely on it.

## User

| Route | Method | Notes |
|---|---|---|
| `/api/user/phone` | PATCH | `{ phone }` — update the caller's phone number (used for SOS profile completeness). `{ success: true }` |
| `/api/user/delete-account` | POST | **ADR-098.** Self-service deletion, always scoped to the caller (`session.user.id`, never a client-supplied id). Blocked `409 { error: "ACTIVE_SUBSCRIPTION" }` while a Rider or Service Provider Razorpay Subscription is still genuinely auto-renewing (verified live against Razorpay, not just the local flag) — cancel auto-renewal first. `503 { error: "COULD_NOT_VERIFY_SUBSCRIPTION" }` if that live check itself fails. On success: `{ ok: true, anonymized: boolean }` — hard-deleted if nothing else references the account, anonymized in place otherwise (same mechanics `DELETE /api/admin/users/[id]` uses). |
| `/api/trips/mine` | GET | `{ organized: TripSummaryDTO[], joined: TripSummaryDTO[] }` |

## Admin (role: ADMIN)

| Route | Method | Notes |
|---|---|---|
| `/api/admin/overview` | GET | `{ stats: AdminOverviewStatsDTO }` |
| `/api/admin/users` | GET | |
| `/api/admin/users/[id]` | PATCH/DELETE | Update role / delete user. **ADR-098**: `DELETE` now best-effort cancels (immediately, not cycle-end) any open Rider/Service Provider Razorpay Subscription before deleting — a cancel failure never blocks the deletion itself, only logged. |
| `/api/admin/partners` | GET | `{ partners: AdminPartnerRowDTO[] }` — now includes `verificationStatus` (ADR-046b), not a boolean. |
| `/api/admin/partners/[id]` | GET | ADR-046b. `AdminPartnerDetailDTO` — full profile, owning user, and `AuditLog`-backed verification history. |
| `/api/admin/partners/[id]` | PATCH | ADR-046b, **replaces** the old `{isVerified: boolean}` toggle. Body: `{ action: "APPROVE" \| "REJECT" \| "REQUEST_INFO" \| "SUSPEND" \| "RESTORE", reason? }` (`reason` required for every action except `APPROVE`). Validated state transition — `409 { error: "INVALID_TRANSITION" }` if illegal for the current status. Notifies the applicant (`NotificationService`) and audit-logs (`{action}_PARTNER_APPLICATION`). |
| `/api/admin/partners/[id]/type` | PATCH | ADR-051. Body: `{ type }` (`PartnerType` enum) — sets/changes a provider's service category, kept separate from the verification-decision route above. Audit-logs `UPDATE_PARTNER_TYPE`. |
| `/api/admin/partner-membership/plans(/[id])` | see Partner Membership above | |
| `/api/admin/account-type-requests` | GET | ADR-053. `?status=` filters (omit for all). `{ requests: AccountTypeChangeRequestDTO[] }`. |
| `/api/admin/account-type-requests/[id]` | GET | ADR-053. Single request detail. |
| `/api/admin/account-type-requests/[id]` | PATCH | ADR-053. Body: `{ decision: "APPROVED" \| "REJECTED" \| "MORE_INFORMATION_REQUIRED", adminRemarks? }` (`adminRemarks` required for everything except `APPROVED`). `APPROVED` atomically flips `User.accountType` — the only non-registration path that ever changes it, never a self-service switch. Notifies the applicant and audit-logs `{decision}_ACCOUNT_TYPE_REQUEST`. |
| `/api/admin/bikes` | GET/POST | |
| `/api/admin/bikes/[id]` | PATCH/DELETE | |
| `/api/admin/bikes/[id]/visibility` | PATCH | ADR-116. `{ hidden: true, reason }` (3–300 chars, shown to the owner) or `{ hidden: false }` (409 `NOT_HIDDEN` if it isn't hidden; shows it as `LIVE`). Audit-logged `HIDE_BIKE`/`UNHIDE_BIKE`. GET `/api/admin/bikes` rows carry `listingStatus`, `hiddenReason` and a `visibility` that now also reports `HIDDEN_BY_ADMIN`, `PAUSED`, `DRAFT`, `HIDDEN_DOCUMENT_EXPIRED`. |
| `/api/admin/bikes/[id]/documents` | GET | ADR-116. Any bike's papers with 5-minute links; each read is audit-logged `VIEW_BIKE_DOCUMENTS`. |
| `/api/admin/bike-models` | GET/POST | ADR-120. GET: `{ models: BikeModelDTO[] }`, the whole shared list including switched-off models. POST `{ brand, name, category, engineCc?, fuelType?, transmission?, imageUrl? }` (`category` is a `BikeCategory` type, e.g. `SCOOTER`, `COMMUTER`; `imageUrl` is the model's one common photo, an https link from `POST /api/upload`, `""` or null for none) → 201 `{ model }`; 409 `DUPLICATE` (same brand + name); 400 bad body. Rate limited (60/min); audit-logged `CREATE_BIKE_MODEL`. |
| `/api/admin/bike-models/[id]` | PATCH | ADR-120. Any of the POST fields plus `isActive` (`false` switches a model off: gone from providers' pickers, bikes already using it keep it; nothing is deleted). `imageUrl` sets, replaces (`https://…`) or removes (`""`/null) the model's common photo; every listing of the model without its own photo shows the change at once. `{ model }`; 404 `NOT_FOUND`, 409 `DUPLICATE`, 400 bad body. Rate limited; audit-logged `UPDATE_BIKE_MODEL`. |
| `/api/admin/bookings` | GET | |
| `/api/admin/bookings/[id]` | GET/PATCH/DELETE | ADR-119 GET: `{ booking: AdminBookingDetailDTO }` — the booking with rider and owner (name, email, phone), licence number, timeline, money, the extra cost and note, and both readings (odometer, fuel, note; no photos). Writes a `VIEW_BOOKING_DETAIL` audit entry; 404 (no audit) if missing. PATCH/DELETE: update status / delete. |
| `/api/admin/trips` | GET | List all trips (any status), with organizer |
| `/api/admin/trips/[id]` | PATCH/DELETE | Update title/description/seatsTotal/dates/status (e.g. set `CANCELLED` to cancel a ride) / delete |
| `/api/admin/groups` | GET/POST | List/create Groups (`GroupType: COMMUNITY \| CLUB`); create auto-generates a unique slug and adds the chosen owner as an `OWNER` `GroupMember` |
| `/api/admin/groups/[id]` | PATCH/DELETE | Update / delete a Group |
| `/api/admin/testimonials` | GET/POST | |
| `/api/admin/testimonials/[id]` | PATCH/DELETE | |
| `/api/admin/membership/plans(/[id])` | see Membership above | |
| `/api/admin/referrals` | GET | |
| `/api/admin/audit-logs` | GET | |
| `/api/admin/export` | GET | `?type=users\|bookings\|partners` — streams a CSV download |
| `/api/admin/reports` | GET | ADR-076. `?range=today\|yesterday\|last7\|last30\|thisMonth\|lastMonth\|thisYear\|custom` (`&from=&to=` for `custom`). `{ report: AdminRevenueReportDTO }` — revenue rolling windows + range-scoped, by account type / plan / status, live membership summary, daily time series. Read entirely from the `MembershipInvoice` ledger (ADR-070) — snapshot amounts, never recomputed from a plan's current price. |
| `/api/admin/transactions` | GET | ADR-076. Server-side paginated (`page`, `pageSize`≤100), `sort=newest\|oldest`, filters `accountType`, `status` (`PAID\|REFUNDED`), `planId`, `from`/`to` (on `paidAt`), `search` (receiptNo / customerName / customerPhone / razorpay payment+order id / paymentId). `{ transactions: AdminTransactionDTO[], total, page, pageSize, totalPages, facets: { plans } }`. |
| `/api/admin/transactions/[id]` | GET | ADR-076. `{ transaction: AdminTransactionDTO }` or 404. |
| `/api/admin/transactions/export` | GET | ADR-076. Same query params as the list route (pagination ignored) — streams a CSV of the filtered set, capped at `MAX_ADMIN_CSV_ROWS`. |
| `/api/admin/email` | POST | `{ to, subject, html }` — send via the email gateway |
| `/api/admin/sms` | POST | `{ to, message }` — send via the SMS gateway |

### Legal / Terms (role: ADMIN — ADR-090, consumed by `/admin/legal`)

| Route | Method | Notes |
|---|---|---|
| `/api/admin/legal` | GET | `{ documents: LegalDocumentOverviewDTO[] }` — per document: current version (number, publishedAt, acceptanceCount), open draft, version count, last updated. |
| `/api/admin/legal/[type]/versions` | GET | `type` = `TERMS_AND_CONDITIONS` \| `PRIVACY_POLICY` \| `USER_AGREEMENT`. Full history, newest first, with acceptance counts. |
| `/api/admin/legal/[type]/versions` | POST | `{ content? }` — starts the next version number as a `DRAFT` (content defaults to the current published text). One draft per document: `409 { error: "DRAFT_EXISTS", draftId }`. Audit: `LEGAL_DRAFT_CREATED`. |
| `/api/admin/legal/versions/[id]` | GET | `LegalVersionDetailDTO` — any status, full content, created/published/archived timestamps + admins, acceptance count. |
| `/api/admin/legal/versions/[id]` | PATCH | `{ content }` — `DRAFT` only; published/archived → `409 NOT_DRAFT` (also enforced by a DB trigger). |
| `/api/admin/legal/versions/[id]` | DELETE | Discards a `DRAFT` only; published/archived versions can never be deleted (`409 NOT_DRAFT`). Audit: `LEGAL_DRAFT_DISCARDED`. |
| `/api/admin/legal/versions/[id]/publish` | POST | One transaction: lock document → archive previous `PUBLISHED` → publish draft → move `currentVersionId`. `409 NOT_DRAFT`, `400 EMPTY_CONTENT`, `409 CONFLICT` (concurrent publish lost). Existing acceptances are not changed. Audit: `LEGAL_VERSION_PUBLISHED`. |
| `/api/admin/legal/acceptances` | GET | Compliance search. `?search` (name/phone/email/user id), `accountType`, `documentType`, `version`, `from`, `to` (dates, inclusive), `page`, `pageSize` (≤100). `LegalAcceptancePageDTO`. |

### Moderation (role: ADMIN — Milestone 8.6/8.6b, consumed by `/admin/moderation`)

| Route | Method | Notes |
|---|---|---|
| `/api/admin/moderation/reports` | GET | `?status=&targetType=` filters; `{ reports: ReportDTO[] }` |
| `/api/admin/moderation/reports/[id]` | PATCH | `{ status, resolutionNote? }` |
| `/api/admin/moderation/users/[id]/warn` | POST | `{ reason, reportId? }` |
| `/api/admin/moderation/users/[id]/mute` | POST | `{ reason, durationHours, reportId? }` |
| `/api/admin/moderation/users/[id]/suspend` | POST | `{ reason, durationHours, reportId? }` |
| `/api/admin/moderation/users/[id]/ban` | POST | `{ reason, reportId? }` |
| `/api/admin/moderation/users/[id]/restore` | POST | `{ reason? }` — clears WARNED/MUTED/SUSPENDED/BANNED back to ACTIVE |
| `/api/admin/moderation/messages/[id]` | DELETE | `{ reason, reportId? }` — true erasure (nulls ciphertext/content) |
| `/api/admin/moderation/conversations` | GET | `?page=` paginated (25/page); `{ conversations: ModerationConversationSummaryDTO[], total, page, pageSize }` |
| `/api/admin/moderation/conversations/[id]` | DELETE | `{ reason }` |
| `/api/admin/moderation/conversations/[id]/lock` | POST | `{ locked, reason }` |

All admin mutation routes (CREATE/UPDATE/DELETE) write an `AuditLog` entry via
`logAdminAction()`. Moderation routes additionally write a `ModerationAction` row (see
ADR-011) as the trust-and-safety-specific audit trail.

## Conventions

- List endpoints accept `limit`/`page` and are `revalidate`-cached where the data
  changes rarely (categories, destinations, bikes search/detail, bike reviews).
- All DTOs live in `packages/types`; Prisma types never leak past the repository layer.
- **Response envelope**: success responses are a raw, resource-named JSON object —
  plural key for collections (`{ bikes: [...] }`), singular key for a single/created
  resource (`{ booking: {...} }`), or a bare `{ success: true }` for mutations with no
  payload to return. `GET /api/bikes` is the one exception, returning
  `{ bikes, total, page, pageSize }` unwrapped at the top level.
- **Errors**: `{ error: string }` for 401 (`"Unauthorized"`), 403 (`"Forbidden"`, or
  `{ error: "MEMBERSHIP_REQUIRED", message }` for the membership gate), and 404; or
  `{ error: ZodFlattenedError }` (`{ formErrors: string[], fieldErrors: {...} }`) for 400
  validation failures.
- **Contract headers** (optional helpers in `apps/web/lib/api-contract.ts`): `x-request-id`,
  `x-api-version: v1`, and when sunsetting an operation `Deprecation` / `Sunset` /
  `Link: <…>; rel="successor-version"`.
- **OpenAPI / inventory**: `.docs/openapi/` (`auth-matrix.md`, `facade-registry.md`).
