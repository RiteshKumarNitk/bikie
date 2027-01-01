# BIKIE — SOS Feature

Membership-gated emergency / assistance alerts. A rider sends a **Red** or **Amber** alert with
live GPS; BIKIE fans out in stages — emergency contacts immediately, then nearby Riders always,
joined by eligible Service Providers *only for an Amber/Assistance alert* (ADR-064; a Red/Emergency
alert is community-support only and never reaches Service Providers at all, regardless of
type-match/radius/availability/membership) — as a shared, radius-widening candidate pool, admins as
the terminal fallback (ADR-047) — over **SMS / WhatsApp / Email / in-app** (only where each channel
is configured and the recipient has the matching contact detail). Exact contact info and GPS are
withheld from every candidate responder until one of them is actually assigned (ADR-045, extended
to every dispatch channel by ADR-048). A responder offers to help, the reporter accepts one offer
(atomically locking assignment — every other pending offer is auto-expired and those responders
are notified), and the two of them run an assisted session (chat, status updates, rating) through
to completion.

Related: `API.md` (routes), `PRODUCTION_INTEGRATIONS.md` (vendors), ADR-016 / ADR-018 / ADR-020 /
ADR-028 / ADR-029 / ADR-030 / ADR-033 / ADR-036 / ADR-038 / ADR-042 / ADR-044 / ADR-045 / ADR-047 /
ADR-048 / ADR-064 in `DECISIONS.md`.

---

## 1. Story (one glance)

```mermaid
flowchart LR
  A[Rider in trouble] --> B{Logged in + membership?}
  B -->|No| Z[Login / Membership gate]
  B -->|Yes| C[Pick Red or Amber + category]
  C --> D[Capture GPS]
  D --> E[Confirm modal]
  E --> F[POST /api/sos/alerts]
  F --> G[Alert saved + immediate fan-out]
  G --> H[Staged escalation: community-first, then Riders always<br/>+ Service Providers only if Amber, then admin]
  H --> I[Someone offers to help]
  I --> J[Reporter accepts one offer]
  J --> K[Session: chat, status updates, rating]
  K --> L[Resolve — manual or auto-cron]
```

---

## 2. Alert kinds

| Kind      | UI label                 | Intent                                                     |
| --------- | ------------------------ | ------------------------------------------------------------ |
| **RED**   | Red Alert — Emergency    | Accident, medical, life-threatening — strongest confirm copy |
| **AMBER** | Amber Alert — Assistance | Breakdown, fuel, lost — help needed, less critical tone       |

**Categories** (API `type`, `SOSAlertType` enum): `ACCIDENT` · `LIFE_THREATENING` · `MEDICAL` ·
`BIKE_BREAKDOWN` · `FLAT_TYRE` · `FUEL_EMPTY` · `BATTERY_ISSUE` · `LOST` · `OTHER`.

**RED = Riders only, never Service Providers (ADR-064).** `deriveSeverity(type)` maps `ACCIDENT` /
`LIFE_THREATENING` / `MEDICAL` to `EMERGENCY` (Red) and everything else to `ASSISTANCE` (Amber).
`ACCIDENT`/`LIFE_THREATENING`/`MEDICAL` alerts reach eligible nearby Riders only — Service
Providers are never candidates for them, on either the automatic-dispatch path
(`resolveServiceProviders` returns `[]` outright) or a partner's own "Nearby Requests" browse list
(`listNearbyOpenRequests` filters them out the same way) — regardless of type-match, radius,
availability, or membership. Only an Amber/Assistance alert (`BIKE_BREAKDOWN` / `FLAT_TYRE` /
`FUEL_EMPTY` / `BATTERY_ISSUE` / `LOST` / `OTHER`) reaches both Riders and Service Providers. A
life-threatening situation reaches the rider community immediately, not paid providers whose
response scope is mechanical/fuel help rather than emergency response.

Within the Amber categories that do reach Service Providers: `BIKE_BREAKDOWN` / `FLAT_TYRE` /
`BATTERY_ISSUE` / `FUEL_EMPTY` each map to a specific `Partner.type` (`partnerTypeForAlertType`,
`domain/partner-mapping.ts`); `LOST` and `OTHER` have no natural mapping and only reach providers
who've opted in as a general responder (`isGeneralResponder`, ADR-044).

---

## 3. Create-alert sequence (happy path)

```mermaid
sequenceDiagram
  actor Rider
  participant UI as Panic UI
  participant API as POST /api/sos/alerts
  participant Auth as requireMembership
  participant RL as RateLimitService
  participant SOS as SOSService
  participant RT as RealtimeService
  participant Fan as SOSDispatchService.fanOut
  participant Esc as Escalation.seedEscalation

  Rider->>UI: Tap Red/Amber → confirm
  UI->>API: JSON type, lat, lng, city, …
  API->>Auth: session + active membership
  alt No membership / no session
    Auth-->>UI: 401 / 403 MEMBERSHIP_REQUIRED
  end
  API->>RL: sos-alert-create (5 / 5 min)
  alt Over limit
    RL-->>UI: 429 Too many requests
  end
  API->>SOS: createAlert (severity server-derived from type)
  SOS-->>API: raw, unredacted alert
  par
    API->>Fan: fanOut(alert) — emergency contacts + optional emergency-services number
    API->>Esc: seedEscalation(alert) — tier-1 nearby riders (community-first if any share a group)<br/>+ eligible Service Providers at the same starting radius, Amber alerts only (ADR-047/064)
  end
  API->>RT: publishGlobal sos_alert (best-effort, .catch'd)
  API-->>UI: { alert, dispatch, profileWarning }
```

`dispatch`/`profileWarning` report what actually happened — real per-channel `sent/attempted`
counts and a distinct "nobody reached" state, never a fixed "sent via SMS/WhatsApp/email"
sentence (ADR-030).

**ADR-110 (2026-12-23) reordered this diagram and fixed two more bugs on this same path, all
found from the symptom "SOS shows 'sent successfully' but nobody is notified":**
1. `publishGlobal` used to run **before** `fanOut`/`seedEscalation`, awaited with no `.catch` — a
   transient Redis failure there threw out of the whole handler before the real dispatch ever
   ran, even though `createAlert` had already committed the row one step earlier. It now runs
   last, wrapped in its own `.catch`, and can never again block or pre-empt the real dispatch.
2. `publishGlobal`'s payload is the **raw**, unredacted alert, and the SSE route (`GET
   /api/sse`) used to drain the `global` channel into *every* authenticated connection verbatim
   — not just admins watching the live feed. `ChatArea.tsx`'s `useSSE()` hook already opens one
   of these connections for ordinary chat notifications, so any logged-in Rider/Service Provider
   received every other user's full SOS PII (name, phone, email, exact GPS) the moment it fired.
   `GET /api/sse` now calls `SOSService.redactAlertForRealtimeViewer(alert, viewer)` (a thin
   wrapper around the existing ADR-045 `isPrivilegedViewer`/`redactAlertForViewer`) per
   connection before emitting a `sos_alert` event — full detail only for the reporter, the
   assigned helper, or an admin.
3. Separately (client-side, not shown in this diagram): both web and mobile used to let a failed
   GPS capture fall back to `latitude: 0, longitude: 0` if the Rider typed a city instead — a
   real point in the Gulf of Guinea that the nearby-recipient radius search would never match,
   while the UI still reported success. `Send` is now disabled client-side until a real GPS fix
   exists; the city field is optional context only. No schema/migration change —
   `latitude`/`longitude` stay required on this same `JSON type, lat, lng, city` payload above.

---

## 4. Staged escalation (who gets notified, and when)

Emergency contacts and an optional configured emergency-services number go out immediately at
creation. Nearby Riders always go out; eligible Service Providers join them **only for an
Amber/Assistance alert** (ADR-064) — together, as one shared, radius-widening candidate pool
(ADR-047: when they do join, a Service Provider is a parallel responder type, not a later fallback
reached only once every rider tier has timed out). A **Red/Emergency alert never resolves any
Service Provider candidates at all** — `resolveServiceProviders` short-circuits to an empty list
before even querying, regardless of type-match/radius/availability/membership. A cron ticker
(`GET /api/cron/sos-escalate`) widens the search over time if nobody has been assigned yet.

```mermaid
flowchart TB
  Create[Alert created] --> Sev{Severity?}
  Sev -->|Red/Emergency| ImmediateRed[Immediate: emergency contacts<br/>+ optional emergency services<br/>+ tier-1 nearby riders 5km<br/>NO Service Providers]
  Sev -->|Amber/Assistance| ImmediateAmber[Immediate: emergency contacts<br/>+ optional emergency services<br/>+ tier-1 nearby riders 5km<br/>+ eligible Service Providers @ 5km]
  ImmediateRed --> Zero{Any recipients<br/>found anywhere?}
  ImmediateAmber --> Zero
  Zero -->|None| EscAdmin1[Escalate to admins immediately<br/>ADR-030 guarantee]
  Zero -->|Some| Wait[Wait for nextEscalationAt]

  Wait --> Tick[Cron tick: GET /api/cron/sos-escalate]
  Tick --> Community{Tier ==<br/>NEARBY_RIDERS_COMMUNITY?}
  Community -->|Yes, timed out| General[Advance to NEARBY_RIDERS_GENERAL<br/>notify the rest of the nearby pool<br/>+ any newly-eligible Service Providers, Amber only]
  Community -->|No| RiderTier{Tier ==<br/>NEARBY_RIDERS_GENERAL<br/>and radius not maxed?}
  RiderTier -->|Yes| Widen[Widen radius +5km —<br/>notify newly-in-range riders<br/>+ newly-in-range Service Providers, Amber only]
  RiderTier -->|No, radius maxed| EscAdmin2[Escalate to admins — terminal tier<br/>nobody accepted]

  General --> Notify[notifyRecipients → SMS/WhatsApp/Email/in-app]
  Widen --> Notify
  EscAdmin1 --> Notify
  EscAdmin2 --> Notify
```

**Community-first (ADR-033 Phase D).** If any nearby rider shares a Community/Club with the
reporter, the tier starts at `NEARBY_RIDERS_COMMUNITY` (shorter timeout, notifies only that rider
subset — Service Providers aren't "community members," so on an Amber alert they're dispatched in
this same round regardless of the rider tier chosen; on a Red alert they're still never dispatched
at all) before falling through to the full nearby pool at `NEARBY_RIDERS_GENERAL`. No shared group
members nearby → starts at `NEARBY_RIDERS_GENERAL` directly.

**Service-provider eligibility (ADR-044, ordering corrected by ADR-047, severity gate formalized
by ADR-064).** A partner is only ever dispatched an alert if: **the alert is Amber/Assistance, not
Red/Emergency** (checked first, before any of the following — a Red alert never even reaches the
eligibility query), verified (not admin-`SUSPENDED`), currently `isAvailable`, an active Partner
membership, within the **same widening radius the rider search is currently using** (previously a
fixed, unrelated 25km — now shared, so "nearby" means one radius for both responder types at any
given moment), category-matched (`partnerTypeForAlertType`) or opted in as `isGeneralResponder` for
unmapped categories, and not already the assigned helper on another active session. There is **no**
"broaden to anyone if the strict search comes up empty" fallback — a fuel-delivery partner will
never receive a medical emergency (doubly true now: `MEDICAL` is Red, so no partner receives it at
all). The alert never reaches nobody regardless: `tickEscalation` still advances to `ADMIN`
unconditionally once radius is maxed with no acceptance from either pool.

This same severity gate applies identically to a partner's own **"Nearby Requests" browse list**
(`GET /api/partner/sos/nearby`, `listNearbyOpenRequests` in `partner-dashboard.application.ts`) —
a Red alert is filtered out there too, so a Service Provider can never accept one even by browsing
in rather than waiting for a dispatch notification.

**A third path existed until ADR-109 (2026-12-22) closed it: the *general* alert list/detail/offer
routes.** ADR-108 widened `GET /api/sos/alerts` (the general nearby-alerts browse list, not the
Partner-specific one above) from `requireMembership()` to `requireSosAccess()`, so a Service
Provider with an active Partner membership could browse it — but `SOSService.getActiveAlerts` had
no severity filter of its own, so a Red alert was included. `GET /api/sos/alerts/[id]` (already on
`requireSosAccess()` before ADR-108) had the identical gap for a Red alert's ID alone (e.g. a
forwarded link). `POST /api/sos/alerts/[id]/offer` (also already on `requireSosAccess()`) had no
severity check in its `requireAvailableAndCapacity` branch either — its only category check,
`partnerMatchesAlertType`, has no RED-type entries, so it falls through to `isGeneralResponder` for
every Red type, meaning a general-responder partner's offer was never actually blocked. **ADR-109
closed all three**: `getActiveAlerts`/`getAlertById` now hide a Red alert that isn't the viewer's
own from a Service Provider viewer (`isRedAlertHiddenFromServiceProvider`,
`sos.application.ts`), and `offerHelp` now returns `403 FORBIDDEN` for a Red alert inside that same
branch, before the category-match check ever runs.

**Rider SOS opt-out (ADR-045).** A rider with `RiderLocation.receiveSosAlerts = false` never
appears in the nearby-rider candidate pool (`findNearbyAroundPoint`'s SQL, alongside the existing
`sharingEnabled` filter) — independent of their location-sharing status. Defaults `true`.

**Rider dispatch still has no membership filter — by design, as of ADR-108 (2026-12-22).**
`findNearbyAroundPoint` (the query above) has never checked Rider membership at all — only
`sharingEnabled`, `receiveSosAlerts`, freshness, and radius. Until ADR-107 this was harmless in
practice (turning `sharingEnabled` on itself required membership, so the pool was implicitly
members-only); ADR-107 removed that gate, which briefly opened a real gap — a membership-less
Rider could be paged for an alert via push/SMS/WhatsApp/email and then refused with
`MEMBERSHIP_REQUIRED` when trying to actually act on it, since `requireSosAccess()` still required
Rider membership at that point. **ADR-108 closed the gap from the other side**: `evaluateSosAccess()`'s
Rider branch no longer checks membership either, so a Rider selected into this pool can now always
view/offer/decline/withdraw/session-participate on what they were paged for. *Sending* an alert
(`POST /api/sos/alerts`) is unaffected and still requires membership. Service Provider dispatch is
unaffected either way — `findEligiblePartnersNearPoint` already requires an active Partner
membership to be dispatch-eligible at all, and `evaluateSosAccess()`'s Service Provider branch is
untouched.

**ADR-108 left one more corner of this same gap unclosed, fixed by ADR-109 (2026-12-22): closing
out the SOS once you're already acting on it.** If a membership-less Rider was assigned as the
helper (offering help never required membership), they still couldn't `resolve` the alert once
the emergency was over — that route stayed on `requireMembership()`, a Rider-membership-only read.
Symmetrically, the alert's *sender* — who did have active membership at send time (sending is
still paid) — could have it lapse while the SOS was still open, and then be unable to `cancel`,
view/accept/reject offers, or `resolve` their own already-sent alert. Both were pure route-gate
bugs, not service bugs: `SOSService.resolveAlert`/`cancelAlert` and
`SOSSessionService.listOffers`/`acceptOffer`/`rejectOffer` already enforce reporter-or-assigned-
helper-or-admin (resolve) / reporter-or-admin (the other four) ownership internally, with no
membership read inside any of them. ADR-109 swapped all five routes
(`resolve`/`cancel`/`offers` GET/`offers/[offerId]/accept`/`offers/[offerId]/reject`) from
`requireMembership()` to `requireSosAccess()`, relying on that existing ownership check the same
way ADR-108 already relied on it for the list/detail/offer/decline/withdraw/session routes. This
grants no new role capability — a helper still cannot cancel or review/accept/reject offers (only
resolve, and only because `resolveAlert` already allowed it); `mine`, `rating`, and `sos/partners`
are unaffected and remain `requireMembership()`-only, since reaching them already implies the
caller paid to send the alert.

**Channel rule (ADR-029):** a channel is used only when the **provider is configured** *and* the
recipient has that contact field (phone → SMS/WhatsApp, email → email). Unconfigured WhatsApp
still yields a `wa.me` click-to-send link for manual escalation. Service-provider push copy is
distinct (`"🚨 Emergency Assistance Needed"` + category + distance + city, ADR-044) from the
generic rider-facing copy.

**Never-silent rule (ADR-030):** an alert that resolves to zero recipients anywhere escalates to
platform admins immediately, logs `[SOS][DISPATCH][NO-RECIPIENTS]`, and reports
`escalatedToAdmins` in the summary. The reporter always receives an in-app notice regardless of
provider configuration.

**SMS content is template-bound (ADR-059/077/087), sent via MSG91's Flow API.** India's TRAI DLT
content firewall requires SMS text to exactly match a registered template — the free-text,
multi-line `buildTextBody` (with maps links etc.) used for every other channel does **not**
qualify. Every SOS SMS recipient — `NEARBY_RIDER`/`SERVICE_PROVIDER` candidates **and** the
reporter's own emergency contacts/admins/emergency services alike — gets the one approved
**"BIKIE_SR"** Flow template (`buildSosFlowVariables`, `communications.sms.sendFlow`,
`MSG91_SOS_FLOW_TEMPLATE_ID`): rider name, vehicle registration number (`"N/A"` if the rider never
filled it in — `RiderProfile.vehicleRegistrationNumber`), and a short, DLT-length-safe location
(`describeShortLocation` — area/placeName/city, never the full formatted address; respects the
same pre-assignment redaction as every other channel). Sent as named placeholder variables
(`alphanumeric1`/`2`/`3`), not a pre-rendered text body — MSG91's Flow endpoint (`v5/flow`) fills
in its own registered template, so there is no `DLT_TE_ID` in this request at all. The older v2
`sendsms` + `DLT_TE_ID` path (`buildSmsTemplateBody`, `MSG91_SOS_HELP_TEMPLATE_ID`) is no longer
used by live SOS dispatch — kept only for `diagnose-sms-body.cjs` and as a rollback fallback.
There is no second "generic SOS" template — `MSG91_TEMPLATE_ID` is deprecated and read by no SOS
code path (ADR-077).

**SMS is verified, deduplicated, and capped at 10 per alert's WHOLE lifecycle — not per batch
(ADR-059/085).** `markSmsEligibility` (`fan-out.application.ts`) sorts the combined nearby-rider +
service-provider candidate pool by `distanceMeters`, and only counts a candidate toward the cap if
it has a phone number that passes `isValidIndianMobile` and isn't a duplicate (by normalized
number) of a closer candidate already counted — a malformed or repeated number never wastes a
slot. `SOS_SMS_RECIPIENT_LIMIT` (10) is a **per-SOS** budget: `seedEscalation`'s tier-1 batch and
both of `tickEscalation`'s radius-widening/community-timeout batches each ask
`countSmsSelectedForAlert` (a count reconstructed from the existing `SOSTimelineEvent`
`HELPER_OFFERED` rows, no new table) how many candidates have *already* been selected for SMS
across this alert's whole history, and only mark up to the *remaining* budget eligible — once 10
have ever been selected, no later widening tick can select any more, even though fresh candidates
keep entering the (uncapped) in-app/WhatsApp/email fan-out as the radius grows. The SMS channel is
also the only one sent **sequentially** — `sendSosSmsSequentially` awaits each recipient's send
fully before starting the next, nearest-first, so one recipient's failure never blocks or delays
the rest; WhatsApp/email/in-app have no such requirement and stay fully parallel across recipients
as before.

### 4b. Cron idempotency (ADR-052)

Both `GET /api/cron/sos-escalate` and `GET /api/cron/sos-resolve` claim an alert **before**
sending any notification, not after — a short-lived, atomic conditional `UPDATE` scoped to that
one alert (`claimAlertForEscalation` / `claimStaleAlertForResolve` in `sos.repository.ts`), not a
row lock held across the whole request. Two overlapping cron invocations (a slow tick still
running when the next minute fires, a retried request, anything hitting the endpoint twice) can
never both process the same alert — the second one's claim simply fails and it does nothing,
rather than sending a duplicate notification or writing a duplicate timeline event.

The escalation claim stamps `nextEscalationAt` to "now + 2 minutes" instead of clearing it, so a
crash mid-tick self-heals: the alert becomes due again within 2 minutes instead of staying stuck
forever (this is what keeps ADR-030's "never silently reach nobody" guarantee intact — a claim
failure is always a safe no-op, never a bug that quietly drops an alert).

---

### 4c. Who can see an alert outside dispatch (ADR-123)

The read paths follow the same radius as paging. A non-admin Rider sees an alert (nearby list or
detail by ID) only if they are its reporter or assigned helper, were paged for it, already
offered/declined, or are an active rider (Be findable on, SOS alerts on, saved fix under 30
minutes old) whose **saved** location is inside the alert's `currentRadiusMeters`. A client
`lat`/`lng` on `GET /api/sos/alerts` only refreshes the saved fix (same write and rate limit as
`PUT /api/rider-location`). An inactive viewer gets `{ alerts, reason }`
(`LOCATION_SHARING_OFF` / `SOS_ALERTS_OFF` / `LOCATION_STALE`). New alerts go to the admin realtime
channel only; `GET /api/sse` never sends `sos_alert` to a non-admin. Distances for non-privileged
viewers are rounded to 500 m. A partner's Nearby Requests list each alert only within its own
current radius. Service Providers keep the ADR-064 detail rule (their GPS fix is never saved).
Code: `domain/sos-visibility.ts`, `sos.application.ts` (`getNearbyAlertsForViewer`,
`getAlertByIdForViewer`).

---

## 5. Offer → accept → session lifecycle

Not a simple "notify → done" flow. A responder's relationship to an alert is tracked as an
`SOSAlertResponse`; once the reporter accepts one offer, a dedicated `SOSSession` (chat, status
timeline, rating) takes over.

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: POST /api/sos/alerts
  ACTIVE --> ACTIVE: Escalation tiers advance (§4)

  state "SOSAlertResponse (per responder)" as Offer {
    [*] --> OFFERED: POST .../offer ("I'm Coming" / partner ACCEPT)
    OFFERED --> ACCEPTED: reporter/admin accepts this one
    OFFERED --> REJECTED: reporter/admin rejects this one
    OFFERED --> WITHDRAWN: responder taps "Cannot Help"
    OFFERED --> EXPIRED: a DIFFERENT offer on the same alert was accepted
    [*] --> DECLINED: POST .../decline — responder never offers at all (ADR-045)
  }

  ACTIVE --> Assigned: one offer ACCEPTED (transactional — only one can win)
  Assigned --> Session: SOSSession created (ACTIVE)
  Session --> Session: HELPER_ARRIVED → ASSISTANCE_IN_PROGRESS (helper-driven)
  Session --> COMPLETED: rider marks complete
  Session --> CANCELLED: either party cancels
  COMPLETED --> Rated: rider rates the helper (once)
  COMPLETED --> RESOLVED: same call — resolves the parent alert immediately (ADR-052)

  ACTIVE --> RESOLVED: POST .../resolve (reporter, assigned helper, or admin)
  ACTIVE --> RESOLVED: Cron sos-resolve (stale ~120 min, cascades session cancellation)
  RESOLVED --> [*]: History via /history
```

**Resolve reasons are distinguishable (ADR-052).** `SOSTimelineEvent`'s `SOS_RESOLVED` entry
carries `metadata.reason`: `"session-completed"` when a rider marked assistance complete (the
alert is resolved in that same call, not left `ACTIVE` for the cron to eventually catch),
`"auto-resolve-timeout"` when the 120-minute `sos-resolve` cron closed a genuinely-abandoned
alert nobody ever responded to, or absent when the reporter/admin used the explicit
`POST .../resolve` endpoint. All three land on the same `SOSStatus.RESOLVED`, but the reason
tells a successful rescue apart from a stale timeout after the fact.

The reporter accepting an offer is one atomic transaction
(`sos-session.repository.ts`'s `acceptOffer`): it claims `SOSAlert.assignedHelperId`, flips the
accepted offer to `ACCEPTED`, **expires every other still-`OFFERED` response on that alert in the
same step**, and creates the `Conversation` + `SOSSession` — no orphaned `OFFERED` rows survive a
successful accept, and a losing concurrent accept attempt gets `409`/a typed error, never a
silent overwrite. Every responder whose offer was just expired this way is notified directly
("This assistance request has already been assigned to another responder," ADR-048) — they don't
have to refresh to find out.

**Decline (ADR-045).** A responder — typically a service provider browsing "Nearby Requests" —
can decline without ever offering (`POST /api/sos/alerts/[id]/decline`). This is a real,
persisted decision (same `SOSAlertResponse` table, `DECLINED` status), not a local UI dismissal:
it excludes that alert from the responder's own future "Nearby Requests" list. It does **not**
notify the reporter or appear in the alert's timeline — a private signal, same as silently not
offering always was.

---

## 6. PII redaction (ADR-045, extended to every dispatch channel by ADR-048)

Before anyone is assigned, most of a reporter's identifying info is withheld from anyone browsing,
viewing, **or being dispatched a notification about** the alert, if they aren't the reporter, the
eventually-assigned helper, or an admin.

| Field | Non-privileged viewer / dispatch recipient | Reporter / assigned helper / admin |
|---|---|---|
| `userName`, `type`, `severity`, `city`, `description` | visible | visible |
| `userPhone`, `userEmail` | `null` | visible |
| `latitude`, `longitude` | `null` | visible |
| `placeName`, `area`, `formattedAddress` (reverse-geocoded) | `null` | visible |
| `distanceMeters` (viewer-computed) | visible | visible |

Enforced at two boundaries, both funneling through the same `redactAlertForViewer`/
`isPrivilegedViewer` (`domain/pii-redaction.ts`) — one rule, not two that could drift apart:

- **Browse/detail API**: `sos.application.ts`'s `getActiveAlerts`/`getAlertById`, applied once at
  the HTTP boundary.
- **Outbound dispatch (ADR-048)**: `fan-out.application.ts`'s `dispatchToRecipient`, applied per
  recipient — redacted only for `NEARBY_RIDER`/`SERVICE_PROVIDER` roles (`isCandidateResponder`).
  The reporter's own emergency contacts, an emergency-services number, and platform admins are
  trusted/designated recipients and always get the unredacted alert. SMS/email text omits the
  GPS/map-link lines entirely when redacted (not just blanked) and shows a "shown once you're
  assigned" note instead; WhatsApp's native exact-GPS location card is skipped outright for a
  redacted recipient, since there's no approximate version of it worth sending.

Every other internal consumer (sessions, the partner dashboard) still works with the always-raw
`RawSOSAlertDTO` shape — redaction is applied only at these two outward-facing boundaries, never
inside business logic that doesn't need it. `distanceMeters` is deliberately never redacted — it's
derived, not identifying, and is what keeps a redacted view usable ("2.8 km away" without exposing
exactly where).

---

## 7. Route table

| Route | Method | Who | Notes |
| ----------------------------------------------- | ------ | ------------------ | -------------------------------------------------------------------- |
| `/api/sos/alerts` | GET | Member | ADR-123: alerts inside each alert's current radius of the viewer's saved fix, or that the viewer was paged for (§4c); `?lat=&lng=` only refreshes the saved fix; inactive viewers get a `reason`. Was: 25km around the supplied point (ADR-042). Results redacted per §6. Admin sees every alert network-wide, unfiltered. Open to approved Service Providers too (ADR-046b) — they're always also Riders. |
| `/api/sos/alerts` | POST | Member | Create + immediate fan-out + tier-1 escalation seed. Tier-1 Service Providers only seeded for an Amber/Assistance alert (ADR-064) — a Red/Emergency alert's tier-1 leg is riders-only. |
| `/api/sos/alerts/history` | GET | Session | Caller's own past alerts. |
| `/api/sos/alerts/[id]` | GET | Member | Alert + timeline. Redacted per §6 unless privileged. |
| `/api/sos/alerts/[id]/offer` | POST | Member | "I'm Coming" / partner "ACCEPT". Callers with an APPROVED Partner application (ADR-046b — checked via `session.user.partnerStatus`, not `role`) are additionally gated: verified, available, **not a RED/EMERGENCY alert** (ADR-064/ADR-109), category-matched, not at capacity — applied regardless of the caller's current UI mode. |
| `/api/sos/alerts/[id]/decline` | POST | Member | Decline without ever offering (ADR-045). |
| `/api/sos/alerts/[id]/offers` | GET | Reporter/admin only | Offers received; responder phone withheld until `ACCEPTED`. Gate is `requireSosAccess()` as of ADR-109 (was `requireMembership()`) — ownership itself is still enforced inside the service, unaffected. |
| `/api/sos/alerts/[id]/offers/[offerId]/accept` | POST | Reporter/admin | Transactional assignment. Gate is `requireSosAccess()` as of ADR-109 (was `requireMembership()`). |
| `/api/sos/alerts/[id]/offers/[offerId]/reject` | POST | Reporter/admin | Declines a specific offer without assigning. Gate is `requireSosAccess()` as of ADR-109 (was `requireMembership()`). |
| `/api/sos/alerts/[id]/offers/[offerId]/withdraw` | POST | Offer owner | "Cannot Help." |
| `/api/sos/alerts/[id]/respond` | POST | Member | **Deprecated alias** for `/offer` (ADR-028) — kept for older clients. |
| `/api/sos/alerts/[id]/cancel` | POST | Reporter/admin | §28 — cancels while dispatching. Gate is `requireSosAccess()` as of ADR-109 (was `requireMembership()`) — a reporter whose membership has since lapsed can still cancel their own already-sent alert. |
| `/api/sos/alerts/[id]/resolve` | POST | Reporter/helper/admin | Mark resolved. Gate is `requireSosAccess()` as of ADR-109 (was `requireMembership()`) — a membership-less helper, or a reporter whose membership has since lapsed, can now actually reach this ownership check. |
| `/api/sos/sessions/[id]` | GET | Session participants/admin | Session detail. |
| `/api/sos/sessions/[id]/status` | POST | Helper/rider/admin | `HELPER_ARRIVED`/`ASSISTANCE_IN_PROGRESS` (helper), `COMPLETED` (rider), `CANCELLED` (either). |
| `/api/sos/sessions/[id]/rating` | POST | Rider | Post-`COMPLETED`, once. |
| `/api/sos/partners` | GET | Member | `?city=&type=` — "Share Mechanic"/"Share Fuel Contact." City-string matched, not radius (known limitation, ADR-036). |
| `/api/rider-location/consent` | GET/PUT | Member | Live location sharing (findable/browsable) — separate from SOS opt-out below. |
| `/api/rider-location/sos-opt-out` | GET/PUT | Member | ADR-045 — independent of consent above: whether this rider is paged for SOS at all. |
| `/api/partner/availability` | PATCH | Partner | 🟢/⚫ toggle (ADR-044). |
| `/api/partner/sos/dashboard` | GET | Partner | Stats (ADR-044). |
| `/api/partner/sos/nearby` | GET | Partner | Eligible open requests, excludes already-offered/declined (ADR-045) and any Red/Emergency alert (ADR-064 — Service Providers can never see or accept one, dispatch or browse). |
| `/api/partner/sos/active` | GET | Partner | Current active-helper sessions. |
| `/api/partner/sos/history` | GET | Partner | Completed Assistance / Assistance History — finished (COMPLETED/CANCELLED) sessions (ADR-046b). |
| `/api/cron/sos-resolve` | GET | Cron Bearer | Auto-resolves alerts inactive 120+ min. |
| `/api/cron/sos-escalate` | GET | Cron Bearer | The staged-escalation ticker (§4). |

---

## 8. Web and mobile surfaces

```mermaid
flowchart LR
  subgraph Rider["Rider — /dashboard/sos"]
    New[New Alert — Red/Amber]
    Feed[Active alerts feed]
    Detail["/dashboard/sos/[id]<br/>offer/accept/session/chat/rate"]
    Settings["/dashboard/settings<br/>location sharing + SOS opt-out"]
  end

  subgraph Admin["Admin — /admin/sos"]
    Live[Live SSE feed, unfiltered]
    Resolve[One-click resolve]
  end

  subgraph Partner["Partner — /partner/sos (web) + mobile"]
    PHome["Home: availability, stats, previews"]
    PDetail["[id]: Accept/Decline → Waiting → Confirmed"]
  end

  New --> API1[POST /api/sos/alerts]
  Feed --> API2[GET /api/sos/alerts]
  Detail --> API3[offer/accept/reject/withdraw/status/rating]
  PHome --> API4["/api/partner/{availability,sos/*}"]
  PDetail --> API5["offer/decline/status — same routes as Detail"]
```

- **Rider** (web `/dashboard/sos*`, mobile `sos_screen.dart`/`sos_detail_screen.dart`): create,
  browse (redacted per §6), offer/accept/reject/withdraw, session chat/status/rating. Web and
  mobile are functionally at parity here.
- **Admin** (`/admin/sos`, web only): live SSE feed of every alert network-wide, one-click
  resolve, full access to any alert/session/offer via the generic detail page.
- **Partner** (ADR-044 mobile, ADR-045 web): a dedicated Emergency Assistance Dashboard — separate
  screens from the generic rider flow on both platforms, not a modification of it. Availability
  toggle, live stats, a distance-sorted eligible-requests list, and the same
  Accept/Decline/Waiting/Confirmed flow, built on the identical offer/accept/session backend the
  rider flow uses. `PUT /api/partner/profile` additionally accepts `isGeneralResponder`. The
  distance-sorted list on both platforms needs a GPS fix first — web auto-requests the browser's
  geolocation on page load; mobile does the same on entering Home or Requests
  (`partnerLocationBootstrapProvider`, ADR-083) rather than requiring a manual "share location"
  tap, since the Partner tab set has no equivalent of the Rider SOS screen's location button.
- **Nearby help** (`GET /api/places/nearby`, Google Places) is a separate, unrelated feature —
  petrol/mechanic/hospital lookup, not panic fan-out.
- Profile **phone** + **emergency contacts** improve dispatch quality
  (`profileWarning` in the create-alert response if phone is missing).

---

## 9. Providers (production)

| Channel                             | Primary           | Fallback                            |
| ------------------------------------ | ------------------ | ------------------------------------ |
| SMS                                  | MSG91 (ADR-031)   | DEV console log                     |
| WhatsApp                             | Meta Cloud API    | Twilio WhatsApp → `wa.me` link      |
| Email                                | SMTP (nodemailer) | Resend → DEV log                    |
| Push                                 | Firebase FCM      | DEV log                             |
| Realtime / rate limit / idempotency  | Upstash Redis     | In-memory degrade (never block SOS) |

Full vendor table: `.docs/PRODUCTION_INTEGRATIONS.md`.

---

## 10. Key files

| Area                        | Path                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| Rider create/browse UI       | `apps/web/components/shared/PanicAlertCards.tsx`, `apps/mobile/lib/features/sos/`           |
| Rider/generic detail UI      | `apps/web/app/(main)/dashboard/sos/[id]/page.tsx`, `sos_detail_screen.dart`                 |
| Partner dashboard UI         | `apps/web/app/(main)/partner/sos/`, `apps/mobile/lib/features/partner_dashboard/`           |
| Create API                   | `apps/web/app/api/sos/alerts/route.ts`                                                       |
| Offer/session/decline API    | `apps/web/app/api/sos/alerts/[id]/{offer,decline,offers,resolve}`, `apps/web/app/api/sos/sessions/[id]/*` |
| Escalation                   | `packages/services/.../safety-location/application/escalation.application.ts`               |
| Fan-out                      | `packages/services/.../safety-location/application/fan-out.application.ts`                  |
| PII redaction                | `packages/services/.../safety-location/domain/pii-redaction.ts`                              |
| Rider opt-out                | `packages/database/.../rider-location.repository.ts`, `apps/web/app/api/rider-location/sos-opt-out/route.ts` |
| Facades                      | `packages/services/src/sos.service.ts`, `sos-session.service.ts`, `sos-dispatch.service.ts`, `rider-location.service.ts` |
| Tests                        | `packages/services/.../safety-location/safety-location.test.ts` (unit), `safety-location.e2e.test.ts` (full-flow) |

---

*Mermaid diagrams render in GitHub, most IDEs, and Cursor markdown preview.*
