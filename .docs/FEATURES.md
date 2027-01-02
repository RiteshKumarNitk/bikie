# BIKIE — Features

A numbered, indexed section per feature. When a new feature is introduced, add a new section
here instead of creating another Markdown file (see `AGENTS.md`'s future-feature workflow).

Each section covers: purpose, roles/permissions, business rules, functional workflow, web +
mobile implementation, relevant API endpoints, DB dependencies, edge cases, integration
dependencies, and related ADRs (see `.docs/DECISIONS.md` for the full reasoning behind any ADR
cited here — this file states current behavior, not history).

## Index

1. [Authentication & Account Types](#1-authentication--account-types)
2. [Bike Rental Marketplace](#2-bike-rental-marketplace)
3. [Rides / Community](#3-rides--community)
4. [Ride Rooms & Messaging](#4-ride-rooms--messaging)
5. [SOS Emergency System](#5-sos-emergency-system)
6. [Service Provider (Partner) Platform](#6-service-provider-partner-platform)
7. [Membership & Billing](#7-membership--billing)
8. [Notifications](#8-notifications)
9. [Admin Dashboard & Moderation](#9-admin-dashboard--moderation)
10. [Referrals](#10-referrals)
11. [Nearby Riders & Location Sharing](#11-nearby-riders--location-sharing)
12. [Legal & Consent](#12-legal--consent)
13. [Rider Community Groups](#13-rider-community-groups)
14. [Mechanic Marketplace](#14-mechanic-marketplace)

---

## 1. Authentication & Account Types

**Purpose**: identify users and route them to the correct experience for one of three account
types.

**Roles**: `RENTER` (Rider), `PARTNER` (Service Provider), `ADMIN`. One account = one type;
switching type is an explicit, approved request flow, not a self-service toggle (superseded
"dual-mode" model, ADR-053).

**Business rules**:
- Better Auth session, cookie-based on web, bearer-token on mobile.
- Mobile app surfaces Rider and Service Provider only — no Admin login, no WhatsApp channel in
  the UI (ADR-071).
- Signup requires accepting the current versioned legal terms (§12) — enforced server-side in
  Better Auth's `user.create` hook, not just client-side (ADR-091).
- Account-type-change requests go through an explicit admin-approved request record, not a
  direct field flip.
- A small, env-var-gated OTP bypass exists for store-review accounts only, production-capable but
  inert unless explicitly enabled, and scoped to non-privileged accounts (ADR-072).

**Workflow**: sign up (email/phone + OTP via MSG91, or email/password on web) → accept legal
terms → land on role-specific home (Rider: SOS-only home, ADR-090; Service Provider: dashboard
with Requests/Fleet/Availability tabs; Admin: web-only dashboard). A fresh mobile install opens on
`/welcome` (pick Rider or Service Provider), then defaults to `/signup`, not `/login` (ADR-106,
2026-12-22, superseding ADR-014's `/welcome` → `/login` routing) — the "Already have an account?
Log in" link remains for a returning user.

**Web implementation**: `apps/web/app/(auth)/*`, Better Auth config in `packages/auth`.
**Mobile implementation**: `apps/mobile/lib/features/auth/*`, token storage via secure storage,
`UserModel.fromJson` throws on an unrecognized account type rather than silently defaulting to
Rider (ADR-082).

**API endpoints**: Better Auth's own `/api/auth/*` routes; `POST /api/auth/account-type-change`
(request), admin approval routes under `/api/admin/account-type-requests`.

**DB dependencies**: `User`, `Session`, `Account` (Better Auth tables), `AccountTypeChangeRequest`,
`UserConsent` (§12).

**Mobile routing after login**: the app's `GoRouter` (`core/router/app_router.dart`) is created
once; session changes only re-run its redirect (`refreshListenable`). Login/Signup set
`authFlowInProgressProvider` while they finish post-login steps, so they are not redirected away
mid-flow: Signup applies the chosen account type, then opens Rider onboarding (has "Skip for now")
or Service Provider onboarding; Login can show the "already registered as …" step. Profile hides the
phone-signup placeholder email (`phone-…@bikie.local`) and a name that is just the phone number.

**Mobile Profile screen (2026-12-30).** A header card shows the photo (`user.image`, initial or
icon underneath if it fails to load), the name, the registered mobile number (`user.phoneNumber`,
the login number, formatted `+91 98765 43210`, read-only) and any real email, with one "Edit
profile" button (Rider Details for a Rider, Business Profile for a Service Provider). Below it,
grouped sections: Account (details, membership, payment history), Explore/More, Notifications,
Help & legal. The old editable "Phone number" field read `user.phone`, a separate optional contact
column the session never carries, so it was always blank; it now appears only for an account with
no registered mobile (labelled "Contact number"). Rider Details and the Business Profile form no
longer prefill the name field with the phone number a phone signup starts with (it looked filled in,
was saved unchanged, and Profile kept saying "Add your name"). The Business Profile form, the first
screen a new Service Provider sees after login, now starts with "Business mobile" set to the
account's login number (10 digits) and "Business email" set to the account's email unless it is the
phone-signup placeholder; a saved profile's own values win. Both stay required and editable.

**Toasts.** `showAppToast` closes itself after 4 seconds; "Dismiss" closes it early. Flutter 3.35+
keeps a SnackBar with an action on screen until tapped (`persist` defaults to `action != null`), so
the helper sets `persist: false`; the location "Open Settings" and SOS "Subscribe" SnackBars do the
same (6 seconds).

**App updates from Google Play (ADR-121).** On launch and on every return to the foreground, a
release build installed from Google Play asks Play whether a newer release is live
(`in_app_update`). A normal update downloads in the background and then offers "Restart"; an update
rolled out with in-app update priority 4–5, or one the user has ignored for 7 days, uses Play's
full-screen update flow. Sideloaded APKs, debug builds and iOS skip the check. Only testable with a
build installed from a Play testing track.

**Edge cases**: unrecognized/legacy account-type values now fail loudly instead of silently
becoming Rider (ADR-082); store-review bypass must never activate without the operator explicitly
setting its env vars. The post-login `?next=` redirect is validated against a same-origin,
path-only allowlist (`safeNextPath()`) before use — it used to go straight to
`window.location.href` unchecked, a confirmed open redirect (ADR-111).

**Integration dependencies**: MSG91 (OTP SMS), SMTP/Resend (email link where used).

**Related ADRs**: 007, 013-015, 017, 019, 046-051, 053, 055, 072, 082, 089, 091, 097, 106, 111.

---


**Session lifetime and logout (ADR-102).** Sessions last 365 days and slide forward with use (refreshed at most once a
day), so a user stays signed in until they log out, stored in Postgres with Upstash Redis as a cache. MSG91 widget logins are accepted only
when MSG91's verify reply names the same phone number. The mobile app signs out only on a 401 for
the token it currently holds; if the server can't be reached at launch it shows a Retry screen and
keeps the session.

## 2. Bike Rental Marketplace

**Purpose**: Riders browse and book motorcycles listed by Service Providers; Service Providers
manage their fleet.

**Roles**: Rider books; Service Provider lists/manages bikes and approves/responds to bookings;
Admin can hide a listing (there is no approval step, ADR-116).

**Business rules**: a bike must belong to a verified Service Provider; booking windows cannot
overlap for the same bike; reviews are only postable after a completed booking; wishlist is
per-Rider.

**Workflow**: Service Provider lists a bike (picks the model from BIKIE's shared list, uploads no
photos — riders see the model's common photo or the category icon; availability calendar) →
Rider searches/filters (optionally by pickup/return time) → Rider picks times, sees the price and
ticks the licence box → instant bikes confirm at once, others wait up to 2 hours for the shop to
accept (else cancelled automatically) → Rider sees the shop address → pickup, pay at the shop →
return → Rider reviews.

**Web implementation**: `apps/web/app/(dashboard)/bikes/*`, `apps/web/app/(dashboard)/bookings/*`.
**Mobile implementation**: browse/detail/booking screens under `apps/mobile/lib/features/bikes/*`
and `.../bookings/*`.

**Rider bike list (mobile)**: the Bikes tab has a city picker ("All cities" + every city that has
bikes, from `GET /api/bikes/cities`, case/spacing variants merged). The picked city is saved on the
device and the tab opens on it next time; it is sent as `city` (exact, case-insensitive), separate
from the free-text `location` search. The list loads 12 bikes a page and appends the next page on
scroll or "Load more bikes" (before 2026-12-13 only the first 12 bikes were ever shown). Riders
have no stored home city, so there is no automatic city on first open.

**Who riders see (since 2026-12-13, owner decision)**: bikes with no owner or an admin owner, and
bikes of Service Providers who are not SUSPENDED and have an active Service Provider membership
(`publicBikeWhere` in `bike.repository.ts`). Bikes of suspended or unpaid providers are hidden
from search, featured, the city list, destination pages and bike detail, and can't be booked; they
come back as soon as the plan is renewed or the suspension is lifted. The provider's own My bikes
list is not filtered. No migration (relation filter, not a `Bike` column).

**Listing status (ADR-116, rental Phase 1)**: every bike is `DRAFT`, `LIVE`, `PAUSED` or `HIDDEN`
(existing bikes are `LIVE`). Riders only see and book `LIVE` bikes that have no expired
insurance, PUC or permit, on top of the provider rule above.
- *Owner (mobile My bikes)*: the add/edit form has four steps (Bike → Details → Rules → Review).
  The Bike step picks the company and then the model from BIKIE's shared list (ADR-120), which
  fills name, brand, category and the usual engine, fuel and gears; "Other" lets the owner type
  the company and model and pick the category. No photos are uploaded; under the model the form
  shows the photo (or icon) riders will see. A new bike or a draft can
  be saved as a draft at any step once the basics (bike, city, daily price) are filled; riders
  never see drafts. **Publish** needs those plus a registration number (ADR-120 dropped the
  4-photo rule); the Review step lists what's missing and the server checks again (422
  `LISTING_INCOMPLETE`). Editing a bike that's already
  out just saves changes. The bike's menu offers Publish (draft), Pause (live), Make live again
  (paused, no re-check), Block dates, Papers and Delete. A
  draft can't be paused. A bike with bookings can't be deleted; the app offers Pause instead.
  Each card shows a status chip (Live, Draft, Paused, Hidden by BIKIE with the reason, Paper
  expired). The web Fleet page shows the same status but can't change it; its add form uses the
  same model list (company → model, or Other) with the same photo preview, has no photo upload,
  and bikes it adds are `LIVE` as before.
- *Admin*: `/admin/bikes` shows why each bike is off the app and has Hide (reason required, shown
  to the owner) and Show. Only an admin can set or clear Hidden; the owner can still edit a
  hidden bike but not change its status. Admin reads of a bike's papers are audit-logged.

**Bike model list (ADR-120)**: one shared list of two-wheeler models that every provider picks
from, so the same model is named the same way everywhere. At launch: 114 models from 20
companies (Honda, Hero, TVS, Bajaj, Royal Enfield, Yamaha, Suzuki, KTM, Ather, Ola, Vida,
Revolt, Aprilia, Vespa, Jawa, Yezdi, Harley-Davidson, Triumph, Kawasaki, BMW), including every
company's scooters, each with its category and usual engine cc, fuel and gear type. Categories
now include Commuter (Splendor, Shine, Pulsar…). A model that isn't listed is typed in under
"Other" and the listing works straight away. Admins keep the list at `/admin/bike-models`: add a
model, correct it, or switch it off (nothing is deleted; a bike already using a switched-off
model keeps it), and give a model **one common photo** (optional; one upload per model, e.g. one
Activa 6G photo for every Activa 6G listing); changes are audit-logged. Providers never upload
photos. What riders see on a listing (search, featured, detail, destination, wishlist,
bookings), and what the owner and admin lists show: the bike's own photo if it has one (bikes
listed before ADR-120), else its model's common photo, else the category's icon (scooter,
electric scooter or motorcycle). The photo is looked up when the bike is read, not copied onto
it, so adding, changing or removing a model's photo shows on all its listings at once. A bike
typed in under "Other" has no model and shows the icon. The admin page asks for an own or
licensed photo, not one copied from a manufacturer's website.

**Rental rules (ADR-116)**: an owner can set registration number (never shown to riders), model
year, fuel, gear type, colour, km limit per day and extra-km rate, late-return charge per hour,
minimum and maximum rental days, helmet count and delivery charge. The rider bike page shows a
"Rental rules" section (deposit, rental length, km limit, late return, delivery); rules the owner
didn't set aren't shown, and km is "Unlimited" when no limit is set. A booking shorter than the
minimum or longer than the maximum is refused (400 `RENTAL_DAYS_OUT_OF_RANGE`, with the limits in
the message). Weekly and monthly prices are accepted by the API but not used or shown yet; the
price is still daily price × days.

**Blocked dates (ADR-116)**: an owner blocks whole days (both inclusive, India time) from the
bike's "Block dates" screen, with an optional reason; riders can't book those days. Past days,
ranges over 365 days, and days already covered by a non-cancelled booking are refused. Blocks and
bookings are checked under the same row lock, so they can't both take the same days.

**Bike papers (ADR-116)**: RC, insurance, PUC and rental permit, one of each per bike, from the
bike's "Papers" screen (photo from camera or gallery; the API also accepts PDF up to 10 MB).
Files are private: the owner and admins get links that stop working after 5 minutes. Insurance,
PUC and permit need the "valid till" date printed on them. Papers aren't needed to publish, but
once an uploaded insurance, PUC or permit expires, riders can't see or book the bike until a new
one is uploaded. The owner gets a reminder 15 days before an uploaded paper expires (ADR-117).

**Booking (ADR-117, rental Phase 2)**:
- *Times and price*: pickup and return are real date-times (half-open). Each started 24 hours is
  one day (25 hours = 2 days). Price = daily rate × days; the security deposit is separate; the
  delivery charge is shown but not booked (pickup is from the shop). The rider pays at the shop at
  pickup; nothing is charged in the app. The price comes from the server
  (`POST /api/bookings/quote`, the same checks as the booking itself), and the booking stores
  the rate, days, deposit and rules at that moment, so later owner changes don't affect it.
- *Rules*: pickup not before today (India time) and at most 365 days ahead; return after pickup;
  an owner can't book their own bike; the ADR-116 min/max rental days; the rider must tick "I
  have a valid driving licence" (older app builds don't send the tick and aren't refused; they
  also keep booking whole days, midnight to midnight).
- *Calendar*: `GET /api/bikes/:slug/availability` gives the busy times (bookings that aren't
  cancelled, plus owner blocks) for the next year, never who booked. The mobile date picker greys
  out fully busy days and the sheet shows a clash ("Already booked from …") before Confirm; the
  web card does the same. Confirm stays disabled until dates, price and licence tick are OK.
  The Bikes tab has a dates chip that lists only bikes free for the whole window.
- *Accept window*: a request (non-instant bike) must be accepted within 2 hours, or by pickup
  time if sooner; after that it is cancelled automatically (reason "timeout") and the dates are
  freed. A late Accept is refused.
- *Cancelling*: statuses are unchanged (`PENDING`, `CONFIRMED`, `ACTIVE`, `COMPLETED`,
  `CANCELLED`); a cancelled booking shows why: cancelled by rider, declined by shop, cancelled by
  shop, no-show, or timed out, plus the shop's optional note. The rider can cancel before pickup
  for free. The shop can mark a no-show only after the pickup time.
- *After confirmation*: the rider sees the shop's name, address and phone with Call and
  Directions buttons (not before).
- *Provider (mobile)*: Bookings has five tabs (New, Upcoming, On ride, Completed, Cancelled) with
  counts on New and On ride; each request shows its accept-by time (red under 30 minutes), an
  overdue return is flagged, Decline/Cancel take an optional note, and "Mark paid" records the
  shop payment. The web provider bookings page is still read-only.
- *Notifications* (in-app + push): new request or booking (shop), accepted, declined, cancelled
  (the other side), request expired (both), pickup reminder a day before (both; skipped if
  booked less than a day ahead), return reminder 2 hours before (rider), return overdue 30
  minutes after (both), bike hidden by BIKIE (shop, with reason), paper expiring (shop). Return
  and overdue notices are skipped for older apps' whole-day bookings. Sent by the 5-minute
  `rental-tick` cron job; each send is claimed first, so it never goes twice.

**Handover and return (ADR-119, rental Phase 3)**:
- *Pickup code*: a confirmed booking has a 4-digit code that only the rider sees (app Bookings tab
  and web `/dashboard/bookings`), and only until the bike is handed over.
- *Handover (provider app)*: "Hand over bike" opens a form: the rider's code, their driving
  licence number, odometer km, fuel level, deposit collected (prefilled with the bike's deposit)
  and an optional note. A wrong code shows how many tries are left; after 5 wrong tries handover
  is locked for 15 minutes. The booking becomes "On ride" and the rider is told when to return
  the bike and to use SOS in an emergency.
- *Return (provider app)*: "Take back bike" shows how late the bike is ("On time" or "Late by
  2 h 10 min"), km driven against the km allowed (daily limit × days), and the rates the rider
  agreed to at booking (late charge per hour, km limit, extra-km rate). The shop enters odometer
  km (not below the handover reading), fuel level, one optional **extra cost** with what it is for
  (required when above zero), the deposit returned (defaults to deposit minus the extra cost,
  never below zero) and an optional note. Nothing is charged automatically. Final bill = rent +
  extra cost (the deposit is separate). The rider is notified with the bill, the extra cost and
  its reason, and the deposit returned, and is asked to rate the ride; Leave a review appears
  once the ride is completed.
- *No photos*: neither form takes photos, so nothing is stored for a booking; the readings,
  licence number, notes and times are the record.
- *Licence number*: visible to the shop and admins only.
- *Older apps*: an older provider app can't hand over or take back a bike ("Update the BIKIE
  app…"); an older rider app doesn't show the pickup code.
- *Earnings (provider app)*: Rental business → Earnings: one month at a time (India time) —
  completed rides, rent, extra costs, total, still unpaid, and per bike. Deposits are not counted.
- *Admin*: Bookings → Details shows the rider and shop, licence number, timeline, money, the
  extra cost and both readings (odometer, fuel, note). View only (no dispute workflow); each view
  is audit-logged.

**API endpoints**: `GET /api/bikes` (`city`, `location`, `category`, price, sort, `page`,
`pageSize`, `pickupAt` + `returnAt`), `GET /api/bikes/cities`, `GET /api/bikes/:id`,
`GET /api/bikes/:slug/availability`, `POST /api/bookings/quote`, `POST /api/bookings`,
`PATCH /api/bookings/:id`, `POST /api/bookings/:id/cancel`, `POST /api/bikes/:id/reviews`,
`POST/DELETE /api/wishlist/:bikeId`, `GET /api/bike-models`;
owner: `GET/POST /api/partner/bikes`, `GET/PATCH/DELETE /api/partner/bikes/:id`,
`GET/POST /api/partner/bikes/:id/blocks`, `DELETE /api/partner/bikes/:id/blocks/:blockId`,
`GET/POST /api/partner/bikes/:id/documents`, `DELETE /api/partner/bikes/:id/documents/:type`,
`GET /api/partner/bookings`, `PATCH /api/partner/bookings/:id` (`status`, optional
`reason: "NO_SHOW"`, `note`; `ACTIVE`/`COMPLETED` answer 409 "update the app"),
`POST /api/partner/bookings/:id/paid`, `POST /api/partner/bookings/:id/handover`,
`POST /api/partner/bookings/:id/return`, `GET /api/partner/earnings`; cron:
`GET /api/cron/rental-tick`;
admin: `GET /api/admin/bikes`, `PATCH /api/admin/bikes/:id/visibility`,
`GET /api/admin/bikes/:id/documents`, `GET /api/admin/bookings/:id`,
`GET/POST /api/admin/bike-models`, `PATCH /api/admin/bike-models/:id`.

**DB dependencies**: `Bike`, `Booking`, `Review`, `WishlistItem`, `BikeImage`, `BikeBlock`,
`BikeDocument` (migration `20261228000000_rental_listing_phase1`), the booking lifecycle
columns from migration `20261229000000_rental_booking_phase2`, `BookingInspection` plus the
handover and extra-cost columns on `Booking` from migration
`20261230000000_rental_handover_phase3`, the `COMMUTER` category from
`20261231000000_bike_category_commuter`, `BikeModel` plus `Bike.modelId` from
`20261231000001_bike_model_catalog`, and `BikeModel.imageUrl` from
`20261231000002_bike_model_photo` (all six **not yet applied to any shared database**).

**Edge cases**: no real cancellation-policy/security-deposit engine yet (open backlog item, see
`.docs/PROJECT_STATUS.md`); double-booking is prevented by a `SELECT … FOR UPDATE` lock on the
bike row plus an overlap check in the same transaction (`createBookingIfAvailable`), not by a DB
constraint. Still open after Phase 2: the wishlist doesn't apply the rider visibility rule;
weekly/monthly prices are stored but unused; no delivery address, shop opening hours, rental
licence number, online payment or hourly rentals; the web provider bookings page can't act on
bookings. Still open after Phase 3: extend requests, a dispute workflow, deposits held or
refunded through the app, PDF papers from the app.

**Integration dependencies**: Cloudinary (existing listing images; one common photo per bike
model, uploaded by an admin through `POST /api/upload`; papers as private, authenticated assets).
Providers' new listings and handover/return upload no photos (ADR-119, ADR-120).

**Related ADRs**: ADR-116 (rental Phase 1), ADR-117 (rental Phase 2: booking), ADR-119 (rental
Phase 3: handover and return), ADR-120 (shared bike model list, one common photo per model, no
provider photos). The rest pre-dates most of the active ADR log; see the
early "Milestone 1/2" sections of `.docs/CHANGELOG.md` for its original build-out.

---

## 3. Rides / Community

**Purpose**: Riders organize and join group rides; a broader Community layer (v2) adds persistent
Ride Rooms, moderation, and reporting on top of this.

**Roles**: Rider creates/joins/leaves a ride. Groups/Clubs are a separate feature from this
ride-join flow — see [§13 Rider Community Groups](#13-rider-community-groups) for their current,
corrected status. (This line previously read "Admin seeds Groups/Clubs, no user-facing creation
yet" — that was stale as of commit `2cd6ba8`; corrected in this consolidation pass.)

**Business rules**: join requests require organizer approval; a destination filter and reschedule
validation guard against bad input (ADR-068); leaving a ride notifies the organizer and removes
the rider from the ride's group chat (`removeMemberFromRideConversation`, since 2026-12-13; riders
who left before that are still in old chats until cleaned up); rate limiting
applies to join-request spam (ADR-068).

**Workflow**: Rider creates a ride (web) → others request to join → organizer approves/rejects →
ride proceeds or is cancelled/rescheduled (ADR-067) → participants can leave.

**Web implementation**: `apps/web/app/(dashboard)/rides/*` — full create/edit/reschedule/cancel
UI.
**Mobile implementation**: `apps/mobile/lib/features/rides/*` — browse/detail/join only; **no
create/edit/reschedule UI on mobile** (known gap, not a bug).

**API endpoints**: `POST /api/trips`, `GET /api/trips`, `GET /api/trips/:id`,
`POST /api/trips/:id/join`, `PATCH /api/trips/:id/participants/:userId`,
`POST /api/trips/:id/cancel`, `PATCH /api/trips/:id` (reschedule).

**DB dependencies**: `Trip`, `TripParticipant`.

**Edge cases**: join-request status is checked via string-literal comparisons in the mobile trip
detail screen rather than one shared enum/switch — a known, previously-identified implicit state
machine, not yet refactored (not scheduled for this pass; see `.docs/PROJECT_STATUS.md`'s pending
items if picking this up).
`approveParticipantAtomically`'s conditional-update guard is what actually prevents a
double-approval race — see the atomic-update pattern in `.docs/ARCHITECTURE.md`. Web's
"My Rides" page (`dashboard/trips/page.tsx`) destructured `searchParams` the pre-Next-16
synchronous way, so its tab links (Upcoming/Organizing/Joined/...) never actually switched the
displayed list — always `"UPCOMING"` regardless of which tab was clicked. Fixed to `await
searchParams` like every sibling dashboard page already does (ADR-111).

**Integration dependencies**: none beyond the core DB.

**Related ADRs**: 010, 011, 018, 037, 062, 065, 067, 068, 111.

---

## 4. Ride Rooms & Messaging

**Purpose**: persistent, encrypted group chat per ride/community ("Ride Room"), with moderation
and reporting — Community Platform v2.

**Roles**: participants read/send; organizer/moderator can remove messages/members; Admin reviews
reports via the moderation queue.

**Business rules**: message content is encrypted at rest; sending requires active membership in
the room (a real P0 authorization gap here was fixed, ADR-065); the conversation itself is locked
against a second P0 gap (ADR-066); ride-detail visibility respects participant-only privacy
(ADR-066); every moderation action is written to a separate `ModerationAction` audit ledger,
distinct from the general audit log.

**Workflow**: joining a ride/community creates or joins its Ride Room → members exchange
messages (polling-based on both platforms today, no native realtime transport yet) → a member can
report a message/user → a moderator/admin actions the report.

**Web implementation**: backend + API routes are built; **no dedicated Ride Room UI page on web
yet** (a known gap — the data model and endpoints exist ahead of the web UI).
**Mobile implementation**: `apps/mobile/lib/features/ride_room/*` (or equivalent under
`community`), polling-based chat.

**API endpoints**: `GET/POST /api/ride-rooms/:id/messages`, `POST /api/ride-rooms/:id/reports`,
`GET /api/admin/moderation/queue`, `POST /api/admin/moderation/:reportId/action`.

**DB dependencies**: `RideRoom`, `RideRoomMessage` (encrypted content), `Report`,
`ModerationAction`.

**Edge cases**: realtime delivery is polling, not push — expect latency, not instant delivery, on
either platform; message encryption means raw DB inspection of content requires the app-layer
decrypt, not a direct `SELECT`.

**Integration dependencies**: none beyond the core DB; no third-party chat SDK.

**Related ADRs**: 011, 065, 066.

---

## 5. SOS Emergency System

**Purpose**: let a Rider trigger an emergency alert that is dispatched to nearby Service
Providers/riders and, for the more severe tier, to emergency contacts/admins — with staged
escalation, structured offers/sessions, and strict PII handling.

**Roles**: Rider triggers; Service Provider (and, for AMBER-tier, nearby riders) receive and can
offer help; the helper and Rider progress a session together; Admin can globally disable the
push/SMS channels (ADR-096). **Service Providers are excluded entirely from the RED severity
tier** (ADR-064) — RED is Rider-to-emergency-contacts/admin only.

**Business rules — access (ADR-108, 2026-12-22; ADR-109, 2026-12-22)**: *sending* an alert
(`POST /api/sos/alerts`) requires an active Rider membership. *Viewing or responding to* one —
alert detail, browsing nearby alerts, offering help, declining, withdrawing an offer, the
assistance session and its chat, status updates, **and now also cancelling or resolving your own
alert and reviewing/accepting/rejecting offers on it** — does **not**; any logged-in, non-
restricted Rider can do all of that for free (`evaluateSosAccess()`). This closes a gap ADR-107
opened: SOS dispatch (`findNearbyAroundPoint`) never filtered Riders by membership, so a
membership-less Rider could already be paged for an alert — this lets them actually act on it,
and close it out, instead of being refused midway. `rating` (post-completion), `mine`, and
`sos/partners` are unaffected and stay membership-only, since reaching them already implies the
caller sent the alert. Service Provider participation is unaffected and still requires an
approved profile + active Partner membership — and, per ADR-064/ADR-109, a Service Provider
(other than on an alert they reported themselves) still cannot list, open-by-ID, or offer help on
a RED/EMERGENCY alert through these same routes, closing a gap the ADR-108 widening opened.

**Business rules — severity**: two tiers, RED (most severe, no Service Provider dispatch, SMS to
emergency contacts/admins) and AMBER (dispatched to nearby Service Providers and riders, capped
at the nearest 10 recipients per alert, sent strictly sequentially — not batched — per
ADR-084/085).

**Business rules — the two separate status enums** (do not conflate them):
- `SOSStatus` (`ACTIVE` / `RESOLVED` / `FALSE_ALARM`) — the alert-level status.
- `SOSSessionStatus` (`ACTIVE` / `HELPER_ARRIVED` / `ASSISTANCE_IN_PROGRESS` / `COMPLETED` /
  `CANCELLED`) — the actual role-gated session lifecycle between a Rider and the helper who took
  the offer. This is the one duplicated as ad hoc string/enum checks across
  `sos_detail_screen.dart`, `partner_history_screen.dart`, and `partner_sos_request_screen.dart`
  on mobile — a known, previously-identified implicit-state-machine refactor target, **not yet
  done** (investigation complete, code change paused pending the owner's review — see session
  history, not scheduled for this pass). `sos_history_screen.dart`'s own status check is against
  `SOSStatus`, not `SOSSessionStatus`, and is effectively dead code for one of its branches.
  **The backend repository itself enforces no CAS/ordering on `SOSSessionStatus` transitions** —
  only role-permission on the destination status, not "this status is a legal next step from the
  current one." The UI-level sequencing is what currently keeps this safe; this is a known,
  accepted gap, not yet hardened at the DB layer.

**Workflow**: Rider triggers SOS → system geo-matches nearby recipients → (AMBER) sequential SMS/
push to up to 10 nearest Service Providers + riders, or (RED) SMS to emergency contacts/admins →
a recipient makes an offer → Rider accepts an offer, creating a session
(`claimAlertForEscalation`-style atomic claim prevents two recipients both being "the" helper) →
session progresses `ACTIVE → HELPER_ARRIVED → ASSISTANCE_IN_PROGRESS → COMPLETED` (or
`CANCELLED` at various points) → alert itself resolves to `RESOLVED` or `FALSE_ALARM`.
Riders and Service Providers are searched together starting at 5 km, widening by
`SOS_RADIUS_STEP_KM` (default 5) per tick up to `SOS_RADIUS_MAX_KM` (default 20), then admins. If
nobody at all is found at creation, admins are alerted at once **and** the radius keeps widening
(ADR-104).

**Web implementation**: Admin SOS monitoring views, the global channel on/off toggle
(`apps/web/app/(dashboard)/admin/sos-settings` or equivalent).
**Mobile implementation**: `apps/mobile/lib/features/sos/*` (Rider side — trigger, detail,
history) and `apps/mobile/lib/features/partner_dashboard/*` (Service Provider side — incoming
requests, offer, history).

**API endpoints**: `POST /api/sos/alerts`, `GET /api/sos/alerts/:id`,
`POST /api/sos/alerts/:id/offers`, `POST /api/sos/sessions`,
`PATCH /api/sos/sessions/:id/status`, `GET /api/sos/sessions/:id`,
`GET/PATCH /api/admin/sos-settings` (channel on/off).

**DB dependencies**: `SOSAlert`, `SOSOffer`, `SOSSession`, `SosNotificationSettings` (the
admin on/off toggle — its migration's production-applied status should be reconfirmed, see
`.docs/PROJECT_STATUS.md`), `EmergencyContact`.

**Edge cases**: SOS SMS to emergency contacts/admins has no DLT-approved template of its own and
is believed to be silently rejected by MSG91 for that specific recipient group (open issue, see
`.docs/PROJECT_STATUS.md`); phone numbers are masked in every SOS-related log line (ADR-080);
`phoneNumber`, not `phone`, is the authoritative field for SMS recipient lookup (a real bug fixed
in ADR-080); location strings sent in SMS are built with a bounded `describeShortLocation` helper
specifically to avoid MSG91 DLT Pause Code 211 content-mismatch rejections (ADR-087) — don't
revert to an unbounded location string in any new SMS template. **(ADR-110, 2026-12-23)** both
clients now require a real GPS fix before `Send` is reachable at all — a failed capture can no
longer be silently substituted with `(0, 0)` or a typed city, which previously still reported
"sent successfully" while matching no real nearby recipient; the `sos_alert` realtime broadcast
(admin live feed + `/api/sse`) is now redacted per-connection (ADR-045) before it reaches a
non-privileged viewer — it was previously sent raw to every authenticated SSE connection, not
just admins; and the real notification dispatch (`SOSDispatchService.fanOut`) now always runs
before, and independently of, the best-effort realtime broadcast, so a transient Redis failure on
the latter can never again silently prevent the former. **(ADR-114, 2026-12-23)** resolving an
alert now completes the helper's open session (it used to stay open, leaving that helper "busy"
and skipped by every later SOS), and a helper only counts as busy for sessions on a still-ACTIVE
alert; escalation messages after the first round now carry the reporter's name and contact
(they said "undefined needs help"); a COMPLETED or CANCELLED session can't be changed again
(`409 SESSION_CLOSED`), and cancelling a session only unassigns the alert if that session's helper
is still the assigned one; on mobile, tapping an SOS push that launches a closed app now opens the
alert instead of Home.

**Integration dependencies**: MSG91 Flow API (`v5/flow`, `MSG91_SOS_FLOW_TEMPLATE_ID`) for the
current live SOS SMS path (ADR-088); the older `sendsms`/`DLT_TE_ID` v2 path still exists in code
as a rollback/diagnostic-only fallback, not the live path; FCM push (Android and iOS, ADR-105); Leaflet/OSM
for any map rendering involved in dispatch review.

**Related ADRs**: 016, 018 (SOS half of the duplicate number — see `.docs/DECISIONS.md`), 020,
028-030, 033, 036, 038, 042, 044, 045, 047, 048, 052, 059-061, 063, 064, 066, 077, 079, 080, 083-
088, 090, 096, 108, 109, 110, 114. For the full route table, PII-redaction table, and provider table,
see `.docs/SOS.md`, which this section intentionally does not duplicate in full.

---

## 6. Service Provider (Partner) Platform

**Purpose**: the Service Provider side of the marketplace and SOS system — registration,
verification, fleet, availability, and the Emergency Assistance Dashboard.

**Roles**: Service Provider manages their own profile/fleet/availability; Admin verifies/approves
Service Provider registrations.

**Business rules**: a Service Provider's map location is required (GPS optional — a manual
"confirm mode" picker exists for when GPS is unavailable, ADR-092); availability/fleet status
feeds directly into SOS geo-matching and marketplace bike visibility; a stale session cache was a
recurring bug class here — any new write to `partnerStatus`/`accountType` must also refresh the
cached session, or the user's effective role can appear wrong until next login (ADR-055/078/082,
three separate instances of the same gap). The "Use current location" button in that picker
(`location_picker_field.dart`'s `_locate()`) now shows the real failure reason (services off,
permission denied/blocked, or timeout) plus an "Open Settings" action where relevant, via
`classifyLocationFailure()`/`showLocationFailure()` (`core/location/location_fix.dart`) — but only
on the explicit button tap, never on the silent auto-locate-on-open (2026-12-22; gating to the
tap was required to avoid breaking the unmocked auto-locate path's widget tests).

**Workflow**: sign up as Service Provider → submit verification details → Admin approves →
Service Provider sets map location, availability, and fleet → becomes dispatchable for SOS and
visible in the marketplace.

**Web implementation**: `apps/web/app/(dashboard)/admin/partners/*` (admin review side);
`apps/web/app/(main)/partner/fleet` (add/delete bikes; web is on hold). Limited direct Service
Provider web UI otherwise (mobile-first for this role).
**Mobile implementation**: `apps/mobile/lib/features/partner_dashboard/*` — Home, Requests,
Active, Messages, Profile tabs (SOS-focused; GPS capture for the Requests tab was previously
missing a setter entirely for Service Provider accounts, now fixed, ADR-083).
`apps/mobile/lib/features/partner_fleet/*` (ADR-101) — for providers whose service includes
`FLEET`, a "Rental business" section on Home links to **My bikes** (`/partner/fleet`: list,
add, edit, delete), **Bike bookings** (`/partner/bookings`: Confirm/Decline → Hand over bike →
Take back bike; ADR-119 handover/return forms with pickup code, odometer/fuel and one extra
cost) and **Earnings**
(`/partner/earnings`, ADR-119). Hidden for every other provider type.
*Bottom menu for rental providers (ADR-123)*: Home, **SOS** (the SOS request list, called
"Requests" for other providers), Active, **Bookings** (`/partner/bookings`, now a shell tab, with a
badge counting PENDING requests; refreshed on app resume and when the tab is tapped), Profile.
Messages moves off the bar to a chat button on Home and Profile → Explore. Every other provider
type keeps Home, Requests, Active, Messages, Profile. The menu follows `GET /api/partner/profile`'s
`features`, re-fetched per signed-in account; while it loads, or if it fails, the old menu shows.

**Feature access by service type (ADR-101)**: `partnerFeaturesForType(Partner.type)` in
`@bikie/services` is the one map — `RENTAL` → `SOS` + `FLEET`, `MECHANIC` → `SOS` +
`MECHANIC_LISTINGS`, every other type → `SOS`. Returned as `features` by
`GET /api/partner/profile`. Only *new* bike listings require `FLEET`; reading, editing and
deleting bikes a provider already owns stays open to any type. Verification status is still not
a gate (ADR-049/050) — an unverified provider's bikes are bookable like any other.

**Booking lifecycle (ADR-101)**: owner moves PENDING → CONFIRMED / CANCELLED, CONFIRMED →
ACTIVE / CANCELLED, ACTIVE → COMPLETED; renter may cancel PENDING / CONFIRMED. Each move is one
atomic conditional UPDATE (ADR-052); a stale move returns 409. Admin's unrestricted
`PATCH /api/admin/bookings/:id` is unchanged. Instant-booking bikes still start at CONFIRMED.

**API endpoints**: partner profile/application/availability/SOS routes under
`/api/partner/**` (see `GET /api/openapi`); fleet: `GET/POST /api/partner/bikes`,
`GET/PATCH/DELETE /api/partner/bikes/:id` (DELETE → 409 `HAS_BOOKINGS` when the bike has any
booking history), `GET /api/partner/bookings` (now includes `bikeId` and `renter { id, name }`),
`PATCH /api/partner/bookings/:id`, renter `POST /api/bookings/:id/cancel`.

**DB dependencies**: `Partner` (or `PartnerProfile`), `Bike` (fleet), `PartnerAvailability`.

**Edge cases**: a Service Provider membership plan was found never seeded in production at one
point (ADR-082) — reconfirm it exists before assuming checkout works end to end; the SP test
account used for store review/testing is payment-exempt and surfaces real purchase errors rather
than silently succeeding (ADR-089).

**Integration dependencies**: Leaflet/OSM for location confirmation.

**Related ADRs**: 055, 061, 078, 082, 083, 089, 092.

---

## 7. Membership & Billing

**Purpose**: paid membership for both Riders and Service Providers, billed via Razorpay, with
immutable invoicing and admin-facing revenue reporting.

**Roles**: Rider pays ₹149/year; Service Provider pays ₹99/month; Admin views revenue
reports/transactions and (for Rider) a subscriptions list mirroring the Service Provider one.

**Mobile**: the Membership screens (Rider and Service Provider) show plans only once the
active-membership check has succeeded and found none; while loading they show a spinner and on
error a Retry, never the Purchase list (double-payment guard on the UI side).

**Business rules**: **both account types now support only real recurring Razorpay Subscriptions
— the one-time "Pay once" fallback was deliberately removed for real (non-test) accounts**
(ADR-097, mirroring the Service Provider's earlier ADR-094-era narrowing); one active membership
per user, enforced by a guard, not just UI; payment idempotency via a unique index +
`P2002`-catch, not a check-then-insert; a production dev-mode gate prevents accidental free
memberships outside production; billing records (`MembershipInvoice`) are immutable — corrections
are new rows, never edits; self-service account deletion is blocked while a real, live (per
Razorpay's own API, checked live, fail-safe toward blocking) subscription is active (ADR-098).

**Workflow**: user initiates checkout → Razorpay Subscription created → user authorizes (native
`razorpay_flutter` SDK on mobile for UPI support, since WebView couldn't render UPI, ADR-075;
Standard Checkout on web) → Razorpay webhook activates the subscription → `MembershipInvoice`
rows accumulate per billing cycle → user can view receipts; recurring billing retries on failure
with a 5-minute grace period (Rider-side only so far — Service Provider's equivalent
`PartnerMembershipService.startSubscription` still needs the same fix, open backlog item).

**Web implementation**: `apps/web/app/(dashboard)/membership/*`, admin
`apps/web/app/(dashboard)/admin/revenue/*` and `.../admin/transactions/*`.
**Mobile implementation**: `apps/mobile/lib/features/membership/*` — checkout via in-app browser
tab with double-tap protection, a "payment pending" UI state with bounded polling, and a fix for
a retry-mid-authorization race that could previously cancel an in-flight subscription.
**AutoPay page on mobile (ADR-122).** Unless the server enables in-app Checkout
(`RAZORPAY_SUBSCRIPTION_CHECKOUT_MODE=native`), the Razorpay hosted AutoPay page (`short_url`)
opens in a Chrome Custom Tab over BIKIE for both Riders and Service Providers (since 2026-12-30).
Razorpay offers UPI apps, UPI ID, card and bank there; ✕ or Back closes the tab straight back to
the membership screen, which refreshes on resume. (The embedded `InAppPaymentWebViewScreen` it
replaced showed only card and eMandate; the separate Chrome app before that left people in Chrome
after approving.)

**API endpoints**: `POST /api/membership/checkout`, `POST /api/webhooks/razorpay`,
`GET /api/membership/status`, `GET /api/admin/revenue`, `GET /api/admin/transactions`,
`GET /api/admin/rider-subscriptions`.

**DB dependencies**: `Membership`, `MembershipInvoice` (immutable), `MembershipPlan`.

**Edge cases**: **the Razorpay webhook's event-id extraction bug — reading `body.id` instead of
the real `X-Razorpay-Event-Id` header — meant no subscription for either account type ever
actually activated via webhook until this was fixed; confirm the fix has been deployed before
trusting any production subscription activation** (see `.docs/PROJECT_STATUS.md` — this is the
single highest-priority open item in the whole project as of this writing); a Rider-subscription
`total_count` bug (Razorpay rejects `1200` for a yearly plan, needs `100`) was also fixed; no
`PaymentTransaction` ledger exists yet for failed/pending/cancelled attempts — only
`PAID`/`REFUNDED` are visible in admin reporting today (open backlog item); a Service-Provider-
specific confirmation SMS template does not exist (the monthly plan currently sends none — no
reusable template fits without a DLT content mismatch). `nextReceiptNo()`'s sequence is now the
highest existing `receiptNo` suffix for the year + 1, not a row `count` + 1 — deleting a user
whose invoice wasn't the most recent of the year used to leave a numbering gap that made every
subsequent invoice (for any user) collide deterministically across all 6 retries and throw
(ADR-111).

If processing a Razorpay webhook fails, the handler releases the event's dedup claim and answers
500, so Razorpay delivers it again; before, it answered 200 and a failed paid renewal was lost
(ADR-115). A Service Provider with no active membership whose old subscription had charged before
can now subscribe again when Razorpay reports that subscription `halted` (it is cancelled first;
if that cancel fails, nothing new is created) or already `cancelled`/`completed`/`expired`. A
previously-paid subscription that is `active`, `pending` or `authenticated` still blocks a new
one. The Rider subscription path is unchanged (frozen until Razorpay Support replies). There is no
grace period at renewal: access ends at `endDate` even if the renewal charge arrives later.

**Integration dependencies**: Razorpay (Subscriptions + webhooks), MSG91 (Rider annual
confirmation SMS only, via its own gated template).

**Related ADRs**: 043, 051, 056, 058, 069, 070, 073-076, 078, 089, 091, 094, 095, 097, 098, 111, 115.

---

## 8. Notifications

**Purpose**: deliver SMS, push, email, and (dormant) WhatsApp notifications across SOS,
membership, and account events.

**Roles**: every account type receives notifications relevant to their role; Admin can globally
disable SOS push/SMS channels (ADR-096).

**Business rules**: **exactly three MSG91 DLT templates exist** — OTP, membership (Rider annual),
and SOS (Flow API) — with no cross-fallback between them (ADR-077); the older generic
`MSG91_TEMPLATE_ID` env var is deprecated; WhatsApp (Meta/Twilio) is fully built but hidden from
every user-facing flow, dormant behind one flag (ADR-071); FCM push on Android and iOS
(ADR-035, iOS added by ADR-105); a `confirmationSmsSentAt IS NULL` marker exists on relevant records specifically to
support a future retry job for failed/unconfigured sends — nothing consumes it yet.

**Workflow**: an event fires (SOS alert, membership payment, OTP request) → the relevant adapter
is invoked with its own dedicated, gated template → delivery is logged with structured,
diagnosable observability (ADR-079) and masked phone numbers (ADR-080).

**Web implementation**: `packages/services/src/modules/communications/*` (adapters + facade);
admin channel-toggle UI.
**Mobile implementation**: FCM registration/handling in `apps/mobile/lib/features/notifications/*`
(or equivalent), explained/deferrable permission request re-checked on app resume rather than a
single blocking prompt (ADR-093). While Android can still show the dialog, the explanation sheet
is offered once every launch until the user answers it (ADR-113 — the old 3-day wait after
"Not now" could hide it entirely after an update or a backup restore); once blocked, the
"open Settings" sheet waits 7 days between offers. On a Rider's first launch the prompts take
turns: notifications first, then the Be Findable sheet, then the location dialog (§11).

**API endpoints**: notifications are triggered internally by other modules, not directly exposed
as a standalone CRUD API, aside from `GET/PATCH /api/admin/sos-settings` for the channel toggle.

**DB dependencies**: `SosNotificationSettings`, delivery-log fields on the relevant parent
records (e.g. `confirmationSmsSentAt` on membership/SOS records).

**Edge cases**: see §5 and §7 for the specific, currently-unresolved SMS template gaps (SOS
emergency-contact tier, Service Provider membership).

**Integration dependencies**: MSG91 (SMS/OTP, Flow API for SOS), FCM (push, Android + iOS via APNs key, ADR-105),
SMTP/Resend (email), Meta/Twilio WhatsApp Business API (built, hidden).

**Related ADRs**: 029, 035, 060, 077, 079, 080, 084-088, 093, 096, 113.

---

## 9. Admin Dashboard & Moderation

**Purpose**: a web-only control surface for users, Service Providers, bikes, bookings, rides,
groups, testimonials, referrals, audit logging, community moderation, legal document management,
and financial reporting.

**Roles**: Admin only. Removed entirely from the mobile app (ADR-071).

**Business rules**: every admin mutation is written to an audit log; community moderation actions
(§4) go to their own separate `ModerationAction` ledger, not the general audit log; user deletion
anonymizes in place rather than hard-deleting (ADR-074), to preserve referential integrity in
historical records (bookings, invoices, etc.).

**Workflow**: Admin reviews a queue (verification requests, moderation reports, account-type-
change requests) → approves/rejects/actions → the action and its audit trail are recorded.

**Web implementation**: `apps/web/app/(dashboard)/admin/*` — the single largest area of the web
app by route count.

**API endpoints**: `GET/* /api/admin/*` (users, partners, bikes, bookings, trips, groups,
testimonials, referrals, audit-log, moderation, legal, revenue, transactions,
account-type-requests, sos-settings).

**DB dependencies**: `AuditLog`, `ModerationAction`, plus every primary entity it administers.

**Edge cases**: a ban/mute/suspend/restore now calls `refreshCachedUserSessions(targetUserId)`
right after the `ModerationService` write, same as every other `accountStatus`-adjacent write in
this codebase — previously these four routes alone never did, so a moderated user's already-cached
session could keep passing the moderation check until that cache entry's own TTL expired on its
own (sessions last 365 days, ADR-111). Beyond that, none beyond what's noted per-feature above;
this section is a navigational index into admin capability, not a separate business-rule surface
of its own.

**Integration dependencies**: none beyond what the underlying features already use.

**Related ADRs**: 074, 076, 090 (mobile Home change, context only), 091 (legal document
management, §12), 111.

---

## 10. Referrals

**Purpose**: let users refer others, tracked and visible to Admin.

**Roles**: any account type can hold a referral code; Admin views referral activity.

**Business rules**: a referral is attributed at signup time via a code, not retroactively.

**Workflow**: user shares their referral code/link → a new signup enters the code → the
referral record is created and attributed.

**Web implementation**: `apps/web/app/(dashboard)/admin/referrals/*` (admin view); referral code
display in user profile.
**Mobile implementation**: referral code display/share in the Rider profile area.

**API endpoints**: `GET /api/referrals/mine`, `GET /api/admin/referrals`.

**DB dependencies**: `Referral`.

**Edge cases**: no referral-reward/incentive engine is described in the available docs — this
appears to be tracking-only; verify against the code before assuming any reward is paid out
automatically.

**Integration dependencies**: none.

**Related ADRs**: none specifically cited in the ADR log sampled for this pass; predates the
active ADR-numbering convention.

---

## 11. Nearby Riders & Location Sharing

**Purpose**: background location tracking and "findability" for Riders, feeding both the social
nearby-riders feature and SOS geo-matching.

**Roles**: Rider opts into findability/background tracking; the same location feed is what SOS
dispatch (§5) queries for nearby recipients.

**Business rules**: a findability toggle exists and must actually suppress location broadcast when
off — a silent-catch bug around this toggle was previously found and fixed (see
`.docs/CHANGELOG.md`); rider findability/background tracking logic is split across three mobile
files — a previously-identified implicit-state-machine / logic-duplication risk area, not yet
consolidated. **As of ADR-107 (2026-12-22), Be Findable is no longer gated behind an active Rider
membership** — any authenticated Rider can turn it on, both server-side (`requireRiderSession()`,
replacing `requireMembership()` on `PUT /api/rider-location`, `/consent`, `/sos-opt-out`) and in
the mobile banner (the old locked/membership-upsell row was removed). SOS *participation* itself
(reporting/responding to an alert) is unaffected and remains membership-gated. A one-time,
Rider-only post-signup prompt (`BeFindablePromptGate`) now explains the feature and offers an
"Enable" button, since the feature is no longer forced in front of every Rider via the membership
upsell banner.

**Location permission ask (ADR-112).** After the Be Findable sheet, the same gate asks for the
location permission itself once per app launch while the OS still allows the dialog — so a Rider
who tapped "Not now", or whose account already had Be Findable on (reinstall, new phone), is still
asked. Skipped when the Rider tapped Enable (already asked), when the permission is granted or
blocked, and for Service Providers. If granted, sharing resumes immediately for an account that
already had it on; it never turns sharing on by itself. Service Providers are asked by their Home
screen's location bootstrap; on Android `getLocationFix()` now asks even while Location Services
are off, so GPS being off no longer skips the dialog.

**Workflow**: Rider enables findability → mobile app begins background location updates → other
riders/Service Providers can see nearby Riders on a map → the same location feed backs SOS
dispatch's geo-matching.

**Web implementation**: admin-side visibility into location data where relevant to SOS review;
no general web "nearby riders" map.
**Mobile implementation**: split across `apps/mobile/lib/features/location/*` (or equivalent),
the findability toggle, and background-tracking service code — three files, not one shared state
machine (open refactor candidate, same family as the SOS session-status one in §5).

**API endpoints**: `PATCH /api/riders/me/findability`, `POST /api/riders/me/location`,
`GET /api/riders/nearby`.

**DB dependencies**: `RiderLocation` (or equivalent), a findability boolean/field on the user or
profile record.

**Edge cases**: the previously-fixed silent-catch bug around the findability toggle is a strong
signal to test this path directly (toggle off → confirm no further location writes occur) after
any future change here, not just rely on unit tests.

**Integration dependencies**: Leaflet/OSM for any map rendering of nearby riders — explicitly no
Google Maps or Mapbox anywhere in the app (ADR-036).

**Related ADRs**: 016, 036, 038, 107, 112.

---

## 12. Legal & Consent

**Purpose**: versioned legal terms (Terms of Service / Privacy Policy) with mandatory, immutable
signup consent records.

**Roles**: every account type must accept current terms at signup; Admin manages/publishes new
legal document versions.

**Business rules**: consent is enforced server-side, inside Better Auth's `user.create` hook via
headers — not just a client-side checkbox that could be bypassed by calling the API directly
(ADR-091); consent records are immutable once written (a new version requires re-consent, not an
edit of the old record).

**Workflow**: Admin publishes a new legal document version → next signup (or, where required,
next login of an existing user) must accept it → a `UserConsent` row is written, versioned and
timestamped.

**Web implementation**: `apps/web/app/(dashboard)/admin/legal/*` (document management);
acceptance UI in the signup flow.
**Mobile implementation**: acceptance UI in the mobile signup flow, same enforcement contract.
Profile also lists every current document (from `GET /api/legal/current`) so the Privacy Policy and
terms can be read any time after signup (store requirement).

**API endpoints**: `GET /api/legal/current`, `POST /api/legal/consent`,
`POST/PATCH /api/admin/legal/documents`.

**DB dependencies**: `LegalDocument` (versioned), `UserConsent` (immutable).

**Edge cases**: **this is ADR-091, not ADR-090** — `.docs/API.md`'s header still cites ADR-090 for
this feature, a known, not-yet-corrected cross-reference in that secondary doc (see
`.docs/PROJECT_STATUS.md`'s "remaining inconsistencies"); don't propagate the wrong number into
any new doc.

**Integration dependencies**: none beyond the core DB.

**Related ADRs**: 091.

---

## 13. Rider Community Groups

> **Status at a glance**: backend implemented and unit-tested; **no web or mobile UI exists for
> this feature as of this consolidation pass**. Do not treat this as a shipped, user-facing
> feature — see the granular status table below before reporting it as "done" anywhere.
>
> **Mobile club picker (2026-12-30).** The one place the app uses Groups: in Rider Details, picking
> "Club member" lists the public clubs on BIKIE (`GET /api/groups?type=CLUB`, with search; clubs the
> Rider is already in come first, from `GET /api/my-groups`). "Join" calls
> `POST /api/groups/{id}/join` and fills the "Club name" field; a club the Rider is in can be
> picked with "Select". The free-text "Club name" field stays for clubs not on BIKIE. Creating or
> managing clubs is still web/admin only.

**Purpose**: let Riders create, discover, join, and leave Groups/Clubs (communities) themselves,
rather than relying on admin-seeded Groups only. Wraps the pre-existing admin-only Group CRUD
(§9) rather than replacing it — admin-seeded Groups and user-created Groups are the same `Group`
table, no separate model.

**Roles**: any authenticated Rider can create a Group (becoming its `OWNER` with an `APPROVED`
membership in the same atomic write) and discover/join/leave public Groups. A private Group's
owner/moderator must approve or reject each join request. Admin retains the pre-existing
`/api/admin/groups` CRUD (§9) as a parallel, unaffected path.

**Business rules**:
- **Public Group** (`isPrivate: false`, the default): joining (or rejoining after a prior leave)
  sets membership to `APPROVED` immediately, no approval step.
- **Private Group** (`isPrivate: true`): joining sets membership to `PENDING`; the owner is
  notified (`GROUP_JOIN_REQUESTED`) and must `decideJoinRequest` (`APPROVED`/`REJECTED`) before the
  requester is a member. The decision is an atomic CAS (`decideMembership`), so a double-decision
  race resolves to one outcome, with the loser getting an `ALREADY_DECIDED` response rather than a
  silent overwrite.
- **Discovery is public-Groups-only, unconditionally** (`findPublicGroups`) — a private Group
  never appears in the discovery/search list for a non-member, by design (the one rule that keeps
  a private community's existence from leaking to someone who isn't in it).
- **Leave → rejoin is safe**: `GroupMember` has a `@@unique([groupId, userId])` constraint;
  leaving sets status to `REMOVED` rather than deleting the row, and rejoining upserts the same row
  by that key rather than inserting a duplicate.
- Removing a member (owner/moderator-initiated, distinct from the member's own `leaveGroup`) has a
  **`CANNOT_REMOVE_OWNER`** guard — the owner can't be removed by anyone including themselves via
  this path (ownership transfer is not implemented).
- Updating/deleting a Group is owner-only (`updateOwnGroup`/`deleteOwnGroup`).

**Workflow**: Rider creates a Group (name/description/image/type `COMMUNITY`|`CLUB`/city/private
flag) → appears in public discovery (if public) or is joinable only by direct link/invite
awareness (if private, since it won't appear in search) → other Riders join (immediate if public,
pending-then-decided if private) → members can leave at any time; the owner/moderator can remove
a member or decide pending requests.

**Web implementation**: **none.** No route under `apps/web/app/(dashboard)/groups/*` or similar
exists for Rider-facing create/discover/join — confirmed by direct source search as of this
consolidation pass. The only existing web UI touching `Group` is the pre-existing
`(admin)/admin/groups/page.tsx` admin CRUD screen (§9), which is unaffected by this module.
**Mobile implementation**: **none.** No matching screen found under `apps/mobile/lib/features/`
for Group create/discover/join/leave.

**API endpoints** (backend only — live routes, no UI calls them yet): `POST /api/groups` (create),
`GET /api/groups` (discover, public only), `GET /api/groups/:id` (detail, viewer-scoped),
`GET /api/my-groups` (own memberships), `POST /api/groups/:id/join`,
`POST /api/groups/:id/leave`, `GET /api/groups/:id/members`,
`PATCH /api/groups/:id/members/:userId` (decide join request), `DELETE
/api/groups/:id/members/:userId` (remove member), `PATCH /api/groups/:id` (update),
`DELETE /api/groups/:id` (delete). Admin's own pre-existing `/api/admin/groups/*` CRUD (§9) is
separate and untouched.

**DB dependencies**: `Group` (adds `isPrivate`; existing table from §9's admin seeding),
`GroupMember` (`role`: `OWNER`/`MODERATOR`/`MEMBER`; `status`:
`PENDING`/`APPROVED`/`REJECTED`/`REMOVED`; `@@unique([groupId, userId])`).

**Granular implementation status** (see `AGENTS.md`'s instruction to distinguish these — do not
collapse them into a single "done"/"not done"):

| Dimension | Status |
|---|---|
| Backend implemented | ✅ Yes — `packages/services/src/modules/community/` (application + ports + repository adapter), 301 lines of module-level tests |
| Database migration written | ✅ Yes — `20261103000000_mechanic_marketplace_and_community/migration.sql` (adds `isPrivate` to `Group`, adds `GroupMember` rows/enum values) |
| Database migration applied to a real database | ❓ **Not independently verified** in this consolidation pass — not confirmed against dev, staging, or production |
| Web UI implemented | ❌ No |
| Mobile UI implemented | ❌ No |
| Automated tests passed | ✅ Yes — `community.test.ts` (301 lines), part of the full suite verified passing earlier in this project's history |
| Real-device/manual testing completed | ❌ No — there is no UI to test against on either platform |
| Committed to Git | ✅ Yes — commit `2cd6ba8` ("change done"), 2026-11-06 |
| Deployed to production | ❓ **Not independently verified.** The repo's CI/CD auto-deploys `master` on push (`.docs/DEPLOYMENT.md`), so the backend code has *likely* reached the production container, but this was not independently confirmed (no production log/DB inspection performed) |
| Production-verified (exercised against a real environment) | ❌ No |

**Edge cases**: a `PENDING` private-Group request that's never decided has no automatic
expiry/cleanup; `ALREADY_DECIDED` is returned (not an error) for a race-losing duplicate decision
call, so callers should treat it as a normal outcome, not a failure.

**Integration dependencies**: none beyond the core DB; reuses the existing notification port
(`GROUP_JOIN_REQUESTED`/`GROUP_JOIN_APPROVED`/`GROUP_JOIN_REJECTED`/`GROUP_MEMBER_REMOVED`).

**Related ADRs**: **099** (retrospective — see `.docs/DECISIONS.md`). Also builds on the
pre-existing Group/Admin CRUD from §9's Community Platform v2 work (011, 018 mobile-color one is
unrelated; see §3/§4's own Related-ADRs lines for that cluster).

---

## 14. Mechanic Marketplace

> **Status at a glance**: backend implemented and unit-tested; **no web or mobile UI exists for
> this feature as of this consolidation pass**. Shipped in the same commit as §13 and under the
> same retrospective ADR, but is a functionally distinct feature (mechanic service listings/
> requests, not community Groups).

**Purpose**: let `MECHANIC`-type Service Providers (Partners) list repair/service offerings, and
let Riders discover nearby listings and submit service requests against them.

**Roles**: Partner (mechanic-type) creates/manages their own listings; Rider discovers nearby
listings and submits requests; Partner accepts/rejects/progresses/completes a request; either
party can cancel.

**Business rules**:
- **Price-snapshot**: `MechanicServiceRequest.quotedPrice` is copied from
  `MechanicListing.price` once, at submission time, and never re-derived — a later price change
  (or the listing being deactivated) cannot retroactively change what an existing request is for.
- An inactive listing (`isActive: false`) cannot be requested against at all (`LISTING_INACTIVE`).
- Listings are **soft-delete only** — deactivated via `isActive`, never hard-deleted — so that a
  `MechanicServiceRequest`'s history survives a listing being pulled. There is deliberately no
  `onDelete: Cascade` from `Partner`/`MechanicListing` to the request history.
- **Atomic CAS status transitions**: every transition (`PENDING → ACCEPTED/REJECTED`,
  `ACCEPTED → IN_PROGRESS`, `IN_PROGRESS → COMPLETED`, any non-terminal state `→ CANCELLED`) goes
  through `transitionStatus(requestId, fromStatus, toStatus, …)`, a conditional update keyed on
  the *current* status — a losing concurrent/retried call gets a clean "no-op" result rather than
  double-applying the transition or double-firing a notification.
- **Role-gated transitions**: `ACCEPTED`/`REJECTED`/`IN_PROGRESS`/`COMPLETED` are Partner-only
  (the listing's own owning Partner); `CANCELLED` can be triggered by either the requesting Rider
  or the owning Partner.
- **All-or-nothing location visibility**: a request's precise lat/long (so the mechanic can
  navigate to the Rider) is visible only to the two parties on the request — the Rider who
  submitted it and the Partner who owns the listing. `getRequestDetail` returns the full row or
  `null` (not a partial/redacted view) for anyone else, so an unauthorized id guess looks
  identical to "not found" rather than confirming the id exists. Mirrors the SOS module's
  `redactAlertForViewer` all-or-nothing pattern (§5).

**Workflow**: Partner (mechanic-type) creates a listing (title/description/category/price/images/
location/service radius) → Rider finds nearby listings → Rider submits a request (optional
message + their own location) → Partner accepts or rejects → if accepted, Partner marks
`IN_PROGRESS` then `COMPLETED`; either party may `CANCEL` at most points along the way.

**Web implementation**: **none, confirmed on both sides.** `apps/web/app/api/partner/mechanic-listings/*`
and `apps/web/app/api/partner/mechanic-requests/*` are API routes only, with no corresponding
Rider-facing or Partner-facing page anywhere under `apps/web/app/**`. A repo-wide search for
"mechanic" across every `.tsx`/`.ts` file under `apps/web/app`, `apps/web/components`, and
`apps/web/lib` found only unrelated marketing copy (e.g. the Roadside Assistance landing page's
generic "mechanical failures" description) — confirmed no page component imports or calls any of
these routes. The whole feature is UI-less on web, not partially built.
**Mobile implementation**: **none.** No matching screen found under `apps/mobile/lib/features/`.

**API endpoints** (backend only): `GET /api/mechanics/nearby` (Rider discovery),
`GET /api/mechanics/:listingId` (listing detail), `POST /api/mechanic-requests` (submit),
`GET /api/mechanic-requests/:id` (detail, viewer-scoped), `PATCH /api/mechanic-requests/:id`
(transition), `GET/POST/PATCH /api/partner/mechanic-listings[/:id]` (Partner's own listing CRUD),
`GET /api/partner/mechanic-requests` (Partner's inbox).

**DB dependencies**: `MechanicListing` (`partnerId`, `price` as `Decimal(10,2)`, `isActive`,
`latitude`/`longitude`, `serviceRadiusKm`), `MechanicServiceRequest` (`status`:
`MechanicRequestStatus` enum — `PENDING`/`ACCEPTED`/`REJECTED`/`IN_PROGRESS`/`COMPLETED`/
`CANCELLED`; `quotedPrice`; optional rider `latitude`/`longitude`).

**Granular implementation status**:

| Dimension | Status |
|---|---|
| Backend implemented | ✅ Yes — `packages/services/src/modules/mechanic-marketplace/` (application + ports + repository adapter), 422 lines of module-level tests |
| Database migration written | ✅ Yes — same migration file as §13: `20261103000000_mechanic_marketplace_and_community/migration.sql` |
| Database migration applied to a real database | ❓ **Not independently verified** in this consolidation pass |
| Web UI implemented | ❌ No — confirmed on both Rider and Partner sides; the Partner-side routes have no consuming page |
| Mobile UI implemented | ❌ No |
| Automated tests passed | ✅ Yes — `mechanic-marketplace.test.ts` (422 lines) |
| Real-device/manual testing completed | ❌ No |
| Committed to Git | ✅ Yes — commit `2cd6ba8` ("change done"), 2026-11-06, same commit as §13 |
| Deployed to production | ❓ **Not independently verified** (same caveat as §13 — auto-deploy pipeline makes it *likely*, not confirmed) |
| Production-verified | ❌ No |

**Edge cases**: a listing deactivated mid-flow (after a request already exists against it) does
not cancel or otherwise affect the existing request — only new submissions against it are
blocked.

**Integration dependencies**: none beyond the core DB; reuses the existing notification port
(`MECHANIC_REQUEST_RECEIVED`/`MECHANIC_REQUEST_ACCEPTED`/`MECHANIC_REQUEST_REJECTED`/
`MECHANIC_REQUEST_STATUS_CHANGED`).

**Related ADRs**: **099** (retrospective — see `.docs/DECISIONS.md`).

## 15. Membership Offers & Campaigns (M1)

> **Status at a glance**: implemented on `app-release-fixes` (web admin, API, mobile Rider + SP
> membership screens); unit-tested and migration tested on a local Postgres. **Not deployed; the
> `20261214000000_membership_offers` migration is not applied to any shared database.** A 2026-12-22
> audit (see `.docs/CHANGELOG.md`) confirmed free memberships get identical access to paid ones
> everywhere a membership is checked — the only real defect found was that the checked-in generated
> Prisma client and `node_modules` were stale/incomplete for this feature (`tsc`/`next build` failed
> until `prisma generate` + `pnpm install` were re-run); no source change was needed.

**Purpose**: grow Rider and Service Provider sign-ups with free memberships: free trials, launch
offers (first N users), promo codes, camps/campaigns with a QR code, and free memberships given by
the team.

**Roles**: Super Admin (ADMIN + email in `SUPER_ADMIN_EMAILS`) creates/edits offers and gives,
extends or revokes free memberships. Any ADMIN can view. Riders and Service Providers claim.

**Business rules**:
- Every M1 offer gives a free membership for a set duration (days or calendar months, IST). No card
  or UPI mandate, never an automatic charge, no invoice. Paid prices (Rider ₹149/year, SP ₹99/month)
  and Razorpay plans are unchanged.
- Offer settings: type, name, code (promo/campaign only, 4–32 chars, unique), audience (Riders, SPs,
  both), new/existing/all users, duration, participant limit or unlimited, start/end dates,
  active/disabled, terms; campaigns also have location and banner.
- Trial and launch offers appear in the app automatically (one at a time, launch offer first);
  promo and campaign offers need the code typed in "Have a code?".
- One claim per offer per user; one trial per account per account type; no claim while any
  membership is active (no stacking). Limits enforced atomically in the DB.
- Editing an offer only affects future claims.
- Super Admin grants need a reason; extend adds time after the current end date; revoke ends the
  free membership now. Paid memberships can't be changed here.
- Free members get a notification 3 days before the end (daily cron, 10:00 IST).

**Web (admin)**: `/admin/offers` (list, create, enable/disable), `/admin/offers/[id]` (stats: claims,
paid conversions, page visits, store clicks; campaign link + downloadable QR; edit; claim list),
`/admin/free-memberships` (active / ending in 7 days / all; give, extend, revoke), quick grant on
`/admin/partners/[id]`. Public campaign page `/c/[code]`.

**Mobile**: `MembershipOffersSection` on the Rider and Service Provider Membership screens when no
membership is active: offer card ("Start free trial" / "Claim N free") and "Have a code?".

**API**: `GET /api/offers/available`, `POST /api/offers/claim` `{offerId}`, `POST /api/offers/redeem`
`{code}` (10 per 10 min per user), `POST /api/campaigns/[code]/track` (public, 30/min per IP),
`GET|POST /api/admin/offers`, `GET|PATCH /api/admin/offers/[id]`, `GET|POST
/api/admin/free-memberships`, `PATCH /api/admin/free-memberships/[id]` `{action: EXTEND|REVOKE}`,
`GET /api/admin/users/lookup?q=`, `GET /api/cron/membership-expiry-reminders`.

**DB**: `offer`, `offer_redemption`; new columns on `user_membership` / `partner_membership`
(`source`, `offerId`, `grantReason`, `grantedById`, `revokedAt`, `revokedById`, `revokeReason`,
`expiryReminderSentAt`); hidden plans `free-offer-rider-plan`, `free-offer-partner-plan`.

**Env**: `SUPER_ADMIN_EMAILS` (required for any offer/grant write), optional
`PLAY_STORE_URL`, `APP_STORE_URL` (App Store button hidden until set).

**Not in M1**: %/₹ discount promos, bulk grants, SP-funded rider coupons and approval, install
attribution/deep links, staff roles, campaign analytics dashboards.

**Related ADRs**: **103**.
