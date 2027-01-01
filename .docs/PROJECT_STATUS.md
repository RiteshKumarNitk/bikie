# BIKIE — Project Status

Current-state only. Historical "what shipped and when" detail lives in `.docs/CHANGELOG.md`;
the *why* behind a decision lives in `.docs/DECISIONS.md`. This file should be re-read, and
updated, as part of every non-trivial change (see `AGENTS.md`'s future-feature workflow).

## Current branch / latest commit

- Branch: `master`. Rental Phases 1–3 and the shared bike model list (ADR-116, ADR-117, ADR-119,
  ADR-120; branch `rental-phase-1`) were **merged to `master` on 2026-12-30** (fast-forward), at the
  owner's request after a local QA run (88/88 API checks on a local server and database). The merge
  starts the production deploy, and the web container applies the six rental migrations to the
  production database on start (all additive; the only data change gives already-CONFIRMED
  bookings a pickup code). Live result: see the CHANGELOG entry for 2026-12-30. The cron container
  is **not** rebuilt by the deploy workflow — rental reminders, the 2-hour accept timeout and the
  late-return notice start only after `docker compose build cron && docker compose up -d cron` on
  the VPS.
- Mobile app version: `12.0.13+25` on `master` (`apps/mobile/pubspec.yaml`) — versioning convention:
  `versionName` increments `12.0.1`, `12.0.2`, `12.0.3`, ... per release, build number (`+N`)
  increments alongside it; never a fixed version string.
- Web: `apps/web`'s `next build` is green; backend `vitest` was last reported **610/611**
  (`apps/web`/`@bikie/services`/`@bikie/database`), the one failure being a pre-existing,
  date-dependent fixture in `partner-membership.service.test.ts` (its fixture date has since
  passed), not a real regression.
- Mobile: `flutter analyze` clean (0 errors/warnings as of the last full pass — see the note
  about SDK-deprecation infos below), `flutter test` **883/883** passing.

## Development / production status

- **Deployment**: GitHub Actions → self-hosted VPS via `docker compose` — not Vercel (a root
  `vercel.json` is inert leftover config). Production database is a `postgres` Docker Compose
  service, not Neon (ADR-054). See `.docs/DEPLOYMENT.md`.
- **This documentation pass (2026-12-13) is read-only** — no application logic, database
  records, or production configuration were changed while producing it; nothing was committed,
  pushed, or deployed.
- A recurring theme across this project's own history is a feature being code-complete (passes
  `tsc`/`vitest`/`flutter test`) for some time before anyone confirms its migration, env var, or
  webhook registration is actually live in production — see "Known bugs and blockers" below for
  the current list of exactly that kind of gap. Don't assume something is live in production
  just because it's merged; check the VPS.

## Feature implementation matrix

Status confirmed directly against the ADR log (`.docs/DECISIONS.md`) and `.docs/CHANGELOG.md`,
not against any milestone-label framing, which had drifted stale by the time of this
consolidation pass (the former `.docs/ROADMAP.md`'s "future" milestone labels no longer matched
what had actually shipped — that file's content is now merged into this matrix and
`.docs/CHANGELOG.md`):

| Feature area | Status |
|---|---|
| Bike rental marketplace (browse/search/book/review/wishlist) | **Built** |
| Rides / Community v1 (request-approve, Group chat) | **Built** (web); mobile has browse/detail only — no create/edit/reschedule UI |
| Community Platform v2 (Ride Room, encrypted chat, moderation, reports) | **Built**, both platforms; web has backend+routes for Ride Room with no dedicated UI page yet |
| SOS Emergency System (staged dispatch, offers, sessions, PII redaction, SMS/WhatsApp/email/push) | **Built**, actively iterated — see `.docs/FEATURES.md` §SOS for current behavior and the long ADR-059→088 SMS-reliability thread |
| Service Provider (Partner) platform — registration, verification, availability, fleet, Emergency Assistance Dashboard | **Built** |
| Rider & Service Provider Membership — plans, one-time checkout | **Built** |
| Rider & Service Provider Membership — real recurring Razorpay Subscriptions (AutoPay) | **Built**, narrowed to the *only* paid path for both account types (ADR-097/ "Service Provider: monthly auto-debit only" 2026-10-24) — **a critical webhook bug (wrong event-id field) was only fixed 2026-10-27 and, per `.docs/CHANGELOG.md`, was still awaiting deploy as of that entry; confirm it has actually been deployed before trusting any subscription activates automatically in production** |
| Billing — immutable invoices, receipts, admin revenue reports/transactions | **Built** |
| Mobile native push (Android/FCM) | **Built**, Android only — iOS push is explicitly out of scope (ADR-035) |
| Mobile app overall | **Built**, Rider + Service Provider only (no Admin, no WhatsApp in the UI — both intentionally hidden, ADR-071) |
| Legal terms & versioned consent | **Built** |
| Admin dashboard (users, partners, bikes, bookings, trips, groups, testimonials, referrals, audit log, moderation, legal, financial reporting) | **Built**, web-only |
| Self-service account deletion | **Built**, blocked while a real auto-renewing subscription is active |
| WhatsApp notification channel | **Built but hidden** from every user-facing flow (ADR-071) — dormant, re-enable via one flag |
| Modular monolith migration | **In progress** — foundation (modules, facades, OpenAPI v1) landed; `/api/v2` and facade deletion still gated |
| Real booking cancellation-policy engine / security deposits (the rest of the old "Milestone 4") | **Not built** |
| Mobile Rides realtime chat (native SSE/WebSocket, vs. today's polling) | **Not built** (deliberate v1 scope trim, Milestone 6b) |
| User-facing Group/Community/Club creation (Rider Community Groups) | **Backend built and unit-tested** (commit `2cd6ba8`, 2026-11-06; retrospective ADR-099) — **no web or mobile UI exists**; migration-applied-to-production and production-verified status both unconfirmed. Corrected from this file's earlier "Not built (admin-seeded only)" line, which was stale — the backend genuinely shipped, it's just not usable by anyone yet. See `.docs/FEATURES.md` §13 for the full 9-dimension status breakdown. |
| Mechanic Marketplace (mechanic listings + Rider service requests) | **Backend built and unit-tested** (same commit `2cd6ba8`, same retrospective ADR-099) — **confirmed no web UI on either the Rider or Partner side, and no mobile UI**; a repo-wide search found zero pages consuming any of the routes. Previously undocumented anywhere in this file. See `.docs/FEATURES.md` §14 for the full 9-dimension status breakdown. |

## Active tasks / most recent work

(Newest first — see `.docs/CHANGELOG.md` for full detail on each.)

0. SOS visible only inside its own dispatch radius (ADR-123, 2027-01-01), pull request against
   `master`, **not merged; vitest 950/950 and typecheck clean, Flutter tests not run, not tried on a phone**. Admin-only realtime
   feed, nearby list and alert detail from the viewer's saved location and the alert's current
   radius, 500 m rounded distances, partner list on the alert's own radius, helper loses contact
   details after the SOS ends, `SOS_RADIUS_START_KM`.

0. Profile, toasts, club picker, Play Store updates, AutoPay in a Custom Tab
   (ADR-121, ADR-122, 2026-12-30), branch `profile-fixes`,
   merged to `master`; release APK built, **not yet tested on a phone or uploaded to Play**. Mobile only, no server change. Profile shows the registered
   mobile number (it was always blank: it read `user.phone`, which the session never carries), the
   photo, and grouped sections; name fields no longer prefill the phone number; the Service Provider Business
   Profile form prefills business mobile/email from the account; Rider and Service Provider AutoPay open
   in a Chrome Custom Tab so UPI shows again and ✕/Back returns to BIKIE; toasts auto-close
   (Flutter 3.35+ made SnackBars with an action persistent); "Club member" in Rider Details lists
   and joins existing clubs; Google Play in-app updates. Checked against a local server: name/photo
   save then session reload, rider-profile reload, club list/join/my-groups. Not tried on a phone;
   the update flow needs two builds on a Play testing track. `flutter test` 1276/1276, `flutter
   analyze` clean. Mobile `12.0.13+25`.
0. Rental Phase 3 + shared bike model list (ADR-119, ADR-120, 2026-12-29), on branch
   `rental-phase-1` on top of Phase 2, **merged to `master` 2026-12-30**. Phase 3 was
   first built with photos and automatic charges, then slimmed down at the owner's request
   before anything was committed: no photos anywhere (server storage), and the shop enters one
   extra cost with a note instead of computed late/extra-km/damage charges.
   - *Phase 3*: pickup code required at handover (the old PATCH to `ACTIVE`/`COMPLETED` now says
     "update the app"), 5 wrong codes lock handover for 15 minutes, licence number visible to
     owner and admin only, no extend request. Handover form: code, licence, km, fuel, deposit,
     note. Return form: late time, km driven vs allowed and the agreed rates shown for reference;
     odometer, fuel, one extra cost + note, deposit returned (defaults to deposit − extra). Final
     bill = rent + extra cost. `BOOKING_STARTED`/`BOOKING_COMPLETED` notifications, rider pickup
     code / on-ride SOS block / bill on app and web, provider Earnings, admin Details modal
     (audit-logged).
   - *ADR-120*: a shared list of 114 models from 20 companies (`BikeModel`), picked by every
     provider on mobile and web (company → model, or "Other" typed in); admin page
     `/admin/bike-models` (add, correct, switch off, one common photo per model); new
     `COMMUTER` category; the 4-photo publish rule is gone; providers upload no photos. A
     listing shows its own photo (older bikes), else its model's common photo, else the
     category icon, resolved when read. The model photos themselves still have to be uploaded
     by an admin (none are seeded; use own or licensed photos).
   - Migrations (all additive, hand-written): `20261230000000_rental_handover_phase3`,
     `20261231000000_bike_category_commuter`, `20261231000001_bike_model_catalog`,
     `20261231000002_bike_model_photo`. **Not
     applied to any shared database** — applied on a fresh local Docker PostGIS database only.
   - After deploy, an older provider app can't hand over or take back bikes until updated. Not
     verified on a phone, a shared database or real push.

0. Rental Phase 2: booking (ADR-117, 2026-12-29), committed and pushed on branch `rental-phase-1`
   on top of Phase 1, **merged to `master` 2026-12-30**. Built with the owner's five defaults: real pickup
   and return times (each started 24 hours = 1 day), a 2-hour accept window (never past pickup),
   delivery charge shown only, older apps keep booking whole days without the licence tick, and
   the web `BookingCard` books for real with no tax line. Adds: server price quote
   (`POST /api/bookings/quote`), busy calendar (`GET /api/bikes/:slug/availability`), search by
   pickup/return time, past-date/too-far/own-bike/licence guards, price snapshot on the booking,
   automatic timeout of unanswered requests, cancel reasons (incl. no-show) and owner notes,
   pay-at-shop "Mark paid", shop address/phone after confirmation, nine booking/bike notification
   types, and a 5-minute `rental-tick` cron (timeouts, pickup/return/late reminders, 15-day paper
   reminder). Mobile: new booking sheet (date range with busy days greyed, times, server price,
   licence tick), dates chip on Bikes, five provider booking tabs. Needs a new migration,
   `20261229000000_rental_booking_phase2` (additive only), **not applied to any shared
   database** — applied on the local Docker PostGIS database only. The deploy workflow rebuilds
   only `web`, so after deploying, the cron image must be rebuilt by hand on the VPS
   (`docker compose build cron && docker compose up -d cron`) or `rental-tick` never runs. The
   same gap likely applies to `membership-expiry-reminders` (added 2026-12-14); unconfirmed —
   check `docker compose exec cron cat /etc/crontabs/root` on the VPS. Not verified on a phone,
   a shared database, or with real push/cron on the VPS.

0. Rental Phase 1 (ADR-116, 2026-12-28), committed on branch `rental-phase-1` (`1238bb5`,
   pushed), **merged to `master` 2026-12-30**. From the owner's "BIKIE Rental: end-to-end plan" (Phase 0 report, then
   Phase 1 with four approved defaults): listing status DRAFT/LIVE/PAUSED/HIDDEN (existing bikes
   stay LIVE); a publish rule (basics + 4 photos + registration number) that doesn't apply to old
   live bikes; rental rules on the bike and on the rider bike page; min/max rental days enforced
   at booking; owner-blocked dates checked inside the booking lock; private bike papers (RC,
   insurance, PUC, permit) where an expired insurance/PUC/permit hides the bike; admin
   hide/show with a reason, no approval step; mobile 4-step bike form with Save draft / Publish,
   status chip and Pause/Resume, Block dates and Papers screens. Needs a new migration,
   `20261228000000_rental_listing_phase1` (additive only), **not applied to any shared
   database** — applied and checked on a throwaway local Docker PostGIS database only, including
   real-Postgres checks of the visibility filter, the block/booking lock and admin hide. Needs
   the owner's go-ahead to commit, apply the migration to production, and deploy. Not verified
   on a phone, a shared database, or Cloudinary's private-file links.

0. Two payment fixes (ADR-115, 2026-12-25), on `app-release-fixes`, **merged into `master` on
   2026-12-25 (triggers the production deploy)**:
   (1) a Razorpay webhook whose processing fails now releases its dedup claim and answers 500,
   so Razorpay re-delivers it (it used to answer 200 and the event was lost, so a paid renewal
   could fail to extend a membership); (2) a Service Provider with no active membership whose old
   subscription had charged before can subscribe again when Razorpay reports it `halted`
   (cancelled first) or already ended. Server-side only. No
   migration. The Rider subscription path is untouched (frozen). Not verified against Razorpay
   or a live database.

0. Four SOS fixes (ADR-114, 2026-12-23), on `app-release-fixes`, **merged into `master` on
   2026-12-23 and live in production**: the deploy workflow reported failure at "Execute
   Deployment on VPS", but the new build is serving (`/api/openapi` shows the `sos-access`
   auth label that only this commit added, checked 2026-12-23):
   (1) resolving an alert now completes the helper's open session, and only sessions on an
   ACTIVE alert count as busy — a helper who helped once was skipped by every later SOS;
   (2) escalation messages after the first round carry the reporter's name and contact
   (they said "undefined needs help"); (3) a finished session can't be changed again
   (`409 SESSION_CLOSED`), so an old session can't unassign a newer helper; (4) tapping an
   SOS push that launches a closed app opens the alert, not Home. (1)-(3) are server-side and
   **need a production deploy**; (4) needs the new APK `12.0.8+20`. `pnpm -w run test`
   798/798, `tsc` clean, `next build` green, `flutter test` 1217/1217. Not verified on a
   device or a live database.

0. Notification permission is offered every launch until answered, and a Rider's first-launch
   prompts take turns (ADR-113, 2026-12-23), **merged into `master` on 2026-12-23 with ADR-114;
   mobile-only, ships in the `12.0.8+20` APK**.
   On the `12.0.6+18` build the location dialog appeared but the notification prompt did not:
   a persisted 3-day "last shown" wait survived the update (and can survive a reinstall via
   Android Auto Backup). That wait is gone while the dialog can still be shown; the 7-day wait
   once blocked stays. Order now: notifications, then Be Findable, then location. Mobile only.
   Most likely cause from the code, not confirmed on the device. `flutter test` 1215/1215,
   `flutter analyze` clean. Not verified on a device.

0. Location permission is now asked at least once after install/login (ADR-112, 2026-12-23), on
   `app-release-fixes`, **merged into `master` on 2026-12-23 with ADR-114; mobile-only, ships in
   the `12.0.8+20` APK, not uploaded to any store**. Riders: `BeFindablePromptGate`
   asks once per launch after the Be Findable sheet (skipped if Enable was tapped, if already
   granted/blocked); covers "Not now" and accounts that already had Be Findable on (reinstall,
   new phone), and resumes sharing when granted. Service Providers: Home already asked, but
   `getLocationFix()` skipped the dialog when GPS was off — Android now asks anyway. Mobile only,
   no server change. `flutter test` 1213/1213, `flutter analyze` clean. Not verified on a device.

0. Fixed five independent, confirmed gaps found during the same review that produced ADR-110
   (ADR-111, 2026-12-23), on `app-release-fixes`, **merged into `master` on 2026-12-23 together
   with ADR-106 to ADR-110; whether the production deploy succeeded is not confirmed from here**:
   (1) ban/mute/suspend/restore never called `refreshCachedUserSessions`
   after writing `accountStatus` — a moderated user's already-cached session could keep passing
   the moderation check until that cache entry's TTL expired on its own (365-day sessions); all
   four moderation routes now refresh the cache, matching the pattern every other
   `accountStatus`-adjacent write already uses; (2) `nextReceiptNo()` used a row `count + 1`,
   which a cascade-deleted user's invoice could turn into a permanent numbering collision for
   everyone's next purchase — now reads the highest existing suffix instead, immune to gaps; (3)
   login's `?next=` redirect was a confirmed open redirect (straight to `window.location.href`,
   no validation) — new `safeNextPath()` allowlists same-origin, path-only values across all five
   call sites; (4) `/dashboard/trips`'s tabs never switched — it was the one page in this codebase
   still destructuring `searchParams` the pre-Next-16 synchronous way; fixed to `await
   searchParams` like every sibling page; (5) `proxy.ts`'s matcher was missing `/`, `robots.txt`,
   `sitemap.xml`, and `/faq` from its public-route exclusion list, so logged-out visitors and
   crawlers hitting any of them were redirected to `/welcome` instead of served — all four added.
   `pnpm -w run test` 784/784 (767 prior + 17 new); `tsc --noEmit` clean on `apps/web`,
   `@bikie/database`; `next build` — see Latest test results below for the final status. No
   Prisma migration. Nothing exercised on a live/deployed environment.

0. Fixed the real cause of "SOS sent successfully but nobody was notified" (ADR-110,
   2026-12-23), on `app-release-fixes`: (1) a failed GPS capture could be "covered" by a typed
   city and silently sent as `(0, 0)`, matching no real nearby recipient while still reporting
   success — both clients now require a real GPS fix before `Send` is reachable at all; (2) the
   SOS realtime broadcast leaked full PII (phone/email/exact GPS) to every authenticated `/api/sse`
   connection, not just admins — the Chat screen already opens one of these for normal use; now
   redacted per-connection via a new `SOSService.redactAlertForRealtimeViewer()`; (3) the realtime
   broadcast ran before the real dispatch with no `.catch`, so a transient Redis failure there
   could silently prevent nearby riders/Service Providers/emergency contacts from ever being
   paged — reordered so dispatch always runs first and the broadcast is now best-effort only.
   Also removed a 684MB JVM heap-dump file and three empty debug logs that had been accidentally
   committed in this branch's prior commit, and added `*.hprof` to `apps/mobile/android/.gitignore`.
   `pnpm -w run test` 767/767 (758 prior + 9 new), `tsc`/`next build` clean. Mobile: `flutter
   analyze` clean, `flutter test` 1206/1206 (1204 prior + 2 new). Nothing exercised on a device,
   deployed backend, or live Redis.

0. Closed two gaps the item below (ADR-108) opened, plus one unrelated label bug (ADR-109,
   2026-12-22), on `app-release-fixes`, **not committed, not deployed**: (1) a Service Provider
   with an active membership could list, open-by-ID, or offer help on a RED/EMERGENCY alert
   through the general `/api/sos/alerts`/`[id]`/`offer` routes, violating ADR-064 — fixed with a
   severity+ownership check in `sos.application.ts`/`session.application.ts` (Riders/admins/the
   alert's own reporter unaffected); (2) a free Rider assigned as the SOS helper couldn't
   `resolve` an alert, and a reporter whose membership lapsed mid-SOS couldn't `cancel`/`resolve`/
   review-or-accept-or-reject offers on their own already-sent alert — both were route-gate bugs
   (`requireMembership()`), not service bugs (the ownership checks inside `resolveAlert`/
   `cancelAlert`/`listOffers`/`acceptOffer`/`rejectOffer` were already correct); fixed by swapping
   those five routes to `requireSosAccess()`, same pattern ADR-108 already used elsewhere; (3)
   `rider_findability_banner.dart`'s "FINDABLE" label incorrectly showed when location permission
   was off (preference on, OS permission revoked) — ported as a single hunk from the pending,
   unrelated `master` stash (`stash@{0}`, left intact). Backend: `pnpm -w run test` 758/758 (752
   prior + 6 new), `tsc`/`next build` clean. Mobile: `flutter analyze` clean, `flutter test`
   1204/1204 (1203 prior + 1 new). Nothing exercised on a device or deployed backend.

0. Riders can view/respond to SOS for free; sending stays paid (ADR-108, 2026-12-22), on
   `app-release-fixes`, **not committed, not deployed**. Closes the gap the item below opened:
   `evaluateSosAccess()`'s Rider branch no longer checks membership at all — any logged-in,
   non-restricted Rider can view an alert, browse nearby ones (`GET /api/sos/alerts` moved from
   `requireMembership()` to `requireSosAccess()`), offer help, decline, withdraw an offer, and
   participate in the session/chat/status updates, all for free. `POST /api/sos/alerts` (sending)
   and every reporter-side action on your own alert are unaffected and still require membership.
   Service Provider participation is unaffected either way. Also removed two now-stale
   membership-upsell UIs on this path: a dead branch in mobile's `sos_screen.dart`, and
   `apps/web/app/(main)/dashboard/sos/page.tsx`'s full-page `isMember` block (replaced with
   `PanicAlertCards`'s own built-in gate for the New Alert tab only, mirroring
   `PanicButtonSection.tsx`'s existing pattern). New tests in `identity-access.test.ts` cover: free
   Rider allowed, restricted account denied, Service Provider without membership still denied,
   and a free Rider can respond but still cannot send. All tests pass, `next build`/`tsc` clean,
   nothing exercised on a device/real backend.

0. Four mobile/backend fixes on `app-release-fixes` (ADR-106/107, 2026-12-22), **not committed,
   not deployed**: `/welcome` now defaults to Sign-up (was Login); Be Findable
   (`/api/rider-location/consent`, the ping route, `/sos-opt-out`) no longer requires a Rider
   membership, only login — `requireRiderSession()` replaces `requireMembership()`, still blocks
   Service Provider accounts; a new one-time Rider-only "turn on Be Findable" prompt
   (`BeFindablePromptGate`); the Service Provider "Use current location" button now shows the real
   failure reason + "Open Settings" on an explicit tap. All tests pass (mobile + backend), `next
   build` succeeds, nothing exercised on a device/real backend. **Opened a gap, fixed by the item
   above**: SOS dispatch (`findNearbyAroundPoint`) never filtered Riders by membership, which was
   harmless while `consent` itself required membership; once it didn't, a membership-less Rider
   could be paged for an SOS alert and then refused when trying to view/respond to it.

0. Membership offers & campaigns M1 (ADR-103, FEATURES §15) and admin bike categories / bike +
   booking oversight, on `app-release-fixes`, **not committed to master, not deployed, migration
   `20261214000000_membership_offers` not applied anywhere shared**. Before going live: set
   `SUPER_ADMIN_EMAILS` on the VPS, rebuild the `cron` container (new daily job), ship the new app
   build (Redeem code UI), and try one claim + one grant on production.

0. Bike categories: production has none, so Add bike can't be used. Patch script
   `patch-bike-categories.ts` on `app-release-fixes`, **not yet run on production**; deploy the
   homepage empty-image guard first.

0. Mobile release-blocker UI fixes (branch `app-release-fixes`, PR #6, **not merged**, tests only,
   **not tried on a device**): router no longer rebuilt on login (signup now reaches onboarding and
   applies the Service Provider type), Profile hides the placeholder email and adds Privacy/Terms
   links, Membership never offers Purchase when the status check fails. Verify signup (Rider and
   Service Provider) and login role-mismatch on a real phone before release. Other UI/UX items
   from the 2026-12-13 review (findability banner on every tab, Welcome orange CTAs, silent errors
   on Service Provider Home, Apple IAP question for membership) are still open.

0. Bikes tab city picker + load more, and leaving a ride removes the rider from its chat (branch
   `app-release-fixes`, PR #6, **not merged or deployed**, unit-tested only). Bikes of suspended or
   unpaid Service Providers are now hidden from riders; before deploy, check how many live bikes
   this hides (owners without an active SP membership). Still open: clean up chat memberships of
   riders who left earlier;
   mechanic services screen and Rider Community Groups UI in the app.

0. iOS location fix (branch `claude/project-thread-7gmk2a`, not merged): one shared location
   helper (`core/location/location_fix.dart`) with Location Services check, 15 s timeout +
   last-known fallback, and an "Open Settings" action when permission is blocked (iOS blocks after
   one "Don't Allow"); duplicate `Info.plist` keys removed. Analyze + tests clean; **not verified on
   an iPhone**. Be Findable now asks for iOS "Always" via `permission_handler` (geolocator can't
   escalate). Still open: iOS push is disabled in code (Android-only), so iPhones get no SOS push.
0. Rental Service Provider fleet + booking management (ADR-101), on branch
   `claude/project-thread-yxi35m`, PR #3 open, **not merged or deployed** — awaiting owner review.
   Backend: RENTAL-only new listings, bike edit, safe delete, owner booking transitions, renter
   cancel. Mobile: My bikes, Add/Edit bike, Bike bookings, renter "Cancel booking". Typechecks
   and unit-tests clean; **not exercised on a device or against a real database**. No migration.
   Open: bike pause/hide (`Bike.isActive`, needs a migration), multiple services per provider.

0. Login and session fixes (ADR-102): fail-closed MSG91 phone binding, Postgres-backed 365-day sliding
   sessions, no app logout on network/5xx errors. Unit-tested; **on branch
   `claude/project-thread-hort8e`, not merged or deployed; now also in the combined branch `claude/project-thread-7gmk2a`**. Before deploy, confirm from one live
   login log that MSG91's verify reply contains the phone number, or widget logins will fail.
1. Mobile UI polish: wording audit across all 1,263 strings, a 35-screen responsive test harness,
   AutoPay checkout UX (in-app browser tab, double-tap protection, pending/retry states).
   Completed and tested, except: Razorpay contact/email prefill (**not done, awaiting approval** —
   needs a move to Standard Checkout + `subscription_id`), and a release APK build/device smoke
   test (**blocked** — this dev machine's Flutter 3.50 needs Gradle ≥ 9.3.1, the project is
   pinned to 8.14; not changed without approval).
2. Rider membership "payment pending" UI state + bounded polling, and a fix for a retry-mid-
   authorization race that could cancel a Rider's in-flight subscription. Completed and tested.
3. **Fix: the Razorpay webhook never activated any subscription at all**, for either account
   type, since the feature shipped — it read the event id from `body.id`, which Razorpay's real
   webhook payload never populates (the real id is only in the `X-Razorpay-Event-Id` header).
   Code fix completed and tested; **flagged in `.docs/CHANGELOG.md` as "awaiting push" — this is
   the single highest-priority item in this list; confirm it has been deployed.**
4. Admin Rider-subscriptions list (parity with the Service Provider admin page); self-service
   account deletion gated on live subscription state; a Rider-subscription `total_count` bug fix
   (Razorpay rejects `1200` for a yearly plan — needs `100`); Rider membership narrowed to
   yearly-auto-debit-only for new purchases; a global admin on/off switch for SOS push/SMS.
   All completed and tested; the SOS-notification-settings migration and the admin toggle itself
   still need confirming as applied/exercised against production.
5. Real Rider yearly Razorpay Subscription (₹149/year), mirroring the Service Provider's.
   Completed and tested against dev/staging. **Needs confirming against production**:
   `RAZORPAY_RIDER_MEMBERSHIP_PLAN_ID` set to a real ₹149/yearly Plan, and the one-off
   `patch-rider-membership-price.ts` (₹99→₹149) run there.

## Pending features / backlog

- Rental Phase 4+ (from the owner's rental plan, after ADR-119/120): weekly/monthly pricing (columns
  exist, unused), delivery to the rider's address, shop opening hours, rental licence number,
  online payment/deposits, extend requests, a dispute workflow, PDF papers from the app,
  provider actions on the web bookings page, wishlist applying the rider visibility rule, and
  making partner ID documents private (they are public Cloudinary URLs today).
- A `PaymentTransaction` ledger for failed/pending/cancelled Razorpay payments (currently only
  `PAID`/`REFUNDED` are visible in admin reporting) — needs a migration + webhook wiring.
- Extend the subscription-retry 5-minute grace-period fix (currently Rider-only) to
  `PartnerMembershipService.startSubscription` — same bug class, same risk, awaiting a scope
  decision.
- A dedicated Service-Provider-membership DLT SMS template (the monthly SP plan currently sends
  no confirmation SMS at all — the existing templates are OTP and the *annual* Rider template,
  neither reusable for a monthly plan without a content mismatch).
- Mobile ride reschedule/edit UI (web-only today).
- Refactor the mobile Rides trip-detail screen's join-request status checks (currently
  string-literal comparisons against `ParticipantStatus`, not one shared enum/switch) — a
  previously-identified implicit state machine, not yet fixed; this is the same class of issue as
  the paused SOS-lifecycle refactor (`SOSSessionStatus` duplicated across 3 mobile screens vs. the
  separate, unrelated `SOSStatus`), which is also still outstanding.
- A confirmation-SMS retry job for a failed/unconfigured send (the `confirmationSmsSentAt IS NULL`
  marker already exists for exactly this purpose; nothing currently consumes it).
- Full async outbox/worker system for SOS dispatch (deferred pending a measured need — the
  synchronous, independently-caught-per-recipient fan-out already satisfies the safety
  requirement without one).
- `/api/v2` and deletion of the modular-monolith compatibility facades (both gated on a zero-use
  proof against real traffic).
- A load/NFR baseline suite (staging dataset + p95 budgets) for the modular-monolith work —
  async outbox/worker adapters are deferred pending this, only if the baselines demand it.
- Enrich the generated OpenAPI schemas beyond path/method stubs (request/response bodies,
  examples) — currently a contract-presence snapshot, not a full schema.
- **Rider Community Groups — web and mobile UI.** Backend (create/discover/join/leave/decide/
  remove/update/delete) shipped `2cd6ba8` (2026-11-06, retrospective ADR-099) with no UI on either
  platform. Needs: a Rider-facing create/discover/join flow on web and mobile, distinct from the
  existing admin `/admin/groups` CRUD page. See `.docs/FEATURES.md` §13.
- **Mechanic Marketplace — web and mobile UI.** Backend (listing CRUD, nearby discovery, request
  submission/transition) shipped in the same commit/ADR. Needs: a Rider-facing nearby-listings/
  request-submission UI, and a Partner-facing listing-management UI, on both platforms — a
  repo-wide search confirmed zero pages currently consume any of the routes on either side. See
  `.docs/FEATURES.md` §14.
- Independently verify, against a real database, whether migration
  `20261103000000_mechanic_marketplace_and_community` has actually been applied anywhere
  (dev/staging/production) — not confirmed in this documentation pass for either feature above.

## Known bugs and blockers

- **Deploy the Razorpay webhook event-id fix** (see Active tasks #3) if it hasn't already shipped
  — every webhook delivery to production failed until this fix, for both account types.
- Several production environment/configuration items are flagged in `.docs/CHANGELOG.md`/
  `.docs/DECISIONS.md` as "not confirmed set on the VPS" and have not been re-verified since:
  `RAZORPAY_RIDER_MEMBERSHIP_PLAN_ID`, `RAZORPAY_SP_MEMBERSHIP_PLAN_ID`, `RAZORPAY_WEBHOOK_SECRET`,
  `MSG91_SOS_FLOW_TEMPLATE_ID` (SOS SMS moved to the MSG91 Flow API in ADR-088 — the older
  `MSG91_SOS_HELP_TEMPLATE_ID`/v2-`sendsms` path is no longer used by live dispatch), and whether
  the Razorpay webhook is actually registered in the Dashboard for both subscription plans. None
  of these can be checked from a sandboxed environment — they need a real VPS/Dashboard check.
  A missing Razorpay plan/webhook var means the affected account type currently has **no way to
  get a paid membership at all**, since the one-time "Pay once" fallback was deliberately removed
  for real accounts (ADR-097 / the 2026-10-24 Service Provider change).
- SOS SMS to emergency contacts/admins has no DLT-approved template of its own and is believed to
  have been silently rejected by MSG91 since launch for that specific recipient group (nearby
  riders/Service Providers were fixed by the "BIKIE_SR"/Flow-API work; this narrower gap was
  explicitly not fixed alongside it, since reusing the wrong template would be worse than the
  current silent failure).
- **Every production deploy has reported "failure"** at the "Execute Deployment on VPS" step
  (runs `51228237144` and `51380010774`) while the new build was in fact serving. The likely cause,
  unconfirmed until someone reads the run log, is the health check giving up (30 attempts) while
  the container is still starting. Until fixed, a real failed deploy looks the same as a good one.
- No grace period at membership renewal: access ends exactly at `endDate`, even if the renewal
  charge lands later (ADR-115 notes this as a separate, open product decision).
- Local release-build/device testing is blocked on this dev machine by a Flutter/Gradle version
  mismatch (Flutter 3.50 wants Gradle ≥ 9.3.1; the project is pinned to 8.14) — not changed
  without approval, since it's a project-wide toolchain decision, not a one-file fix.
- A handful of older "not verified in this environment" / "blocked — needs credentials" items
  from earlier in the ADR log (MSG91 wallet funding, DLT template registration, SMTP/WhatsApp/
  Firebase credentials) are almost certainly resolved by now, given many later ADRs describe
  those exact systems working in production — but none were re-confirmed as part of this
  documentation pass. Treat any very old "blocked" note with more suspicion than a recent one.

## Latest test results

- 2026-12-29 (ADR-119 + ADR-120, `rental-phase-1`, at the commit): `vitest` 922/922 (880 at the Phase 2 commit + 42 new); `tsc --noEmit` clean on `@bikie/types`,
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
- 2026-12-29 (ADR-117, `rental-phase-1`): `vitest` 880/880 (842 prior + 38 new); `tsc --noEmit`
  clean on `@bikie/types`, `@bikie/validation`, `@bikie/database`, `@bikie/services`, `apps/web`;
  `next build` green; OpenAPI regenerated (213 routes). Migration applied on the local Docker
  PostGIS database, plus 6 throwaway real-Postgres checks there (snapshot, busy ranges, dated
  search, accept deadline, timeout, no-show, reminders, mark paid). Mobile: `flutter analyze` 0
  issues; `flutter test` 1246/1246 (1229 prior + 17 new). Nothing exercised on a device, a
  shared database or a deployed backend.
- 2026-12-28 (ADR-116, `rental-phase-1`): `vitest` 842/842 (811 prior + 31 new); `tsc --noEmit`
  clean on `@bikie/validation`, `@bikie/types`, `@bikie/database`, `@bikie/services`, `apps/web`;
  `next build` green; OpenAPI regenerated (209 routes). Migration applied from scratch on a local
  Docker PostGIS database, plus 6 throwaway real-Postgres checks there (visibility filter in
  booking/search/featured/city list, block vs booking under the lock, owner/admin status moves,
  admin visibility reasons, paper upsert). Mobile: `flutter analyze` 0 issues; `flutter test`
  1229/1229 (1217 prior + 12 new). Nothing exercised on a device, a shared database or a
  deployed backend.
- 2026-12-23 (ADR-111, `app-release-fixes`): `vitest` 784/784 (767 prior + 17 new); `tsc --noEmit`
  clean on `apps/web`, `@bikie/database`; `next build` green. No mobile changes in this pass.
  Nothing exercised on a device or deployed backend.
- 2026-12-23 (ADR-110, `app-release-fixes`): `vitest` 767/767 (758 prior + 9 new); `tsc --noEmit`
  clean on `apps/web`, `@bikie/services`; `next build` green. Mobile: `flutter analyze` 0 issues;
  `flutter test` 1206/1206 (1204 prior + 2 new). Nothing exercised on a device or deployed backend
  or against a live Redis instance.
- 2026-12-22 (ADR-109, `app-release-fixes`): `vitest` 758/758 (752 prior + 6 new); `tsc --noEmit`
  clean on `apps/web`, `@bikie/services`; `next build` green. Mobile: `flutter analyze` 0
  issues on touched files; `flutter test` 1204/1204 (1203 prior + 1 new). Nothing exercised on a
  device or deployed backend.
- Backend: `vitest` 610/611 (1 pre-existing, date-dependent failure, not a regression); `tsc
  --noEmit` clean across `apps/web`, `@bikie/services`, `@bikie/database`, `@bikie/types`,
  `@bikie/validation`, `@bikie/auth`; `next build` green; `web lint` 0 new issues.
- Mobile: `flutter analyze` 0 errors/warnings (79 SDK-deprecation infos, up from 75 — informational
  only, not a regression); `flutter test` 883/883.
- 2026-12-13 (ADR-101 branch): `vitest` 683/683; `tsc --noEmit` clean on `apps/web`,
  `@bikie/services`, `@bikie/database`, `@bikie/validation`. Mobile, run with Flutter 3.50.3 (the
  lockfile needs it): `flutter analyze` 0 errors/warnings (86 infos, all `deprecated_member_use`
  from the newer SDK); `flutter test` on partner_fleet, bookings, partner_dashboard and layout:
  920 passed. `next build` not run.
- A release APK build and real-device/emulator smoke test have **not** been run as part of the
  most recent mobile work (blocked by the Gradle mismatch above) — don't assume the latest mobile
  changes have been exercised on a real device.

## Device testing requirements

- iOS location fix needs a real-iPhone check: fresh install, "Don't Allow" then "Open Settings",
  Location Services off, and indoor timeout. Run `pod install` first (`ios/Podfile.lock` is stale).

- A stable Android device or emulator is needed to finish on-device verification of the most
  recent mobile UI/AutoPay work — this sandboxed environment has repeatedly been unable to run
  `flutter build apk --release`/`--debug` to completion due to the Gradle/Java toolchain mismatch
  noted above.
- The in-app-browser AutoPay checkout flow specifically needs a real-device check of the UPI-app
  hand-off from the Custom Tab before release (flagged, not yet done).
- Real UPI AutoPay mandate approval has shown genuine Razorpay/UPI-network-side failures during
  testing (`payment_timed_out`, indefinite mandate-confirmation hangs) that are not fixable from
  BIKIE's own code — escalate to Razorpay support with the specific payment IDs if seen again.

## Next recommended task

Confirm (or perform) the Razorpay webhook event-id fix's production deploy, then walk the
production-env checklist in "Known bugs and blockers" above — both block real revenue (a
Service Provider or Rider subscription that authorizes but never activates) and are higher-impact
than any pending feature work.
