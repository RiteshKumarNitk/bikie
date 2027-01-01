# Changelog

## 2027-01-01 — SOS is visible only inside its own dispatch radius (ADR-123)

Server, web and mobile. No migration.

- **No more network-wide SOS feed.** A new SOS went to every signed-in web user over `/api/sse`
  (name, type, city, description). It now goes to the admin live feed only.
- **Nearby list follows the dispatch radius.** `GET /api/sos/alerts` shows an alert only to its
  reporter, its assigned helper, people who were paged or responded, and active riders (Be findable
  on, SOS alerts on, fix under 30 min) inside the alert's current radius (5 km, widening to 20 km),
  from their saved location. It used a fixed 25 km around any point the client sent. A viewer who
  isn't active gets a `reason`; web and mobile show what to turn on.
- **Alert links:** `GET /api/sos/alerts/[id]` returns 404 to a Rider outside that rule; the timeline
  no longer lists who was paged except to the reporter and admins.
- **Rounded distances:** 500 m steps for anyone who isn't the reporter, assigned helper or admin.
- **Partner Nearby Requests:** each alert's own current radius instead of 25 km.
- **After the SOS ends** the assigned helper no longer sees the reporter's phone or exact location.
- New setting `SOS_RADIUS_START_KM` (default 5).
- Tests: `pnpm -w run test` 950/950, `pnpm typecheck` clean. `flutter test`/`flutter analyze` not run. Not tried on a phone.

## 2026-12-30 — Profile fixes, auto-closing toasts, club picker, Google Play in-app updates, UPI back in AutoPay (ADR-121, ADR-122)

Branch `profile-fixes`, committed and fast-forwarded to `master`. Mobile only; no server change, no migration.

- **Profile phone was always blank.** The field read `user.phone`, a separate contact column that
  the session never includes; the login number is `user.phoneNumber`. Profile now shows that number
  (read-only, verified icon). The editable field remains only for accounts with no mobile number.
- **Photo never shown.** Profile only ever drew an initial; it now shows `user.image`.
- **"Add your name" after filling the form.** Rider Details and the Business Profile form prefilled
  the name with the phone number a phone signup starts with, so it looked filled and was saved
  unchanged. The field now starts empty until there's a real name. The save itself was checked on a
  local server: `update-user` then `get-session` returns the new name and photo.
- **Service Provider asked for phone and email again after login.** The Business Profile form
  (first screen for a new Service Provider) required "Business mobile" and "Business email" but
  started them empty. They now start as the account's login number and email (never the
  `phone-…@bikie.local` placeholder); a saved profile's values win.
- **AutoPay showed only card and eMandate (ADR-122).** Since `2cd6ba8` (2026-11-06) the hosted
  Razorpay page opened in an embedded WebView, where Razorpay hides UPI. It had been added because
  the separate Chrome app used before it left people in Chrome after paying. Both the Rider and the
  Service Provider screens now open it in a Chrome Custom Tab over BIKIE: UPI apps and UPI ID are
  back, and ✕/Back returns to BIKIE. Rider change made at the owner's request despite the Rider
  AutoPay freeze (mobile only; frozen server code untouched).
- **Profile layout.** Header card (photo, name, mobile, email, Edit profile) and grouped sections:
  Account, Explore/More, Notifications, Help & legal; Payment history added.
- **Toasts didn't close.** Flutter 3.35+ keeps a SnackBar with an action until tapped; toasts now
  set `persist: false` and close after 4 s (location and SOS-subscribe SnackBars after 6 s).
- **Club picker.** "Club member" in Rider Details lists public clubs on BIKIE with search and Join,
  clubs already joined first; joining fills "Club name". Checked on a local server: list, join
  (APPROVED), my-groups.
- **Google Play in-app updates (ADR-121).** `in_app_update` 5.0.0: background download and
  "Restart" for normal updates, full-screen for priority 4–5 or after 7 days ignored.
- **Tests:** new club picker widget test, update-decision tests, phone format and rider-profile
  parse tests. The first full run caught the new header overflowing by 5.8 px at 320 px wide
  (12 layout cases); the phone line now wraps. `flutter test` 1276/1276, `flutter analyze` clean.
  Not tried on a phone; the update flow needs a Play testing track.
- Mobile version `12.0.13+25`.

## 2026-12-30 — Rental Phases 1–3 merged to master; mobile 12.0.9+21

`rental-phase-1` (ADR-116, ADR-117, ADR-119, ADR-120) fast-forwarded into `master` at the owner's
request, which starts the production deploy and applies six additive migrations on web container
start. Before the merge, a local QA run on a throwaway server and database (no external services)
passed 88/88 API end-to-end checks — listing from the model list, common model photo and icon
fallback, publish rule, blocked dates, quote, request/accept/decline/cancel/timeout, pickup code
handover, return with extra cost and deposit refund, review, earnings, admin hide/detail — with
no server errors; web pages for rider, provider and admin loaded. Mobile on-device QA was not
possible on this machine (emulator out of memory); `flutter test` 1261/1261 at the merged commit.
Mobile version bumped to `12.0.9+21` for the release APK. Known at merge: the deploy workflow does
not rebuild the cron container (rental reminders/timeout need a manual rebuild on the VPS); the old
provider app can't hand over or return a bike (server now needs the pickup code); `pnpm db:seed`
fails on legal consent (pre-existing, also on the previous `master`).


## 2026-12-29 — Rental Phase 3: pickup code, handover and return, one extra cost, final bill, earnings; shared bike model list with one common photo per model (ADR-119, ADR-120)

Branch `rental-phase-1`, on top of Phase 2. **Committed and pushed 2026-12-30; not merged, not
deployed; migrations not applied to any shared database.** Phase 3 was first built with handover/return photos and
automatic late/extra-km/damage charges; before anything was committed the owner asked to keep it
small (no photos filling the server, the shop adds any extra cost itself) and to give providers a
shared list of bikes and models. On 2026-12-30, still before any commit, the owner asked for one
common photo per model (e.g. one Activa 6G photo for every Activa 6G listing) so riders can see
the bike; providers still upload nothing. This entry describes the final version.

**Features**
- Riders see a 4-digit pickup code on a confirmed booking (app and web). The shop needs it to
  hand over the bike; 5 wrong codes lock handover for 15 minutes.
- Service Provider handover form: pickup code, rider's driving licence number, odometer, fuel,
  deposit collected, note. No photos.
- "Take back bike" return form: shows how late the bike is, km driven against the km allowed,
  and the rates agreed at booking; the shop enters odometer, fuel, one extra cost with what it is
  for (late return, extra km, damage…), deposit returned (defaults to deposit minus the extra
  cost) and a note. Nothing is charged automatically. The rider gets the final bill (rent +
  extra cost) and the deposit returned, and can then leave a review.
- While on the ride, the rider's booking shows the return time and an SOS button.
- Service Provider Earnings screen: completed rides, rent, extra costs, total, unpaid, per bike,
  one month at a time.
- Admin: Bookings → Details shows rider and shop, licence number, timeline, money, the extra
  cost and both readings (view only; every view is audit-logged).
- New notifications: ride started (with the return time and SOS reminder) and ride completed
  (with the bill).
- Shared bike model list: 114 models from 20 companies (every company's scooters included),
  each with its category and usual engine, fuel and gears. Providers pick company → model on
  mobile and web, or type it under "Other". Admins keep the list at `/admin/bike-models` (add,
  correct, switch off). New Commuter category.
- Providers upload no photos: the bike form no longer uploads photos and publishing no longer
  needs 4 of them. Admins can give each model one common photo on `/admin/bike-models`; every
  listing of that model shows it. A listing shows its own photo (bikes listed before), else its
  model's photo, else the category icon. The provider's form previews what riders will see.

**Technical changes**
- New routes: `POST /api/partner/bookings/:id/handover` and `POST .../return` (JSON),
  `GET /api/partner/earnings`, `GET /api/admin/bookings/:id`, `GET /api/bike-models` (public),
  `GET/POST /api/admin/bike-models`, `PATCH /api/admin/bike-models/:id` (rate limited,
  audit-logged `CREATE_BIKE_MODEL`/`UPDATE_BIKE_MODEL`).
- `PATCH /api/partner/bookings/:id` to `ACTIVE`/`COMPLETED` now answers 409 "Update the BIKIE
  app…", so older provider apps can't skip the code.
- `POST`/`PATCH /api/partner/bikes` accept `modelId` (the server fills name, brand, category and
  specs); without it name, brand and category are sent as before. 400 `MODEL_REQUIRED` /
  `MODEL_NOT_FOUND`. `imageUrl` is optional; a new bike stores `""`.
- `BikeModelDTO.imageUrl` (the model's common photo); admin POST/PATCH accept it (https links
  only, `""`/null removes it). Every bike `imageUrl` riders, owners and admins get is resolved
  when read by one helper (`listingImageUrl`: own photo → model photo → `""`), so a model photo
  change shows on all its listings at once; nothing is copied onto bikes.
- Wrong-code tries are claimed with one conditional SQL update before the code is compared, so
  parallel tries can't exceed 5; codes are compared in constant time. Handover and return are
  conditional status updates in a transaction with the reading write.
- `BookingDTO` gains `pickupOtp` (rider, `CONFIRMED` only), `handedOverAt`, `returnedAt`,
  `depositCollected`, `depositReturned`, `extraCharge`, `extraChargeNote`, `finalAmount`,
  `inspections` (odometer, fuel, note). Partner bookings gain `licenceNumber`.
- Mobile: handover and return screens, fuel picker, Earnings screen (`/partner/earnings`), rider
  pickup code / on-ride / bill blocks; bike form steps Bike → Details → Rules → Review with the
  company/model picker; `bikeIconFor` category icons on bike cards, bike detail and wishlist; the
  rider booking card's image falls back to an icon and its status chip can shrink, so the price
  can't overflow on small screens or large font sizes.
- Web: provider Fleet add form uses the model list, previews the model photo or icon and has no
  photo upload; listing images fall back to the category icon; admin Bike Models page with one
  photo upload per model and a photo column.

**Migrations** (hand-written, additive; **applied only on a local Docker PostGIS database**)
- `20261230000000_rental_handover_phase3`: 2 `NotificationType` values, enums `FuelLevel` and
  `InspectionKind`, 11 `Booking` columns (pickup code and lock, licence, handover/return times,
  deposits, final amount, extra cost and note), table `BookingInspection`, and a pickup code for
  bookings already `CONFIRMED`.
- `20261231000000_bike_category_commuter`: `COMMUTER` added to `BikeCategory` (its own migration,
  because Postgres can't use a new enum value in the transaction that adds it).
- `20261231000001_bike_model_catalog`: table `BikeModel`, `Bike.modelId` (set null on delete), a
  `Category` row for each category type that has none, and the 114 seeded models.
- `20261231000002_bike_model_photo`: nullable `BikeModel.imageUrl`. No data changed.

**Bug fixes found while building**
- The wrong-code counter's SQL sent the lock time inside `CASE` as text, which Postgres refused;
  found by the local real-Postgres check and fixed with `timestamp(3)` casts.

**Tests**
- `vitest` 922/922 (880 at the Phase 2 commit + 42 new); `tsc --noEmit` clean on `@bikie/types`,
  `@bikie/validation`, `@bikie/database`, `@bikie/services`, `apps/web`; OpenAPI regenerated
  (219 routes; `/api/bike-models` public, the admin model routes admin, the other new ones
  partner/session/admin); `next build` green. On this machine the build's default page-data
  workers run out of memory, so it was built with 4 workers via a temporary local
  `next.config.ts` change that was reverted straight after (not part of this change). The four
  migrations applied on a fresh local Docker PostGIS database (`prisma migrate status`: up to
  date), plus 7 throwaway real-Postgres checks there (code storage and visibility, 5 tries then a
  15-minute lock, 12 parallel tries → only 5 counted, handover once with the right code, return
  with an extra cost and bill, admin detail, earnings, and the model list: 114 models / 20
  companies seeded, every category mapped, add / duplicate / correct / switch off, a bike created
  from a model with no photo), plus 4 model-photo checks (own photo wins, else the model's, else
  none, in search, detail, owner fleet, admin list, wishlist and bookings; a photo change or removal
  shows at once, nothing copied onto the bike). Mobile: `flutter analyze` 0 issues; `flutter test` 1261/1261
  (1246 at the Phase 2 commit + 15 new). Nothing exercised on a device, a shared database or a
  deployed backend.

## 2026-12-29 — Rental Phase 2: booking with real times, server price, busy calendar, accept window, notifications (ADR-117)

Branch `rental-phase-1`, on top of Phase 1, committed and pushed on 2026-12-29. **Not merged, not
deployed; migration not applied to any shared database.**

**Features**
- Riders pick pickup and return date-times (each started 24 hours = 1 day). The price comes from
  the server: rent, refundable deposit, delivery charge (shown only), and the total to pay at the
  shop. Nothing is charged in the app.
- Busy calendar: the date picker greys out fully booked or blocked days, and the booking sheet
  says "Already booked from …" before Confirm. Confirm stays off until dates, price and the "I
  have a valid driving licence" tick are all OK. The web bike page does the same and now books
  for real (the fake 5% tax line is gone).
- Bikes tab: a dates chip shows only bikes free for the whole window.
- Requests for non-instant bikes must be accepted within 2 hours (or by pickup if sooner); after
  that they're cancelled automatically and the dates are freed.
- Cancelled bookings show why (rider, declined by shop, cancelled by shop, no-show, timed out)
  and the shop's note. Riders see the shop's address and phone, with Call and Directions, once
  the booking is confirmed.
- Service Provider bookings: five tabs (New, Upcoming, On ride, Completed, Cancelled) with counts,
  accept-by time, overdue flag, Decline/Cancel with an optional note, No-show (after pickup time),
  and Mark paid.
- Notifications: new request/booking, accepted, declined, cancelled, request expired, pickup
  reminder (a day before), return reminder (2 hours before), return overdue, bike hidden by
  BIKIE, and bike paper expiring in 15 days.

**Technical changes**
- New routes: `POST /api/bookings/quote` (public), `GET /api/bikes/:slug/availability` (public),
  `POST /api/partner/bookings/:id/paid`, `GET /api/cron/rental-tick` (every 5 minutes in
  `docker/cron/entrypoint.sh`). `GET /api/bikes` takes `pickupAt`/`returnAt`.
  `POST /api/bookings` takes optional `licenceConfirmed` and refuses `IN_THE_PAST`,
  `TOO_FAR_AHEAD`, `OWN_BIKE`, `LICENCE_NOT_CONFIRMED`. `PATCH /api/partner/bookings/:id` takes
  optional `reason: "NO_SHOW"` and `note`.
- Quote and booking share one evaluator, so they can't disagree. The booking stores rate, days,
  deposit and rules at creation. Accept after the deadline, no-show before pickup, expiry and
  every reminder are conditional updates (claim before you act).
- Older apps keep working: whole-day bookings, no licence tick, same five statuses. They get no
  return or overdue notices (no real return time).
- `scripts/generate-openapi.mjs`: a route that reads the session only if present
  (`getServerSession().catch(...)`) is labelled public, not session. OpenAPI regenerated (213
  routes).
- The deploy workflow rebuilds only `web`. The cron image has to be rebuilt by hand on the VPS
  once (`docker compose build cron && docker compose up -d cron`) for `rental-tick` to run.

**Migration**
- `20261229000000_rental_booking_phase2` (hand-written, additive only): 9 new
  `NotificationType` values; enums `BookingCancelReason`, `BookingPaymentMethod`,
  `BookingPaymentStatus`; 14 new `Booking` columns (payment method/status with defaults, the
  rest nullable); `BikeDocument.expiryReminderAt`; 3 indexes. Applied only to the local Docker
  PostGIS test database.

**Tests**
- `vitest` 880/880 (38 new: booking window rules, quote, create guards, availability, owner
  moves and notifications, scheduled tasks, new route tests, cron auth). `tsc --noEmit` clean on
  types, validation, database, services and web; `next build` green.
- Mobile `flutter analyze` 0 issues; `flutter test` 1246/1246 (17 new: booking calculator and
  quote models, deep links, provider booking tabs model, booking sheet and provider bookings
  widget tests).
- 6 throwaway checks against the local Docker database (not committed): price snapshot and
  defaults, busy ranges and dated search (half-open end), late accept refused, timeout expiry
  once and dates freed, no-show before pickup refused, owner cancel with note, one-shot reminder
  and paper claims, one-shot mark paid. Not tested on a phone, a shared database, or with real
  push/cron.

## 2026-12-28 — Rental Phase 1: listing status, publish rule, blocked dates, bike papers, admin hide (ADR-116)

Branch `rental-phase-1`, committed as `1238bb5` and pushed on 2026-12-29. **Not merged, not
deployed; migration not applied to any shared database.**

**Features**
- Bikes now have a listing status: Draft, Live, Paused or Hidden (by BIKIE). Existing bikes stay
  Live. Riders only see and book Live bikes without an expired insurance, PUC or permit.
- Mobile "Add a bike" / "Edit bike" is now four steps (Basics, Photos & details, Rules, Review)
  with Save draft and Publish. Publishing needs at least 4 photos and a registration number; the
  Review step lists what's missing. Editing a bike that's already out saves changes only.
- My bikes: a status chip on each bike, and Publish / Pause / Make live again / Block dates /
  Papers in its menu. Deleting a bike with bookings offers Pause instead.
- New Block dates screen (whole days, India time) and Papers screen (RC, insurance, PUC, permit;
  private files, 5-minute view links, "valid till" date for the expiring ones).
- New rental rules per bike (registration number, year, fuel, gear, colour, km limit and extra-km
  rate, late charge, min/max days, helmet count, delivery charge) and a "Rental rules" section on
  the rider bike page. Bookings outside the min/max days are refused with the limits in the
  message.
- Admin bikes page: new reasons a bike is off the app, plus Hide (with a reason the owner sees)
  and Show. Admin reads of papers are audit-logged. Web Fleet page shows each bike's status.

**Technical changes**
- New routes: `GET/POST /api/partner/bikes/:id/blocks`, `DELETE …/blocks/:blockId`,
  `GET/POST /api/partner/bikes/:id/documents`, `DELETE …/documents/:type`,
  `PATCH /api/admin/bikes/:id/visibility`, `GET /api/admin/bikes/:id/documents`. Existing
  `POST`/`PATCH /api/partner/bikes` accept the new optional fields and `listingStatus`; older
  clients that don't send it still create Live bikes.
- `publicBikeWhere` adds `listingStatus: LIVE` and "no expired insurance/PUC/permit".
  `createBookingIfAvailable` also checks owner blocks under the same bike-row lock; adding a
  block takes that lock and refuses dates a booking already holds.
- `UploadService` gained private (Cloudinary `authenticated`) upload, signed download link and
  delete. Image sniffing moved from `/api/upload` into `apps/web/lib/file-type.ts`, which also
  recognises PDF for papers.
- `vitest.config.ts` resolves the web app's `@/` alias so route tests can use real lib helpers.
- Mobile `BikeDetail` regenerated with build_runner. Note: `build_runner build --build-filter`
  deleted every other committed `.freezed.dart`/`.g.dart` file in the app; they were restored
  unchanged from git. Restore them the same way if it happens again.

**Bug fixes found while building it**
- A draft could be moved Draft → Paused → Live to skip the publish check; Draft → Paused is now
  refused (409 `INVALID_STATUS_CHANGE`).
- The new form's bottom buttons overflowed a 360dp-wide screen and pushed Next off-screen; they
  now share the row's width.

**Migration**
- `20261228000000_rental_listing_phase1` (hand-written, additive only): enums `BikeListingStatus`,
  `BikeDocumentType`; 18 new `Bike` columns (`listingStatus` default `LIVE`, `minRentalDays`
  default 1, the rest nullable); tables `BikeDocument`, `BikeBlock` with cascading foreign keys
  and 3 indexes. Applied only to a local Docker PostGIS test database.

**Tests**
- `vitest` 842/842 (31 new: fleet application, publish rule, India-time blocks, rental length,
  route tests for blocks, papers, admin visibility and bookings). `tsc --noEmit` clean on
  validation, types, database, services and web; `next build` green.
- Mobile `flutter analyze` 0 issues; `flutter test` 1229/1229 (12 new: models, the 4-step form,
  rental rules section).
- 6 throwaway checks against the local Docker database (not committed). Not tested on a phone, a
  shared database or Cloudinary.


## 2026-12-25 — Failed Razorpay webhooks are retried; lapsed Service Providers can resubscribe (ADR-115)

**Bug fixes**
- `POST /api/webhooks/razorpay`: when processing an event throws, the handler now deletes the
  event's dedup row and answers 500, so Razorpay delivers it again. Before, it answered 200 and
  Razorpay's retry was treated as a duplicate, so a failed paid renewal never extended the
  membership. If deleting the dedup row also fails, it still answers 500 and logs
  `SUBSCRIPTION_WEBHOOK_RELEASE_FAILED` for manual reconcile.
- Service Provider `startSubscription`: with no active membership, an old subscription that had
  charged before no longer blocks a new one when Razorpay reports it `halted` (now cancelled
  immediately first; if that fails, nothing is created) or `cancelled`/`completed`/`expired` (our
  row is synced, no cancel call). `active`/`pending`/`authenticated` still block.

**Technical changes**
- New `razorpayWebhookRepository.releaseEvent` and `PartnerMembershipService.releaseWebhookEvent`.
- Rider `MembershipService.startSubscription` unchanged (frozen pending Razorpay Support).
- No schema change, no migration.
- Docs: `PROJECT_STATUS.md` now records the ADR-114 deploy as live (checked via `/api/openapi`)
  and lists the recurring "failed" deploy status as a known issue.

**Tests**
- 4 new/changed in `apps/web/app/api/webhooks/razorpay/route.test.ts` (20/20), 10 new in
  `partner-membership.service.test.ts` (57/57). Full backend suite 811/811; `tsc --noEmit` clean
  on `packages/database`, `packages/services`, `apps/web`. Not verified against Razorpay or a live database;
  no real payment or webhook replay was made.

## 2026-12-23 — Four SOS fixes: stuck "busy" helpers, "undefined needs help", reopened sessions, lost push taps (ADR-114)

Branch `app-release-fixes`, merged into `master` on 2026-12-23 together with ADR-112 and ADR-113
(which triggers the production deploy). Mobile version bumped to `12.0.8+20`.

1. **Resolve left the helper busy.** `resolveAlert` never closed the helper's session, so the
   helper kept counting as busy and was skipped by every later dispatch and offer. It now
   completes the session. Open-session queries also require the alert to be ACTIVE, which
   frees helpers already stuck by past resolves without a migration.
2. **"undefined needs help".** Escalation ticks loaded alerts without the reporter, so every
   message after the first round had no name or contact. `findAlertsDueForEscalation` now
   returns the full DTO, and the `as any` that hid this from `tsc` is gone.
3. **Finished sessions could be changed.** Cancelling an old session could unassign a newer
   helper. Closed sessions now return `409 SESSION_CLOSED`, and the unassign only happens if
   that session's helper is still the assigned one.
4. **Push tap from a closed app opened Home.** The launch tap was sent before anything was
   listening. It is now kept and handled once the app is ready, for both FCM pushes and
   local notifications.

Fixes 1-3 need a production deploy; fix 4 needs the new APK. Not verified on a device or a
live database.

Also: `scripts/generate-openapi.mjs` now recognises `requireSosAccess` (new `sos-access` label)
and `requireRiderSession` (`session`). Routes moved off `requireMembership` by ADR-107 to 109
were showing as `public-or-unclassified` in the inventory, though they require sign-in.

Tests: `pnpm -w run test` 798/798; `tsc --noEmit` clean on `packages/database`,
`packages/services`, `apps/web`; `next build` green; `flutter test` 1217/1217, `flutter analyze`
no issues.

## 2026-12-23 — Notification permission prompt no longer skipped after an update (ADR-113)

Branch `app-release-fixes`, merged into `master` on 2026-12-23 with ADR-114. Mobile only. Mobile
version bumped to `12.0.7+19`; a local release APK was built for device testing.

- **Bug:** on the `12.0.6+18` test build the location dialog appeared but the notification
  prompt did not. `NotificationPermissionGate` skipped the sheet for 3 days after showing it
  once, using a date saved in SharedPreferences. That date survives an update over an earlier
  build, and Android Auto Backup can restore it after a reinstall. Most likely cause from the
  code; not confirmed on the device.
- **Fix:** while Android can still show the dialog, the sheet is offered once every launch.
  After two denials Android stops showing it, and the "open Settings" sheet keeps its 7-day
  wait.
- **Order:** on a Rider's first launch the notification sheet, the Be Findable sheet and the
  location dialog used to open at the same moment, stacked. Now they take turns:
  notifications, then Be Findable, then location.
- Tests: 4 new or rewritten widget tests. Full `flutter test` 1215/1215, `flutter analyze` no
  issues. Not verified on a real device.

## 2026-12-23 — Location permission asked at least once after install/login (ADR-112)

Branch `app-release-fixes`, merged into `master` on 2026-12-23 with ADR-114. Mobile only. Mobile version bumped to `12.0.6+18`;
a local release APK was built for device testing.

- **Riders:** the system location dialog was never shown to a Rider who tapped "Not now" on the
  Be Findable sheet, or whose account already had Be Findable on (reinstall, new phone — the Home
  banner just showed "Location permission is off"). `BeFindablePromptGate` now asks once per app
  launch after the sheet, while the OS still allows the dialog. Skipped when Enable was tapped
  (already asked), when the permission is granted or blocked, and for Service Providers. When
  granted, sharing resumes immediately for accounts that already had it on. It never turns
  sharing on by itself.
- **Service Providers:** Home already asked, but `getLocationFix()` returned "Location Services
  off" before reaching the permission step, so a provider with GPS off was never asked. On
  Android it now asks first and still reports GPS-off afterwards; iOS is unchanged.
- Tests: 7 new widget tests in `be_findable_prompt_test.dart`. Full `flutter test` 1213/1213,
  `flutter analyze` no issues. Not verified on a real device.

## 2026-12-23 — Five more confirmed gaps fixed: stale cached bans, receipt-numbering collision, login open redirect, broken My Rides tabs, blocked public pages (ADR-111)

Branch `app-release-fixes`, merged into `master` on 2026-12-23 (which triggers the production
deploy). Also bumps the mobile app to `12.0.5+17` and makes the root `.gitignore` ignore every
`.env*` file except `.env.example`.
Continuing the same review pass that produced ADR-110, fixed all five previously-confirmed-but-
deliberately-unfixed issues, starting with the session-cache one as directed:

1. **Ban/mute/suspend/restore never refreshed cached sessions.** The four `ModerationService`
   mutators write `accountStatus` via a raw Prisma call, not Better Auth's `updateUser` — exactly
   the class of write `.docs/ARCHITECTURE.md` already documents as needing
   `refreshCachedUserSessions` afterward (ADR-055/078/082), but these four routes never called it.
   A moderated user's already-cached session could keep passing the moderation check until that
   cache entry's own TTL expired on its own (365-day sessions). Added the call to all four routes
   (`ban`/`mute`/`suspend`/`restore`), matching the existing pattern used by
   `admin/partners/[id]/route.ts` and `admin/account-type-requests/[id]/route.ts` exactly.
2. **A deleted user's cascade-deleted invoice could permanently break receipt numbering for
   everyone.** `nextReceiptNo()` computed `count + 1`; deleting a user whose invoice wasn't the
   most recent of the year left a gap that made the next `count + 1` collide with a later,
   still-existing invoice — and since `createInvoice`'s 6-attempt retry loop recomputes the
   identical input every time, every attempt collided identically and the whole purchase flow
   threw, for any user's next purchase. Now reads the highest existing `receiptNo` suffix for the
   year instead of a row count — immune to gaps anywhere but the very end of the sequence.
3. **Login's `?next=` redirect was a confirmed open redirect.** All five places
   `window.location.href = nextUrl || ...` ran with zero validation on `nextUrl`. New
   `apps/web/lib/safe-next-path.ts`'s `safeNextPath()` only allows a same-origin, path-only value
   (also rejecting `//host` and `/\host`, both still browser-navigable off-origin); an unsafe or
   absent `next` falls back to the existing default dashboard route.
4. **`/dashboard/trips` ("My Rides") tabs never switched.** It was the one page in this codebase
   still destructuring `searchParams` the pre-Next-16 synchronous way; `activeTab` always fell back
   to `"UPCOMING"`. Fixed to `await searchParams`, matching every sibling dashboard page.
5. **Logged-out visitors and crawlers couldn't reach `/`, `/robots.txt`, `/sitemap.xml`, or
   `/faq`.** `proxy.ts`'s matcher excluded `welcome`/`login`/`signup`/the legal pages/`c/`, but not
   those four genuinely public routes, so any session-less, cookie-less request to them was
   redirected to `/welcome`. Added `$` (root), `robots.txt`, `sitemap.xml`, and `faq` to the
   exclusion list; verified by compiling the exact matcher string into a `RegExp` and checking it
   against representative paths.

New tests: four new `route.test.ts` files for the moderation routes (8 cases: refresh happens on
success, never on a rejected request); one new `billing.repository.test.ts` case proving a
receipt-numbering gap from a deleted user's invoice no longer collides; `apps/web/lib/
safe-next-path.test.ts` (8 cases covering same-origin paths, absolute URLs, protocol-relative
`//`/`/\` URLs, `javascript:`, and bare domains). No test added for `dashboard/trips/page.tsx` or
`proxy.ts` directly — neither is importable under this repo's `vitest.config.ts` include globs and
no page-component/middleware test convention exists here to extend; both verified by direct
inspection (and, for `proxy.ts`, by compiling and exercising its matcher regex directly).
`pnpm -w run test` 784/784 (767 prior + 17 new); `tsc --noEmit` clean on `apps/web`,
`@bikie/database`; `next build` green. See ADR-111 for full detail. No Prisma migration. Nothing
exercised on a live/deployed environment.

## 2026-12-23 — "SOS sent successfully" lied: fake (0,0) coordinate, SSE PII leak, Redis-blocked dispatch (ADR-110)

Branch `app-release-fixes`. The owner reported sending a test SOS (from a free-trial Rider and a
free-trial Service Provider account) that showed "sent successfully" but triggered no
notification. Re-reading this branch's own code directly (not trusting a pasted audit written
against a different branch) confirmed three real, independent bugs on that exact path:

1. **No fallback coordinate, ever.** Web (`PanicAlertCards.tsx`) and mobile
   (`send_sos_sheet.dart`) both let a failed GPS capture be "covered" by a typed city, sending
   `latitude/longitude: 0` — a real point in the Gulf of Guinea that the nearby-recipient radius
   search matches nobody against, while the UI still reported success. `Send` is now disabled on
   both clients until a real GPS fix exists; the city field is optional context only, never a
   coordinate substitute. No migration — `latitude`/`longitude` stay required in
   `sosAlertCreateSchema`.
2. **The SOS broadcast leaked full PII to every signed-in user, not just admins.**
   `GET /api/sse`'s `global` channel is drained into *every* authenticated connection (the Chat
   screen's `useSSE()` already opens one for normal use) with zero role/membership check, and
   `POST /api/sos/alerts` pushes the alert onto it **unredacted** — phone, email, exact GPS. Added
   `SOSService.redactAlertForRealtimeViewer()` (wraps the existing ADR-045
   `isPrivilegedViewer`/`redactAlertForViewer`); the SSE route now redacts every `sos_alert` event
   per-connection before emitting it — full detail only for the reporter, the assigned helper, or
   an admin.
3. **An unguarded Redis call, run before the real dispatch, could silently cancel it.**
   `RealtimeService.publishGlobal(...)` was awaited with no `.catch` and ran **before**
   `SOSDispatchService.fanOut(...)` (the call that actually pages nearby riders/Service
   Providers/emergency contacts) — a transient Redis failure there threw out of the whole handler
   before `fanOut` ever ran, even though the alert row was already committed. Reordered so
   `fanOut` always runs first, and wrapped the broadcast in its own `.catch` so it can only ever
   fail silently, never block or pre-empt real dispatch.

New tests: `send_sos_sheet_test.dart` (Send disabled without a GPS fix; sends the real coordinates
once captured), `apps/web/app/api/sos/alerts/route.test.ts` (dispatch runs before the broadcast;
dispatch survives a broadcast failure), `apps/web/app/api/sse/route.test.ts` (redacted for an
unrelated viewer; full detail for the reporter/admin), `packages/services/src/sos.service.test.ts`
(the new facade method's four cases). `pnpm -w run test` 767/767 (758 prior + 9 new); `tsc
--noEmit` clean on `apps/web`/`packages/services`; `next build` green. Mobile: `flutter analyze`
clean; `flutter test` 1206/1206 (1204 prior + 2 new). See ADR-110 for full detail. Nothing
exercised on a real device, a deployed backend, or a live Redis instance — only unit/widget-level
mocks. Also removed a 684MB JVM heap-dump file (`apps/mobile/android/java_pid17276.hprof`) and
three empty debug-log files that had been accidentally committed in this branch's prior commit —
added `*.hprof` to `apps/mobile/android/.gitignore` to prevent recurrence.

## 2026-12-22 — Rider "Be Findable" banner subtitle now matches Partner's wording

Branch `app-release-fixes`, not committed, not deployed. Owner-requested text-only tweak: the
Rider findability toggle's ON/OFF subtitle (`rider_findability_banner.dart`) now reads "Receiving
nearby assistance requests" / "You won't receive nearby SOS requests" — the same phrasing
`PartnerAvailabilityBanner` already uses for its equivalent toggle — instead of the previous
Rider-specific wording ("Nearby Riders are alerted if you send an SOS, and you if they do." /
"You won't be alerted or alert others for nearby SOS."). No behavior change — the label
(FINDABLE/NOT FINDABLE), color, switch, and permission-fix flow are all unchanged. `flutter
analyze` clean, `flutter test` 3/3 on this widget's test file.

## 2026-12-22 — Close two gaps ADR-108 opened, plus an unrelated label bug (ADR-109)

Branch `app-release-fixes`, not committed, not deployed.

An audit of the previous entry (ADR-108) asked two targeted questions, plus one unrelated mobile
bug report, before any code changed:

1. **Can a Service Provider with an active membership list, open-by-ID, or offer help on a RED/
   EMERGENCY alert?** ADR-064 says never — confirmed **yes, this was possible, on all three**:
   - `GET /api/sos/alerts` — `SOSService.getActiveAlerts` had no severity filter, so a Service
     Provider's general browse list included RED alerts (newly reachable by this account type
     since ADR-108 moved this route onto `requireSosAccess()`).
   - `GET /api/sos/alerts/[id]` — same gap (`getAlertById`), reachable by direct ID even before
     ADR-108 (that route was already on `requireSosAccess()`).
   - `POST /api/sos/alerts/[id]/offer` — `offerHelp`'s only category check,
     `partnerMatchesAlertType`, has no RED-type entries, so it falls through to
     `isGeneralResponder` for every RED alert type; a general-responder partner's offer was never
     blocked anywhere in the write path.
   - **Fix:** extended `AlertViewer` (`sos.application.ts`) with `isServiceProvider: boolean`, and
     added `isRedAlertHiddenFromServiceProvider(alert, viewer)` — true for a Service Provider
     viewer who is neither an admin nor the alert's own reporter, on a RED/EMERGENCY alert.
     `getActiveAlerts` filters it out; `getAlertById` returns `null` (surfaces as the route's
     existing `404`, not a distinct error, so existence isn't confirmed to an ineligible viewer).
     `offerHelp` (`session.application.ts`) gained a direct `deriveSeverity(alert.type) ===
     "EMERGENCY"` check inside its `requireAvailableAndCapacity` branch, returning `FORBIDDEN`.
     Riders, admins, and a Service Provider's own self-reported alert are unaffected (offering on
     your own alert was already blocked regardless, by the pre-existing `alert.userId ===
     responderId` check). `declineAlert`/`withdrawOffer` deliberately left unchanged — out of the
     three audited questions, and unreachable through the UI once `getAlertById` is blocked.
2. **Can a free Rider assigned as the SOS helper use every action the app shows them, including
   `resolve`? Can a sender whose membership expires mid-SOS still view offers, accept/reject,
   cancel, and resolve it?** Confirmed **no, for both** — but a route-gate bug, not a service bug:
   `SOSService.resolveAlert`/`cancelAlert` and `SOSSessionService.listOffers`/`acceptOffer`/
   `rejectOffer` already enforce the correct reporter-or-assigned-helper-or-admin (resolve) /
   reporter-or-admin (the other four) ownership internally, with no membership check inside any of
   them — `resolve/route.ts`, `cancel/route.ts`, `offers/route.ts` (GET), `offers/[offerId]/
   accept/route.ts`, and `offers/[offerId]/reject/route.ts` were simply still gated by
   `requireMembership()`. **Fix:** swapped all five to `requireSosAccess()`, the same pattern
   ADR-108 already used for the list/detail/offer/decline/withdraw/session routes. Grants no new
   role capability — a helper still cannot cancel or review/accept/reject offers (only `resolve`,
   which `resolveAlert` already allowed them). `mine`, `rating`, and `sos/partners` are unaffected.
3. **Mobile label bug** (unrelated, found while re-reading `rider_findability_banner.dart` for
   this work): the bold "FINDABLE" label still showed when the sharing preference was on but the
   OS location permission had since been revoked (`needsPermission` true) — the subtitle/color
   already correctly flagged the problem, but the label contradicted them. **Fix:** ported a
   single hunk from the pending, unrelated `master` stash (`stash@{0}`, "Phase C mobile bug
   fixes") — `needsPermission` now renders `'NOT FINDABLE'`. The stash itself was left intact
   (not applied/dropped) for its other, unrelated fixes to be resumed separately later.
- **Tests added**: `safety-location.test.ts` — a general-responder Service Provider with active
  membership/availability cannot offer help on a RED/EMERGENCY alert (`FORBIDDEN`, zero
  `createOffer` calls). `safety-location.e2e.test.ts` — a RED/EMERGENCY alert is hidden from a
  Service Provider viewer via both `getActiveAlerts` and `getAlertById`, but visible to that same
  alert's own reporter, to an admin, and to an ordinary Rider. New
  `apps/web/app/api/sos/alerts/[id]/resolve/route.test.ts` (this repo's first route-handler-level
  test for an SOS route, added because this specific gap lived entirely at the route-gate choice,
  invisible to any service-layer test) — a free Rider assigned as helper can resolve; a reporter
  whose membership has since lapsed can resolve their own alert; unauthenticated gets `401`;
  `FORBIDDEN` from the service surfaces as `403`. `rider_findability_banner_test.dart` — sharing
  on with permission revoked shows `'NOT FINDABLE'` and a Fix button, not `'FINDABLE'`/a Switch.
- **Docs**: added ADR-109 (`.docs/DECISIONS.md`), with an inline superseded-note on ADR-108's
  "Sending an alert stays membership-only" bullet for the five routes that changed. Updated
  `.docs/FEATURES.md` §5, `.docs/API.md`'s SOS section (route table rows + intro, including the
  previously-missing `cancel` row), and `.docs/SOS.md` (§7 route table + two new prose notes).
  `.docs/PROJECT_STATUS.md`: new dated "Active tasks" entry and a new "Latest test results" line.
- **Results**: `pnpm -w run test` 758/758 (752 prior + 6 new); `tsc --noEmit` clean on `apps/web`/
  `packages/services`; `next build` succeeds. `flutter analyze` clean on every touched file;
  `flutter test` 1204/1204 (1203 prior + 1 new). Nothing exercised on a real device or a deployed
  backend. The `20261214000000_membership_offers` migration remains unapplied to any shared
  database, unrelated to this entry.

## 2026-12-22 — Riders view/respond to SOS for free; sending stays paid (ADR-108)

Branch `app-release-fixes`, not committed, not deployed.

- **Fixes the contradiction the previous entry (ADR-106/107) opened**: a membership-less Rider
  could be paged for an SOS alert (push/SMS/WhatsApp/email, consuming one of its 10 SMS slots) via
  `findNearbyAroundPoint`, which has never filtered by Rider membership, and then be refused with
  `403 MEMBERSHIP_REQUIRED` when trying to actually view or act on it.
- **`evaluateSosAccess()`'s Rider branch no longer checks membership**
  (`packages/services/src/modules/identity-access/application/access.application.ts`) — any
  logged-in, non-restricted Rider is allowed outright. This one shared gate covers alert detail,
  offer, decline, withdraw-offer, and session view/status all at once — no per-route change
  needed beyond it. Service Provider handling is completely unchanged: still requires an approved,
  non-suspended profile and an active Partner membership.
- **`GET /api/sos/alerts`** (browsing nearby alerts, not just the by-id detail route) swapped from
  `requireMembership()` to `requireSosAccess()` — it was the one route on this path ADR-107 had
  missed. `POST /api/sos/alerts` (sending) is unaffected, still `requireMembership()`. Every
  reporter-side action on your own already-sent alert (`cancel`, `resolve`, offers list/accept/
  reject, `mine`, post-completion `rating`, `sos/partners`) is unchanged and still
  membership-gated — consistent, since reaching any of those already implies the caller paid to
  send the alert.
- **Removed two now-stale membership-upsell UIs** found while checking the whole path (notification
  → alert detail → offer → acceptance → chat → status updates → completion): a dead
  `isMembershipRequired` branch in mobile's `sos_screen.dart` (the Rider SOS tab could never hit
  it again), and `apps/web/app/(main)/dashboard/sos/page.tsx`'s full-page client-side `isMember`
  block, which gated the entire page — including browsing/responding — behind one
  `/api/membership/active` check, duplicating and now contradicting the server gate. Replaced with
  a real `PanicGateState` passed to `PanicAlertCards` (mirroring `PanicButtonSection.tsx`'s
  existing pattern) so only the New Alert tab shows its own built-in "membership required" card;
  Active Alerts always renders; the separate Nearby Help places lookup (ADR-016, unrelated, still
  paid) keeps its own upsell, scoped to just that tab now instead of the whole page.
- **Tests added** in `identity-access.test.ts` (`packages/services`): a membership-less Rider is
  allowed by `evaluateSosAccess` with zero membership-lookup calls; a restricted
  (`ACCOUNT_RESTRICTED`)/unauthenticated session is still denied before any membership question;
  admin bypasses; a Service Provider with no active Partner membership, or no/`SUSPENDED` profile,
  is still denied exactly as before; a Service Provider with an active membership is allowed; and
  one test directly contrasting `evaluateSosAccess` (allowed) vs `evaluateMembership` (denied) for
  the same membership-less Rider session, proving responding and sending stay on separate gates.
- **Verified:** `pnpm -w run test` 752/752 (7 new); `tsc --noEmit` clean on `apps/web`; `next
  build` succeeds. Not tested end-to-end on a device or a real deployed backend.
- **Docs:** added ADR-108 to `.docs/DECISIONS.md` (marking ADR-107's "Not changed" bullet and
  decision paragraph partially superseded); updated `.docs/FEATURES.md` §5 (SOS), `.docs/API.md`
  (the SOS Emergency section header + the `/api/sos/alerts` route row + the Nearby Riders section),
  and `.docs/SOS.md`'s "Rider dispatch has no membership filter" note to reflect the gap is closed;
  updated `.docs/PROJECT_STATUS.md` (moved the now-resolved "Known bugs" entry here, added this
  entry to Active tasks).

## 2026-12-22 — Four mobile/backend fixes: signup-default, Be Findable un-gated, location prompt, SP location errors (ADR-106/107)

Branch `app-release-fixes`, not committed, not deployed.

- **Default screen (ADR-106).** `/welcome`'s two role cards now route to `/signup` instead of
  `/login` — a fresh install previously defaulted to the login screen, with signup buried behind a
  link inside it. "Already have an account? Log in" is unchanged. `selectedRoleProvider` is set
  before navigation in both cases, so `signup_screen.dart` still preselects the chosen role.
- **Be Findable membership gate removed (ADR-107).** Three routes
  (`PUT /api/rider-location`, `/consent`, `/sos-opt-out`) swapped `requireMembership()` for a new
  `requireRiderSession()` (`apps/web/lib/require-role.ts`) — login required, membership not, but
  still rejects a Service Provider account (so an SP can't newly populate `rider_location` and
  leak into Rider SOS search). `rider_findability_banner.dart`'s locked "Activate ₹149/year
  membership" row was deleted — the toggle now always renders for a signed-in Rider. SOS
  participation itself (`requireSosAccess()`) is untouched and remains membership-gated. Swept the
  rest of the app for "Be Findable sold as a membership perk" copy — found none beyond the deleted
  banner text.
- **One-time post-signup location prompt.** New `BeFindablePromptGate`
  (`apps/mobile/lib/core/widgets/be_findable_prompt.dart`), mirroring `NotificationPermissionGate`,
  wired into `AppShell`. Rider-only, fires at most once per account ever (a flat
  `AppPreferences.hasShownBeFindablePrompt` flag, not a re-prompt interval), skips entirely if
  sharing is already on. Explains the feature with an "Enable" button; never turns sharing on
  without that explicit tap — uses the same `RiderFindabilityService.enable()` the Home banner's
  switch already calls.
- **Service Provider "Use current location" button.** Added `classifyLocationFailure()`
  (`core/location/location_fix.dart`) and wired it into `location_picker_field.dart`'s `_locate()`
  — on an explicit tap that fails, shows the real reason (GPS off / permission denied / permission
  blocked / timeout) via the existing `showLocationFailure()`, with an "Open Settings" action where
  relevant. Deliberately gated to `!automatic` — applying it to the silent auto-locate-on-mount
  path broke `partner_onboarding_location_test.dart`'s GPS-denied test (no Geolocator mock on that
  path); gating to the tap fixed it while keeping the auto-locate path silent as before.
- **ADRs:** added ADR-106 (signup-default) and ADR-107 (Be Findable membership-gate removal) to
  `.docs/DECISIONS.md`; marked the relevant bullets of ADR-014 and ADR-016 superseded in place.
- **Tests:** `flutter analyze` clean on every touched/added mobile file;
  `partner_onboarding_location_test.dart` (13 tests) and `location_picker_field_test.dart` all
  pass; rewrote `rider_findability_banner_test.dart` (membership-locked-state test removed, no
  longer applicable) — 2/2 pass; new `be_findable_prompt_test.dart` — 5/5 pass; updated
  `app_shell_back_button_test.dart` with a `sharingEnabledProvider` stub (unrelated to what that
  file tests) — 4/4 pass, plus `app_shell_test.dart` 6/6. Backend: `tsc --noEmit` clean on
  `apps/web`; `pnpm -w run test` 745/745 (no regressions); `next build` succeeds.
- **Not tested:** none of this was exercised end-to-end on a device or against a real deployed
  backend — see the per-item "what to test on your phone" list reported alongside this entry.
- **Migration check (requested, not run).** Confirmed from `apps/web/.env`'s own
  `BETTER_AUTH_URL`/`NEXT_PUBLIC_APP_URL` (both `http://localhost:3000`, vs. production's
  `https://bikie.app`) that the configured Neon database is the local-dev one, not production.
  `prisma migrate status` against it still fails with `P1001` — root-caused to this sandbox's local
  DNS resolver refusing to resolve the Neon hostname (confirmed alive via `nslookup` against
  8.8.8.8), not a dead database — so actual applied-vs-pending status per the live DB remains
  unverifiable from here. File-level review of every migration under
  `packages/database/prisma/migrations/` found only three with destructive SQL (`DROP COLUMN`),
  all dated 2026-07/08, long predating and unrelated to this work. The newest migration,
  `20261214000000_membership_offers` (2026-12-14), remains purely additive, as already documented
  in the 2026-12-22 offers audit entry below — still not applied anywhere.

## 2026-12-22 — Free-months (offers/M1) audit: access parity confirmed, build was broken

Branch `app-release-fixes`, not committed, not deployed.

- **Audit scope.** Checked every place a free membership (trial / launch offer / promo / campaign /
  Super-Admin grant) could be treated differently from a paid one: offer claim/grant/extend/revoke
  (`offer.repository.ts`), every membership-gated access check (`identity-access` module's
  `evaluateMembership`/`evaluateSosAccess`/`evaluatePartnerCapability`, the Rider "Be Findable"
  consent gate, SOS participation, bike visibility, the one-active-membership purchase/stacking
  guard in both `MembershipService.startSubscription` and `PartnerMembershipService.startSubscription`),
  and both mobile clients' UI (`membership_subscription_display.dart` /
  `partner_subscription_display.dart` hiding the Auto-Renewal/Razorpay card for a free row,
  `MembershipOffersSection`'s post-claim provider invalidation). Every one of these already reads
  the same generic `status === 'ACTIVE' && endDate >= now()` check with no `source`/Razorpay-specific
  filter — **no free-vs-paid access discrepancy found anywhere in the existing M1 code.**
- **What was actually broken: the feature didn't build.** `packages/database`'s generated Prisma
  client predated the ADR-103 migration (`Offer`/`OfferRedemption` models, the 8 new columns on
  `user_membership`/`partner_membership`) — `tsc --noEmit` failed in `packages/database` and
  `packages/services`, and `apps/web`'s `next build` would have failed on `/admin/offers/[id]`.
  Separately, `qrcode` (declared in `apps/web/package.json`, present in the lockfile) was never
  actually installed into `node_modules`, a second independent build blocker on the same admin
  page. Fixed by running `prisma generate` (codegen only, touches no database) and `pnpm install`
  at the workspace root — no source change, no migration change.
- **Verified after the fix.** `tsc --noEmit` clean on `packages/database`, `packages/services`,
  `apps/web`; `next build` succeeds (including `/admin/offers`, `/admin/offers/[id]`,
  `/admin/free-memberships`); `pnpm -w run test` 745/745; `flutter analyze` clean on
  `features/offers`, `features/membership`, `features/partner_membership`; `flutter test` on those
  three feature dirs 37/37. The `20261214000000_membership_offers` migration itself is unchanged
  and **still not applied to any shared database** — nothing here was run against a real DB.
- **Not tested:** end-to-end on a device or against a real deployed environment (the migration
  isn't live anywhere yet, so there is nothing live to exercise).

## 2026-12-22 — App Review rejection 2.1(a) for 12.0.4 (16): Service Provider demo access

- Apple could not access a Service Provider account (the review notes only listed the Rider demo
  number). No code change, no new build.
- **Production data (run by the owner):** demo Service Provider `+919000000002` (`Partner`) set to
  latitude 26.9124 / longitude 75.7873 (Jaipur), `isAvailable = true`, `isGeneralResponder = true`.
  It was already APPROVED with an active partner membership; the demo Rider `+919000000001` already
  had an active membership. Both logins verified by the owner on a device.
- App Review Information to list both demo numbers + `TEST_OTP` (ADR-072) with per-role steps.

## 2026-12-17 — iOS push notifications working (ADR-105)

Not committed, not deployed.

- **Root cause of "no notifications on iPhone":** the app never requested an APNs token (no
  `registerForRemoteNotifications` with the UIScene/implicit-engine AppDelegate), so no FCM token
  and no `push_subscription` row. AppDelegate now requests it, configures Firebase natively and
  sets the APNs token type to `.unknown` (fixes sandbox/production mismatch on locally signed
  release builds).
- **App:** `Runner.entitlements` (`aps-environment`), `GoogleService-Info.plist` added to the Runner
  target, push-token request sends `platform: IOS`, APNs wait 2.5 s → 15 s, `[Push]` logging.
- **Server:** `apns` override in `push.adapter.ts` (`apnsOverridesForType`: default sound, priority
  10 for SOS/ride/chat) — **not deployed**; delivery already works without it (no sound until it is).
- **Firebase:** APNs auth key uploaded for dev + prod (owner).
- **Verified** on a physical iPhone 16 (iOS 27, release build): APNs + FCM token logged,
  `push_subscription` IOS row `fDJjm6BzD0gP…`, test push from the VPS delivered. `flutter analyze`
  clean. New vitest cases in `push-channel.test.ts` **not run** (no Node on this Mac).

## 2026-12-15 — Sign-out fix, SOS radius keeps widening after an immediate admin alert

Not committed, not deployed.

- **Mobile sign-out (bug).** `POST /api/auth/sign-out` was sent with Dio's JSON Content-Type and no
  body; Better Auth answers `400 Invalid JSON` (reproduced against bikie.app with curl). The error
  skipped `state = unauthenticated`, so the button sat on "Signing out…". Now sends `{}`, and
  `AuthController.signOut` always signs out locally even if the server call fails. Verified on a
  physical iPhone (release build).
- **Splash debug banner.** The splash-screen `MaterialApp` lacked `debugShowCheckedModeBanner: false`
  (only visible in debug builds).
- **SOS escalation (ADR-104).** When nobody was found in the starting 5 km radius, dispatch jumped
  the alert to the terminal `ADMIN` tier with no next tick, so the 10/15/20 km steps never ran and
  Service Providers further out were never notified (seen in production logs: four AMBER alerts
  `candidateCount=0` → `NO-RECIPIENTS`, an eligible partner 8.4 km away never reached). Admins are
  still alerted immediately; the alert now keeps its rider tier and keeps widening. Dispatched
  Service Providers now count as responders for the zero-recipient check.
- **Tests.** `flutter analyze` clean, `flutter test test/features/auth` 41/41. Two new vitest cases
  in `safety-location.test.ts` — **not run**: this machine has no Node.js/`node_modules`.
## 2026-12-14 — Membership offers & campaigns (M1) + admin categories / bikes oversight

Branch `app-release-fixes`, not deployed.

- **Offers (ADR-103).** Free trial, launch offer, promo code and campaign/camp offers for Riders and
  Service Providers, one shared engine; Super-Admin free memberships (give / extend / revoke with
  reason). Free memberships only: no mandate, no auto-charge, no invoice. Admin pages Offers &
  Campaigns (QR + link), Free Memberships; public `/c/[code]` page; app "Have a code?" + offer card
  on both Membership screens; daily expiry-reminder cron.
- **Migration** `20261214000000_membership_offers` (hand-written, additive: 5 enums, 2 tables,
  8 nullable/defaulted columns on each membership table, 2 hidden zero-price plans). Applied to a
  local Postgres 16 only; claim race, double claim, grant-while-active, extend, revoke and the
  limit CHECK verified there. **Not applied to any shared DB.**
- **Admin.** New Bike Categories page (create/edit/delete; delete refused while bikes use it). Bikes
  page lists every bike with owner and whether riders can see it (hidden: SP suspended / no active
  membership). Bookings show the Service Provider.
- **Env.** `SUPER_ADMIN_EMAILS`, `PLAY_STORE_URL`, `APP_STORE_URL`. New
  dependency `qrcode` (web).
- **Tests.** vitest all passing (new `offer.domain.test.ts`, `offer.service.test.ts`); `flutter test`
  1,197 passed (new `membership_offers_section_test.dart`); `tsc` clean on web + packages; OpenAPI
  inventory regenerated (203 routes). Not tried on a device or against production.
- **Readiness follow-up.** Super Admin gate test (`apps/web/lib/require-super-admin.test.ts`, 5
  cases); the two hidden free plans are locked in the admin plan edit/delete routes; store links
  renamed to server-only `PLAY_STORE_URL` / `APP_STORE_URL`; app version 12.0.3+15. vitest 734/734.

## 2026-12-13 — Bike categories patch script (Add bike dropdown was empty)

Production has no `Category` rows (`seed.ts` seeds none and there is no admin screen for them), so
the app's Add bike "Category" dropdown was empty and no bike could be listed. New idempotent
`packages/database/prisma/patch-bike-categories.ts` (`db:patch:bike-categories`) creates one
category per `BikeCategory` value that is missing, never updates existing rows. The homepage
category scroller now shows the first letter when a category has no image (next/image throws on an
empty `src`). The app's Add bike form explains when no categories exist. **Not yet run against
production**; deploy the web guard first, then run the script. `flutter test` (partner_fleet +
layout) and web `tsc` clean.

## 2026-12-13 — Mobile release-blocker UI fixes (signup flow, Profile, Membership)

Branch `app-release-fixes` (PR #6), not merged or deployed; tests only, not tried on a device.

- **Signup/login flow.** `routerProvider` used to build a new `GoRouter` on every auth change, which
  disposed Login/Signup mid-flow: new Riders never saw onboarding, a Service Provider signup could
  stop before `completePhoneSignup`, and Login's role-mismatch step never showed. The router is now
  built once (`refreshListenable`), `authFlowInProgressProvider` keeps Login/Signup mounted while
  they finish, and role-based routes (`/`, `/sos`, `/sos/:id`) follow `accountType` live. Rider
  onboarding gets "Skip for now" when it is the only screen.
- **Profile.** Placeholder `phone-…@bikie.local` email and phone-number-as-name are no longer shown
  ("Add your name" + person icon instead). New Privacy Policy / Terms tiles open the current legal
  documents.
- **Membership.** Rider and Service Provider Membership screens no longer show the Purchase plan
  list while the active-membership check is loading or failed (spinner / Retry instead).
- **Tests.** New `test/core/router/app_router_test.dart` (1) and
  `test/features/profile/profile_display_test.dart` (4); `flutter test` 1,195 passed; `flutter
  analyze` on touched folders: no new issues (only SDK `deprecated_member_use` infos).

## 2026-12-13 — Bikes tab city picker + load more; leaving a ride leaves its chat

Branch `app-release-fixes` (PR #6), not merged or deployed; unit tests only, not tried on a device.

**Bikes.** New public `GET /api/bikes/cities` (cities with bike counts, case variants merged) and a
`city` filter on `GET /api/bikes`. Mobile Bikes tab: city picker (saved on the device, opens on it
next time) and pagination with "Load more bikes" (before, only the first 12 bikes ever showed).

**Rides.** Leaving a ride as an approved member now deletes the rider's chat membership, so they no
longer see, send to or get pushes from the ride chat. Existing leftover memberships are not cleaned
up (would need a data fix on the live database).

**Hidden bikes (owner decision).** Riders no longer see or book bikes of suspended Service
Providers or ones without an active Service Provider membership (`publicBikeWhere`, applied to
search, featured, cities, destination bikes, detail and booking). Ownerless and admin-owned bikes
stay visible. No migration.

**Tests.** `vitest` 687/687 (`mergeBikeCities`, leaveRide chat removal, `bike.repository.test.ts`); new
`test/features/bikes/bike_list_provider_test.dart` (3); `flutter test` 1,190 passed; OpenAPI
inventory regenerated (191 routes).

## 2026-12-13 — iOS location permission fix (branch only, not merged)

All seven one-shot location flows (SOS screen, Send SOS sheet, SOS detail offer, Service Provider
SOS accept, Find Service Providers, Nearby Riders, Service Provider location bootstrap) now use one
helper, `getLocationFix()` in `apps/mobile/lib/core/location/location_fix.dart`. It checks Location
Services first, uses a 15 s time limit with a last-known-position fallback, and returns a reason.
When permission is blocked (on iOS, one "Don't Allow" is permanent) or Location Services are off,
the app now shows an "Open Settings" action instead of a dead-end message; the Be Findable toggles
do the same. Removed duplicate keys from `ios/Runner/Info.plist`. Be Findable's iOS "Always" escalation now uses
`permission_handler` (`Permission.locationAlways`), because geolocator's `requestPermission()`
returns early once any decision exists and never showed the Always prompt; new dependency
`permission_handler ^13.1.1` (SPM reads Info.plist; Podfile sets `PERMISSION_LOCATION=1` for
CocoaPods builds). Tests: new
`test/core/location/location_fix_test.dart` (7 cases); `flutter test` 1,173 passed; `flutter
analyze` shows no new issues. Not verified on an iPhone.

## 2026-12-13 — Rental Service Providers can manage bikes and bookings in the app (ADR-101)

PR #3, not merged or deployed yet; typechecks and unit tests only, not tried on a device.

**Backend.** New listings via `POST /api/partner/bikes` now require a provider whose service is
RENTAL (`WRONG_PARTNER_TYPE` otherwise); the slug is generated server-side. New
`GET/PATCH /api/partner/bikes/:id` (edit price, photos, specs, deposit, instant booking, helmet,
ABS, delivery). Deleting a bike with booking history returns 409 `HAS_BOOKINGS` instead of a
foreign-key 500. New `PATCH /api/partner/bookings/:id` lets the bike owner confirm, decline,
hand over and close bookings (bookings previously never moved past their first status unless an
admin changed them). New `POST /api/bookings/:id/cancel` for renters. `GET /api/partner/profile`
returns `features`; `GET /api/partner/bookings` adds the renter's name.

**Mobile.** New `features/partner_fleet`: My bikes, Add/Edit bike (photo + gallery upload), Bike
bookings with action buttons, and a "Rental business" section on the Service Provider Home shown
only to rental providers. Riders get a "Cancel booking" button on PENDING/CONFIRMED bookings.

**Docs.** FEATURES.md §6 no longer claims a mobile Fleet tab or `/api/partners/:id/fleet` routes
that never existed. OpenAPI inventory regenerated (190 routes).

**Tests.** `fleet.test.ts` (9), `partner_fleet_models_test.dart` (5). `vitest` 683/683.

## 2026-12-13 — Login and session fixes (ADR-102) — branch only, not deployed

- **Security:** MSG91 widget login now requires MSG91's reply to name the same phone number the
  login is for; previously a missing phone field was accepted, so an OTP verified on one number
  could sign in to another account. Logs the reply's field names when no phone is found.
- **Sessions:** Better Auth sessions are now stored in Postgres with Redis as a cache
  (`storeSessionInDatabase`), and last 365 days, sliding with use, instead of 7 (owner: stay signed in until the user logs out). No migration.
- **Mobile:** opening the app while offline or during a server error no longer signs the user
  out — it retries, then shows "Couldn't connect to BIKIE" with a Retry button. A 401 only clears
  the token when it is about the token still stored, and never on login/OTP endpoints.
- **Razorpay:** no code change; prefill still needs `RAZORPAY_SUBSCRIPTION_CHECKOUT_MODE=native`
  on the server (owner action, after test-mode check).
- **Tests:** vitest 675/675, `tsc --noEmit` clean for `@bikie/auth` and `@bikie/services`;
  `flutter analyze` (touched files: only pre-existing SDK deprecation infos) and `flutter test`
  1175/1175 on Flutter 3.50.3. Not verified on a device or against production.

## 2026-11-25 — Mobile UI polish: wording audit, responsive layout fixes, AutoPay checkout UX

**Wording.** A full pass over every user-facing string in the Flutter app (1,263 strings, plus
backend messages that reach the app) found no outright misspellings but a lot of inconsistent
terminology. "Partner"/"service provider" → "Service Provider", "Offline" → "Unavailable",
"Sign in"/"Log in" → "Log in", "Auto-debited" → "Paid via AutoPay", "Be findable" → "Be Findable".
The SOS sheets no longer claim your "live GPS" goes out "via SMS" (candidate responders' SMS never
carries GPS). The signup consent error named a non-existent "Legal Terms" document; it now says
"User Agreement" on mobile, web and the backend. The SOS screens no longer show raw internal codes
(`Searching: nearby riders general · 10km`, `FALSE_ALARM`), SOS History no longer shows a raw ISO
timestamp, and "1 response(s)" is now pluralised properly. API error codes sent without a
human-readable message (e.g. `ALREADY_OFFERED`) are now mapped to readable text in the app
(`api_error_messages.dart`) instead of being shown raw.

**Responsive layout.** New `test/layout/responsive_screens_test.dart` renders 35 screens at 320,
360, 390, 412, 430 and 600 px wide at 1.0×, 1.3× and 2.0× text, with long names/emails/titles,
and fails on any overflow (630 cases). Fixed what it found: Payment History rows (fixed-height
three-line ListTile), My Rides stat tiles (fixed 88 px strip), Welcome call-to-action buttons,
Nearby Riders radius chips, Create Ride dropdowns (`isExpanded`), the SOS detail header row, and
flutter_map's non-shrinking attribution row on all four maps (new `OsmAttribution`, still shows the
OSM credit the tile policy requires). Network images now have a loading placeholder and a branded
fallback instead of Flutter's error box (`AppNetworkImage`).

**AutoPay checkout UX.** Razorpay's hosted subscription page opens inside BIKIE
(`InAppPaymentWebViewScreen`, merged from the iOS/WebView work) instead of a separate Chrome window;
when the server enables it (`RAZORPAY_SUBSCRIPTION_CHECKOUT_MODE=native`), Razorpay's in-app
Checkout SDK is used instead, with the member's name, mobile and email prefilled. Double-tapping "Start Membership" can no longer open
two dialogs or send two subscription requests. While a Rider's payment is still pending the button
reads "Retry Payment" and points to "Check status". The Service Provider screen now matches the
Rider screen: a "Set up AutoPay" explanation before leaving the app, an automatic refresh on
return, and one minute of polling after approval starts, so nobody has to pull-to-refresh.
Prices, plan IDs, billing cycles, webhook processing, verification, invoices and idempotency are
unchanged; activation still comes only from the backend.

**Razorpay contact prefill: investigated, needs approval.** Razorpay asks for the mobile number and
email again because the hosted subscription link (`short_url`) cannot be prefilled. Razorpay's
documentation says `notify_info` is used only for notifications and "will not be prefilled in the
checkout as per the government guidelines". Prefill would require moving to Standard Checkout
with `subscription_id` via the native SDK; that is a payment-architecture change and has not been
made pending approval.

## 2026-11-06 — Mechanic Marketplace and Rider Community Groups: backend foundation (retrospective, ADR-099)

Two backend-only features landed in commit `2cd6ba8` ("change done") with no ADR raised at the
time; retrospectively documented now as **ADR-099**, explicitly marked as written after the fact
rather than a prior approval. **No web or mobile UI exists for either feature** — this is backend
foundation only, not a shippable user-facing feature. See `.docs/FEATURES.md` §13/§14 for the
full current-behavior writeup and the 9-dimension granular implementation status (backend/
migration/web-UI/mobile-UI/tests/real-device/git/deploy/production-verified) for each.

**Mechanic Marketplace** (`packages/services/src/modules/mechanic-marketplace/`): `MECHANIC`-type
Partners can list service offerings (`MechanicListing`); Riders can discover nearby listings and
submit service requests (`MechanicServiceRequest`) against them. Price is snapshotted onto the
request at submission time (`quotedPrice`) and never re-derived from a later listing-price change.
Listings are soft-delete only (`isActive`, never hard-deleted). Every status transition
(`PENDING → ACCEPTED/REJECTED → IN_PROGRESS → COMPLETED`, or `→ CANCELLED` from either party) is
an atomic conditional update keyed on the current status. A request's precise location is visible
only to its own Rider and the listing's owning Partner — an unauthorized read returns "not found",
never a partial/redacted row (mirrors the SOS module's `redactAlertForViewer` pattern).

**Rider Community Groups** (`packages/services/src/modules/community/`): Riders can create,
discover, join, and leave Groups/Clubs themselves — wrapping the pre-existing admin-only Group
CRUD rather than replacing it. Public groups join instantly (`APPROVED`); private groups require
the owner/moderator to decide a `PENDING` request (atomic CAS decision, idempotent on a
double-decision race via `ALREADY_DECIDED`). Discovery surfaces public groups only, unconditionally
— a private group never appears in search to a non-member. Leaving sets membership to `REMOVED`
rather than deleting the row, so `@@unique([groupId, userId])` makes rejoining safe (an upsert on
the same row, never a duplicate). Removing a member has a `CANNOT_REMOVE_OWNER` guard.

**Database**: hand-written migration `20261103000000_mechanic_marketplace_and_community` adds
`MechanicListing`, `MechanicServiceRequest`, `MechanicRequestStatus`, `isPrivate` on `Group`, and
new `GroupMember` status values. **Not independently confirmed applied to any real database**
(dev, staging, or production) as of this changelog entry.

**Tests**: `mechanic-marketplace.test.ts` (422 lines) and `community.test.ts` (301 lines), both
part of the full backend suite.

**Committed to Git**: `2cd6ba8`, 2026-11-06 (merged via `48b164e`/`607e569`). **Deployed to
production**: not independently verified — the repo's CI/CD auto-deploys `master` on push, so the
backend code has likely reached the production container, but this was not confirmed against the
VPS. **Production-verified**: no — there is no UI on either platform to exercise it with.

## 2026-10-31 — iOS: first App Store build (2.0.0+12), iPhone-only; production OTP template fixed

First iOS build uploaded to App Store Connect (bundle `com.bikie.mobile`, team `3CN9327FP4`). Two
iOS project changes made for submission: `TARGETED_DEVICE_FAMILY` is now `1` (iPhone-only — was
`"1,2"`; avoids required iPad screenshots and iPad review of a phone layout for this first release,
and must be decided before the first release since a published universal app can't drop iPad), and
`Info.plist` declares `ITSAppUsesNonExemptEncryption = false` (HTTPS only) so App Store Connect
stops asking export compliance per upload. Built without a registered device: `flutter build ipa
--no-codesign`, then `xcodebuild -exportArchive -allowProvisioningUpdates` with `method:
app-store-connect` signs with a cloud-managed Apple Distribution certificate (App Store profiles
need no devices; automatic signing at archive time needs a development profile, which does).

Separately, iOS-simulator OTP sends were failing with MSG91's "Template ID Missing or Invalid
Template": debug builds use the backend-proxied native OTP path (ADR-034), and production's
`MSG91_OTP_TEMPLATE_ID` in `/opt/bikie/apps/.env` held a stale ID. Corrected to the DLT-approved
`BIKIE_Reg` template and the `web` container recreated — env-only, no code change. The WebView
widget path (release builds) was confirmed to initialize cleanly on iOS (no WKWebView storage
errors).

iOS push notifications remain unimplemented (ADR-035 is Android-only; no `aps-environment`
entitlement or `remote-notification` background mode yet).

## 2026-10-28 — Rider membership: an honest "payment pending" state, with bounded auto-polling

Between starting a subscription and the webhook confirming it, the Rider previously saw... nothing
— no active-membership card (correctly, since nothing's confirmed yet) and no indication a payment
was even attempted; the page just looked exactly like no purchase had ever happened. Combined with
Razorpay Subscriptions having no redirect mechanism back to the app (confirmed yesterday — not a
Checkout.js concept), this made it genuinely impossible to tell "still processing" from "nothing
happened" from "silently failed."

`GET /api/membership/active` now also returns `pendingSubscription` — a subscription that's been
created but not yet webhook-confirmed charged (new `MembershipService.getPendingSubscription`,
reusing the existing `findOpenSubscriptionForUser` query; only populated when `membership` is
`null`, never implying activation). Web and mobile both show a distinct "⏳ Payment processing"
card for this state — explicitly separate from "active" and from any failure state, never faked to
either, per spec. Starting a subscription now also triggers an immediate refresh so the card
appears right away instead of waiting for the next poll/focus tick.

Added bounded polling (12 tries, 5s apart = 1 minute) while a subscription is pending — catches a
webhook that lands a few seconds after the Rider returns to the app, without needing a manual pull-
to-refresh, on top of yesterday's resume/focus-triggered refresh. Capped rather than indefinite:
after a minute, the existing resume refresh and the stale-subscription retry logic (on retry) take
over, so the page never polls forever in the background.

Everything in the original "do not fake success" requirement was already true architecturally
(membership only ever activates via the webhook-confirmed `recordRecurringCharge` path, never on
subscription creation, a client return, or a local record alone) — this change is about *surfacing*
that honestly in the UI, not changing the activation logic itself.

Tests: new `MembershipService.getPendingSubscription` tests, new `active/route.test.ts` (4 tests —
this route had no test file before). `vitest` 605→611. `tsc --noEmit` clean, `next build` clean,
`web lint` 0 new issues (including a genuinely new `react-hooks/set-state-in-effect` this change
introduced, fixed by matching the file's existing inline-fetch pattern rather than ignored),
`flutter analyze` clean, `flutter test` 236/236.

Rider-only, per standing scope. The repeated real UPI AutoPay failures seen during testing today
(`payment_timed_out`, then an indefinite "waiting for autopay confirmation" hang) are Razorpay/UPI-
network-side, not something any of today's or yesterday's fixes can resolve — recommended escalating
directly to Razorpay support with the specific payment IDs.

## 2026-10-28 — Fix: retrying a subscription while still mid-authorization cancelled it out from under the Rider

Real-world failure, caught live: a Rider's payment got stuck on "processing" after approving the
UPI AutoPay mandate — production logs showed their own retry had triggered the stale-subscription
retry logic (`startSubscription`'s "cancel an abandoned attempt and start fresh" safety logic) to
cancel the subscription they were still actively authorizing, because that logic only checked
Razorpay's live `status`/`paid_count`, never how recently the attempt had actually started. A row
created 10 seconds ago and a row abandoned 3 days ago both read identically as "non-terminal,
paidCount 0" — the exact case this logic is supposed to clean up, and the exact case it must never
touch, looked the same.

Fixed: `startSubscription` now also checks how long ago the open subscription was created before
treating it as eligible for cancel-and-replace — a row inside a 5-minute grace period (longer than
Razorpay's own typical UPI AutoPay authorization window) blocks the retry instead, with a new
`SUBSCRIPTION_AUTHORIZATION_IN_PROGRESS` (`409`) telling the Rider to finish the one already in
progress or wait a few minutes, rather than silently cancelling a mandate they may still be
approving right now. Only a row older than the grace period is still eligible for the existing
transparent cancel-and-replace behavior, unchanged.

Rider-only for now — the identical retry logic exists in `PartnerMembershipService.
startSubscription` (same bug class, same risk for Service Providers) but wasn't touched here per
explicit scope; flagged for a follow-up decision.

Tests: new grace-period test in `membership.service.test.ts` (asserts no cancel/create call at
all while inside the window) + a new case in the subscription route's error-mapping table test.
`vitest` 603→605. `tsc --noEmit` clean, `next build` clean, `web lint` 0 new issues.

## 2026-10-28 — Fix: findability toggle silently ate errors; auto-refresh Rider membership on return

Two real-device reports investigated end-to-end (traced Flutter → backend → Razorpay, not just the
UI) rather than assumed:

**"Be findable in an emergency" doesn't turn on / snaps back / doesn't respond.** Traced to two
independent causes. (1) `rider_location.sharingEnabled`'s backend routes (`/api/rider-location/
consent`, `/api/rider-location`) are membership-gated — a Rider whose subscription never actually
activated (the webhook bug fixed yesterday) gets a `403 MEMBERSHIP_REQUIRED` on every attempt,
which fully explains "can't turn it on." (2) A genuine, independent bug on top of that: both
`_LocationSharingRowState._toggle` (`home_screen.dart`) and `NearbyRidersScreen._toggleSharing`
had `try { ... } finally { ... }` with **no `catch` block** — any backend rejection (that 403, or
anything else) was silently swallowed; the switch snapped back with zero explanation. Their sibling
toggle right next to each (`_toggleReceiveSosAlerts`) already caught `ApiException` and showed the
message — this exact pattern was just missing on the sharing toggle. Fixed both to match.

**Razorpay doesn't reliably return to BIKIE after subscription authorization.** Confirmed (web
search + Razorpay's own SDK types) that Subscriptions has no `callback_url`/redirect mechanism at
all — that's a Checkout.js (one-time payment) concept only; Razorpay's own documentation explicitly
tells integrators not to rely on a redirect for this reason and to use webhooks/polling instead.
There's no code fix that makes Razorpay auto-redirect here. Implemented the achievable alternative:
the Rider membership page now re-fetches membership status on tab `visibilitychange`/`focus` (web)
and `AppLifecycleState.resumed` (mobile) — covers switching back from the Razorpay tab/external
browser without requiring a manual refresh, mirroring the pattern `RiderFindabilityGate` already
uses for the same reason.

Also re-confirmed (independent of this fix): the renewal-date display logic (`subscription-
display.ts` / `membership_subscription_display.dart`) has no client-side date math anywhere — every
date shown is already backend/Razorpay-derived, never computed from `today + 365 days`. The "wrong
due date" reports are consistent with the same underlying webhook bug (membership stuck
un-activated) rather than a display bug.

Scope: Rider-only, per explicit instruction — Service Provider's equivalent toggle/pages were not
touched, though the same two fixes would apply there too if wanted later.

`flutter analyze` clean, `flutter test` 236/236, `tsc --noEmit` clean, `next build` clean, `web
lint` 0 new issues. No new automated test added for the toggle error-display fix itself (UI-layer
only — the underlying service/repository behavior these toggles call was already covered); flagged
as a gap rather than silently skipped.

## 2026-10-27 — Fix: Razorpay webhook never activated any subscription, ever (wrong event-id field)

Root cause of "membership never auto-activates, I have to manually reconcile every single
purchase" — a complaint spanning both Rider and Service Provider, going back to when the
recurring-subscription feature first shipped. Diagnosed from production logs after the user
captured three real webhook deliveries (`subscription.cancelled`, `.activated`, `.charged`), all
rejected identically: `[Webhook][Razorpay] event has no id, cannot dedupe`.

The webhook handler read the event's unique id from `body.id` — but Razorpay's actual webhook JSON
body has no `id` field at all (`{ entity, account_id, event, contains, payload, created_at }`); the
real per-delivery id is only ever sent via the `X-Razorpay-Event-Id` HTTP header. `body.id` was
always `undefined`, so every webhook call, for every event type, for both account types, was
rejected with `400 MISSING_EVENT_ID` before idempotency claiming — let alone activation — ever ran.
Nothing was wrong with the Razorpay Dashboard configuration, the webhook secret, signature
verification, or the plan/mode setup investigated earlier; the request never got that far.

Fixed to read `X-Razorpay-Event-Id` first, falling back to `body.id` only defensively (a real
delivery never populates it). Test file rewritten to model Razorpay's real payload shape — every
payload literal now omits a body `id` and relies on the header instead, so a regression back to
the original bug would fail the whole suite; added an explicit fallback-still-works test and a
no-id-anywhere-still-400s test.

Tests: `route.test.ts` — 17 tests (2 new, all rewritten to the real payload shape). `vitest`
602→603. `tsc --noEmit` clean, `next build` clean, `web lint` 0 new issues.

## 2026-10-27 — Admin: Rider "who's subscribed" list, matching `/admin/partner-membership`

The Rider membership admin page (`/admin/membership`) only ever had plan CRUD — no way to see
which Riders actually have a recurring subscription, unlike `/admin/partner-membership`'s existing
two-tab layout (Plans + Subscriptions). The backend side of this already existed from the Rider
auto-renewal work (`MembershipService.listAllSubscriptions`, `AdminUserSubscriptionDTO`) but had
no route or UI wired to it.

New `GET /api/admin/membership/subscriptions`, mirroring the Service Provider route exactly.
`PartnerSubscriptionsList` generalized via props (same pattern `MembershipPlansManager` already
used for its own list/cancel URLs and per-type labels) rather than duplicated — both admin pages
now share one component. The cancel action reuses the *existing* `/api/admin/partner-membership/
subscriptions/cancel` route unchanged, since it already resolves account type per-request
(`SubscriptionWebhookRouter`) and works for either side. New `MembershipTabs` (Rider) alongside the
existing `PartnerMembershipTabs` (SP). Sidebar label and page title updated to "Rider Membership"
for parity with "Service Provider Membership".

Tests: new `route.test.ts` (2 tests, mirroring the SP one). `vitest` 600→602. Also fixed a
pre-existing `any` on the same admin page while touching it. `tsc --noEmit` clean, `next build`
clean (172 routes, +1), `web lint` 0 new issues.

## 2026-10-27 — Self-service account deletion, blocked while auto-renewal is active

Requested rule: a user can't delete their own account while a Razorpay Subscription (Rider or
Service Provider) is still actively auto-renewing — they must cancel first; the already-paid
membership period stays usable regardless, only *deletion* is blocked. Auditing the existing code
before building this found there was nowhere to attach the rule yet: the mobile "Delete Account"
button only ever signed the user out (explicitly, by design — ADR-072 deferred real deletion to
"contact support"), and the web `/delete-account` page was pure static instructions. The only real
deletion logic was admin-only, and had its own gap — it flipped a membership to `CANCELLED`
**locally**, never actually calling Razorpay, so an admin-deleted user with a live mandate could
keep being auto-debited with no account left to stop it from.

New `AccountService.deleteOwnAccount` checks both account types' open subscriptions; one already
cancelled locally is trusted without a re-check, an open one is verified against Razorpay's own
live state (not just the local row, which can lag a webhook) — genuinely active blocks deletion,
and a verification failure fails toward blocking too, never toward risking an account vanishing
while it could still be charged. Once clear, it reuses the exact same deletion mechanics an
admin-initiated delete already uses — `AdminService.deleteUser` now also best-effort cancels any
open subscription (immediately, not cycle-end) before deleting, closing the admin-path gap for
both callers at once. New `POST /api/user/delete-account`, always scoped to `session.user.id`.

Web `/delete-account` (the Play Store–required public policy page) stays reachable logged-out; a
new delete button only renders for a signed-in visitor. Mobile's "Delete Account" button now
actually deletes instead of just signing out, surfacing the block reason via toast when applicable.

Tests: new `account.service.test.ts` (7), `admin.service.test.ts` (5, neither service had its own
test file before — both were pure facades), `route.test.ts` (4). `vitest` 583→600. `tsc --noEmit`
clean, `next build` clean, `web lint` 0 new issues (including a pre-existing unescaped-quote lint
error on the same page, fixed in passing), `flutter analyze` clean, `flutter test` 236/236.

## 2026-10-27 — Fix: Rider subscription creation always failed with "Could not start the subscription"

Real-device testing surfaced a genuine bug (not a Razorpay Dashboard configuration problem, which
is what the first few rounds of diagnosis suspected): every attempt to start a Rider yearly
subscription failed with the generic `SUBSCRIPTION_CREATE_FAILED` message. Production logs
(`[Razorpay][createSubscription] subscription creation failed: ...`) showed Razorpay's real
rejection: `BAD_REQUEST_ERROR "Exceeds the maximum total_count (100) allowed for the given period
and interval"`.

Root cause: `RazorpayService.createSubscription` always sent `total_count: 1200` — correct for the
Service Provider's **monthly** Plan (1200 months = 100 years, the "effectively indefinite" value
ADR-094 chose), but Razorpay caps `total_count` per billing *period and interval* combination, not
as one global number. For a **yearly** Plan (Rider, ₹149/year), Razorpay's own maximum is 100 (100
years) — sending 1200 for a yearly Plan means "1200 years," which Razorpay rejects outright, every
single time, regardless of Plan ID correctness or Razorpay mode (live vs test). This had nothing to
do with the Rider Razorpay Plan ID/mode we'd been investigating in prior rounds of diagnosis — the
Plan itself was fine the whole time.

Fixed: `createSubscription` now takes an optional `totalCount` parameter (defaulting to the
existing monthly value, so the Service Provider path is completely unaffected) — `MembershipService
.startSubscription` now passes the new `SUBSCRIPTION_TOTAL_COUNT_YEARLY` (100) explicitly. Both
constants moved to module scope in `razorpay.service.ts` (a `RazorpayService.X` default-parameter
self-reference inside the object literal's own initializer hit `TS7022`).

Tests: new regression test in `razorpay.service.test.ts` locking in that a caller-supplied
`totalCount` is honored instead of the monthly default; `membership.service.test.ts`'s existing
`startSubscription` tests updated to assert the real call now includes `100` as the third argument
(both tests previously only asserted 2 args, which would have silently let this exact bug back in
future). `vitest` 583→584. `tsc --noEmit` clean, `next build` clean.

## 2026-10-27 — Rider membership is now yearly-auto-debit-only for new purchases

Testing on a real device surfaced the actual UX bug: the "Start Yearly Membership" subscription
button added for Riders was a secondary button below the old "Pay once" one-time button, which
stayed primary/default. A real Rider naturally tapped "Pay once" first and saw no auto-renewal
messaging at all — correctly, since that path genuinely isn't a subscription, but confusing since
the new feature looked like it wasn't there.

Fixed by giving Rider the exact same treatment Service Provider membership already got on
2026-10-24: "Pay once" is removed entirely for a real Rider account. The only paid action is now
"Start Yearly Membership — ₹149/year", enforced both in the UI (web `/membership`, mobile
`membership_screen.dart`) and server-side (`/api/membership/checkout` and `.../purchase` now
return `403 ONE_TIME_CHECKOUT_DISABLED`/`ONE_TIME_PURCHASE_DISABLED` for any real Rider's paid-plan
request, mirroring `/api/partner-membership/checkout`/`.../purchase` exactly). The store-review/QA
Rider test account (new `TEST_RIDER_PHONE`-backed `isTestRiderAccount`/`isPaymentExemptTestAccount`,
mirroring the SP ones) keeps the old one-time path, since it can't complete a real Razorpay mandate
authorization. Free plans are unaffected. An existing Rider's already-active one-time membership
is completely untouched — its `status`/`endDate` are never modified and nothing silently converts
it into a subscription — this only changes what a *new* purchase offers.

Also relaxed `purchaseMembershipSchema` to match `purchasePartnerMembershipSchema`: `planId` alone
is now valid input (the schema previously required `paymentId` unconditionally, a leftover from
before the subscription option existed).

Tests: 2 new route test files (`membership/checkout/route.test.ts`,
`membership/purchase/route.test.ts`) mirroring the SP ones exactly — neither existed before this
change, matching a pre-existing test-coverage gap on the Rider side. `vitest` 575→583. `tsc
--noEmit` clean, `next build` clean, `web lint` 0 new issues, `flutter analyze` clean, `flutter
test` 236/236. See ADR-097.

## 2026-10-27 — Admin: global on/off per channel for SOS notifications (push, SMS)

Until now, every SOS alert unconditionally sent both FCM push and SMS (plus WhatsApp/email) to
every resolved recipient — emergency contacts, nearby Riders, eligible Service Providers, and the
platform-admin fallback — with no way to turn any of it off. Added a new admin-only global switch
for the two channels that were requested (push, SMS); WhatsApp/email and every non-SOS
notification (bookings, moderation, …) are untouched.

New singleton `SosNotificationSettings` row (`pushEnabled`/`smsEnabled`, both default `true` — a
fresh deployment behaves exactly as before until an admin changes something). The existing
channel-availability gate (`resolveChannelAvailability`/`channelsForRecipient`, already the single
choke point `dispatchToRecipient` and `sendSosSmsSequentially` both honor) now also factors in
these settings — the three real dispatch call sites (`fan-out.application.ts`'s `fanOut`,
`escalation.application.ts`'s `seedEscalation`/`tickEscalation`, `dispatch.application.ts`'s
orchestrator) fetch the settings once per call and pass them through. Deliberately NOT gated: the
reporter's own "Your SOS alert is live" confirmation push — that's feedback to the person who
triggered the alert, not a dispatch to someone else.

New `GET`/`PATCH /api/admin/sos/notification-settings` (audit-logged as
`UPDATE_SOS_NOTIFICATION_SETTINGS`) and a `SosNotificationSettingsPanel` on `/admin/sos` — two
toggles with live status and a last-changed line. Admin-web-only; no mobile surface for this.

Tests: 5 new in `safety-location.test.ts` (settings-driven channel availability, admin-disabled
push/SMS verified end-to-end through a real `dispatch.fanOut` run — SMS/push skipped, WhatsApp/
email unaffected, reporter confirmation still fires), 6 new in the admin route's `route.test.ts`.
`vitest` 574→575 (net; OpenAPI route-inventory regenerated for the new route). `tsc --noEmit`
clean, `next build` clean (171 routes, +1), `web lint` 0 new issues. See ADR-096.

## 2026-10-26 — Rider yearly auto-renewal (₹149/year, real Razorpay Subscription)

Riders can now subscribe to the yearly Membership plan via a genuine Razorpay Subscription
(AutoPay mandate) instead of only the existing one-time ₹149 purchase. Mirrors the Service
Provider subscription architecture exactly — same retry-safety logic, same webhook event set,
same reconciliation tool, same idempotency guarantees — kept on its own plan/env var so Rider
(₹149/year) and Service Provider (₹99/month) billing can never cross-contaminate.

Schema: `UserMembership` gains 7 nullable subscription fields (`razorpaySubscriptionId` unique,
`razorpayPlanId`, `subscriptionStatus`, `currentPeriodStart`, `currentPeriodEnd`, `cancelledAt`,
`lastPaymentId`) — identical shape to `PartnerMembership`'s existing fields. `MembershipInvoice.
userMembershipId` changed from a unique 1:1 FK to a plain indexed FK (`UserMembership.invoice` →
`invoices[]`) since a subscription now has one invoice per billing cycle, not one ever. Hand-
written migration `20261026000000_user_membership_subscription`, applied to dev/staging; a
patch script (`patch-rider-membership-price.ts`) updates the live plan's price 99→149 — written,
applied to dev, **not yet run against production**.

Backend: `MembershipService.startSubscription`/`cancelSubscription`/`reconcileSubscription`/
`adminCancelSubscription` — same Razorpay-`paid_count`-verified stale-subscription retry logic as
the SP (`paidCount > 0` never auto-cancelled; `paidCount === 0` + non-terminal → safe replace;
verify-failure fails safe, never guesses). New `SubscriptionWebhookRouter.resolveAccountType`
looks up which table (`UserMembership` vs `PartnerMembership`) owns a given Razorpay subscription
id so one shared webhook handler (`/api/webhooks/razorpay`) and the existing reconcile/cancel
admin routes can serve both account types without duplicating the handler. Generalized
`billing.repository.ts`'s subscription-aware payment-type derivation, which was Service-Provider-
only before this change — a real pre-existing gap that would have silently misclassified every
Rider subscription invoice had it shipped as-is. Renamed `createRecurringPartnerInvoice` →
`createRecurringInvoice` (same body, now explicitly generic) and `partner-subscription-display.ts`
→ `subscription-display.ts` (`git mv`, no logic change — it was already generic).

Also fixed two pre-existing bugs surfaced while building this: (1) the billing-repository gap
above, and (2) both the web receipt and the mobile invoice-detail screen hardcoded "Monthly
Auto-Renewal" on every subscription invoice regardless of actual billing cadence — now computed
from `durationDays` (`Yearly Auto-Renewal` for 365-day plans, `Monthly Auto-Renewal` for 30-day).

Web (`/membership`): active-membership card shows Auto-Renewal ON/cancelled/payment-problem state
with explicit backend-sourced dates (never a client-computed "+365 days"), reusing
`subscriptionDisplayState`. Every non-free plan now shows both the existing one-time "Pay once"
button and a new "Start Yearly Membership — ₹{price}/year" button (unlike the SP page, no
test-account gating — the one-time path stays available for existing Riders by design, per the
"don't force conversion" requirement). Mobile: same UI mirrored in `membership_screen.dart`,
including hand-patched `membership_model.freezed.dart`/`.g.dart` (the project's `build_runner`
currently crashes on an unrelated Dart SDK 3.13.0 / `analyzer` 3.9.0 incompatibility — pre-existing
toolchain issue, worked around by transforming the already-correct `partner_membership_model.
freezed.dart` by hand, verified via `flutter analyze`/`getDiagnostics` showing zero issues).

Admin: `ReconcileSubscriptionTool` and the reconcile/cancel routes now resolve and display account
type (Rider vs Service Provider) so one tool/button covers both.

Tests: 565 vitest (42 files, all passing) + 236 flutter (all passing), including new coverage for
subscription start (all 4 retry scenarios), initial payment, yearly renewal, duplicate-webhook
idempotency, failed payment, cancellation, reconciliation (missing-webhook recovery + run-twice
idempotency), webhook routing to the correct account-type service, and UI display states on both
platforms. `pnpm --filter web run typecheck`/`build` clean; `flutter analyze`/`build apk --debug`
clean. Confirmed by design and by test: no monthly/30-day billing logic anywhere in the Rider
subscription path.

**Not done, flagged as a blocker before relying on this in production**: `RAZORPAY_RIDER_
MEMBERSHIP_PLAN_ID` (new env var, must be a real Razorpay Plan billing ₹149/yearly, separate from
`RAZORPAY_SP_MEMBERSHIP_PLAN_ID`) is not confirmed configured on the production VPS — this
sandbox cannot read production environment or the Razorpay Dashboard. The price-patch script has
not been run against production (dev DB only). No new webhook registration should be needed (same
6 subscription events already registered per the earlier SP audit), but this is also unconfirmed
from here. Not committed/pushed — held per explicit instruction pending this gap being closed.

## 2026-10-25 — Admin: reconcile a Service Provider subscription straight from Razorpay

A production incident surfaced the gap this closes: a Service Provider's Razorpay mandate was
genuinely authorized and charged (Razorpay's own page showed "active, next due 25 Nov 2026"), but
BIKIE never reflected it — the `subscription.charged`/`subscription.activated` webhook never
reached the server. Webhooks are best-effort delivery on Razorpay's side, never a guarantee, so
this had to be assumed possible rather than treated as a one-off.

New `RazorpayService.fetchSubscription`/`listSubscriptionInvoices` read Razorpay's own live status
and every PAID invoice for a subscription directly. New `PartnerMembershipService.
reconcileSubscription` replays any paid invoices BIKIE is missing through the exact same
`recordRecurringCharge` path the webhook itself uses — idempotent (keyed on `razorpayPaymentId`,
same as the webhook), so running it on an already-synced subscription, or running it twice, is
always a safe no-op, never a double charge or duplicate invoice. New admin-only `POST /api/admin/
partner-membership/subscriptions/reconcile`, and a "Sync Subscription from Razorpay" button on
`/admin/transactions` — paste the Razorpay Subscription id, see exactly what was synced.

Verified end-to-end against a real Razorpay test-mode subscription (created locally — `localhost`
is unreachable from Razorpay's servers, perfectly reproducing "the webhook never arrives"); full
automated checkout was blocked by Razorpay's own anti-bot checkout protections, not a BIKIE issue.
Also applied 2 previously-pending Prisma migrations to the dev/staging database (unrelated to
production, which already has them) that were blocking local verification of this and the
existing admin Transactions page.

Tests: `RazorpayService.fetchSubscription`/`listSubscriptionInvoices` unit tests,
`reconcileSubscription` (not-found / could-not-verify / replays oldest-first / status-only sync /
idempotency inherited from the existing webhook path), and route transport tests (401/400/404/503/
200 + audit log). `vitest` 467→480. No Rider, SOS, SMS, FCM, or one-time-payment code touched.

## 2026-10-25 — Fix: a failed/abandoned subscription authorization permanently blocked retrying

Root cause of "I couldn't pay, and now I can't subscribe again": `startSubscription` treated ANY
`PartnerMembership` row with a non-terminal `subscriptionStatus` ("created", "authenticated",
"active", "pending", "halted") as an open subscription and refused to start a second one —
correct for a real, already-charged subscription, but wrong for one still sitting in "created"
because the SP's mandate authorization was never completed (their bank/UPI app rejected it,
they backed out, or it simply failed, as happened here with a RuPay-credit-card UPI AutoPay
attempt via PhonePe). No money ever moved and no real mandate exists in that case, yet the SP
had no way to retry — `SUBSCRIPTION_ALREADY_EXISTS` forever, even though nothing was ever
"already" active.

Fixed in `PartnerMembershipService.startSubscription` — deliberately NOT decided from BIKIE's own
stored row alone (a webhook can still be in flight when the SP retries, so a locally-stale
"created" status doesn't prove Razorpay agrees nothing was charged). New `RazorpayService.
fetchSubscription` asks Razorpay directly for its live `status` + `paid_count` (the number of
billing cycles actually charged — the one authoritative "was this ever charged" fact). `paidCount
> 0` always blocks a second subscription, even if the local row looks unactivated. Only when
Razorpay itself confirms zero charges AND a non-terminal status is the old subscription cancelled
(best-effort) and a fresh one created. If the verification call itself fails (network/API error),
the fix fails SAFE — `SUBSCRIPTION_ALREADY_EXISTS`, nothing touched — rather than ever guessing
toward cancelling a subscription whose real state is unknown. Also fixed: `/api/partner-membership/
subscription`'s error responses now include a `message` field (web's `handleStartSubscription` was
reading `data.error`, showing the raw enum string like `SUBSCRIPTION_ALREADY_EXISTS` verbatim —
mobile already preferred `message` via `ApiException.fromResponseData`, so it needed no change).

Note: the original payment failure itself ("Something went wrong. Please try again" on PhonePe's
UPI AutoPay mandate screen, paying via a RuPay credit card) is outside BIKIE's code — that screen
and its error belong to the UPI network/bank (PhonePe + Yes Bank in this case), not to our
Razorpay integration, which never even received a webhook since the mandate was never confirmed.
RuPay-credit-card UPI AutoPay is known to be inconsistently supported bank-to-bank as of this
date; a debit card or bank-account-linked UPI ID is a more reliable retry path today.

Tests: new `RazorpayService.fetchSubscription` unit tests (`razorpay.service.test.ts`); `partner-
membership.service.test.ts` covers real-subscription-blocks, stale-subscription-replaced,
Razorpay's-live-state-overrides-a-stale-local-row (the actual race this fix targets),
skip-cancel-when-already-terminal, proceeds-even-if-cancel-call-fails, and
fails-safe-when-verification-itself-fails. `vitest` 458→467.

## 2026-10-24 — Service Provider membership: monthly auto-debit only, no more "Pay once"

An audit of the recurring-payment implementation (traced the full chain: `subscriptions.create`
→ mandate → `subscription.charged` webhook → new invoice → extended `endDate`, all real, all
unit-tested) surfaced that it was entirely optional: the membership page offered "Pay once" (a
one-time Razorpay Order, no mandate, never auto-renews) as the primary button, with "Start
Monthly Subscription" as a secondary alternative. A Service Provider could — and evidence
suggests at least one did — repeatedly click "Pay once" every month and never actually be on a
subscription.

Business decision: Service Provider membership must be monthly-auto-debit-only. "Pay once" is
removed from the UI (web + mobile) for every real Service Provider; the only paid action is now
"Start Membership — ₹99/month", which creates a real Razorpay Subscription. Enforced server-side,
not just hidden in the UI — `POST /api/partner-membership/checkout` and `.../purchase` now return
`403 ONE_TIME_CHECKOUT_DISABLED` / `ONE_TIME_PURCHASE_DISABLED` for any paid-plan request from a
real account, so a stale mobile build or a direct API call can't bypass it either. Two exceptions,
both unaffected by the 403: a free plan (price 0, none currently active) still activates with no
payment step, and the ADR-089 store-review/QA test account still gets the old simulated one-time
checkout, since Play Store review can't complete a real Razorpay mandate authorization. Riders
(`/api/membership/*`) are a completely separate route tree and are untouched.

New tests: `checkout/route.test.ts` + `purchase/route.test.ts` (8 tests) covering free/test-account
pass-through and the 403 for a real account, with or without a signed Razorpay payment reference.
`vitest` 450→458. Mobile: `flutter analyze` 0 issues, `flutter test` 225 passed (no new mobile
tests — this screen had none before either).

**Not yet verified — do before relying on this in production:** whether
`RAZORPAY_SP_MEMBERSHIP_PLAN_ID` and `RAZORPAY_WEBHOOK_SECRET` are actually set on the VPS, and
whether the webhook is actually registered in the Razorpay Dashboard. If either is missing, a real
Service Provider now has **no way to get a paid membership at all** — the one-time fallback this
change removes was, until now, the thing masking that gap.

## 2026-10-24 — Mobile: back button confirms before exiting the app

Pressing the Android system back button from any bottom-nav tab used to exit BIKIE
immediately, since `AppShell`'s tabs switch via `context.go()` (which replaces the shell's
route rather than pushing one), leaving nothing for the back button to pop. `AppShell` now
wraps its `Scaffold` in a `PopScope` (`canPop: false`) that branches on the current tab: from
any non-Home tab, back returns to Home first (standard Android behavior); already on Home, back
shows an "Exit BIKIE?" confirmation dialog, and the app only actually closes
(`SystemNavigator.pop()`) if "Exit" is tapped. Routes pushed outside the shell (`/bikes/:slug`,
`/trips/:slug`, …) are unaffected — they already pop normally. New widget tests in
`app_shell_back_button_test.dart` cover all four branches. `flutter analyze`: 0 issues;
`flutter test`: 225 passed.

## 2026-10-24 — Admin Transactions: full subscription lifecycle, not just next-debit date

Deepens yesterday's "next automatic debit" addition into the complete picture an admin needs
without ever opening Razorpay: raw subscription status (ACTIVE/PENDING/HALTED/CANCELLED/…),
"Payment method: Automatic subscription payment", how many renewals a subscription has collected
(`renewalCount`, new), and a distinct "Auto-payment failed" banner for pending/halted
subscriptions (previously shown the same as healthy — a real gap, since an admin couldn't
actually tell a failed renewal from a normal one without reading the raw status word). New
`apps/web/lib/admin-subscription-display.ts` is the admin-facing counterpart to the Service
Provider's own `partner-subscription-display.ts` — same priority order (cancelled > payment
problem > active), more raw detail for the admin audience. List gains a dedicated Auto-Renewal
column (ON / OFF / FAILED). Backend: the two parallel paymentType-derivation code paths
(`detailForRow`'s per-row queries, the admin list's bulk `groupBy`) are now one function,
`paymentTypesFor`, used everywhere a `MembershipInvoice` is read — removes duplicate logic and
makes `renewalCount` available consistently rather than needing a third implementation. No change
to Rider membership, SOS, SMS/MSG91, FCM, the webhook, or eligibility logic. `vitest` 432→450.

## 2026-10-23 — Admin transaction detail/list now shows the next automatic debit

The admin Transactions drawer (e.g. `BIKIE-2026-000012`) showed only what was already paid —
payment date, membership expiry, Razorpay IDs — with nothing about the next automatic charge.
Added a dedicated "Auto-Renewal" section (auto-payment ON/OFF, next automatic debit date +
amount, renewal period) sourced from the same `subscription` state the earlier user-facing work
already derives — reused, not reinvented. One new field: `nextPeriodEnd` (the END of the period
the upcoming charge would start), computed server-side as `currentPeriodEnd + this invoice's own
durationDays`, the identical arithmetic `endDate`/`currentPeriodEnd` were already computed with —
never guessed on the client. The admin list's paginated, cross-user queries needed their own
derivation (a `groupBy` finds each referenced subscription's *globally* earliest invoice, not just
the earliest within the current page, so a renewal on page 2 is never mislabeled just because its
authorization charge happens to be on page 1) — regression-tested explicitly. The list also gained
a "Next debit" column and an "AUTO-DEBIT"/"Subscription payment" badge. No change to Rider
membership, SOS, SMS/MSG91, FCM, the webhook, or eligibility logic. `vitest` 429→432.

## 2026-10-23 — Mobile SP subscription: Auto-Renewal card, auto-debit labeling, richer receipts

Extends the web subscription-transparency work to mobile and to payment history/receipts on both
platforms. `partner_membership_screen.dart` gets a dedicated "Auto-Renewal" section (next payment
date + amount, renewal date, valid-until date, ON/OFF state), a proper payment-failure warning,
and a "Cancel auto-renewal?" confirmation naming the exact date access continues until — all
driven by a new `partner_subscription_display.dart` that mirrors the web's pure logic field for
field (same priority order: cancelled > payment-problem > active), unit-tested the same way.
Every successful recurring Razorpay charge already created its own invoice (unchanged) — what was
missing was labeling: invoices now carry a server-computed `paymentType` (`ONE_TIME` /
`INITIAL_SUBSCRIPTION` / `AUTO_RENEWAL`, derived from each subscription's earliest-paid invoice,
never guessed client-side) and, for subscription invoices, the live `subscription` state
(status/next payment/cancelled). Payment History (web + mobile) now shows "Subscription payment"/
"Auto-debited" badges, and both receipt views (mobile's native screen, web's printable HTML) show
payment type, auto-debited yes/no, subscription status, auto-renewal on/off, and the next
automatic payment date + amount. No change to Rider membership, the one-time Razorpay order flow,
SOS, SMS, FCM, or the webhook's own idempotency/activation logic. `vitest` 423→429,
`flutter test` 210→221.

## 2026-10-23 — Service Provider subscription page now shows real auto-renewal dates

`/partner/membership` previously had dead code: it read `razorpaySubscriptionId`/
`currentPeriodEnd`/etc. to decide whether to show the "Auto-renews monthly" section, but
`getActiveMembership` (what backs that page) never actually returned those columns — so the
section never rendered for a real subscriber. Fixed by switching it onto the same `toMembershipDTO`
every other subscription reader already uses (additive — a one-time/free membership's columns are
`null` either way, so no behavior change there). The page now shows: exact next-payment and
"valid until" dates (both straight from `currentPeriodEnd`/`endDate`, never computed client-side),
a prominent warning + payment status when Razorpay reports pending/halted, correct "scheduled for
cancellation, paid period continues" copy, a small period timeline, and pre-subscribe disclosure
copy clarifying this is a recurring charge, not a one-time payment (deliberately without a
fabricated pre-authorization date — Razorpay doesn't assign one until the subscription is actually
authorized). New `apps/web/lib/partner-subscription-display.ts` holds the pure date/status
decision logic, unit-tested directly (`apps/web/lib/**/*.test.ts` is now also picked up by
`vitest.config.ts`, which previously only scanned `app/api/**`). No change to Rider membership, SOS,
SMS, FCM, the webhook, or eligibility logic. `vitest` 412→423.

## 2026-10-23 — Account-type audit: closed a stale-session gap in admin deletion

Full re-audit of signup → account creation → redirection, after a report of Service Provider
signups sometimes landing on the Rider page, and deleted-then-recreated accounts sometimes doing
the same. Most of the chain was already correct (ADR-055 fixed the main version of this bug
previously — `accountType`'s one write path always keeps `role` in step, both platforms check
`complete-phone-signup`'s response before proceeding, both `proxy.ts` and `app_router.dart` read
live server-authoritative `accountType`). The one real gap: `adminRepository.deleteUser` deletes
`Session` rows via raw Prisma, never Better Auth's adapter, so a deleted/anonymized account's
still-held session token could keep resolving from Better Auth's Upstash cache until its own TTL
— bypassing the correct Postgres state. New `invalidateCachedUserSessions` (`packages/auth`)
closes it, wired into `DELETE /api/admin/users/[id]` before the delete runs. Also added the
accountType-mismatch safety check to mobile's signup screen that web's already had. No change to
OTP/SMS, Razorpay, SOS, FCM, or onboarding forms. `vitest` 399→412.

## 2026-10-23 — "Be findable in an emergency" actually stays on

Riders had to re-enable location sharing almost every time they reopened the app. Root cause: the
existing `rider-location-cleanup` cron auto-disables `sharingEnabled` after 30 minutes without a
fresh fix (by design, so opt-in consent doesn't persist forever after the client stops reporting)
— but the mobile client only ever pushed one fix at toggle-on and never again, so the setting
lapsed on its own well before most sessions ended, restart or not. New `RiderFindabilityService`
restores the persisted preference (never cached locally) on every login and app resume, and keeps
a 10-minute background refresh running while the app is alive, so the existing freshness rule
naturally keeps seeing the Rider as active. Logout stops it; a different account logging in on the
same device gets its own setting, never the previous one's. Android permission state is checked,
never silently bypassed or re-requested on every launch. No change to SOS recipient selection,
radius, escalation, or the cron itself. `flutter test` 190→210.

## 2026-10-22 — SOS push notifications now feel like a real emergency alert (ADR-035)

Android SOS pushes were being delivered but didn't feel urgent enough. `sos_channel` already had
max importance + sound + vibration since it was created, so no channel/importance fix was needed
there — added a red tint, public lock-screen visibility, and the `alarm` notification category,
scoped strictly to `SOS_ALERT` (background/terminated via a new `push-channel.ts` helper;
foreground via a new, unit-tested `buildAndroidNotificationDetails` in `push_bootstrap.dart`).
Every other notification type is unchanged. No change to SOS recipient selection, eligibility,
radius, escalation, deep-link routing, SMS/MSG91, Razorpay, or the Firebase project. `vitest`
399 (+8), `flutter test` 178→190.

## 2026-10-22 — Firebase project migrated to `bikie-3baba`, including a fresh VAPID key (ADR-016)

Backend Admin SDK, web client config, the Android `google-services.json`, and
`NEXT_PUBLIC_FIREBASE_VAPID_KEY` (regenerated under the new project's Web Push certificate) were
all moved together from `bikie-b9459` to a new project, `bikie-3baba`, so all four keep naming
the same project (a mismatch between the token-issuing project and the sending project breaks
FCM silently). Local config is now fully consistent; **the production VPS's env vars and the
`web` container still need the same update** — prod otherwise keeps sending from `bikie-b9459`.
No SMS/MSG91, Razorpay, SOS, or auth code touched.

## 2026-09-30 — Service Provider test account activates membership without payment; checkout errors no longer masked (ADR-089)

The web membership modal showed "Payment succeeded but couldn't be verified" for every failed
`/purchase` response — including `409 ALREADY_ACTIVE_MEMBERSHIP` (e.g. an earlier payment had
already activated it). It now treats "already active" as success and otherwise shows the server's
actual reason plus the Razorpay payment id. The allowlisted Service Provider test account
(`TEST_SERVICE_PROVIDER_PHONE`, only while the ADR-072 test bypass is configured) now gets the
simulated checkout and activates paid Service Provider plans without Razorpay, in production too;
no other account is affected. Signature-verification failures are now logged (ids only).
`vitest` 332→336.

## 2026-09-28 — Mobile: notification permission asked deliberately, with an explanation (ADR-093)

Android 13+ shows a fresh install's notifications as "Blocked" until the user answers the
`POST_NOTIFICATIONS` dialog (the manifest already declared it). The app used to fire that dialog
silently from `PushRegistrationService` right after OTP verification — mid-navigation, with no
explanation, at the same moment a new Service Provider gets the location dialog — and never asked
again or offered a way to fix it. Now: once the user is in the signed-in app, a role-aware sheet
explains why (SOS alerts near you / responses to your SOS / SP assistance requests) before showing
the system dialog; after two denials it offers phone Settings instead; "Not now" is respected for
3 days (7 once only Settings can help). Profile shows "Push notifications: On/Off" with the fix.
The permission is re-checked when the app resumes, and the FCM token is registered regardless of
permission, so turning notifications on in Settings works immediately — no restart or re-login.
No server/channel changes. `flutter test` 168→178. Not yet tested on a real device.

## 2026-09-28 — Mobile: Service Provider location setup opens at the provider's location (ADR-092)

The Service Provider location map used to open on a zoom-5 view of all of India with no GPS
lookup, so providers had to hunt for their city — and because the pin was labelled "optional",
many could save without one, which silently excludes them from SOS dispatch and nearby-provider
search. Now: new providers are asked for location permission and the map opens at their GPS
position (zoom 16); the pin is fixed in the centre and the map moves under it; "Use current
location" re-centres; nothing is saved until "Confirm location". Permission denied never blocks
onboarding — the map opens near the typed city (or India) with a "select manually" message.
Existing providers open on their saved pin and are never auto-relocated. A confirmed pin is now
required to save; GPS permission is not. Reverse geocoding runs once per confirmation (not per
tap), identifies itself to Nominatim, and only fills empty address fields. Removed the undeclared
`package:http` dependency (the app's last `flutter analyze` warning). Ride meeting-point picker
unchanged (confirm mode is opt-in). No backend/API/schema/SOS changes. `flutter test` 151→168.
Not yet tested on a real device.

## 2026-09-28 — Versioned legal terms + mandatory signup consent (ADR-091)

New Admin → Legal section (`/admin/legal`): overview of Terms & Conditions, Privacy Policy and User
Agreement (current version, published/updated dates, acceptance counts), version history, a draft
editor with preview and transactional publish, and a filterable Consent Records audit
(`/admin/legal/acceptances`). Published versions are immutable — enforced by DB triggers — and
publishing archives the previous version in the same transaction; partial unique indexes make two
active versions impossible. Web and mobile signup (Rider and Service Provider) now show an
unchecked-by-default consent checkbox linking to the current documents and won't send the OTP until
it's checked; the backend refuses to create any account whose request doesn't name exactly the
current published versions (Better Auth `user.create` hook) and stores one immutable acceptance row
per exact version. Re-consent API (`/api/legal/status`, `/api/legal/accept`) added; no client prompt
yet. Public legal pages render the live published version; new `/user-agreement` page. Migration
`20260928100000_legal_terms_consent` seeds v1 of each document (User Agreement text needs legal
review). `vitest` 332→350, `flutter test` 144→151, migration invariants verified on PGlite.
**Existing mobile builds can't create new accounts after this deploys** — ship the app update with it.

## 2026-09-28 — Mobile: SOS-first rider Home + app-wide responsive layout pass (ADR-090)

Rider Home (`home_screen.dart`) is now a single, screen-sized SOS button that opens the existing
`SendSosSheet` unchanged, plus the rider's active-alert banner and a compact "Be findable in an
emergency" location-sharing switch. The marketplace feed (featured bikes, destinations,
testimonials, profile-completion banner) is gone from Home; everything it linked to is still
reachable — Bikes tab, a new Profile → Destinations tile, Profile → Rider Details (now carries the
completion nudge). Home's app bar gains Nearby SOS alerts (`/sos`) and SOS history
(`/sos/history`), which riders previously could only reach from a push notification. Service
Provider Home is unchanged in structure (Service Providers respond to SOS, they don't send it).

Responsive pass: new `ResponsiveFrame` in `MaterialApp.builder` caps content at 840dp (centered on
tablets / wide landscape) and system font scale at 1.4x; every bottom sheet now scrolls instead of
overflowing (SOS, booking, review, partner details, message actions); fixed-aspect grids replaced
(SOS category picker, partner stats, bike grids now `maxCrossAxisExtent`); `Spacer`-flanked text
rows made flexible; intro slides scroll in landscape; SOS chat card height is screen-relative.
No SOS API, eligibility, severity, SMS, escalation or fan-out code touched. `flutter analyze`
clean (one pre-existing `http` info), `flutter test` 126→144 (new overflow tests across
small/large/landscape/tablet at 1x and 2x font). Not yet verified on a physical device.

## 2026-09-19 — Fixed: SOS SMS content mismatch causing MSG91/DLT Pause Code 211 rejections (ADR-087)

Live production evidence showed the app's own logs reporting a successful SOS SMS send (real MSG91
`reqId`, gateway-accepted) while MSG91's Reports dashboard later marked the same request FAILED —
Pause Code 211, "content do not match the content added on Template." A read-only reproduction
script rebuilt the exact SMS body from a real alert's DB row and diffed it against the MSG91
dashboard's registered template text, proving two defects: a stray space before `;Please` in the
static text, and the location variable using the full reverse-geocoded address (110+ characters,
multiple commas) instead of a short value — MSG91's synchronous API only checks template
id/sender/auth and accepts immediately, so the actual TRAI content-match rejection only ever
surfaced asynchronously on the dashboard, never in our own logs. Fixed both in
`buildSmsTemplateBody` (`dispatch-message.ts`): removed the extra space, and added
`describeShortLocation` — used only by the SMS builder — preferring `area` → `placeName` → `city`
(never inventing new location data), comma/semicolon-stripped, hard-capped at 40 characters.
WhatsApp/email/in-app keep the full address unchanged; `MSG91_SOS_HELP_TEMPLATE_ID`/`MSG91_SENDER_ID`
untouched; SOS severity/eligibility/dispatch rules untouched. `vitest` 297→305, `tsc` clean. No SMS
sent during investigation or verification. See ADR-087.

**Same-day follow-up:** the first cut assumed `area`/`placeName` were always short, which isn't
true in general (reverse-geocoded fields can themselves be long, comma-heavy compounds).
`describeShortLocation` now takes each candidate's own first comma-delimited segment before
falling back to the next field, so a short `area` always wins over a long `placeName`, and a long
`area` still yields its meaningful first fragment instead of a mid-word slice; truncation is now
a last resort, not the first move. Added a real-coordinate fallback for when every human-readable
field is empty. `vitest` 305→315 (10 new, a full A–H edge-case matrix). No SMS sent.

## 2026-09-14 — Membership confirmation SMS audit: code confirmed correct, structured observability added (ADR-086)

Audited a production report that a membership payment succeeds and activates but no confirmation
SMS arrives — traced both the Rider and Service Provider flows end to end against the actual code
(purchase route → signature verification → `purchaseMembership` → membership + invoice creation →
`SMSService` → `sms.adapter.ts` → MSG91 → `confirmationSmsSentAt`) and found every layer already
correct and already test-covered: SMS fires only after verified payment + activation + invoice,
fire-and-forget so a delivery failure never rolls back the purchase, the recipient number is
always the authoritative `user.phoneNumber` (never the stale `phone` mirror), the Rider and
Service Provider paths use their own separate templates with no cross-fallback, and
`confirmationSmsSentAt` is stamped only on a non-failing send with replay protection against
duplicate SMS. No code defect found, so none was invented — added the requested structured,
secret-free observability instead: `MEMBERSHIP_SMS_DISPATCH_START` /
`MEMBERSHIP_SMS_GATEWAY_ACCEPTED` / `MEMBERSHIP_SMS_FAILED` / `MEMBERSHIP_SMS_UNCONFIGURED` /
`MEMBERSHIP_SMS_ALREADY_SENT` / `MEMBERSHIP_SMS_SKIPPED`, each with userId/invoiceId/accountType/
a masked phone/the template env var name/MSG91's request id — the concrete tool to pinpoint the
real production cause on the next purchase, which is necessarily a configuration/deployment gap
(most likely: `MSG91_MEMBERSHIP_SUB_TEMPLATE_ID` / `MSG91_PARTNER_MEMBERSHIP_SUB_TEMPLATE_ID`+
`_TEXT` unset in production — the exact gap already flagged as pending operator action after
ADR-079/080; or stale deployed code; or an unapplied migration). `vitest` 291→295, `tsc` clean.
See ADR-086.

## 2026-09-14 — SOS SMS now sends strictly one recipient at a time; the 10-recipient cap is per-alert, not per-batch (ADR-085)

Corrected two semantics from the same-day ADR-084 work against explicit product requirements.
SMS sends across recipients previously ran in parallel — now a plain sequential loop
(`sendSosSmsSequentially`) awaits each recipient's send fully before starting the next,
nearest-first, with each recipient's failure independently caught so it never blocks or delays
the rest. Separately, the 10-recipient SMS cap was being enforced per dispatch batch — an
alert's first round could select 10, and each later radius-widening tick could select 10 *more*
newly-in-range candidates, for up to 20-30 SMS across one alert's life. It's now a hard 10 for
the alert's entire lifecycle: a new `countSmsSelectedForAlert` (reusing the existing
`SOSTimelineEvent` rows, no schema change) tracks how many candidates have ever been selected,
and each batch is only allowed to select whatever's left of the budget — once 10 is reached, a
later tick's fresh candidates still get in-app/WhatsApp/email, just never an SMS. Caught and
fixed a real regression along the way: the admin-escalation zero-recipient fallback called the
SMS-sending function directly and would have silently lost its own SMS behavior — two
pre-existing tests failing surfaced it immediately. Nearest-first ordering, phone verification/
dedup, RED severity exclusion, requester exclusion, and the single `MSG91_SOS_HELP_TEMPLATE_ID`
template are all unchanged. `vitest` 284→291, `tsc` clean, no schema migration, no queue. See
ADR-085.

## 2026-09-14 — Amber SOS SMS: verified/deduped nearest-10 recipients, structured observability (ADR-084)

Audited the request for "SMS the nearest eligible Amber SOS recipients, max 10, verified,
deduplicated, one at a time, one failure doesn't block the rest, at creation not on acceptance"
against the existing dispatch code — nearly all of it already exists (built across
ADR-059/077/079/080): the nearest-10 cap, per-recipient independent send/failure handling, the
correct `MSG91_SOS_HELP_TEMPLATE_ID` template, dispatch-time (not accept-time) firing, and
retry-safe idempotency (a whole-alert-creation retry replays the cached dispatch summary; a
cron radius-widening tick already excludes anyone previously notified for that alert). Two real
gaps closed, both inside `markSmsEligibility`: a phone-less or malformed-number candidate could
previously occupy one of the 10 slots and waste it (now filtered via the existing
`isValidIndianMobile` check before capping); and a Service Provider's own number coinciding with
their listed contact-person's number could count twice toward the cap (now deduplicated by
normalized phone, closer occurrence wins). Added structured, secret-free observability logs
(`SOS_SMS_DISPATCH_START`/`SOS_SMS_SENT`/`SOS_SMS_FAILED`) alongside the existing log lines.
Explicitly not changed: RED alerts already get this same rider SMS treatment (unrelated to
Service-Provider exclusion, which is untouched) — reported, not silently "fixed" into a
regression. No queue introduced (none exists or is warranted for this flow); no new DLT
template; no schema change. `vitest` 280→284, `tsc` clean. See ADR-084.

## 2026-09-14 — Fixed: mobile Service Provider "Requests" tab never showed eligible Amber SOS requests (ADR-083)

Root-caused a report that an Amber/Assistance SOS reached the recipient's notifications but never
appeared in their Requests tab. The Requests tab (`PartnerRequestsScreen`, Service Provider
accounts only) already correctly queried the real, persistent, database-backed
`GET /api/partner/sos/nearby` — there was no fake/local list. The actual bug:
`partnerNearbyRequestsProvider` returns an empty list whenever the app has no location on file,
and the **only** place in the entire app that ever captured one was the Rider-only SOS screen's
"Share my location" button — a screen a Service Provider account's tab set has no route to at
all. Every Service Provider's Requests tab (and Home's "Nearby Requests" preview) was therefore
permanently, silently empty, indistinguishable from a genuinely idle queue, regardless of how many
real eligible alerts existed — confirmed mobile-only, since the web Partner SOS dashboard already
auto-captures the browser's geolocation on page load. Fixed by porting that same auto-capture
behavior to Flutter: a new `partnerLocationBootstrapProvider`, watched from Home and the Requests
tab, that fetches GPS once automatically and writes it into the same shared location state the
Rider button uses — plus a distinct "couldn't get your location" empty state so a genuine
permission failure no longer looks identical to "no requests." Also investigated, and confirmed
NOT a bug: the missing SMS. The SOS SMS architecture has exactly one SMS, sent at dispatch time
(via `MSG91_SOS_HELP_TEMPLATE_ID`) — there is no separate "on accept" SMS anywhere in the
codebase; that's a gap to scope as its own feature if wanted, not something to invent here. Accept
atomicity, the Amber/Red severity split, and `accountType`-only routing were all confirmed already
correct and untouched. `flutter test` 124→126, `flutter analyze` clean, no backend/schema change.
See ADR-083.

## 2026-09-14 — Investigated mobile account-type routing report; fixed the real gap found (Service Provider membership plan never seeded in production); hardened mobile UserModel against a silent Rider fallback (ADR-082)

Investigated a report that a mobile Service Provider account showed the Rider UI after
logout/login. Traced the complete chain — Better Auth's session creation, `accountType`/`role`
writes, `refreshCachedUserSessions`, the mobile router's `isPartner` check, the login screen's
mismatch handling — and found every piece already correctly implemented per the current
architecture (`User.accountType` server-authoritative, no dual-mode, login always re-reads the
user fresh from Postgres when creating a session). Could not reproduce the incident directly in
this environment. Found and closed one real, related gap while auditing: `UserModel.fromJson`
silently defaulted a missing `accountType` to `'RIDER'` — now throws instead, so a broken/partial
server response fails loudly (a diagnosable sign-in error) rather than silently rendering the
wrong entire app experience. Separately, root-caused a genuine bug reported at the same time —
the Service Provider Membership screen showing the wrong/free price instead of ₹99/month: the
`partner_membership_plan` table in the (dev) database held only the ₹0/100-year legacy plan; the
real ₹99/30-day plan was never inserted, because ADR-056's seed logic — flagged there as "not yet
applied to production" — was apparently never run. Both clients' pricing UI was already correctly
dynamic (no hardcoded ₹99 anywhere); this was a data gap, not a code bug. New idempotent
`db:patch:partner-membership-plan` script (mirrors the existing `db:patch:store-review` pattern)
creates the real plan and deactivates the legacy one — verified against the dev DB, needs running
against production. `flutter test` 119→124, `flutter analyze` unchanged, `tsc` clean. See
ADR-082.

## 2026-09-14 — Fixed: sign-out taking 20-30 seconds (ADR-081)

Sign-out on both web and mobile was hanging 20-30+ seconds even though neither client does
anything but one `POST /api/auth/sign-out`. The delay was inside Better Auth's own sign-out
handler: it deletes the session via 4 sequential, un-parallelized Upstash Redis calls (Redis is
wired in as `secondaryStorage` for cross-instance rate limiting), and the `@upstash/redis` client
was retrying any slow/failing call up to 5× with exponential backoff (~11s of sleep alone per
call) with no request timeout at all — so one unhealthy Redis round could stack across those 4
calls into exactly the reported 20-30s. Fixed by capping the shared Redis client to 1 retry and a
hard 2s per-request timeout (`packages/auth/src/server.ts`), bounding a full Redis outage to
~8-9s worst case instead of 20-30s+, at zero cost when Redis is healthy — session deletion is
already best-effort (the cookie clears either way). Also bounds Better Auth's rate-limiter calls,
which share the same client. No behavior/schema change. `tsc` clean, `vitest` 280/280. See
ADR-081.

## 2026-09-12 — Fixed: SOS SMS silently skipped for recipients with an unsynced phone; Service Provider membership SMS wired to its own template; phone numbers masked in logs (ADR-080)

Root cause of "SOS SMS never arrives": SOS recipient resolution (`findNearbyAroundPoint` for
nearby riders, `findEligiblePartnersNearPoint` for nearby Service Providers) read only
`User.phone` — a secondary field synced to the authoritative `User.phoneNumber` by a verification
callback, not always populated. When it wasn't, the recipient silently had "no phone number" as
far as dispatch could tell — no error, just a skipped SMS channel — even though every other part
of the alert (in-app notification, WhatsApp/email where those channels exist) went through.
Both queries now prefer `phoneNumber`, falling back to `phone` only for older/edge-case rows.
Separately: Service Provider membership purchases now send their own confirmation SMS via a new
`sendPartnerMembershipSubscribed`, gated on two env vars — a DLT template id AND its exact
approved wording (with `{name}`/`{renewalDate}` placeholders) — so it never reuses the Rider
annual template (still wrong for a monthly plan) and never sends fabricated text; it stays
`unconfigured`-and-retryable until an operator registers a real SP template. Every SMS log line
(adapter accept/reject, SOS dispatch errors) now masks the recipient's phone number. Also audited
and reported (not changed): Razorpay is one-time Orders + internally-managed expiry, not a
recurring subscription — no auto-renewal, no cancellation flow exists yet; that's a separate,
larger feature pending go-ahead. SOS severity/eligibility/dispatch rules, the dispatch idempotency
guard, and the escalation "already notified" dedup (no duplicate SMS storms) are all unchanged.
`vitest` 272→280, `tsc`/`next build` clean. See ADR-080.

## 2026-09-09 — MSG91 SMS: final integration audit; adapter delivery diagnosability (ADR-079)

Re-audited the whole MSG91 SMS chain against the operator's three DLT-registered templates.
Conclusion: the three-template architecture (ADR-077) is intact and the rendered bodies already
match the approved DLT text **exactly** — `buildMembershipSubscribedBody` and `buildSmsTemplateBody`
are character-for-character the registered templates, only the `##alphanumeric##` slots vary; both
are now locked by exact-match tests. Membership SMS still fires once, Rider-only, after payment
verification + invoice, deduped by `MembershipInvoice.confirmationSmsSentAt`. SOS SMS still uses
the one "BIKIE_SR" body for every recipient, capped at 10 per batch, skipped safely when the
template id is unset; RED/EMERGENCY still excludes Service Providers. OTP untouched
(`msg91-native-otp.adapter.ts` byte-identical). **The only code change:** `sms.adapter.ts` now
logs and returns MSG91's request id on acceptance (labelled *gateway acceptance, not handset
delivery* — no DLR ingestion), and classifies a rejection (auth key / sender id / DLT template
mismatch / recipient number / balance) into the failure log + returned error; `ChannelResult`
gains optional `detail`. **Service Provider membership (₹99/month) still sends no SMS** — the
"BIKIE_Sub" template is annual-specific; a separate DLT-approved monthly template would be
required and does not exist (not invented here). `vitest` 269→272, `tsc` clean. See ADR-079.

## 2026-09-08 — Service Provider flow: refresh cached session on `partnerStatus` writes; Razorpay contact prefill (ADR-078)

Three field-reported Service Provider bugs, all stale-state, none an `accountType` architecture
problem. **(A)** an SP was shown the Rider experience / stuck on partner onboarding, and **(C)** a
paid SP tapping an SOS notification got "This requires an active Service Provider profile." Both
trace to the same gap: per ADR-055, production serves a `{session, user}` snapshot from Redis, and
`refreshCachedUserSessions` — which re-publishes the live DB row — was never called after a
`User.partnerStatus` write, so `partnerStatus` stayed cached as `null` (→ `evaluateSosAccess`
returns `PARTNER_NOT_APPROVED`; the mobile router keeps `needsPartnerOnboarding` true). It is now
called after `PUT /api/partner/profile`, `POST /api/partner/application/{submit,reapply}`, and
`PATCH /api/admin/partners/[id]` (refreshing the applicant's session). The mobile app also
refreshes the session on a notification tap (best-effort) before routing, so a tap lands on the
correct Rider/SP screen. **(B)** Razorpay checkout re-asked for the mobile number because the two
mobile checkout screens passed `contact: user?.phone`, a field `get-session` never populates —
Better Auth returns `phoneNumber`. `UserModel` gains `phoneNumber`; both screens now prefill
`contact: user?.phoneNumber` (left unset, so Razorpay asks, when the account has no number — the
backend still bills against the server-side `User.phoneNumber`, and nothing writes the checkout
contact back). No `accountType`/SOS-severity/OTP/membership/pricing change, no dual-mode, no
schema change, no migration. `tsc` clean, `next build` clean, `vitest` 269, `flutter analyze`
clean (1 pre-existing), `flutter test` 119. See ADR-078.

## 2026-09-08 — MSG91 SMS: exactly three DLT templates, one per type, no fourth (ADR-077)

BIKIE has exactly three SMS types → three DLT templates: **OTP** (`MSG91_OTP_TEMPLATE_ID`, native
OTP flow — untouched), **membership** (`MSG91_MEMBERSHIP_SUB_TEMPLATE_ID`), **SOS/Amber**
(`MSG91_SOS_HELP_TEMPLATE_ID`). The adapter used to substitute `MSG91_TEMPLATE_ID` for any send
without an explicit template id, so a typed SMS whose own var was unset went out under the wrong
template and was silently rejected by India's DLT firewall. Now the adapter uses the given
template id verbatim and never borrows another; the membership sender refuses (returns
`unconfigured`, `confirmationSmsSentAt` stays null to retry) when its var is unset, and **every**
SOS dispatch recipient's SMS — nearby responders and the reporter's own contacts/admins alike —
goes under the one `MSG91_SOS_HELP_TEMPLATE_ID` template (skipped per recipient, other channels
unaffected, when unset). `MSG91_TEMPLATE_ID` is **deprecated** — no product SMS reads it; only the
internal `/admin/sms` free-text tool did, and it now sends untemplated. `SMSService.sendSOSAlert`
(0 callers) removed. No SOS severity/eligibility/dispatch-rule change, no schema change, no
WhatsApp, OTP flow byte-for-byte identical. `vitest` 262→269, `tsc` clean. See ADR-077.

## 2026-09-08 — Admin: real Revenue Reports + a Transactions browser (ADR-076)

`/admin/reports` was a hard-coded "coming soon" stub — no API, never built — and there was no
admin Transactions view at all. Both are now real, built server-side from the existing
`MembershipInvoice` ledger (ADR-070), whose amounts are frozen at purchase time (a ₹1 payment
always reports as ₹1, never recomputed from a plan's current ₹99). New admin-only routes
(`requireRole("ADMIN")`): `GET /api/admin/reports` (revenue rolling windows + range-scoped, by
account type, by plan, by status, membership summary, daily time series) and
`GET /api/admin/transactions` (+ `/[id]`, + `/export`) with server-side pagination, filters
(account type / status / plan / date range), search (name / phone / Razorpay payment+order id /
receipt no) and sort. `/admin/reports` rewritten with range presets + custom dates, summary
cards, recharts (revenue & transactions over time, account-type & status pies) and real empty
states; new `/admin/transactions` page with a filter bar, paginated table, detail drawer and a
CSV export that respects the active filters. Nav gains a "Finance" group. **Deferred:** a
failed/pending/cancelled-payment ledger (`PaymentTransaction`) — needs a schema migration and
Razorpay-webhook wiring; until then the payment-status report shows only PAID / REFUNDED and says
so. No schema change; `vitest` 262/262, `tsc` clean, OpenAPI inventory regenerated. See ADR-076.

## 2026-09-07 — Admin: edit membership plans; clearer delete behaviour

`/admin/membership` and `/admin/partner-membership` now have an **Edit** button per plan (name,
description, price, duration, benefits) — the `PATCH /api/admin/*/plans/[id]` route already
existed, there was just no UI for anything but the active/inactive toggle. **Delete** is unchanged
on the backend: a plan with any current or past subscriber can't be removed (the DB keeps the
reference so billing/subscription history stays intact — same principle as ADR-074), and the API
returns a 409 explaining that. The admin UI now adds a confirm step and, on that 409, offers to
**deactivate** the plan inline instead (which stops it being offered to new members without
touching existing ones). The active/inactive toggle's toast now says "activated"/"deactivated".
No API or schema change.

## 2026-09-07 — Mobile membership checkout: native Razorpay SDK (UPI + all methods); checkout `receipt` 500 fixed (ADR-075)

Membership purchase in the Flutter app was dead once real Razorpay keys went live — the screens
only sent a `DUMMY-<uuid>` id, which `/api/*/purchase` now rejects with
`PAYMENT_VERIFICATION_REQUIRED`. The Rider and Service Provider screens now run the real flow:
`POST /api/*/checkout` for a server-priced order → **Razorpay checkout via the native
`razorpay_flutter` SDK** (`core/payments/razorpay_checkout.dart`) → the
`razorpay_order_id/payment_id/signature` triple is posted to `/api/*/purchase` for server-side
signature verification. A first pass hosted `checkout.razorpay.com` in a WebView, but Razorpay
Checkout hides the **UPI-intent** option inside a WebView (only cards / netbanking / wallets
showed) — the native sheet lists UPI apps + UPI ID + QR alongside everything else. `AndroidManifest`
gains a `<queries>` entry for `scheme="upi"` and `Info.plist` an `LSApplicationQueriesSchemes`
list so Checkout can see installed UPI apps. Key id still comes from the server (app embeds no
key). Free Service Provider plan path unchanged; the `DUMMY-` path is kept only for local dev
(`razorpayConfigured: false`). Also fixed a **500** on `POST /api/membership/checkout`:
`RazorpayService.createOrder` passed a ~50-char `receipt` (Razorpay's max is 40) and didn't catch
the throw — it now truncates `receipt` and returns `null` on any Razorpay failure (→ clean
`503 CHECKOUT_UNAVAILABLE`, real error logged), and both checkout routes pass a short receipt. No
schema change; `vitest` 262/262, `flutter test` 119/119. See ADR-075.

## 2026-09-07 — Fix: `/api/notifications` hammered by the navbar bell

The notification bell and the notifications tab each ran their own 45s `setInterval` poll plus a
fetch on every mount, with no coordination — and the bell is rendered twice in the navbar and
gated behind `!isPending && session`, whose `isPending` flickers on navbar re-renders (every
scroll), so the bell was remounting and re-fetching `GET /api/notifications` in bursts. Replaced
both with a single shared `useNotificationPoll` subscriber (`apps/web/lib/use-notification-poll.ts`):
one module-level interval (60s), a 15s min-refetch gap that makes a remount a no-op, a single
in-flight request shared by all consumers, and no polling while the tab is hidden (with one
immediate refresh on re-focus). Marking read in the tab now updates the bell badge instantly via
the shared cache. `NotificationsTab` no longer takes a `userId` prop. No API/schema change.

## 2026-09-07 — Admin can now delete a rider/user account that has history (ADR-074)

Deleting a user in the admin panel failed with "This user has existing bookings, reviews,
organized rides, or moderation history and can't be deleted" for any account that had actually
used the app. `DELETE /api/admin/users/[id]` now falls back, when a hard delete is blocked by
those records, to **erasing the account in place**: it wipes the name, email, phone and photo,
deletes every login method and session, cancels any active membership, and permanently bans the
account. The bookings / reviews / rides / audit history stay intact but are now attributed to an
anonymous "Deleted User" — other users' data and safety records are never touched. A fresh
account with no history still deletes completely as before. The confirm dialog and toast explain
which of the two happened. No schema change. See ADR-074.

## 2026-09-06 — Razorpay test credentials wired in; checkout client brought up to Razorpay's docs (ADR-073)

The membership Razorpay flow (built in ADR-043/069/070 but never run — the keys were blank) is
now activated with a Razorpay **test-mode** Key ID. Alongside it, the checkout client was
hardened against Razorpay's own Standard Checkout guide: every order now carries `notes` with the
buyer id, plan id, plan name and account type (for dashboard reconciliation and a future
`order.paid` webhook); the checkout modal now handles `payment.failed` so a terminal failure
shows in the UI instead of hanging; it prefills the signed-in user's name, email and phone; and
it uses the BIKIE brand colour. The server-side HMAC signature verification, idempotency and
dev-fallback gate were already correct and unchanged. **To go live for testing, add
`RAZORPAY_KEY_SECRET` to `apps/web/.env`** (Razorpay Dashboard → Account & Settings → API Keys) and
restart the dev server; until then the simulated checkout still runs. Still deferred: the
`order.paid` webhook, rejecting a plan/amount mismatch on `/purchase`, and mobile checkout. See
ADR-073.

## 2026-09-02 — Fix: store-review test number rejected as "does not exist" (ADR-072 follow-up)

The Play Store reviewer hit "No account found for this number. Sign up instead." because both
login screens call `GET /api/auth-helpers/phone-exists` *before* any OTP step, and the bypass
number only resolves once the demo account actually carries it as `user.phoneNumber` — and the
seed (`SEED_DB=false` in `docker-compose.yml`) has never run against production, so
`rider@bikie.app` / `partner@bikie.app` don't exist there at all. Added a scoped, idempotent
`packages/database/prisma/patch-store-review-phones.ts` (npm script `db:patch:store-review`) that
**creates** those two accounts if missing (phone+OTP login needs no password row) and otherwise
just updates them: `phoneNumber` + `phoneNumberVerified` from `TEST_RIDER_PHONE` /
`TEST_SERVICE_PROVIDER_PHONE`, `accountType`/`role`, and for the Service Provider an APPROVED
`Partner` profile (+ `partnerStatus`, else `partner/layout.tsx` bounces to `/partner-onboarding`)
and one ACTIVE `PartnerMembership`. It reclaims the number from an un-onboarded
`phone-…@bikie.local` stub but refuses to take it from a real account, and refuses to run if the
two numbers are equal. Ends with a read-back verification block. No schema or migration change.

Second fix, same day — after the accounts existed the web login then failed with *"MSG91 widget
not ready"*: `phone-exists` passed, but the page still tried to send a real OTP because the
client-side `NEXT_PUBLIC_TEST_*` allowlist wasn't compiled into the deployed build.
`GET /api/auth-helpers/phone-exists` now also returns **`testOtpBypass`** (server-side, from the
runtime `TEST_*_PHONE` + `TEST_OTP` env via `isTestBypassPhoneNumber`), and both the web
(`login/page.tsx`) and mobile (`auth_repository.dart` + `login_screen.dart`) login flows use it to
skip MSG91 entirely — so a review test number works even when the client build never received the
`NEXT_PUBLIC_TEST_*` / `--dart-define` allowlist. The mobile `app_config.dart` fallbacks are also
now filled with the two review numbers (belt-and-suspenders). `UserService.phoneNumberExists`
return type gains `testOtpBypass: boolean`. No schema change; backend vitest 262/262,
`flutter test` green.

## 2026-08-30 — Store-review sign-in, mobile "Delete Account", web email-login button (ADR-072)

Google Play / App Store review can't verify a real SMS OTP, so the test Rider / Service Provider
phone numbers plus the fixed `TEST_OTP` now sign in against the **production** backend too — but
only when those env vars are explicitly set (a deploy that leaves them blank has no bypass at
all, exactly as before). On the website, entering an allowlisted number
(`NEXT_PUBLIC_TEST_RIDER_PHONE` / `NEXT_PUBLIC_TEST_SERVICE_PROVIDER_PHONE`) skips the MSG91
widget entirely and posts the typed code straight to the backend; on the mobile app the same
works in release builds, not just debug. The seeded `rider@bikie.app` / `partner@bikie.app` demo
accounts are the review credentials — they now carry a real phone number, and the Service
Provider one is seeded with an active membership so a reviewer can actually use the gated
features. The mobile Profile screen gains a **"Delete Account"** button for both account types;
for now it signs the user out on that device only and does **not** delete any data (the confirm
dialog says so) — a stopgap for the Play Store requirement, to be wired to a real deletion flow
later. On the website, the "Admin or existing email account? Log in with email instead" text link
is now a proper button. No schema or migration change; `.env` is untouched (the operator sets the
values — see `.env.example`). Full details in ADR-072.

## 2026-08-30 — Phase scoping: WhatsApp hidden, Admin removed from the Flutter app (ADR-071)

WhatsApp is out of the current phase and no longer appears anywhere users can see it: the "🟢
WhatsApp" OTP delivery option on login/signup is gated off behind a single flag (SMS is the only
channel; the control renders nothing), and the SOS confirm dialogs, panic-alert channel lists,
and partner Settings copy no longer say alerts go out "via WhatsApp". Nothing is deleted — the
WhatsApp adapter, service, `wa.me` fallback, and every `WHATSAPP_*` env var name stay intact and
dormant; SOS dispatch already never sent WhatsApp messages without credentials. Re-enabling is a
one-line flag flip.

The Flutter app now supports Riders and Service Providers only — Admin is web-only. Mobile never
had admin screens, routes, a dashboard, navigation, or admin API calls. Mobile login is now
**phone + OTP only**: the "Log in with email instead" fallback (an admin-adjacent path — the
seeded admin account has no phone number) is hidden behind a flag; the email/password sub-form,
its handler, and `AuthRepository.signIn` are left intact and dormant so a legacy email-only
account can be restored with a one-line flip. The defensive `role == 'ADMIN'` branch on the SOS
detail screen is removed so cancel / offers / session actions are reporter-gated. The Web Admin
panel (21 pages, 39 API routes) is completely untouched. No schema, migration, env, API, or
payment/membership changes. Full details in ADR-071.

## 2026-08-30 — Membership billing: immutable invoices, receipts, payment history (ADR-070)

Membership purchases now produce a permanent receipt. Each activation writes one immutable
`MembershipInvoice` (Rider or Service Provider) holding a purchase-time snapshot — amount,
currency, plan name, duration, membership start/expiry, payer name and mobile — so if an admin
later changes a plan's price or duration, existing invoices and memberships are untouched.
New endpoints, all scoped to the signed-in user: `GET /api/billing/history`,
`GET /api/billing/invoices/[id]`, and `GET /api/billing/invoices/[id]/receipt` (a printable HTML
receipt — "Save as PDF" from the browser, no PDF library added). Fetching another user's invoice
id returns 404, not 403. Web shows a Payment history table on `/dashboard/membership` and
`/partner/membership`; the Flutter app gets a read-only history + native receipt view. Invoice
creation is idempotent — a replayed payment returns the same membership and the same single
invoice — and the Rider "BIKIE_Sub" confirmation SMS now fires after the invoice is written and
records that it was sent (a failed send is left un-stamped and safe to retry; a failure never
rolls back the purchase). A free Service Provider plan still activates with no payment and gets a
₹0 invoice. Dynamic plan pricing, server-side order amounts, signature verification and the
ADR-069 duplicate guards were reused unchanged. The migration
(`20260830120000_membership_invoice`) is generated but NOT applied. Still deferred to Milestone 4:
Razorpay webhook / async reconciliation, refunds, mobile native checkout. Full details in ADR-070.

## 2026-08-30 — Membership payment: idempotency, one-active-membership guard, production dev-mode gate (ADR-069)

Follow-up to a read-only audit of the Razorpay membership flow. Three hardening fixes, no
Milestone-4 payments infrastructure: (1) a replayed Razorpay callback or a double-submitted
purchase can no longer mint a duplicate membership — `paymentId` and `razorpayOrderId` are now
unique in the database, and `purchaseMembership` returns the existing membership on replay
(without re-firing the confirmation SMS); (2) a user who already holds an active membership now
gets `409 ALREADY_ACTIVE_MEMBERSHIP` instead of stacking a second one (the Service Provider
free-tier "Activate" path is covered too); (3) when Razorpay keys are unset **and**
`NODE_ENV=production`, the checkout/purchase routes return `503 PAYMENTS_UNAVAILABLE` rather than
activating a membership from a client-supplied dummy `paymentId` — the simulated no-charge
checkout is now dev/preview only. A free Service Provider plan still activates with no payment in
any environment. Still deferred: Razorpay webhook, payments ledger, mobile native checkout,
renewal flow. Full details in ADR-069.

## 2026-08-21 — Fixed destination filter, reschedule validation/notification, leave-ride notification, added rate limiting (ADR-068)

The Discover page's destination filter had been silently matching zero rides since organizers
started typing a destination name freely instead of picking from the curated catalog — fixed to
match on the freeform name. Rescheduling now validates the new date range and notifies approved
members directly instead of relying on a chat message they might not see; shrinking seat capacity
below the already-approved count is now rejected instead of leaving the count inconsistent.
Leaving an approved spot now also notifies the organizer. Ride creation and join requests are now
rate-limited like every other write in the app. Full details in ADR-068.

## 2026-08-21 — Fixed 3 security gaps, added a nearby-providers map, implemented ride cancellation (ADR-065/066/067)

A full audit of Rider Community and Service Provider location found and fixed three real security
gaps: chat messages could be sent into any conversation without membership, a locked conversation
didn't actually stop accepting new messages, and a ride's exact meeting point and member list were
publicly visible before anyone had joined. Then built the requested Nearby Service Providers map
by extending the Leaflet/flutter_map + OpenStreetMap components that already existed — no Google
Maps, no paid subscription — with marker popups, an availability/membership filter, and a
"business location, not live GPS" disclaimer. Then implemented ride cancellation end to end: the
schema and dashboard UI already expected it, but nothing had ever wired it up. Full details in
ADR-065/066/067.

## 2026-08-21 — Full SOS dispatch audit: confirmed correct, closed a documentation/test gap (ADR-064)

Audited SOS dispatch end-to-end from code against the rule "every alert reaches both nearby
Riders and nearby Service Providers." Found the code already correctly narrows this to
Amber/Assistance alerts only — Red/Emergency stays riders-only, per an explicit earlier decision —
and kept that behavior unchanged. `.docs/SOS.md` and `API.md` previously described dispatch as
unconditional; rewrote both to state the split explicitly. Added test coverage for the one path
that lacked it (the partner browse-list's copy of the same severity gate). No dispatch,
eligibility, membership, availability, privacy, or notification code changed. Full details in
ADR-064.

## 2026-08-21 — Fixed back-press exiting the app from a deep-linked notification; added a rider "active SOS alert" Home banner (ADR-063)

Found live-testing yesterday's fix: tapping a push notification, then pressing back, closed the
app instead of returning to the previous screen — a cold-start deep link replaced the whole
navigation stack with just the tapped screen, leaving nothing to return to. Fixed by always
landing on Home first, then pushing the target screen on top; applies to every deep-linked entity,
not just notifications. Also added a "your SOS alert is active" banner to Home on both platforms —
a rider previously had no reliable way back to an alert they'd just sent. Full details in ADR-063.

## 2026-08-21 — A partner's own SOS offer had no visible home on Home, Requests, or Active (ADR-062)

Reported: an SOS request wasn't visible on the Service Provider's Home, Requests, or Active tabs.
Traced against live data to a real gap: once a partner accepts, their offer correctly drops off
"Nearby Requests" but doesn't appear in "Active Assistance" until the rider accepts it — leaving
no visible trace of it anywhere if the rider never responds. Added a "Pending Responses"/"Waiting
for Confirmation" list (new `GET /api/partner/sos/pending`) surfaced on Home, Requests, and Active
on mobile, and on the Overview and SOS Emergency pages on web — plus fixed the alert detail screen
incorrectly showing Accept/Decline again for an alert already offered on. Full details in ADR-062.

## 2026-08-21 — Fixed Service Providers getting the Rider-membership error on SOS request routes (ADR-061)

Reported: a Service Provider could see an SOS notification but clicking it said "This is a BIKIE
Membership perk, join a plan to continue," despite holding an active, separate Partner
Membership. Root cause: `GET /api/sos/alerts/[id]` and every other SOS route a helper touches
(offer, decline, withdraw offer, session view/status) were gated by `requireMembership()`, which
only checks Rider membership — a Service-Provider-only account failed it outright regardless of
its own Partner Membership status.

Added `evaluateSosAccess()`/`requireSosAccess()`, which reads whichever membership system matches
the caller's own account type (Rider vs. Service Provider) and returns the matching error message.
Swapped it in on every route a helper (Rider community-responder or Service Provider) can hit,
leaving reporter/admin-only and Rider-only routes unchanged. Mobile and web both call the same
backend routes, so this one fix covers both platforms; also added a missing "Subscribe" link to
web's partner SOS detail page for parity with mobile's existing one. Full details in ADR-061.

## 2026-08-21 — Found that no cron scheduler was actually running any of the 3 `/api/cron/*` routes in production; added one (ADR-060)

Asked whether cron errors could happen in the future — investigation found the real state was
already worse: `sos-escalate`, `sos-resolve`, and `rider-location-cleanup` are all fully
implemented and hardened (ADR-052) but **nothing has ever triggered them in production.**
`vercel.json`'s Hobby-plan cron cap, flagged as an open item in ADR-052, turned out to be moot —
this app deploys to a self-hosted VPS via `docker-compose`, not Vercel, and that Compose stack had
no cron mechanism at all. Every periodic SOS safety-net (radius widening, tier advancement,
stale-alert/location cleanup) has been silently not running since it shipped.

Added a `cron` service to `docker-compose.yml` (new `docker/cron/` image, Alpine + busybox
`crond`) scheduling all three routes at their documented frequencies, reusing the existing
`CRON_SECRET` and reaching `web` over the internal Compose network rather than the public domain.
Deliberately keeps the bearer secret out of the crontab file and out of `crond`'s own execution
log by routing each call through a small wrapper script that reads the secret from its own
environment at run time. Full details in ADR-060.

## 2026-08-20 — SOS dispatch moves to the DLT "BIKIE_SR" SMS template; found a real DLT-compliance bug; SMS capped to nearest 10 (ADR-059)

Requested: a third DLT template ("BIKIE_SR") for SOS SMS to nearby riders/Service Providers, capped
to 10 recipients. Tracing the actual SOS dispatch code (`fan-out.application.ts`) turned up a real,
pre-existing bug: **every SOS SMS — to nearby riders, providers, emergency contacts, and admins —
has likely been silently rejected by MSG91 since the feature shipped.** The SMS text has always
been `buildTextBody`'s free-text, multi-line body (maps links, GPS, distance), tagged with a fixed
DLT template ID — but India's TRAI content firewall requires an *exact* match to registered text,
which that dynamic body structurally can't provide. The failure was only ever caught into an
internal `errors` array, never surfaced anywhere.

The new "BIKIE_SR" template fixes this for the two roles it addresses (`NEARBY_RIDER`/
`SERVICE_PROVIDER` — "Hello Riders/Service Providers…"). Emergency contacts/admins stay on the
broken free-text path for now — no approved template exists for that copy, and reusing "BIKIE_SR"
for a role it doesn't name would be worse than the current silent failure.

**Real data gap found**: the template needs a Vehicle Registration Number, and nothing in BIKIE
captured one — not on `RiderProfile`, `SOSAlert`, or `Bike`. Added `vehicleRegistrationNumber` to
`RiderProfile` (optional, mirrors the existing `vehicleType`/`vehicleBrand`/`vehicleModel` fields
exactly — same onboarding/Settings forms, same "most riders leave it blank" posture), threaded
through to `SOSAlertDTO` and both platforms' SOS detail screens, not just the SMS. Falls back to
`"N/A"` in the SMS specifically (never blank, which risks the DLT filter rejecting the message
outright).

**SMS capped to the nearest 10** per dispatch batch (`markSmsEligibility`, sorts the combined
nearby-rider + provider pool by distance) — in-app push/WhatsApp/email are unaffected, since
under-notifying there has real safety cost and neither is billed per-message the way SMS is.

Verified: `tsc --noEmit` clean (database/types/validation/services/web), 213/213 backend tests
pass (7 new), `next build` succeeds. Mobile: `flutter analyze` (1 pre-existing, unrelated issue),
`flutter test` (112/112 pass). `build_runner` codegen for the new Dart model fields hit a real
toolchain bug on this machine (this Flutter SDK's Dart version is newer than the `analyzer`
package `build_runner` resolves, which crashes regenerating any `@freezed` file) — worked around
by hand-patching the two affected generated files at every site freezed/json_serializable would
have generated, verified clean by both `flutter analyze` and the IDE's live Dart diagnostics.
Full details in ADR-059.

## 2026-08-19 — Rider membership purchase sends the DLT-approved "BIKIE_Sub" SMS confirmation (ADR-058)

MSG91 has a second, already-approved DLT template beyond the SOS-alert one this codebase already
used: "BIKIE_Sub" (Sender ID `KSHIDL`), fixed text `Hello Rider ##alphanumeric##; Welcome to
BIKIE Community, You are successfully subscribed for BIKIE annual Membership, your membership
will be renewed on ##alphanumeric## as Noted by KSHIDL`. Wired it to fire once a **Rider**
membership purchase succeeds.

**Rider-only, deliberately**: the template's own copy says "annual Membership," which is only
true of the Rider plan (₹99/365 days) — the Service Provider plan is ₹99/*month* (ADR-056), so
this exact template would be factually wrong there, and India's DLT content-firewall rules mean
the fixed text can't be swapped per-purpose at send time anyway. Never wired into
`PartnerMembershipService`.

`SmsPort.send` gained an optional `templateId` parameter (every existing caller — SOS alerts — is
unaffected, since omitting it preserves the prior default-template behavior exactly). New
`SMSService.sendMembershipSubscribed` builds the exact template text and new
`MSG91_MEMBERSHIP_SUB_TEMPLATE_ID` env var supplies the DLT template ID.
`MembershipService.purchaseMembership` fires it fire-and-forget after the membership row is
created — mirrors this codebase's existing pattern (`AccountTypeRequestService.review`) for
"notification must never fail the underlying success," and is skipped entirely when the user has
no phone number on file.

Verified: `tsc --noEmit` clean (services/database/web), 206/206 tests pass (5 new — an explicit
`templateId` overriding the SMS adapter's default, the default still applying when omitted, and
three `MembershipService.purchaseMembership` cases), `next build` succeeds. Full details in
`.docs/DECISIONS.md` ADR-058.

## 2026-08-19 — SMS/WhatsApp OTP channel toggle; mobile release builds move to MSG91's Widget SDK (ADR-057)

Requested: an SMS/WhatsApp toggle on OTP screens, plus mobile adopting `sendotp_flutter_sdk`.
Inspected the existing ADR-034 MSG91 integration first — it already matched nearly the entire
spec (widget SDK on web with the real credentials already live, server-side re-verification,
one-account-per-number, mismatch screens, rate limiting, dev bypass). Two things needed
confirming against MSG91's actual docs rather than guessing, and both were then put to the user
before implementing, since this is a live production auth system:

**MSG91 has no channel parameter on the first OTP send** — only `retryOtp`/`retryOTP` takes one
(confirmed for both the JS widget and the Flutter SDK). So the toggle works as: fire the default
send, then immediately retry on WhatsApp if that's what was picked — the phone may get both an
SMS and a WhatsApp message once, and MSG91 bills for both. **MSG91's native server-to-server OTP
API** (what mobile used exclusively before) is the older product; WhatsApp delivery is documented
as a Widget-product feature, not confirmed for the native API. User chose: toggle applies from
the first send (accepting the double-delivery tradeoff), and mobile release builds adopt
`sendotp_flutter_sdk`.

**Implementation**: new `OtpChannel` (SMS/WhatsApp) mirrored on both platforms.
`apps/web/lib/use-msg91-widget.ts` gained channel-aware `sendOtp`/`retryOtp`, and its `retryOtp`
channel code was corrected from an unverified `"text"` placeholder to the confirmed `"SMS-11"`/
`"WHATSAPP-12"` codes. New `OtpChannelToggle` on both `/login` and `/signup`.

Mobile release builds get a new `Msg91OtpRepository` wrapping `sendotp_flutter_sdk` —
send/retry/verify client-side against MSG91 directly, mirroring the web widget's trust model
exactly (backend never sees the send leg, only re-verifies the final access token). **Zero
backend changes were needed for verify**: the existing shape-based discriminator in
`otp-verify.application.ts` (native numeric code vs. opaque widget token) already handled
whichever platform's token showed up. Mobile **debug builds** keep the old backend-proxied
native-API flow, gated on `kDebugMode` — required, not optional: MSG91's real widget would reject
the fixed `TEST_OTP`/`SHOW_OTP_TOAST` dev-bypass codes before our backend ever saw them, so that
tooling can only keep working through the path our own backend controls. WhatsApp is disabled in
the toggle UI on that path.

**Flagged, not silently worked around**: `sendotp_flutter_sdk` has only two published versions
and its docs show the call shape but not the response shape — `Msg91OtpRepository`'s response
parsing is defensive but still needs a live-device MSG91 round-trip test before shipping. The
corrected web retry channel codes need the same — nothing here is unit-testable, both legs talk
to MSG91 directly from the browser/app.

Verified: web `tsc --noEmit` clean, `next build` succeeds, all 201 backend tests still pass
(nothing server-side changed), all changed web files lint clean. On mobile, `flutter analyze`
found one pre-existing, unrelated issue (zero in anything this change touched) and `flutter test`
passed all 112 tests. `flutter build apk --debug` hit a pre-existing Java/Gradle toolchain
mismatch in this environment (Java 25 vs. this project's pinned Gradle 8.12) before compiling any
source file — unrelated to this change, not fixed here. Full details in `.docs/DECISIONS.md`
ADR-057.

## 2026-08-19 — Service Provider membership: Rs 99/month, optional at onboarding, enforced at SOS accept (ADR-056)

Made the existing Partner Membership system (plans/checkout/purchase — built under ADR-051) match
three product requirements it didn't yet meet: creating a Service Provider profile must never
require payment; operating as one (SOS, availability, fleet, bookings) must require an active
Rs 99/month membership; and a non-member exploring the dashboard must see what they're missing,
not a blank screen.

**Pricing** — the only plan live in production was a Rs 0, 100-year "grandfather" plan from
ADR-051's launch backfill, left active and therefore offered to every new signup as a permanent
free tier. Added a real Rs 99/`30 days` plan (`prisma/seed.ts`, idempotent) and deactivated the
legacy plan for new purchases (existing grandfathered memberships are untouched). **Not yet run
against production** — apply with:

```sql
-- Only if a plan by this name doesn't already exist:
INSERT INTO "partner_membership_plan" (id, name, description, price, "durationDays", benefits, "isActive", "sortOrder", "createdAt")
SELECT gen_random_uuid()::text, 'Service Provider Membership',
       'Everything you need to operate as a BIKIE Service Provider', 99, 30,
       ARRAY['Receive & accept SOS assistance requests','Go available to riders nearby',
             'List and manage your fleet','Accept bookings from riders',
             'Priority placement in rider search'],
       true, 0, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "partner_membership_plan" WHERE name = 'Service Provider Membership');

UPDATE "partner_membership_plan" SET "isActive" = false WHERE id = 'legacy-free-partner-plan';
```

**Onboarding** now routes `/partner-onboarding` → `/partner/membership?onboarding=1` (was
straight to `/partner`) with a new "Skip for Now" — always reaches the dashboard, never a gate.

**Non-subscriber dashboard** — new `PartnerActivationCard` (main `/partner` page) and
`MembershipRequiredNotice` (fleet/bookings/reviews/analytics/payouts/SOS) explain what's locked
and link to Subscribe, replacing silent zeroed stats. Found and fixed two real bugs along the
way: `/partner/fleet` crashed client-side for a non-member (`setBikes(undefined)` on a 403 body
with no `bikes` key); `/partner/sos` silently rendered "No open requests" / "not assisting
anyone" for a locked-out account instead of explaining why.

**SOS enforcement** — the actual authorization gap this ADR closes: neither SOS dispatch
(`findEligiblePartnersNearPoint`) nor the accept endpoint
(`POST /api/sos/alerts/[id]/offer`'s `offerHelp`) ever checked Partner membership, only
profile-not-suspended + available + type-matched. A non-member couldn't reach the nearby-requests
*page*, but a direct API call with a known alert ID would have gone through. Both now check
membership server-side; dispatch excludes non-members from fan-out entirely, offer returns a new
`403 MEMBERSHIP_REQUIRED`.

**Mobile** — audited `apps/mobile` for parity. Added the same "Skip for Now" and
activation-card/locked-availability treatment. Found and fixed a real bug: the onboarding
screen's post-save navigation (`context.go('/become-provider')`) redirected a brand-new provider
straight back to a blank onboarding form instead of forward — `BecomeProviderScreen`'s own logic,
written for a superseded pre-ADR-053 model, sends any SERVICE_PROVIDER-accountType account back
to `/partner-onboarding`. Now navigates to `/partner-membership` directly. Confirmed mobile
defaults to the production API (`https://bikie.app`) and has no hardcoded membership state.
`flutter analyze`/`flutter test` were **not run** — no Flutter SDK in this environment; changes
were verified by manual review only.

Verified: `tsc --noEmit` clean (8 packages), 201/201 tests pass (2 new), `next build` succeeds,
changed files lint clean. Full details in `.docs/DECISIONS.md` ADR-056.

## 2026-08-19 — Service Provider role/accountType mismatch, and the 500 behind it (ADR-055)

A Service Provider signup produced an account that `/admin/users` showed as
`Account Type: SERVICE_PROVIDER` / `Role: RENTER`, and logging into it hit a 500. Two unrelated
defects, plus a third found while verifying the fix.

**`role` now mirrors `accountType`.** `SERVICE_PROVIDER → PARTNER`, `RIDER → RENTER`, `ADMIN`
preserved — written in the same statement as `accountType` at all three write paths (signup,
admin panel, approved change request), so the two can't drift. `PARTNER` was never actually
retired: the enum still has it, the admin UI edits it, and `permissionsForRole` grants
`fleet:manage` to `PARTNER` only — so the old "everyone stays RENTER" rule was denying Service
Providers the one permission that names their job. `role` stays authorization-inert;
`evaluatePartnerCapability` still gates on `accountType` + profile + membership.

**The 500 was not the role.** `/partner/**` pages gate on `accountType` + `partnerStatus`, but
every `/api/partner/**` route also requires an active Service Provider membership — deliberately,
so a new provider can reach `/partner/membership` and buy one. Six server components fetched
their own data with a bare `getJson`, turning that expected 403 into an unhandled throw and a
500 page on a brand-new provider's first dashboard visit. New `getJsonOrFallback` falls back on
401/403 only, so a real 5xx still surfaces instead of hiding behind an empty state.
`GET /api/partner/profile` also moved off the membership gate, matching `PUT`.

**Stale sessions.** With Upstash configured, Better Auth's `secondaryStorage` caches the whole
`{session, user}` document and `getSession` never re-reads Postgres. BIKIE writes
`role`/`accountType` through Prisma, which bypasses the `refreshUserSessions` hook Better Auth
runs inside its own `updateUser` — so in production the signup wrote the right row and left the
session saying `accountType: "RIDER"`, and `/partner-onboarding` bounced the new Service Provider
to `/account-type-request`. New `refreshCachedUserSessions` from `@bikie/auth` is now called
after each of those writes. No-op without Upstash, which is why local dev never showed it.

**Seed fixed** — the three Service Provider personas set `partnerStatus` but never `accountType`,
so a freshly seeded DB routed them as Riders; the live DB only looked right because ADR-053's
backfill migration had patched it afterwards.

**Data**: 6 `SERVICE_PROVIDER` users had `role: RENTER` (0 `RIDER` mismatches, `ADMIN` untouched).
Corrected by a one-shot idempotent statement rather than a migration — the schema didn't change,
these are just rows written before the code was fixed. Affected users must re-login for the new
`role` to reach their cached session.

```sql
UPDATE "user" SET role = 'PARTNER'
 WHERE "accountType" = 'SERVICE_PROVIDER' AND role = 'RENTER';
```

Verified: `tsc --noEmit` clean across all 8 packages, 199/199 tests pass, `next build` succeeds,
all changed files lint clean. Full details in DECISIONS.md ADR-055.

## 2026-08-11 — Rider/Service Provider account type: mutually exclusive, admin-approved changes (ADR-053)

Replaced the "dual capability" model (one account could be Rider + Service Provider at the same
time, switchable via a client-routing cookie) with a single, server-authoritative `accountType`
chosen once at registration. Changing it now requires an admin-approved "Account Type Change
Request" — never a self-service switch, never a bare API call. This traces back to a real bug:
picking "Service Provider" at signup with a phone number that already had a Rider account
silently dropped the choice and logged into the Rider account instead, with zero explanation;
`/login` had the opposite bug, force-signing the user out. Both are fixed — a mismatch now shows
"Continue as X / Contact Support to change account type."

New: `AccountTypeChangeRequest` model + full request/review workflow (`/account-type-request`
web page and mobile screen to submit; `/admin/account-type-requests` list + detail page to
approve/reject/request-more-info, with `AuditLog` + applicant notification on every decision).
Closed a real gap found while wiring this up: `PUT /api/partner/profile` was session-only, so any
Rider could bypass the whole request/approval system by calling it directly — now gated on
`accountType`. Also fixed a real regression caught during the work: `middleware.ts` briefly
imported from `@bikie/services`, pulling Node-only code into the Edge Middleware bundle — fixed
by inlining the check. Full details in DECISIONS.md ADR-053.

## 2026-08-11 — Background-processing audit: cron jobs now claim before they act (ADR-052)

Audited every `/api/cron/*` route, `vercel.json`, SOS escalation/dispatch/session logic, and
membership expiry. Event-driven SOS paths (create/dispatch/accept/decline/cancel) and
`acceptOffer`'s transactional accept were already correct. Found and fixed a real gap: the two
cron-driven paths queried candidate alerts, ran notifications, and only wrote the new state
afterward — two overlapping invocations (a slow tick outlasting its 1-minute schedule, a retry)
could both notify the same alert. Both now claim atomically before any side effect
(`claimAlertForEscalation`, `claimStaleAlertForResolve` in `sos.repository.ts`), mirroring the
pattern `acceptOffer` already used. The escalation claim self-heals within 2 minutes if a process
crashes mid-tick, so no alert can get permanently stuck (ADR-030). Added tests for both race
conditions and for the cron routes' bearer-secret auth (none existed before). No new
infrastructure — Rider/Partner membership expiry needs no cron at all, it's already evaluated
lazily at query time. See ADR-052.

Follow-up in the same audit: mapped the current `SOSStatus`/`SOSSessionStatus`/`SOSEscalationTier`
model against a proposed richer lifecycle diagram — found it already implements nearly all of it
(just denormalized differently), except one real gap: marking a session `COMPLETED` never
resolved the parent alert, so a successful rescue sat `ACTIVE` for up to 120 minutes until the
cron mislabeled it `"auto-resolve-timeout"` — indistinguishable from a genuinely-abandoned alert.
Fixed: `updateSessionStatus`'s `COMPLETED` branch now resolves the alert immediately and tags the
timeline event `reason: "session-completed"`, so the two outcomes are queryable apart. See
ADR-052 Decision 2.

## 2026-08-11 — Fix: Service Provider signup silently failed, landing new applicants on the Rider experience

`apps/web/app/partner-onboarding/page.tsx` (the form right after signup when `?role=partner` /
the `/welcome` PARTNER choice is active) builds its own `PUT /api/partner/profile` request body
by hand instead of reusing `PartnerBusinessFields`' full field set. It was never updated when
`businessMobile`/`businessEmail` became required fields on `partnerProfileSchema` — every
submission got a 400, the `Partner` row (and `User.partnerStatus`) never got created, and the
error was swallowed into an unhelpful `"[object Object]"` message (the fallback didn't guard
against `data.error` being the `flatten()` object, not a string). Net effect: signing up as a
Service Provider silently failed and the account was left indistinguishable from a plain Rider —
`resolveActiveMode` had nothing to key "PARTNER" mode off of, so every subsequent screen showed
the Rider experience.

Fixed by giving this page the same client-side `partnerProfileSchema.safeParse` +
`formatZodError` pattern `become-provider`/`PartnerSettingsForm` already use — it now submits the
exact validated field set (including `businessMobile`/`businessEmail`) and shows a real message
on failure instead of guessing. Mobile's `partner_onboarding_screen.dart` already had this
correctly wired in the same original commit, so this was web-only.

## 2026-08-11 — Fix: business contact fields build breakage; Vercel deploy unblocked

The last 2 pushes weren't showing up on Vercel because `next build` was failing for two
independent reasons:

- **TS error**: `businessMobile`/`businessEmail` were added to the Prisma schema and to the
  `become-provider`/`PartnerSettingsForm` pages, but never threaded through `PartnerProfileDTO`
  (`@bikie/types`), the partner-module write-input types (`ports/index.ts`, `partner.service.ts`),
  or `partner.repository.ts` (`toPartnerDTO`, `toUpsertData`). Fixed by adding the fields to all
  four layers.
- **Missing migration**: `businessMobile`/`businessEmail` had a schema change but no migration
  file — added `20260811120000_partner_business_contact`.
- **Un-applied migration**: the prior `20260811100000_partner_membership_model` migration had
  never been run against the database `next build` prerenders against, so the new
  `/api/partner-membership/plans` route (statically evaluated via `revalidate = 300`) failed with
  `P2021: table does not exist`. Applied both pending migrations to the live Neon DB (with
  explicit user go-ahead).
- Verified with a clean `tsc --noEmit` and a full local `next build` — no errors, all routes
  generate.

## 2026-08-10 — Master Spec gap-fill pass

Six gaps identified against the master product spec (§1–56), all implemented in one pass.

### Gap A — SOS cancel while dispatching (§28)
- **Backend**: `SosAlertRepositoryPort.cancelAlert` (marks `FALSE_ALARM`, expires outstanding offers), `SosOfferRepositoryPort.expireOpenOffersForAlert`, `cancelAlert` in both `sos.application.ts` and `SOSService`, validation in `sos.schema.ts`, `POST /api/sos/alerts/[id]/cancel` route with reporter/admin ownership check.
- **Web**: Cancel button + confirm dialog on `/dashboard/sos/[id]` (visible during `DISPATCHING` state); `SOS_CANCELLED` rendered in `SOSTimeline.tsx`.
- **Mobile**: `cancelAlert` added to `sos_repository.dart`; cancel button on `sos_detail_screen.dart`.
- **Tests**: Unit tests (cancel + offer expiry + timeline event + not-ACTIVE guard) + e2e scenario (full create→cancel→no-new-dispatch flow).

### Gap B — Discovery badges with verification status, rating, availability (§9/§12)
- **Backend**: `NearbyPartnerRow` expanded with `verificationStatus`/`verificationStatusLabel`/`ratingAvg`/`ratingCount`/`isAvailable`; `findNearby` no longer filters `isVerified: true` only (unverified providers now visible).
- **Web**: `NearbyPartnersPanel.tsx` — ✓ BIKIE VERIFIED badge, ⚠ Unverified badge, star rating (⭐ 4.8), 🟢/⚫ availability indicator.
- **Mobile**: `NearbyPartner` model + `partners_screen.dart` with matching badge/rating/availability UI.

### Gap C — Admin provider stats (§37)
- **Backend**: `getAdminProviderStats` in admin repository returns `total`/`active`/`unverified`/`pendingVerification`/`verified`/`rejected`/`suspended`; port/adapter/application/facade threaded through; `GET /api/admin/partners` returns stats alongside list.
- **Web**: 7 stat cards on `/admin/partners` above the table.

### Provider operations fields (§6)
- **Schema**: Migration `20260810100000_partner_operations_fields` — `workingHours` (TEXT), `serviceRadiusKm` (INT), `yearsOfExperience` (INT), all nullable.
- **Backend**: `partner.schema.ts` accepts new fields; `PartnerProfileDTO` expanded; repo threaded through `toPartnerDTO`/`writeInput`/upsert; domain port updated.
- **Web**: Fields added to `PartnerBusinessFields.tsx`; all 3 consumers (partner-onboarding, become-provider, settings) pick them up automatically.
- **Mobile**: `PartnerProfileSummary` model + `partner_onboarding_screen.dart` form fields.

### Provider service reviews (§5/§25)
- **Schema**: New `ProviderReview` model (one per SOS session, unique `sessionId`); migration `20260810110000_provider_reviews`.
- **Backend**: `addProviderReview` in partner repository (upsert + aggregate into `Partner.ratingAvg`/`ratingCount`); `ProviderReviewPort` wired into safety-location module; `SessionApplication.submitRating` auto-creates a review when the helper has a Partner profile; `GET /api/partner/reviews` returns `ProviderReviewDTO[]`.
- **Web**: `/partner/reviews` — review list with star rating + comment + date.
- **Mobile**: Rating fields on `PartnerProfileSummary`, reviews tile on `profile_screen.dart`.

### Audited admin chat read (§34)
- **Port**: `ModerationMessagePort.getMessagesRaw` (fetch encrypted messages, no decryption — privacy-preserving).
- **Adapter**: Wired to `messageRepository.findByConversationId`.
- **Application**: `ModerationApplication.getMessagesForAdmin` — requires a reason, logs to AuditLog (entity `"Conversation"`, stores admin ID + reason).
- **Route**: `GET /api/admin/moderation/conversations/[id]/messages` with required `reason` query param.
- **UI**: `/admin/moderation` — "View" action on each conversation opens a reason-required modal, then displays raw message list (encrypted content, sender, timestamp).

### Build health
- Prisma client regenerated successfully.
- Typechecks: `packages/services` (0 errors), `packages/types`, `packages/database`, `packages/validation`, `apps/web`.

## Fix — Docker production build no longer requires Postgres reachable at image-build time (ADR-054)
- **Root cause**: 9 fixed-path, DB-backed `GET` routes (`categories`, `bikes`, `bikes/featured`,
  `partner-membership/plans`, `membership/plans`, `trips`, `destinations`,
  `destinations/popular`, `testimonials`) set `export const revalidate = N` with no other dynamic
  signal, which Next 16 treats as an ISR opt-in requiring a build-time static snapshot — invoking
  their Prisma queries during `next build`, before the `postgres` Compose service exists. Switched
  all 9 to `export const dynamic = "force-dynamic"` (DB now queried per-request; loses the prior
  ISR cache window as an explicit trade-off — see ADR-054). Dynamic-segment siblings
  (`bikes/[slug]`, `trips/[slug]`, etc.) were already safe (no `generateStaticParams`) and left
  unchanged.
- **Dockerfile/docker-compose.yml/turbo.json**: removed the now-unnecessary `DATABASE_URL`/
  `DIRECT_URL` build-time `ARG`/`ENV`/build-args/cache-key entries — the build no longer touches
  Postgres, so baking a DB credential into the image build stage served no purpose.
- Verified: `pnpm db:generate`, `apps/web tsc --noEmit`, and `pnpm build --filter=web` all pass
  with `DATABASE_URL` pointing at an unreachable host (162/162 pages generated). No schema, API
  response shape, auth behavior, or business logic changed. `docker/entrypoint.sh` already runs
  `prisma migrate deploy` at container startup — confirmed correct, no change needed there.

## Feature/Fix — Service Provider gets its own membership (ADR-051); mobile UX fixes; admin category control
- **New: separate Partner Membership**, replacing the Rider membership requirement Service
  Providers were incorrectly gated on. New `PartnerMembershipPlan`/`PartnerMembership` schema
  (migration `20260811100000_partner_membership_model`, with a backfill granting every existing
  non-suspended Partner a free "Standard (Legacy)" membership so nobody is locked out at ship
  time — **not yet applied to the live DB**, needs explicit go-ahead). `evaluatePartnerCapability`
  now reads this instead of the Rider `UserMembership`. New routes mirroring the Rider membership
  API (`/api/partner-membership/*`, `/api/admin/partner-membership/plans*`), new web pages
  (`/partner/membership`, `/admin/partner-membership`), new mobile feature
  (`features/partner_membership/`). A plan priced `0` is a first-class free tier — activates
  immediately, no Razorpay step.
- **Fix: admin can now set/change a Partner's service category** — new
  `PATCH /api/admin/partners/[id]/type`, a "Category" card on `/admin/partners/[id]`.
- **Fix: mobile logout was slow** — push-token unregister is now fire-and-forget instead of
  blocking the sign-out button, matching the existing `forceLogout()` pattern.
- **Fix: mobile Messages tab had no back button** — `/messages`/`/messages/:id` moved inside the
  app shell's route tree like every other bottom-nav destination.
- **Fix: mobile "Business Profile" tile silently did nothing on error** — now shows the real
  error instead of failing invisibly.
- **Fix: mobile availability toggle rendered under the phone's status bar** — wrapped in
  `SafeArea`.
- **Change: "Switch to Rider Mode" no longer offered once in Service Provider mode** — the
  underlying dual-capability architecture (ADR-046b/047/048/049) is unchanged; only this one
  UI control is now one-directional (web Navbar + mobile Profile).
- See ADR-051 for full details. Backend: 9/9 typecheck, 167/167 vitest, OpenAPI regenerated
  (132 → 139 routes). Mobile: `flutter analyze` clean, 113/113 tests passing.

## Fix — Production-readiness blockers: SOS cron scheduling, DB migrations, FCM config point
- **CRON_SECRET wired** — generated and added to `apps/web/.env.local` (all three SOS cron
  routes were already `Authorization: Bearer <CRON_SECRET>`-protected; the value was simply
  missing, so every cron call would 401 in production).
- **Cron schedules added to `vercel.json`** — this was the real gap: the routes existed but
  nothing ever scheduled them, so SOS progressive dispatch would stall at tier 1 forever in
  production. Now: `/api/cron/sos-escalate` every minute (matches the 300s/120s tier timeouts),
  `/api/cron/sos-resolve` every 5 minutes, `/api/cron/rider-location-cleanup` every 15 minutes.
  (Per-minute crons require a Vercel Pro plan; Hobby caps at daily.)
- **Fixed two pending Prisma migrations that could never apply** — `20260810100000_partner_operations_fields`
  and `20260810110000_provider_reviews` referenced the lowercase table `"partner"`, but the
  `Partner` model has no `@@map`, so the real table is `"Partner"` (capital). `migrate deploy`
  failed with `relation "partner" does not exist`. Corrected the casing in both files (including
  the `provider_review` FK to `Partner`), marked the one failed attempt rolled back, and applied
  **all 30 migrations** to the Neon database — `prisma migrate status` now reports
  "Database schema is up to date!"
- **Web dev server verified end-to-end** — `pnpm dev` (port 3000, matching
  `BETTER_AUTH_URL`/`NEXT_PUBLIC_APP_URL`) serves `/welcome` 200 and `/api/auth/get-session` 200,
  proving the Neon connection and auth stack work locally.
- **Mobile API base URL doc fixed** — `app_config.dart`'s comment said port 4000 (stale); local
  iteration is `--dart-define=API_BASE_URL=http://10.0.2.2:3000` (emulator) or the LAN IP for a
  physical device; default remains the live `https://bikie.app`.
- **Still required from the account owner**: the Firebase console's Android config
  `google-services.json` (project `bikie-b9459`, package `com.bikie.mobile`) at
  `apps/mobile/android/app/google-services.json` — the Gradle plugin is applied conditionally
  (ADR-035), so builds pass without it but FCM cannot deliver until it exists. Then run the
  two-account SOS + FCM device test plan.

## Change — Final Service Provider model: no admin approval to operate; unverified providers can accept SOS (ADR-050)
- **Product correction applied** per the final spec: creating a Service Provider profile *is*
  capability — there is no admin approval step between "profile exists" and "provider operates."
  Admin approves **verification** (a separate trust layer), never existence. The backend already
  implemented this (ADR-049: capability = profile exists + not SUSPENDED + active membership), so
  this pass removed the residual differences, all in UI flow/copy plus one functional gate:
- **Functional change**: SOS assistance acceptance is no longer verification-gated. Per explicit
  user decision, *any* capable, available, type-matched Service Provider can accept an SOS
  assistance request — not just BIKIE-Verified ones. Removed `isVerified` from the dispatch
  eligibility query (`findEligiblePartnersNearPoint`), the `offerHelp` gate (now: profile exists
  + not SUSPENDED + available + category-matched + not at capacity), the offer route's opt-in
  (`requireAvailableAndCapacity` now keys off `partnerStatus != null && !== "SUSPENDED"`), and
  the partner dashboard's nearby-requests filter. Verification remains a trust badge only.
- **Eligibility port reshaped**: `getEligibilityFields` now returns `verificationStatus` (the
  enum) instead of the derived `isVerified` boolean, so the gate can distinguish SUSPENDED from
  merely-unverified — the one status that revokes capability.
- **Web copy/flow fixed**: `/dashboard/become-provider` no longer says "an admin reviews every
  application before capabilities activate" (now: profile is live immediately, verification is
  optional) and routes capable users straight to `/partner` regardless of verification status;
  `/dashboard/settings` dropped its "admin will review it" copy; `/partner-onboarding` no longer
  auto-submits for verification on save or lands the user on a status page — it saves the profile
  and goes to the provider dashboard. New `PartnerVerificationBanner` on the partner home shows
  ✓ BIKIE VERIFIED / ⚠ Unverified Provider / pending / rejected states with a Get-Verified action.
- **Mobile parity**: `become_provider_screen.dart` copy corrected ("your profile is already live —
  you're not blocked while an admin reviews your verification"), `profile_screen.dart` labels
  non-verified profiles "Unverified Provider" (not the misleading "Verification pending"),
  `partner_onboarding_screen.dart` edit-mode label fixed, and the stale freezed/json codegen was
  regenerated (the production-readiness audit's C1 — the mobile app no longer compiles against
  stale generated models).
- Backend: 9/9 typecheck, **163/163 vitest passing** (3 new: unverified-provider-can-accept-SOS,
  plus reshaped eligibility mocks). Web: `next build` clean. Mobile: `flutter analyze` clean,
  `flutter test` 113/113 passing.

## 2026-08-10 — Fixed: SOS dispatch now notifies Riders and Service Providers together (ADR-048)

An audit against an "Uber/Ola-style" dispatch spec found the SOS system already implemented
almost all of it — assignment locking, decline persistence, offer expiry, the full assistance
session lifecycle, participant-gated chat. Two real gaps fixed: Service Providers were previously
a fallback tier reached only after both rider escalation tiers fully timed out (up to ~20 minutes
by default) — now they're dispatched in the same round as nearby riders, at the same widening
radius, so a mechanic can be reached immediately for a bike breakdown instead of waiting behind
two rider tiers. The existing PII-redaction rule (phone/exact GPS withheld from anyone not yet
assigned) — previously enforced only on the in-app alert-browsing API — now applies to every
outbound channel (SMS, WhatsApp, email, push) too. A responder whose pending offer gets
invalidated by someone else's acceptance is now told directly, instead of only finding out on
refresh. See ADR-048.

## 2026-08-10 — Fixed: ADR-046b migration applied live; test-number OTP bypass; seed personas (ADR-047)

ADR-046b's dual-capability model was fully built but never applied to the live database — this
closes that gap and the related loose ends found while verifying it live. The migration was
applied (confirmed already run on 2026-08-09 with a real `finished_at` timestamp; earlier docs
were stale). Live-DB testing then surfaced a real bug the migration's own backfill couldn't have
caught: 8 accounts (including the seeded `partner@bikie.app`) had the legacy `role: PARTNER` with
**no** `Partner` row at all, so the backfill's `Partner`-join never matched them, leaving them
stranded with `partnerStatus: null` and no way to use Join-as-Service-Provider. Repaired by
resetting those accounts to `role: RENTER` (matching what the migration would have done had a
`Partner` row existed). Also: `seed.ts` was still assigning the legacy `role: PARTNER` to its demo
partner account with no `Partner` row at all — fixed, and expanded to seed all 5 test personas
(Rider, Draft/Pending/Verified Service Provider, Admin). New dev-only fixed-number OTP bypass
(`TEST_RIDER_PHONE`/`TEST_SERVICE_PROVIDER_PHONE`/`TEST_OTP`) lets mobile/API testing skip MSG91
entirely for named numbers, independent of the existing random-code `SHOW_OTP_TOAST` bypass,
always disabled when `NODE_ENV=production`. The full flow (OTP bypass signup/login →
become-provider → profile → submit → admin approve → availability unlock) was verified live
end-to-end against the real Neon DB and a running dev server, not just unit tests. See ADR-047.

## New — Rider ⇄ Service Provider dual capability (ADR-046b)
- **New**: one BIKIE account can now be a Rider and an approved Service Provider at the same
  time. Becoming a Service Provider is a real application (fill out a business profile, submit,
  admin reviews) instead of an instant self-service flip that used to silently replace your Rider
  account. Once approved, switch between Rider and Service Provider modes from Profile/Navbar
  without ever losing either capability.
- **New**: Admin gets a real verification workflow — Approve, Reject, Request More Information,
  Suspend, and Restore, each with a reason shown back to the applicant, a decision history, and a
  notification sent on every decision. Replaces the old plain "Verified/Pending" toggle.
- **New**: "Completed Assistance"/"Assistance History" — a Service Provider can now see their past
  finished sessions, not just active ones.
- **Fixed** (found while wiring capability decoupling): the stricter partner-eligibility check on
  accepting an SOS request was keyed on account role — under the new model, an approved Service
  Provider's role no longer reliably indicates that, which would have silently let them bypass the
  verified/available/type/capacity check. Re-keyed on the actual verification status instead.
- Retired the old sign-out-and-reverify self-service upgrade flow (`/login`'s upgrade mini-form,
  `POST /api/user/become-partner`) — superseded by the application flow above.
- Backend: 9/9 packages typecheck, 133/133 tests passing. Mobile: `flutter analyze` clean,
  `flutter test` (110/110) passing.
- **Not done**: the database migration (adds the new verification fields, backfills existing
  Service Provider accounts) has not been applied to the live database — needs your explicit
  go-ahead first, since it rewrites existing account data. Document/shop-photo upload UI for the
  application form was also explicitly left for a follow-up. Worth a live two-account test once
  the migration is applied.

## Fixed — Service Provider registration & dashboard audit (ADR-046)
- **Fixed** (the reported bug): a brand-new phone number registering as a Service Provider had its
  role correctly set on the server, but the mobile app never refreshed its own local session
  afterward — so it kept showing the Rider Home, Rider bottom-nav tabs, and (if reached) the
  Red/Amber SOS-*creation* screen instead of the Partner Dashboard, until the app was restarted.
  Fixed by refreshing the app's session state immediately after the role upgrade completes.
- **Fixed** (found during the same audit, defense-in-depth): mobile's bare `/sos` route and web's
  `/dashboard/*` were both still reachable by a Service Provider outside normal navigation (a
  deep-link fallback, a typed URL, the homepage's SOS CTA) and would show the Rider SOS-creation
  UI. Both now redirect Partners to their own dashboard. The backend `GET/POST /api/sos/alerts`
  (Rider browse/create) now also rejects a Partner caller directly, closing the same gap at the
  API level, not just in the UI.
- **New**: mobile's Partner Profile tab now shows a "Business Profile" editor (verification status,
  same fields/route as onboarding) instead of the Rider-only tiles (Rider Details, Wishlist,
  Membership) it previously showed to every role regardless of account type — matches what
  `/partner/settings` already offered on web.
- Confirmed several things already worked correctly and needed no fix: SOS eligibility filtering
  for partners (ADR-044), `/partner/*` role-gating on both platforms, and existing-Partner login
  (no staleness there — only the brand-new-signup path was affected).
- Backend: 9/9 packages typecheck, 133/133 tests passing, no schema changes. Mobile: `flutter
  analyze` clean, `flutter test` (110/110) passing.
- **Not done**: a live device test walking a brand-new number through registration end to end —
  worth your own verification given this is exactly the flow that was reported broken.

## New — SOS PII redaction, persisted decline, web Partner Dashboard, rider SOS opt-out (ADR-045)
- **Fixed**: anyone browsing or viewing an SOS alert who wasn't the reporter, the eventually
  assigned helper, or an admin could see the reporter's exact phone number, email, and GPS
  coordinates before anyone had even offered to help. Now redacted for everyone else — name,
  category, city, and distance stay visible so browsing still makes sense; contact details and
  exact location reveal themselves automatically once someone is actually assigned.
- **New**: a service provider can now decline an assistance request — a real, persisted decision,
  not just closing the screen. Declining removes that request from their own future "Nearby
  Requests" list without notifying the reporter.
- **New**: the Partner Emergency Assistance Dashboard (previously mobile-only) is now on web too
  — `/partner/sos` (availability toggle, live stats, nearby/active previews) and
  `/partner/sos/[id]` (accept/decline, waiting-for-rider, confirmed-with-navigate/call/chat),
  built the same way the mobile screens were: alongside the existing rider-facing SOS pages, not
  in place of them.
- **New**: riders can now temporarily stop receiving SOS assistance requests without turning off
  their "share my location" setting — two independent toggles instead of one overloaded one.
  Existing riders are unaffected (still opted in by default).
- **Fixed** (found while wiring the above, not part of the original ask): a partner's "waiting for
  rider confirmation" screen could get stuck forever after a successful accept, because it was
  reading an endpoint only the *reporter* is allowed to read. Fixed on both mobile and the new web
  page.
- Confirmed one thing already worked correctly and needed no fix: when a rider accepts a helper,
  every other pending offer on that request is already automatically closed out — nothing extra
  to build there.
- Backend: 9/9 packages typecheck, 133/133 tests passing (new full-flow coverage: rider-to-rider,
  rider-to-provider, eligibility, accept/decline, multiple responders, PII protection, completion,
  and escalation ordering). Mobile: `flutter analyze` clean, `flutter test` (110/110) passing.
- **Not done**: a live two-account test confirming redaction and the opt-out actually work end to
  end against a real deployment — worth your own verification, same as every prior change to SOS.

## New — Partner Emergency Assistance Dashboard; fixed SOS eligibility bug (ADR-044)
- **Fixed**: an SOS alert's `SERVICE_PROVIDERS` escalation tier could dispatch to *any* verified
  partner — including one whose service type had nothing to do with the emergency (a fuel-delivery
  partner could receive a medical emergency) — whenever the strict verified+type-matched search
  came up empty, because the dispatch code deliberately broadened rather than notify nobody. Fixed:
  partners are now only dispatched an alert if their service type matches it, or they've explicitly
  opted in as a general responder; an alert still never reaches nobody, because the existing
  `SERVICE_PROVIDERS → ADMIN` timeout escalation is unaffected by this change.
- **New**: Partner accounts get a dedicated Emergency Assistance Dashboard on mobile instead of the
  renter marketplace screens — a Home with live stats (active requests, today's/completed
  assistance, rating), a Requests tab (nearby, eligible, open SOS alerts), an Active tab (sessions
  currently being helped), and a purpose-built request screen (accept → waiting for rider
  confirmation → assistance confirmed, with navigate/call/chat actions and a status checklist) —
  all built on the existing offer/accept/session backend, not a new flow. A prominent
  🟢 AVAILABLE / ⚫ OFFLINE toggle (new `Partner.isAvailable`, default off) sits above every partner
  screen — no partner receives SOS pings until they turn it on themselves. Partner-targeted push
  notifications now lead with `"🚨 Emergency Assistance Needed"` plus category/distance/city
  instead of the generic rider-facing copy.
- Backend: 9/9 packages typecheck, 124/124 tests passing (new eligibility-exclusion coverage).
  Mobile: `flutter analyze` clean, `flutter test` passing.
- **Not done**: a live two-account smoke test (a mechanic partner must not receive a medical alert
  unless explicitly configured as a general responder) — worth your own end-to-end test, same
  caveat as every prior change to SOS dispatch.

## Change — Membership payments prepared for real Razorpay; fixed active-membership display bug (ADR-043)
- **Fixed**: `/membership` never checked whether you already had an active membership — it only
  tracked a successful purchase in local component state, which reset on any reload or repeat
  visit, so an already-active member kept seeing "Get Started" on every plan as if nothing had
  ever been purchased. Now fetches `GET /api/membership/active` on load and reflects the real
  status (disabled "✓ Active" button on your current plan, a persistent status banner), matching
  how `/dashboard/membership` already worked correctly.
- **Prepared for Razorpay**: membership purchase used to activate on nothing but a client-supplied
  dummy `paymentId` string (explicitly labeled "simulated checkout — no real charge is made").
  New `RazorpayService` creates a real, server-priced order and verifies Razorpay's payment
  signature (`timingSafeEqual` HMAC-SHA256) server-side before a membership is ever created — the
  purchase route never just trusts what the client claims happened. This is a server-side gate on
  `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` being set, not a client toggle: while blank (as they are
  in this environment — no live credentials exist here), everything behaves exactly as before,
  zero change; the moment real keys are added, every purchase requires real verification
  automatically.
- Web's `PaymentModal.tsx` calls a new `POST /api/membership/checkout` first and picks the right
  flow: the untouched simulated card form in dev mode, or Razorpay's own real Checkout modal
  (new CSP entries for `checkout.razorpay.com`) once configured.
- **Not done**: mobile isn't wired to real Razorpay (needs the `razorpay_flutter` native plugin,
  out of scope this pass) — its simulated flow will start failing with a clear error once live
  keys are configured; documented explicitly in ADR-043 and `membership_screen.dart` so it's a
  known follow-up, not a surprise. Also not done: live end-to-end testing against a real Razorpay
  account — no credentials exist in this environment.
- Backend typecheck (9/9 packages) clean after `pnpm install` picked up the new `razorpay`
  dependency.

## Change — Mobile Home surfaces the location-sharing toggle, reframed around emergency visibility
- The `rider_location.sharingEnabled` toggle only lived on the Nearby Riders screen, framed
  entirely as "share your location to browse nearby riders — reciprocity." That's the same
  switch SOS's nearby-rider dispatch tier depends on to find you (or for you to be found) in an
  emergency — someone who didn't care about browsing nearby riders had no reason to ever turn it
  on, without realizing it also meant being invisible during a real emergency.
- New dismissible banner on Home (grouped with the SOS cards, since it's a safety feature, not
  marketplace content), shown whenever sharing is off: "Be findable in an emergency," a plain
  explanation of what turning it on/off actually means, an inline switch, and an explicit note
  that it never runs in the background — it only updates when turned on or refreshed. Enabling it
  pushes an immediate location fix too (same as the Nearby Riders screen's own toggle), so the
  banner is fully self-sufficient. Disappears once sharing is on; dismissing without enabling
  reappears next time Home loads, same pattern as the existing profile-completion banner.
- `flutter analyze`: no issues. `flutter test`: all passing.

## Change — SOS "browse active alerts" now uses a GPS radius instead of same-city text matching (ADR-042)
- `getActiveAlerts` used to match an exact, case-sensitive `city` string — both the sender's city
  (typed once when sending an alert) and the viewer's city (typed via "Set city") were free text
  with nothing forcing them to agree on spelling, so "Jaipur" vs "jaipur" silently hid an
  otherwise-matching alert with no error anywhere to explain why (reported live: an alert sent
  from one account wasn't visible browsing from another). A first pass trimmed + case-insensitive
  matched the comparison; reconsidered as a patch over the deeper issue and replaced instead:
  this was the only part of the whole SOS surface still relying on manual city text at all — SOS
  *dispatch* (nearby-rider notification when an alert is created) and `/api/partners/nearby`
  already do real GPS-radius matching.
- Now a 25km Haversine radius around the viewer's own one-shot GPS fix — new shared
  `packages/database/src/lib/geo.ts` (`haversineDistanceMeters`, extracted from
  `partner.repository.ts`'s local copy, now a genuine second use). `GET /api/sos/alerts?lat=&lng=`
  replaces `?city=`; `400 LOCATION_REQUIRED` replaces `CITY_REQUIRED` for non-admins missing
  either (ADMIN behavior unchanged — still sees every active alert network-wide). `city` itself
  is untouched: still required at creation, still stored, still the display fallback everywhere
  a human-readable location is shown — only *who gets to see the alert while browsing* changed.
- Web: `/dashboard/sos`'s city text input became a "Share my location" button. Mobile: the
  app-bar "Set city" dialog became "Share my location", using the same `Geolocator` permission
  flow already used to send an alert.
- Also found and fixed while here: the generated Prisma client was stale relative to
  `schema.prisma` (missing the `placeName`/`area`/`formattedAddress` columns from the SOS
  reverse-geocoding work), which broke `packages/database`'s typecheck outright — `prisma
  generate` re-run. The live database itself was already up to date (`migrate status` confirmed
  zero drift); only the local generated client needed refreshing.
- Backend typecheck (9/9) and vitest (123/123) clean; `flutter analyze` clean, `flutter test` all
  passing (2 new).

## Change — Mobile: profile name/photo updates now show up immediately; Rider Details opens read-only with an Edit action; no more Skip
- **Name/photo not reflecting after save**: `AuthRepository.updateUser()` updates the account
  server-side but had no way to update `AuthController`'s own cached session — screens reading
  `authControllerProvider` (Profile's displayed name/avatar) kept showing the stale value until a
  full app restart. New `AuthController.refreshSession()` re-fetches the session and updates
  state; called after every `updateUser()` in both onboarding screens.
- **Name not autofilled**: Rider Details never prefilled "Full name"/photo from the account at
  all (only the `RiderProfile` fields were prefilled in the previous fix) — now pulled from
  `authControllerProvider`'s current user on open, and the avatar shows the existing saved photo
  (`NetworkImage`) when there's no freshly-picked local file yet.
- **Edit gate**: Rider Details now opens read-only whenever there's an existing profile to show,
  with an "Edit" action in the app bar to unlock every field; a brand-new profile (nothing to
  review yet) still opens directly editable. Every field in `onboarding_widgets.dart`
  (`OnboardingTextField`/`OnboardingDropdown`) gained an `enabled` flag (default `true`, so
  `partner_onboarding_screen.dart`'s always-editable form is unaffected) plus the date pickers,
  riding-style toggle, and add/remove-contact controls all gate the same way.
  - Skip removed entirely — the underlying `skip()` repository method/API route are untouched,
    just no longer reachable from this screen.
- `flutter analyze`: no issues. `flutter test`: all passing.

## Change — Mobile rider onboarding now prefills from the saved profile
- `RiderOnboardingScreen` doubles as both first-time onboarding and "Rider Details" reached later
  from Profile, but always opened blank — reopening it gave no way to see what was already saved,
  and "updating later" meant retyping every field from scratch, blind. Web's equivalent
  (`RiderDetailsSettings.tsx`) already prefills from the fetched profile; mobile never did.
- New `RiderProfileRepository.getMine()` (`GET /api/rider-profile`) — `RiderProfileInput.fromJson`
  doubles as the response parser since its fields already match `RiderProfileDTO` one-for-one, so
  no new model was needed. The screen now loads this in `initState()` and prefills every field
  (text, dropdowns, dates, emergency contacts) before the form renders — a loading spinner covers
  the fetch so there's no window where typing into an about-to-be-overwritten field is possible.
  Saved dates round-trip through `.toUtc()`/`.toLocal()` symmetrically so they land back on the
  same local day regardless of the device's timezone offset.
- New repository tests for `getMine()` (parses a real profile; returns `null` when none exists yet).
  `flutter analyze`: no issues. `flutter test`: 97/97 passing (2 new).

## Fix — Mobile rider onboarding: "Save" could fail silently with no error, no toast
- `_save()`/`_skip()` in `rider_onboarding_screen.dart` only caught `on ApiException` — any other
  failure (same bug class as the earlier splash-screen fix) was never shown, and `setState` after
  the catch wasn't `mounted`-guarded either. Worse, this screen had no success feedback at all
  (no `SnackBar`), unlike every other save flow in the app (Profile, Bookings, Membership,
  Reviews) — so even a working save gave no visible confirmation beyond silently landing on Home.
- Broadened both catches to show a fallback error message on any failure, and added the same
  `ScaffoldMessenger` success `SnackBar` ("Profile saved") those other screens already use.
  `flutter analyze`: no issues.

## Fix — Mobile rider onboarding: "Invalid ISO datetime" saving driving licence expiry / date of birth
- `rider_onboarding_screen.dart` sent `_drivingLicenceExpiry?.toIso8601String()` /
  `_dateOfBirth?.toIso8601String()` straight from `showDatePicker`'s result. Dart's date picker
  returns a local (non-UTC) `DateTime`, so `toIso8601String()` produced a string with no `Z`/offset
  suffix (e.g. `2024-01-01T00:00:00.000`) — `riderProfileSchema`'s `z.string().datetime()` requires
  a strict ISO-8601 string with a timezone marker and rejected it, surfacing as "Invalid ISO
  datetime" on save. Every other date field in the app (trip dates, booking dates) already called
  `.toUtc()` first; these two were the only ones missed. Fixed by adding `.toUtc()` before
  `.toIso8601String()` on both. `flutter analyze`: no issues.

## Fix — Production build was crashing entirely: Leaflet loaded eagerly, broke `/login` prerender (ADR-041)
- `LocationPicker.tsx`/`PartnersMap.tsx` did `import L from "leaflet"` at module top level.
  Leaflet touches `window` at import time; Next server-renders `"use client"` components for
  the initial HTML, so this executed during prerendering and threw `ReferenceError: window is
  not defined` — on `/login`, which doesn't even render a map, because Turbopack's chunking
  pulled the dependency in anyway. This broke the entire Vercel deploy, not just those two maps.
- Fixed by making the `leaflet` import itself a dynamic `import()` inside each component's mount
  `useEffect` (type-only import for TS types, which is compile-time-only and safe). Verified by
  reproducing the failure with a local `pnpm --filter web build` and confirming it's now clean.

## Change — Removed the web light-theme toggle; dark is now the only theme (ADR-040)
- `ThemeToggle.tsx` (sun/moon button) deleted; its two call sites in `Navbar.tsx` removed.
- `apps/web/app/layout.tsx`'s `ThemeProvider` switched from `defaultTheme="dark"` to
  `forcedTheme="dark"`, so a stale `localStorage` preference from a prior toggle click can no
  longer put a returning visitor back in light mode.
- Mobile was already dark-only (`ThemeMode.dark` hardcoded); no change there.

## Change — Real (multi-)image upload everywhere; fixed a partner bike-listing bug (ADR-039)
- **Fixed**: Partner Fleet's "Add Bike" was posting to the ADMIN-only `/api/admin/bikes` —
  every real partner got a 403 trying to list a bike. New `POST /api/partner/bikes` (forces
  `ownerId` from the session, not the request body) and `DELETE /api/partner/bikes/[id]`
  (ownership-checked), reusing the existing `AdminService.createBike`/`deleteBike` logic.
- Testimonial admin form gained the avatar upload button it never had; Partner Fleet's "Image
  URL" text field became a real upload — both through the existing `POST /api/upload`.
- `Bike.gallery`/`Trip.gallery` (present in the schema, unreachable from any client until now)
  wired through validation/application/repository layers; Partner Fleet and both ride-creation
  forms (web + mobile) gained multi-image upload UI, capped at 8 photos.
- Not built: admin CRUD for Category/Destination — confirmed neither has ever had an admin UI
  or API route; deferred per explicit user decision.

## Change — Removed dummy categories, destinations, testimonials, and trip seed data
- Live data: deleted all 6 seed trips (cascaded their `TripParticipant`/`Announcement` rows;
  the 2 existing `Conversation`s had no `tripId` set, so nothing to null out), then the 6
  destinations and 9 categories that no longer had anything referencing them, then the 6
  testimonials (always standalone). Deletion had to run in that order — `Trip.destinationId`
  has no `onDelete` clause, so deleting a still-referenced `Destination` would have failed.
- `packages/database/prisma/seed.ts`: removed the `categories`/`destinations`/`testimonials`/
  `tripsSeed` arrays and their seeding loops entirely, along with the `now`/`day` constants and
  demo trip-participant seeding that only existed to support them. All four are created for
  real through the admin panel (or real ride creation) going forward, not seeded.

## Change — Removed dummy bike catalog and seeded service-provider profile
- Live data: deleted all 12 seed bikes and everything that referenced them (20 bookings, 10
  reviews, 3 wishlist entries — `Bike` has no soft-delete flag, so removing it meant deleting
  dependents first in a transaction), plus the one seeded Partner business profile ("Arjun
  Rentals"). `partner@bikie.app`'s login/role is untouched — it now has no Partner row, so
  logging in hits real partner onboarding, same as a brand-new partner signup.
- `packages/database/prisma/seed.ts` updated to match: the dummy `bikes`/`bikeSpecs` arrays,
  the bike-seeding loop, the demo bookings/reviews/wishlist that depended on it, and the
  "Arjun Rentals" `Partner.upsert` are all removed. Categories, destinations, testimonials, and
  the community-ride (`Trip`) seed data are untouched — real content/taxonomy, not demo filler.

## Change — SOS notifications show a real address instead of raw coordinates (ADR-038)
- SOS alerts now get reverse-geocoded once at creation time (`placeName`/`area`/
  `formattedAddress`, additive/nullable on `SOSAlert`) via free OpenStreetMap Nominatim — no API
  key or billing account, same reasoning as ADR-036's map choice, Redis-cached, 4s bounded
  timeout with a silent fallback to `city`/raw coordinates on any failure so it can never block
  or break sending an SOS.
- Every notification channel (SMS, WhatsApp, email, in-app, push) and both platforms' alert
  list/detail screens now read the same stored address through one shared fallback chain
  (`describeLocation()` on web, `describeSosLocation()` on mobile) instead of a bare "City:
  Jaipur" / lat-long pair.
- Migration written (`20260806100000_sos_reverse_geocoded_address`), not yet applied to the live
  database.

## Change — Membership simplified to a single ₹99/365-day plan
- Live `MembershipPlan` data updated (not deleted, to avoid orphaning existing `UserMembership`
  rows): the old "Premium" tier renamed/repriced to "Membership" (₹99/year), "Basic" and "Pro"
  deactivated. `GET /api/membership/plans` already filters to `isActive`, so both web and mobile
  show exactly one plan automatically. `packages/database/prisma/seed.ts` updated to match, for
  future fresh-database seeds.

## Change — Ride creation: free-text destination, meeting-point map pin, mobile cover upload (ADR-037)
- Destination is no longer a dropdown limited to the curated `Destination` catalog — the organizer
  now types it freely (new `Trip.destinationName`), on both `/trips/create` (web) and the mobile
  create-ride screen. Everywhere a ride's destination is shown (trip cards, the homepage's
  Upcoming Rides, the dashboard calendar, the trip detail page, both mobile screens) now prefers
  this free-text name, falling back to the old curated link for older trips.
- Meeting point gets a real map pin at creation time, reusing the same picker built for Partner
  shop locations (ADR-036) — `LocationPicker.tsx` on web, `LocationPickerField` on mobile — writing
  into the `meetingLat`/`meetingLng` columns that existed already but were previously only ever
  set later via the separate Ride Room editor. The trip detail page on both platforms now shows a
  read-only map with the pin whenever it's set, so anyone viewing the ride can see the meeting
  point, not just read an address string.
- Mobile's cover-image field was a raw "paste a URL" text box; it now picks from the gallery and
  uploads to the same Cloudinary endpoint (`POST /api/upload`) the web form already used, via a
  new `TripRepository.uploadCoverImage`.
- Found and fixed in passing: the web edit form's destination dropdown read `t.destination.id` off
  a response that never actually included an `id` — it could never preselect the trip's existing
  destination even before this change.
- Migration applied (additive-only, `Trip.destinationName`), zero drift confirmed. Typecheck (all
  touched packages + web), vitest (116/116), `flutter analyze` and `flutter test` all clean.

## Fix — Mobile app could get stuck on the splash screen forever
- Root cause: `AuthController.bootstrap()` (runs once, before `main.dart` ever shows anything but
  `SplashScreen`, and before `app_router.dart`'s `redirect` will navigate anywhere — it explicitly
  returns `null`/does nothing while auth status is `unknown`) only caught `ApiException`. Any other
  failure — most plausibly `SecureStorage.readToken()` throwing on a corrupted Android Keystore
  entry (a known `flutter_secure_storage` issue, especially likely right after an APK
  reinstall/sideload) — left `bootstrap()`'s `Future` completing with an uncaught error, `state`
  never leaving `AuthState.unknown()`, and the app parked on the splash screen with no way forward.
- `AuthController.bootstrap()` now catches broadly (`catch (_)`), same as every other place in this
  method's job is "always resolve some auth state, never hang."
- `SecureStorage.readToken()` now catches its own read failure, treats it the same as "no token"
  (safe default: falls through to the sign-in flow instead of crashing), and best-effort deletes
  the corrupted key so it doesn't keep failing on every future launch.
- `bootstrapPushNotifications()` (runs before `runApp()` too) gets an 8-second `.timeout()` around
  its Firebase/local-notifications setup — closes a related risk where a *hung* (not thrown) native
  plugin call could block `main()` from ever reaching `runApp()`, which a try/catch alone can't
  guard against.
- `flutter analyze`: no issues. `flutter test`: all passed.

## Change — Mobile Home leads with SOS, Red/Amber alert cards
- Mobile Home now opens with SOS front-and-center: a new `_SosPanicCards` section (Red
  Alert/Amber Alert, mirroring web's `PanicAlertCards.tsx` — same brand colors, same category
  groupings as `send_sos_sheet.dart`'s picker) replaces the old single small SOS banner and sits
  above the "Rent the ride" headline, ahead of Featured Bikes/Popular Destinations. Marketplace
  sections stay, unchanged, just lower on the page — product decision: reorder, not remove.
- Tapping either card opens the existing `SendSosSheet` (`showSendSosSheet`, reused as-is, not
  duplicated) — the cards are a preview/entry point, not a second alert-sending implementation.

## Change — Partner shop location, map pin, and typed government ID (ADR-036)
- `Partner` gains a real shop address (`addressLine`/`area`/`pincode`) and a map pin
  (`latitude`/`longitude`), plus a typed `governmentIdType`/`governmentIdNumber` pair replacing
  the old free-text `aadhaarNumber` (backfilled, then dropped, in the migration).
- First embedded interactive map anywhere in the app, on both platforms — Leaflet + raw
  OpenStreetMap tiles on web (`LocationPicker.tsx` for picking a location, `PartnersMap.tsx` for
  plotting pins), `flutter_map` + OpenStreetMap on mobile. No API key, no billing account, no
  native Android/iOS config needed at all (an initial Google Maps JS SDK/`google_maps_flutter`
  pass was fully swapped out before shipping — no key was actually available). Wired into partner
  onboarding (both platforms), the now-editable `/partner/settings` page (previously a read-only
  "coming soon" stub), the SOS session's "Share Mechanic"/"Share Fuel Contact" flow, a new
  "Service providers near you" section on `/roadside-assistance` (web), and a new `/partners`
  screen (mobile). Mobile's location picker is tap-only (tap again to move the pin) rather than
  drag-to-adjust like web's — `flutter_map` has no built-in draggable-marker gesture the way
  Google Maps' SDK or Leaflet do.
- New public `GET /api/partners/nearby` — plain in-app Haversine over verified, geotagged
  partners, no auth required, IP rate-limited. Dispatch/escalation matching (`GET /api/sos/partners`)
  stays city-string-based on purpose; it just returns lat/lng now too for map plotting.
- Found and fixed, unrelated to the ask: `PartnerDispatchPort.findByCity`'s adapter silently
  dropped its `type`/`verifiedOnly` options parameter — "Share Mechanic"/"Share Fuel Contact" and
  the SOS SERVICE_PROVIDERS escalation tier had always been returning every partner type in the
  city, never the one actually requested.

## Change — Mobile registration parity + rider-profile completion reminder
- Mobile signup was navigating straight to Home after phone-OTP verification, regardless of
  role — the existing `RiderOnboardingScreen` (already field-for-field matching web) was
  registered as a route but linked from nowhere. Now routes new riders to `/onboarding` and new
  partners to a new `/partner-onboarding` (built from scratch — didn't exist on mobile at all),
  mirroring web's role-based redirect.
- Rider onboarding (both platforms) now also collects full name + photo, via Better Auth's
  `update-user` endpoint and the existing `/api/upload` Cloudinary route — closing the gap where
  a signed-up account kept Better Auth's phone-number placeholder name forever. New
  `image_picker` dependency + multipart upload plumbing on Flutter (neither existed before).
- Added a "Rider Details" tile to mobile Profile so `/onboarding` is reachable after signup too,
  not just once at signup time.
- New: a dismissible "finish your profile" banner on Home (web + mobile) for riders who skipped
  onboarding and never substantively filled it in since. Backed by a new
  `RiderProfileService.needsCompletionReminder`, exposed as `showCompletionReminder` on the
  existing `GET /api/rider-profile` — no new endpoint. Dismissal isn't persisted, so it
  reappears next visit rather than needing a scheduled/push reminder.

## Change — Android push notifications (FCM), reusing the existing pipeline (ADR-035)
- Native FCM for `apps/mobile` Android only (iOS explicitly out of scope): `firebase_core`/
  `firebase_messaging`/`flutter_local_notifications`/`device_info_plus`/`package_info_plus`,
  new `lib/core/push/*` (bootstrap, Android notification channels, a shared deep-link resolver,
  device token repository, registration service wired into `AuthController`'s login/logout).
- Backend reuses `NotificationService.notify()` as the single delivery pipeline — no new
  notification system. `PushSubscription` gains additive `platform`/`deviceId`/`deviceName`/
  `appVersion`/`notificationsEnabled` columns (migration written, not yet applied live); the
  existing `PUT/DELETE /api/notifications/push-token` route now accepts (optional) device
  metadata instead of a new route. FCM sends now carry an Android `channelId`/`priority` derived
  from the notification type.
- Fixed two pre-existing gaps found while wiring this up: SOS resolve/auto-resolve never
  notified anyone, and chat `sendMessage` never notified anyone at all (`NEW_MESSAGE` was an
  unused enum value). Also fixed a shared web+mobile deep-link bug: ride notifications stored
  the trip's id as `entityId` instead of its slug, 404ing every "View Trip" tap since they
  shipped — `trip.application.ts`/`ride-room.application.ts`'s four `notify()` call sites now
  pass the slug.
- Going live needs two one-time, account-side steps not run automatically: applying the
  additive migration to the live database, and registering the Android app in Firebase console
  for a real `android/app/google-services.json` (the Gradle plugin is applied conditionally so
  the app keeps building without it in the meantime). See ADR-035 in `.docs/DECISIONS.md`.

## Change — MSG91 becomes the OTP system of record, superseding ADR-032 (ADR-034)
- Better Auth's `phoneNumber()` plugin now delegates verification to a `verifyOTP` hook
  (`packages/auth/src/server.ts`) that asks MSG91 instead of comparing its own generated code —
  MSG91 is now the sole OTP generator on both platforms; Better Auth still owns account/session
  issuance (find-or-create user, mark phone verified, cookie/bearer token) unchanged.
- **Web:** MSG91's Widget SDK (`apps/web/lib/use-msg91-widget.ts`, `exposeMethods: true`) drives
  the existing PhoneNumberInput/OTP form — same UI, new wiring. The widget's access token is
  passed as `code` to the unchanged `authClient.phoneNumber.verify` call, then re-verified
  server-side via MSG91's `verifyAccessToken` before any session is issued.
- **Mobile:** new `POST /api/otp/mobile/send` calls MSG91's native OTP API directly (Flutter has
  no equivalent to the browser-only widget). Verify stays on the same unchanged
  `POST /api/auth/phone-number/verify` endpoint web uses — one shared verify pipeline for both
  platforms. `apps/mobile/lib/features/auth/data/auth_repository.dart`'s `sendOtp` now targets the
  new endpoint; `verifyOtp` needed zero changes.
- The old `/api/auth/phone-number/send-otp` path now returns 410, and Better Auth's own `sendOTP`
  callback is a hard-fail trip-wire — belt-and-suspenders so nothing can silently run a second OTP
  system. `identity-access`'s old `otp.application.ts`/`domain/otp-message.ts` were deleted (fully
  dead once `sendOTP` stopped calling them).
- New env vars: `MSG91_OTP_TEMPLATE_ID` (server-only, distinct from the SOS-scoped
  `MSG91_TEMPLATE_ID`), `NEXT_PUBLIC_MSG91_WIDGET_ID`/`NEXT_PUBLIC_MSG91_WIDGET_TOKEN_AUTH`
  (client-exposed by design). CSP (`apps/web/next.config.ts`) allows MSG91's widget domains.
- Known gaps carried forward, not yet live-verified: MSG91 wallet balance, OTP template DLT
  registration, `verifyAccessToken`'s exact response schema, and the widget's real CSP network
  origins — see ADR-034's consequences section.

## Change — SOS redesign Phases B–D: web UI, Flutter parity, reputation + community tier (ADR-033)
- **Web (Phase B):** panic categories regrouped into 🔴 Emergency / 🟠 Assistance with the new
  types; new `/dashboard/sos/[id]` session detail page (offers, accept/reject, I'm Coming/Cannot
  Help/Share Mechanic/Share Fuel/Call/Navigate, status buttons, rating, timeline, chat reusing
  the existing `ChatArea` component). Found and fixed two backend gaps while building this:
  `acceptOffer` never created the session's `Conversation`, and `createOffer` had no handling for
  the `[alertId,responderId]` unique constraint (would 500 on a duplicate offer — new
  `AlreadyOfferedError` end-to-end).
- **Flutter (Phase C):** full parity on the same API routes, no duplicate endpoints. Fixed two
  pre-existing bugs found while rebuilding: `getActive()` was called with no `city` param
  (required for non-admins), and `getHistory()` force-parsed the history response as a full
  `SOSAlert` despite it having a different (smaller) shape — new `SOSHistoryEntry` model matches
  reality. New session screen, timeline, and — reusing the existing `ConversationThreadBody`
  directly — chat with zero new chat code. New `nearby_riders` feature (didn't exist on mobile at
  all before). `flutter analyze`: clean. `flutter test`: 73/73.
- **Reputation + community tier (Phase D):** minimal counters (`emergencyResponseCount`,
  `helperRatingAvg`, `helperRatingCount`) in a new small `modules/reputation`, wired into session
  completion and rating submission. Community/Club members among the nearby-rider pool now get
  a `NEARBY_RIDERS_COMMUNITY` tier with a shorter timeout before the full `NEARBY_RIDERS_GENERAL`
  pool is notified (de-duped, no double-texting the same rider). Badges/trusted-rider tier remain
  explicitly out of scope.
- Repo-wide: 9/9 packages typecheck clean, 102/102 vitest passing, 73/73 flutter tests passing.

## Change — SOS becomes a staged Community Emergency Response System, Phase A/backend (ADR-033)
- **Security fix, independent of the rest:** `POST /api/sos/alerts/[id]/resolve` had no ownership
  check at all — any authenticated user could resolve any alert. Now `requireMembership()` +
  reporter/assigned-helper/admin only, enforced in the application layer.
- Fan-out no longer blasts nearby riders + all same-city partners simultaneously. New staged
  escalation: tier-1 nearby riders (5km) on creation → radius widens in steps up to a max, only
  notifying newly-in-range riders → advances to `SERVICE_PROVIDERS` (now targets `Partner.type`
  + `isVerified` relevant to the alert type, not every partner in the city) → terminal `ADMIN`
  tier. Driven by a new `GET /api/cron/sos-escalate` ticker (same cron-bearer pattern as the
  existing `sos-resolve` cron).
- New helper-acceptance flow: `POST /api/sos/alerts/[id]/offer` ("I'm Coming"), `.../offer/withdraw`,
  `GET .../offers` (reporter/admin, helper phone hidden until accepted), `.../offers/[id]/accept`,
  `.../offers/[id]/reject`. Accepting is a single DB transaction — `WHERE assignedHelperId IS
  NULL` embedded in the update — so two helpers can never both be assigned; the loser gets 409.
- New `SOSSession` (reuses the existing Community Platform chat, not a new one; not a Trip) and
  `SOSTimelineEvent` (full audit trail, separate from the moderation-only `AuditLog`) models.
  Session status routes: `POST /api/sos/sessions/[id]/status`, `.../rating`.
- New categories: `LIFE_THREATENING`, `FLAT_TYRE`, `BATTERY_ISSUE`. Severity (`EMERGENCY`/
  `ASSISTANCE`) is now a real column, always server-derived from `type` — never client input.
- `GET /api/sos/partners?city=&type=` backs new "Share Mechanic"/"Share Fuel Contact" actions.
- ADR-030's zero-recipient admin escalation is preserved but its trigger changed shape — see
  ADR-033's "Consequences" for the exact (deliberate) behavior difference.
- Deferred to later phases: web UI rebuild, Flutter parity (plus fixing a pre-existing bug where
  mobile's `getActive()` omits the required `city` param), community/club prioritization, and
  reputation (counters + rating only, no badges — client's explicit call). See
  `.docs/PROJECT_STATUS.md`/`.docs/FEATURES.md` for whether these have since shipped.

## Change — Phone-OTP hardening: validation, rate limits, resend cooldown (ADR-032)
- Added `isValidIndianMobile` (`packages/services/.../communications/domain/phone.ts`) and wired
  it into Better Auth's `phoneNumberValidator`, rejecting non-Indian/malformed numbers before any
  OTP is generated.
- `allowedAttempts` bumped 3→5 for wrong-code verification (Better Auth's existing atomic
  attempt-counter, unchanged otherwise).
- `apps/web/app/api/auth/[...all]/route.ts` now gates `/phone-number/send-otp` and
  `/phone-number/verify` with `RateLimitService`: 60s per-phone resend cooldown, 3 sends per 10
  minutes per phone, 10 sends per 10 minutes per IP, 20 verifies per 10 minutes per IP. Every
  send/verify is logged with phone + IP + outcome — never the OTP code.
- `/login` and `/signup` now show a live "Resend in Xs" countdown (`use-resend-countdown.ts`)
  instead of an always-enabled Resend button.
- No changes to where OTPs are generated/stored/verified — that stays Better Auth, per ADR-032
  (MSG91 remains SMS-delivery-only, not a second OTP state store).

## Change — SMS provider switched from Twilio to MSG91 (ADR-031)
- `createSmsAdapter()` now sends via MSG91's v2 `sendsms` API instead of Twilio's REST API. No
  caller changes — `SmsPort.send(to, message)` is unchanged, so OTP delivery and SOS SMS fan-out
  work identically from the app's point of view.
- New env vars: `MSG91_AUTH_KEY`, `MSG91_SENDER_ID`, `MSG91_ROUTE`, `MSG91_TEMPLATE_ID`. Old
  `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`/`TWILIO_MESSAGING_SERVICE_SID`/`TWILIO_FROM_NUMBER`/
  `TWILIO_PHONE_NUMBER` are no longer read for SMS (Twilio-WhatsApp fallback in
  `whatsapp.adapter.ts` is unaffected and still reads its own Twilio vars).
- Real delivery still needs an approved MSG91 sender ID and DLT template registration — see the
  "Known gap" note in ADR-031.

## Fix — SOS reports what it actually delivered; zero-recipient escalation (ADR-030)
- The SOS success screen no longer claims "GPS shared via SMS, WhatsApp, and email" regardless of
  outcome. It reports real recipient counts, per-channel `sent/attempted`, which channels are
  unconfigured on the deployment, and a separate "nobody reached" state that links to the
  emergency-contacts form and tells the rider to call emergency services.
- Emergency contacts can now hold an optional `email` (nullable column + onboarding/settings
  field), so fan-out can reach them by email and not just SMS/WhatsApp.
- A dispatch that resolves to zero recipients escalates to platform admins, logs
  `[SOS][DISPATCH][NO-RECIPIENTS]`, and reports `escalatedToAdmins` in the summary.
- The reporter always gets an in-app notification confirming the alert is live, even when no
  provider is configured and nobody is nearby.
- `getProfileWarning` now also flags missing emergency contacts, not just a missing phone number.

## Fix — SOS unblocked; channel selection follows configuration (ADR-029)
- `RateLimitService` no longer fails closed without Upstash: it falls back to a per-instance
  in-memory window (also when a Redis check throws), so a limiter outage can't block
  `POST /api/sos/alerts`. Fixes "Rate limiting is unavailable" on the SOS confirm dialog.
- Channel ports gained optional `isConfigured()`; SOS fan-out now sends SMS/WhatsApp/email only
  where the provider is configured **and** the recipient has that contact detail, reporting the
  live channels in `SOSDispatchSummary.channels` and the dispatch log line.
- Unconfigured WhatsApp still returns a `wa.me` click-to-send link for manual escalation.
- Twilio SMS accepts `TWILIO_PHONE_NUMBER` as an alias for `TWILIO_FROM_NUMBER`.

## Modular Monolith Phase 9 — OpenAPI v1 + contract gates (ADR-028)
- Published OpenAPI 3.1 for all Route Handlers (`pnpm openapi:generate`) with route inventory
  and Vitest sync checks; served at `GET /api/openapi` and `/openapi-v1.json`.
- Added contract helpers (`x-request-id`, `x-api-version`, Deprecation/Sunset) without mass
  route rewrites; `/api/v2` and facade deletion remain explicitly gated.
- Documented auth matrix and facade removal registry under `.docs/openapi/`.

## Modular Monolith Phase 8 — Platform foundation (ADR-027)
- Added `modules/platform`: sync in-process `JobQueuePort`, Redis/memory `IdempotencyPort`,
  and `withRetry` (exponential backoff + jitter).
- SOS fan-out claims `sos-dispatch:{alertId}` before side effects and remembers the summary.
- Message history bounded to newest 200 (max 500), still returned chronological.
- Production `RateLimitService` fails closed when Upstash is unset; dev remains a no-op.
- NFR baseline scaffold for domain hot paths; Kafka/Bull/outbox still deferred.

## Modular Monolith Phase 7 — Admin + Trust/Safety (ADR-026)
- Extracted `modules/administration` (Admin CRUD + formula-safe, size-bounded CSV export)
  and `modules/trust-safety` (reports, moderation ledger, audit).
- CSV export capped at 10,000 rows; formula sanitization also covers leading `\t`/`\r`.
- `AdminService`, `ReportService`, `ModerationService`, `AuditService` remain facades.

## Modular Monolith Phase 6 — Rides + Messaging (ADR-025)
- P0 fix: ride approval is now one DB transaction (`approveParticipantAtomically`) —
  seat decrement + APPROVED status + ride conversation creation cannot partially commit.
- Extracted `modules/rides-community` (join/decide/leave + Ride Room access) and
  `modules/messaging` (encrypt/send/receipts/reactions via crypto + realtime ports).
- `TripService`, `RideRoomService`, and `MessageService` remain compatibility facades.
- Characterization tests cover participation rules, room access, atomic approve path, mute policy.

## Modular Monolith Phase 5 — Catalog / Rentals / Partners (ADR-024)
- Extracted `modules/catalog`, `modules/rentals-bookings`, and `modules/partners` with
  ports/adapters and compatibility facades for `BikeService`, `DestinationService`,
  `CategoryService`, `TestimonialService`, `BookingService`, `ReviewService`,
  `WishlistService`, and `PartnerService`.
- Booking pricing/date/status and review eligibility are pure domain functions with
  characterization tests; overlap locking remains in `createBookingIfAvailable`.
- Added additive indexes: `Booking(bikeId,startDate,endDate)`, `Partner(city)`,
  `Bike(city)`, `Bike(ownerId)`, `TripParticipant(userId)`.
- No `/api/*` or Flutter contract changes.

## Modular Monolith Phase 4 — Identity-Access Module (ADR-023)
- Added `packages/services/src/modules/identity-access` holding the account-status,
  role, permission, and membership policies as pure domain functions plus an
  `AccessDecision` result type that knows nothing about HTTP.
- `apps/web/lib/require-role.ts` is now transport mapping only. `assertAccountActive`,
  `requireSession`, `requireMembership`, and `requireRole` keep identical signatures and
  return byte-identical status codes and bodies across all ~50 gated routes.
- Added opt-in `requirePermission()` with a permission catalog derived from `User.role` —
  no schema, session, or token change, and no permission can exceed its role.
- Better Auth OTP delivery now goes through the module's `sendLoginOtp` use case
  (communications `SmsPort` + dev echo store); `callbackOnVerification` uses
  `userRepository.updatePhone` instead of a direct `prisma.user.update`.
- OTP expiry is a single shared constant, so the plugin config and SMS copy can't disagree.
- Better Auth remains the session authority — no parallel JWT/refresh-token stack.

## Modular Monolith Phase 3 — Safety-Location Module (ADR-022)
- Extracted `packages/services/src/modules/safety-location` with domain helpers (maps,
  alert kind, dispatch message builders), application use cases (SOS CRUD, rider location,
  Places, fan-out), and ports/adapters for repositories, partner dispatch DTOs, emergency
  contacts, Places (Google + Redis), and in-app notifications.
- `SOSService`, `SOSDispatchService`, `RiderLocationService`, `PlacesService`, and `sos-maps`
  remain compatibility facades — no `/api/*` or Flutter contract changes; business rules
  preserved (RED/AMBER prefixes, dispatch summary fields, PostGIS stale windows, Places
  cache key formula).
- Characterization tests cover alert kind, message builders, rider-location mapping, profile
  warning, fan-out accounting, and `@bikie.local` email skip.

## Security + Layering P0 Hardening (Audit Follow-up)
- `requireRole` / `requireMembership` now share `requireSession`'s banned/suspended account check.
- Better Auth `user.role` is no longer client-writable (`input: false`); Partner/Admin changes stay on server paths only.
- `/api/dev/otp` and `DevOtpStore` are opt-in (`SHOW_OTP_TOAST=true`) and always disabled in production.
- Removed direct Prisma from `user/phone`, `users/me/presence`, `sos/alerts`, and `admin/export` routes; added `UserService`/`SOSService`/`AdminService.exportCsv`/`AuditService` facades.
- Added `updateUserPhoneSchema` + `adminExportQuerySchema` validation.

## Modular Monolith Foundation — Communications Ports (ADR-021)
- Added Cursor agent/rule/skill governance under `.cursor/` and the audit-first plan in
  `project doc/MODULAR_MONOLITH_IMPLEMENTATION_PLAN.md`.
- Introduced communications ports/adapters (`EmailPort` / `SmsPort` / `WhatsAppPort` /
  `PushPort`) under `packages/services/src/modules/communications`. Legacy
  `EmailService` / `SMSService` / `WhatsAppService` / `PushService` remain as compatibility
  facades — no API/import breakage.
- SOS dispatch now uses communications ports and `partnerRepository.findPartnersByCityForDispatch`
  instead of importing Prisma in the service layer.
- Provider HTTP calls share a timeout helper (`PROVIDER_HTTP_TIMEOUT_MS`, default 10s).
- Added Vitest (`pnpm test` / `pnpm test:watch`) with characterization tests for SOS map/phone
  helpers and DEV adapter fallbacks.

## SOS Email + WhatsApp Sent Directly (SMTP / Meta Cloud API)
- `EmailService` now delivers over plain SMTP via `nodemailer` (`SMTP_HOST`/`SMTP_USER`/
  `SMTP_PASS` — a Gmail App Password is enough), so alerts reach real inboxes from local.
  Resend is demoted to a fallback used only when SMTP is unset.
- `WhatsAppService` now sends through Meta's WhatsApp Cloud API (`WHATSAPP_ACCESS_TOKEN` +
  `WHATSAPP_PHONE_NUMBER_ID`) and follows the text with a **native WhatsApp location card**.
  Twilio WhatsApp is the fallback; outside the 24h window the send retries as an approved
  template (`WHATSAPP_TEMPLATE_NAME`).
- With no credentials, WhatsApp emits a `wa.me` click-to-send link per recipient (logged as
  `[SOS][DISPATCH][WA-LINK]` and returned as `whatsappClickToSend`) so alerts can still be
  pushed by hand during testing.
- Delivery is now measured, not assumed: SMS/email/WhatsApp services return
  `{ ok, provider, error }`, and the dispatch summary reports `smsSent` / `whatsappSent` /
  `emailSent` alongside the attempt counts plus an `errors` list with the provider's own
  rejection text.
- Docs: ADR-020 in `.docs/DECISIONS.md`, credential walkthrough + provider-selection Mermaid
  diagram in `project doc/SOS_E2E_TESTING.md`, new env vars in `.env.example`.

## SOS Map Links + Live Test Contacts
- SOS messages (SMS / WhatsApp / email / in-app) now include WhatsApp-style location sharing:
  a Maps **pin** plus a **navigate** link (`/maps/dir/?api=1&destination=…`) so recipients see
  distance/route from their own GPS. Nearby riders also get PostGIS approx distance in copy.
- Notifications UI: clickable Maps URLs + orange "Open in Maps" CTA for `SOS_ALERT`.
- Seed nearby riders updated to live test WhatsApp `+918107800370` / `+919664361738` and
  emails `arun8107800370@gmail.com` / `sharmamo@gmail.com`.
- Testing docs: Mermaid flow diagrams in `project doc/SOS_E2E_TESTING.md`.

## SOS Dispatch Fan-out (Red / Amber → SMS + WhatsApp + Email)
- Wired `SOSDispatchService.fanOut` into `POST /api/sos/alerts`: after persist + SSE broadcast,
  notifies nearby riders (PostGIS around alert GPS), same-city service providers, and the
  reporter's emergency contacts via SMS (`SMSService`), WhatsApp (`WhatsAppService` — new),
  email (`EmailService`), and in-app/push (`NotificationService` / `SOS_ALERT`).
- New `findNearbyAroundPoint` repository helper so SOS does not require the reporter to have
  opted into live location sharing.
- Seed extended with Premium membership for `rider@bikie.app`, emergency contacts, Bangalore
  partner contact mobiles, and two nearby riders with PostGIS fixes for E2E testing.
- Docs: `project doc/SOS_DISPATCH_PLAN.md`, `project doc/SOS_E2E_TESTING.md`. Live credentials
  remain optional — unset Twilio/Resend keys log `[SMS|WHATSAPP|EMAIL][DEV]`.

## Nav Copy: Explore Bikes → Rent a Bike
- Renamed the user-facing "Explore Bikes" label to "Rent a Bike" across the navbar,
  footer/mega-menu, explore page title/breadcrumbs, 404/error CTAs, and empty states.
  The `/explore-bikes` route path is unchanged.

## Docker Deployment + Brand Mark Consistency
- Added `Dockerfile` / `docker-compose.yml` / `docker/entrypoint.sh` to run the web app in a
  container against the existing Neon database, reading secrets from `apps/.env`. The
  entrypoint applies `prisma migrate deploy` before starting the server.
- The container's internal `PORT` is pinned to the published host port (3001) because Server
  Components self-fetch `/api/*` using the request's `Host` header (`apps/web/lib/api.ts`) — a
  mismatch made every authenticated (uncached) page fail with `ECONNREFUSED` and render the
  500 page after login.
- New `--color-brand` token (`#FF4D1A`) and a shared `LogoMark` component
  (`apps/web/components/layout/LogoMark.tsx`). The navbar, footer, login, signup, onboarding
  and partner-onboarding logos previously used the indigo `bg-accent` fill, which read as a
  blue tile; they now all match the orange "B" mark from the `/welcome` splash.

## "Continue with Google" Sign-In
- Added Google as a Better Auth social provider (`socialProviders.google` in
  `packages/auth/src/server.ts`) — a standard OAuth2 flow, not Firebase Authentication. No
  migration needed; `Account`/`User` already support arbitrary OAuth providers.
- "Continue with Google" button added to both `/login` and `/signup`.
- New Google sign-ups default to `RENTER`; Partner is available afterward via the existing
  self-service upgrade path.
- Filled in the previously-blank client-side Firebase config vars (`NEXT_PUBLIC_FIREBASE_*`) in
  `apps/web/.env.local` from the user's Firebase web app snippet — completes the client half of
  ADR-016's push notifications; sending still needs a separate service account key.
- See `.docs/DECISIONS.md` ADR-017 for why the pasted Firebase config wasn't the credential
  Google login actually needed, and what account-linking/role behavior was chosen.

## Nearby Riders, Nearby Help, Push Notifications
- New `RiderLocation` model (PostGIS `geography(Point,4326)`, opt-in `sharingEnabled` flag,
  default off) powers "Nearby Riders" — `GET /api/riders/nearby?radiusKm=` self-joins on the
  caller's own fix as the search center, `PUT /api/rider-location(/consent)` for updating it,
  all `requireMembership()`-gated. New `/dashboard/nearby` page + a Settings toggle. A new cron
  (`/api/cron/rider-location-cleanup`) auto-disables sharing after 30 minutes of inactivity.
- New "Nearby Help" tab on `/dashboard/sos` — `PlacesService` calls Google's Places API (New)
  `searchNearby` server-side (key never reaches the browser), cached in Upstash Redis and
  rate-limited, listing petrol pumps/mechanics/hospitals with map-key-free directions links.
- Firebase Cloud Messaging wired into every existing notification type at once via a single
  hook in `NotificationService.notify()` — no per-call-site changes needed. New
  `PushSubscription` model, `PushService` (dead-token cleanup included), service worker,
  `push-notifications.ts`, and a Settings toggle.
- `.env.example`: added `GOOGLE_PLACES_API_KEY` and `CRON_SECRET`; moved Firebase config to
  "ACTIVE" and filled in the three vars its client config was missing.
- Resolved pre-existing migration drift on the dev database (undocumented `message_reaction`
  table, `TripStatus` enum values, `message.metadata`, `user.lastActiveAt`) via `prisma migrate
  reset`, per explicit user consent — see ADR-016 for what that did and didn't restore.
- See `.docs/DECISIONS.md` ADR-016 for the full design, including why native mobile push and a
  rendered Google Map are explicitly out of scope for now.

## Rider Registration Restructure + Modal Panic UI
- Removed the "Full name" field from `/signup`'s OTP step — name is no longer collected during
  phone+OTP verification for either Rider or Partner. `PATCH /api/user/complete-phone-signup`
  now only applies the role picked on `/welcome`; `name` is optional in its schema/service.
- `/onboarding`: added a Full Name field and a rider photo upload (via the existing
  `/api/upload` Cloudinary route + `authClient.updateUser`), and reordered the form to Vehicle
  details → Rider profile → Driving licence → Address → Emergency contacts → Government ID →
  Riding details, matching a provided rider-registration reference mockup. The form stays fully
  skippable, name included, per explicit user decision.
- Split `RiderProfileExtraFields` into 4 exported sub-components (`VehicleDetailsFields`,
  `RiderPersonalFields`, `GovernmentIdFields`, `RidingDetailsFields`) so onboarding can reorder
  them independently; the combined `RiderProfileExtraFields` export (used by Settings) is
  unchanged.
- `/partner-onboarding`: added a Full Name field, since Partner signups also stopped getting a
  name from the OTP step.
- `PanicButtonSection`: replaced the inline expanding panel with a modal confirm flow — Red is a
  single "Are you sure?" tap, Amber picks a category inside the modal — and moved the section
  above the Hero on the homepage. GPS is captured silently when the modal opens; a city field
  only appears if geolocation fails.
- Documented `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`/`TWILIO_FROM_NUMBER` in `.env.example` —
  `SMSService` already used them, they just weren't listed; no code change to SMS delivery.

## OTP Toast for Testing Builds
- Removed `NODE_ENV === "production"` guards from `DevOtpStore` and `/api/dev/otp` route —
  now gated by `SHOW_OTP_TOAST` env var (defaults to enabled in `.env.example`).
- Added `ToastProvider` to root layout so auth pages can display toasts.
- Replaced the dashed-border "Dev mode" OTP box on `/login` and `/signup` with a toast
  notification that shows the verification code automatically after "Send code" is clicked.

## Homepage Panic Button
- Replaced the small "Ride Safe" link in the Hero with a full Red Alert / Amber Alert section
  (`apps/web/components/home/PanicButtonSection.tsx`) right below the Hero, matching a
  provided reference design — category chips per alert kind, GPS/city capture, and a real
  submit flow through the existing `POST /api/sos/alerts` (same membership gate, rate limit,
  and profile-completeness warning as the dashboard SOS page).
- Category mapping: the backend's `SOSAlertType` enum has no dedicated Puncture or Fire/Hazard
  value, so Puncture maps to `BIKE_BREAKDOWN` and Fire/Hazard to `OTHER` — the specific label
  is preserved in the alert's description text so responders still see it.
- Not real: the WhatsApp and "Emergency Services"/"Service Provider" pill labels match the
  reference design's copy but aren't wired to any integration — only SMS (via the existing
  dev-console-log-fallback `SMSService`) and in-app "Fellow Riders" alerting are functional.
- Noted, not changed: `apps/web/middleware.ts` (pre-existing, unmodified this session) already
  redirects every route except `/welcome`/`/login`/`/signup` to `/login` when there's no
  session — so this new section, like the rest of the homepage, isn't actually reachable by a
  logged-out visitor today.

## Rider Profile Validation
- Added real validation to `riderProfileSchema` (`packages/validation/src/rider-profile.schema.ts`),
  used both server-side (`PUT /api/rider-profile`) and client-side (`/onboarding`, the
  Settings "Rider Details" section) so the two can't drift apart: date of birth must put the
  rider between 18-100 years old, pincode must be 6 digits, driving licence expiry can't be
  in the past, Aadhaar must be exactly 12 digits / passport a plausible format (cross-checked
  against whichever ID type is selected), and emergency-contact phone numbers must be 10-15
  digits (spaces/hyphens stripped before checking, matching the form's placeholder format).
  Found via a real test submission with a 2020 date-of-birth (making the "rider" 5 years old)
  and an 8-digit "Aadhaar" number — both now caught client-side before ever reaching the API,
  with the actual validation messages shown instead of a generic "Something went wrong."
- The onboarding/settings forms now build a `body` object, run it through
  `riderProfileSchema.safeParse()`, and send `parsed.data` (not the raw body) — new shared
  `apps/web/lib/format-zod-error.ts` turns a validation failure into a plain-language message
  list.

## Onboarding Field Expansion + Welcome/Login Fixes (ADR-014)
- Fixed a `/login` regression from the phone-OTP rewrite: email/password sign-in had no UI
  path left at all, which would have locked out the seeded admin account. Added a "Log in
  with email instead" fallback.
- Phone input on `/login` and `/signup` is now a country-code dropdown (India +91 default,
  USA +1) + 10-digit number field, instead of a free-form text box.
- `/welcome`: choosing a role now routes to `/login` for both Rider and Partner (previously
  went straight to the homepage/marketing page with no login required); visuals updated to
  match a client-provided reference more closely (circular logo badge, tagline, background
  image) while keeping the existing dark theme.
- Added a second reference doc's onboarding field list to the existing `RiderProfile`
  (father/mother name, DOB, gender, blood group, medical history, allergies, vehicle
  type/brand/model, government ID type+number, rider frequency, riding club) and `Partner`
  (Aadhaar number, 2 contact persons) models — not the doc's separate parallel schema, which
  would have duplicated/replaced working systems (see ADR-014).

## Phone Number + OTP Login (ADR-013)
- Replaced email+password with phone+OTP as the login/signup mechanism for both Rider and
  Partner accounts, using Better Auth's built-in `phoneNumber` plugin — OTP delivery reuses
  the existing `SMSService`, which console-logs the code when no Twilio credentials are
  configured (true today) instead of failing, so the whole flow works end-to-end right now
  with zero SMS vendor signup.
- New `User.phoneNumber`/`phoneNumberVerified` columns; the pre-existing `phone` field (SOS,
  mobile app) is kept in sync automatically rather than replaced.
- New self-service Rider → Partner upgrade: sign out, re-verify the same phone number via the
  Partner path on `/welcome`, supply business details, done — no admin approval step.
- Fixed a real bug found while wiring this up: the signup page's hardcoded partner-type list
  was missing `FUEL_DELIVERY`, out of sync with the schema's actual 8-value enum.
- Not built: Aadhaar/government-ID verification (needs a licensed third-party vendor, a
  cost/compliance decision not a code change).

## Product Requests — Homepage, Welcome Page, Rider Onboarding
- Fixed a real bug: `/dashboard/requests` approve/reject called a non-existent `PATCH`
  endpoint and silently no-op'd on every click (405). Now calls the real approve/reject
  routes with error feedback on failure.
- Homepage: added a real "Upcoming Rides" section (there was none) and a prominent SOS CTA
  in the Hero linking to the existing SOS feature.
- `/welcome` redesigned from full-bleed photo panels to a compact centered-logo + two-card
  layout, keeping the existing dark-navy/indigo theme.
- New skippable rider onboarding (`/onboarding`, gated only on new rider signups) collecting
  driving licence, address, and up to 3 emergency contacts (`RiderProfile`/
  `RiderEmergencyContact`); the dashboard Settings page's dead "Emergency Contacts" stub is
  now wired to the same data.

## Milestone 8.4 — Chat UI: reply/edit/delete/reactions/typing/read receipts
- Built the missing web chat UI on top of the already-complete 8.3 backend
  (`apps/web/components/chat/ChatArea.tsx`, `MessageItem.tsx`): inline reply with a
  quoted preview, inline edit (Enter to save / Escape to cancel) with an "(edited)"
  indicator, a 6-emoji reaction picker (👍❤️😂😮😢🙏) with add/remove toggle, a
  debounced typing indicator, and WhatsApp-style single/double read-receipt
  checkmarks. Delete-own-message already existed from a prior pass and was left as-is.
- No server-side changes were needed — `MessageService` already fanned out
  `message_edited`/`message_deleted`/`reaction_added`/`reaction_removed`/`message_read`/`typing`
  over the existing SSE stream; only the client had never subscribed to those event types.
- Not built in this pass: the Cloudinary image/file attachment composer UI (backend
  attachment support already exists via `MessageAttachmentDTO`, no picker wired in yet).

## Pre-Launch Audit Fixes
- Ran a full cross-functional audit (architecture, product/UX, security, performance,
  mobile, community/admin) across the whole codebase: 42 findings (2 Critical, 12 High,
  19 Medium, 9 Low), all fixed in this pass (the itemized per-finding list lived in the
  now-consolidated `.docs/TASKS.md`; recoverable via git history if needed — the items below are
  the fixes themselves).
- Fixed a booking double-booking race (no transaction/overlap check previously existed) via
  a row-locked transaction in `createBookingIfAvailable`, returning 409 on conflict instead
  of allowing two confirmed bookings on the same bike for overlapping dates.
- Fixed the public navbar rendering no navigation at all for logged-out visitors/crawlers —
  the nav config now has a real default instead of an empty array.
- Added rate limiting (Upstash-backed, durable across serverless instances) on auth, SOS
  alert creation, and messaging; rewrote the upload endpoint to validate size/MIME/magic
  bytes and upload to Cloudinary instead of a local filesystem that never persisted in
  production; added security headers, closed ~15 routes' Zod validation gaps, fixed a CSV
  formula-injection risk in admin export, and stopped leaking a chat participant's email in
  ordinary 1:1 conversations.
- Fixed admin "delete user" crashing with an unhandled FK-constraint error; added missing
  indexes on `Trip.organizerId`/`Review.userId`/`Report.reporterId`/`ConversationParticipant.userId`/`GroupMember.userId`;
  closed a review-creation race and a trip-slug-generation race.
- Consolidated two competing `Skeleton` components into one; added route-level loading/error
  boundaries; fixed several accessibility and design-token issues; added `robots.ts`/
  `sitemap.ts` and structured data (JSON-LD) to bike/destination/blog pages.
- Wired the already-built (but unreachable) notification feed to `/dashboard/notifications`
  and added a navbar bell; added a rider-facing report action (message/ride) on top of the
  already-built Reports backend; added search/filters to ride discovery; removed two dead-end
  "manage" stub pages and fixed a hardcoded "Pending Approvals" stat.
- Built the admin Reports/Moderation UI and admin Groups CRUD on top of already-complete,
  previously UI-less backends; made the Admin Trips page editable (edit/cancel/delete).
- Mobile: fixed the release build silently defaulting to a known-broken production API;
  added real unit test coverage (booking, SOS, auth) where only one trivial smoke test
  existed before; corrected the roadmap to reflect a partial, previously-undocumented Rides
  browse port that already existed in the Flutter app.

## Milestone 8 — Community Platform v2 (in progress)
- Ran a full-project audit before starting (per explicit request): confirmed Communities,
  Groups, Clubs, Events, Reports, Moderation, and Notifications have no Prisma models at
  all, chat messages are stored as plain text with zero encryption infrastructure, and
  realtime delivery is an in-process `Map` confirmed broken across Vercel's independent
  serverless function instances. ~15 smaller pre-existing bugs also found (Partner Fleet
  CRUD 403s, `/community`/`/clubs` fake data, dead Contact form, etc.) — tracked as a backlog,
  explicitly deferred rather than folded into this milestone (see `.docs/PROJECT_STATUS.md` for
  current status of any that are still open).
- ADR-011 written: resolves the Groups/Communities/Clubs/Events terminology (one `Group`
  model with a type filter, `Events` becomes a `TripType` value, not new models), Ride Room
  composition (existing `Trip`↔`Conversation` pair + Announcements + emergency
  contacts/meeting point + shared media), AES-256-GCM server-side message encryption
  (Node's built-in `crypto`, no KMS), Upstash Redis for realtime (replacing the broken
  in-process SSE manager), and a hybrid `User.accountStatus` + `ModerationAction` design for
  moderation state, layered on top of the existing `AuditLog`.

## Milestone 7 — Rides: Community v1
- Pivoted product framing toward "find riders, plan adventures, ride together" — a
  request-then-approve group ride flow layered on the existing `Trip` model (previously had
  no working join mechanism at all; the web "Join Trip" button was a no-op stub). See
  ADR-010 for the scoping decisions (keep `Trip` internally, reuse `Conversation` for group
  chat, defer reviews/badges/tiers/clubs).
- `ParticipantStatus` changed from `JOINED | CANCELLED` to
  `PENDING | APPROVED | REJECTED | CANCELLED`; `seatsLeft` now decrements atomically on
  approval (race-safe conditional update) instead of on request, and reverses on a later
  cancellation. Migration remapped the 2 existing live `JOINED` rows to `APPROVED`.
- New: `POST /api/trips` (ride creation, membership-gated), request/approve/reject/leave
  routes, `/api/trips/[slug]/group` (ride Group conversation lookup), `/api/trips/mine`
  extended with `requested` rides and computed reputation stats.
- Web: ride creation form (`/trips/create`), a real join/request/approve UI
  (`RideActionsPanel`) replacing the old stub, Ride Group entry into the existing messaging
  UI via a `?conversation=` deep link, "My Rides" dashboard page extended with a Requested
  section and stats. Nav copy relabeled "Trips" → "Rides" throughout (cosmetic only — the
  `Trip` model name is unchanged).
- Verified end-to-end in a real browser (Playwright, since no project-specific run skill or
  `chromium-cli` was available in this environment): full loop from ride creation through
  request, organizer approval, and opening the shared group chat, with zero console errors.
  Caught and fixed one real bug this way — the create-ride form rendered fully for
  unauthenticated visitors before a `useEffect` redirect fired; now gated on session state
  before the form renders at all.

## Rebrand — accent color changed to indigo (`#3B3A91`)
- Web and mobile brand accent changed from orange to `#3B3A91` across both apps (ADR-009).
- Split into `--color-accent` (solid fills — buttons, badges, backgrounds) vs.
  `--color-accent-text` (links/labels/icons/star-ratings) since the literal color fails
  WCAG AA contrast as text against the dark-mode background; dark mode uses a lighter tint
  (`#8482D6`) for the text variant, light mode uses the literal color for both.
- Web: `text-accent` renamed to `text-accent-text` across ~32 files (Tailwind utility
  classes); `bg-accent`/`border-accent`/etc. unchanged.
- Mobile: bike/review star icons, "Instant booking" badge text, and membership plan
  checkmarks now use `AppTheme.accentTextOf(context)`; button/badge/avatar backgrounds
  keep `colorScheme.primary` (the literal accent).
- Fixed two real bugs found while implementing the mobile app: `BikeRepository.getBySlug`,
  `DestinationRepository.getBySlug`, and `TripRepository.getBySlug` were parsing detail API
  responses as if unwrapped, when they're actually wrapped in a singular key
  (`{ bike: ... }`, `{ destination: ... }`, `{ trip: ... }`) — this was the root cause of
  bike/destination/trip detail pages always showing a retry error. `.docs/API.md` corrected
  to match.

## Milestone 6 — Mobile App, Phases 1-5
- Flutter app (`apps/mobile`) built end-to-end: Riverpod + go_router + dio, feature-first
  structure mirroring `packages/*`. Dark-navy/orange theme ported from the web's color tokens
  (since superseded by the indigo rebrand below; current tokens documented in
  `.docs/ARCHITECTURE.md`'s UI guidelines section); Inter font bundled locally as
  `assets/fonts/Inter-Variable.ttf` rather than fetched at runtime via `google_fonts` —
  the runtime-fetch approach crashed on an Android emulator with no general internet DNS
  during verification, a realistic failure mode for any offline/restricted-network device
  at first launch (see ADR-008).
- Auth: sign up/in/out via Better Auth's bearer flow, session bootstrap + token persistence
  via `flutter_secure_storage`, auth-gated routing via `go_router` redirects.
- Renter feature set: browse/search bikes (filters, detail), destinations, trips; bookings
  (create with date range + pickup city, list, status display); reviews (view + create,
  gated on completed bookings); wishlist (toggle add/remove); SOS emergency (send with
  device geolocation, respond, resolve, membership-gated upsell); membership (view active
  plan, purchase via a dummy `DUMMY-<uuid>` checkout mirroring the web's
  `PaymentModal.tsx`); referrals (view/copy code, link a code); messaging (polling-based,
  a deliberate scope trim vs. the web's SSE — Dart has no mature first-party SSE client and
  `/api/sse` is a shared heartbeat channel, not a per-conversation stream; see ADR-011 in
  `.docs/DECISIONS.md`); profile (phone number update, logout).
- App default API base URL points at the deployed production API
  (`https://bikie-web-rs8i.vercel.app`), overridable via `--dart-define=API_BASE_URL=...`
  for local dev.

## Milestone 6 — Mobile App, Phase 0
- Better Auth `bearer` plugin so non-browser clients (the Flutter app) can authenticate via
  `Authorization: Bearer <token>` alongside the web app's existing cookie sessions — zero
  route-handler changes needed since session resolution already reads from headers.
- Real booking creation (`POST /api/bookings`, previously GET-only): computes `totalPrice`
  from the bike's `pricePerDay` × day count, defaults to `CONFIRMED` for instant-booking
  bikes and `PENDING` otherwise.
- Real review creation (`POST /api/bikes/[slug]/reviews`, previously GET-only), gated on a
  completed booking owned by the caller, one review per booking.
- Wishlist add/remove (`POST`/`DELETE /api/wishlist/[bikeId]`) — previously read-only on
  both web and mobile.
- Reconciled `.docs/API.md` with the real route inventory and documented the mobile
  bearer-auth flow.

## Milestone 3b
- SOS alerts now show complete reporter info (email, phone, exact coordinates with a Google Maps link) in both the dashboard and admin feeds.
- SOS Emergency (send, view, respond) gated behind an active membership; admins bypass the gate. Non-members see an upsell instead of the form.
- Referral system: auto-generated per-user referral code (`User.referralCode`, `User.referredById`), signup accepts an optional code (or `?ref=` link), dashboard Referrals page to share the link and see who joined, admin Referrals page listing all referrer/referee pairs. Tracking only — no automatic reward.
- Dummy payment checkout modal for membership purchase (simulated card form, fake processing delay, generates a `DUMMY-*` paymentId) replacing the instant-activate button.
- Admin Membership Plans management (create/toggle active/delete plans) — previously plans could only be seeded, not managed.

## Milestone 3
- SSE endpoint (`GET /api/sse`) + React hook (`useSSE`)
- `AuditLog` model, migration, repository, API route (`/api/admin/audit-logs`)
- Audit logging instrumented on all admin CRUD routes (users, partners, bikes, bookings, testimonials)
- Admin dashboard charts (recharts): monthly bookings bar chart, bookings-by-status pie chart, bikes-by-city bar chart
- CSV export API (`/api/admin/export?type=users|bookings|partners`)
- Email service (Resend-compatible) with admin compose page
- SMS gateway (Twilio-compatible) with admin compose page
- SOS auto-resolve cron endpoint (`/api/cron/sos-resolve`)
- SOS history API (`/api/sos/alerts/history`)
- Testimonial CMS management (admin CRUD API + management UI)
- New admin nav items: SOS, Audit Logs, Testimonials, Email, SMS

## Milestone 2
- Added `.docs/` governance scaffolding and root `CLAUDE.md`.
- Extending Prisma schema with Booking, Review, Trip, TripParticipant, Partner.
- Full seed data: Super Admin, Demo Partner, Demo User, realistic sample content.
- Dark-default theme with refined navy/midnight/slate palette.
- Converted single-page homepage into a full multi-page site per the sitemap.
- Added User/Partner/Admin dashboards with role-gated routing.
- Messages (Conversation, ConversationParticipant, Message models; real-time chat UI with SSE)
- Membership (MembershipPlan, UserMembership models; landing page with purchase flow)
- SOS emergency (SOSAlert, SOSAlertResponse models; emergency page with type selector + location capture)
- Partner fleet management (add/delete bikes)
- SSE manager singleton

## Milestone 1
- Monorepo scaffold (pnpm + Turborepo), Prisma schema for core content models,
  Better Auth wired to Neon, polished animated homepage with real seeded data.
