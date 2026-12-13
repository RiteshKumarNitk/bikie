# BIKIE

A premium motorcycle rental and travel platform for India — "Airbnb for motorcycles" — with a
community layer (Rides, Ride Rooms, chat) and a staged, multi-channel SOS emergency-assistance
system on top, for retention and safety. Dark-theme-only web app, a Flutter mobile app for Riders
and Service Providers, and a shared Next.js REST API consumed by both.

See `.docs/PROJECT_STATUS.md` for current branch/status and `.docs/FEATURES.md` for what each
feature actually does today.

## Technology stack

| Layer | Technology |
|---|---|
| Web app | Next.js 16 (App Router), TypeScript, Tailwind (dark theme only, ADR-040) |
| Mobile app | Flutter/Dart (`apps/mobile`), Riverpod + go_router + dio, Riders and Service Providers only (ADR-071) |
| Database | PostgreSQL (Neon in dev; a `postgres` Compose service in production, ADR-054), Prisma ORM, PostGIS for geo queries |
| Auth | Better Auth (phone-OTP primary, email/Google available) — session cookie (web) + bearer token (mobile), Upstash Redis-cached sessions |
| Realtime | Upstash Redis-backed SSE (web); polling (mobile, ADR-011/Milestone 6b) |
| SMS/OTP | MSG91 (native OTP API + Widget SDK + Flow API for DLT-templated SOS SMS) |
| WhatsApp/Email | Meta Cloud API / Twilio fallback (currently hidden from users, ADR-071); SMTP (nodemailer) / Resend fallback |
| Push | Firebase Cloud Messaging (Android only; iOS out of scope, ADR-035) |
| Maps | Leaflet + OpenStreetMap (web), flutter_map + OpenStreetMap (mobile) — no Google Maps, no Mapbox (ADR-036) |
| Payments | Razorpay — one-time Orders and real recurring Subscriptions (AutoPay), both Rider and Service Provider membership |
| File storage | Cloudinary |
| Monorepo tooling | pnpm + Turborepo |

## Repository structure

```
apps/
  web/            Next.js app (marketing site, Rider dashboard, Partner dashboard, Admin dashboard, REST API under app/api/**)
  mobile/         Flutter app (Riders + Service Providers)
packages/
  services/       Application layer — one module per bounded business context (ports/application/infrastructure), see .docs/ARCHITECTURE.md
  database/       Prisma schema, migrations, repositories — the only package allowed to import @prisma/client
  types/          Shared DTOs
  validation/     Shared Zod schemas
  auth/           Better Auth server config, session-cache helpers
.docs/            Primary project documentation (this consolidation's target)
project doc/      Historical design docs (HLD/LLD, SOS dispatch plan, modular-monolith plan) — see .docs/ARCHITECTURE.md for current status
```

Module boundaries and the full layering rule are in `.docs/ARCHITECTURE.md`.

## Local setup

```bash
corepack enable
corepack pnpm install
# copy .env.example to apps/web/.env.local and fill in real values (never commit real secrets)
corepack pnpm dev        # web app, fixed to http://localhost:3000 (ADR-003)
```

Mobile (`apps/mobile`): `flutter pub get`, then `flutter run` (defaults to the deployed production
API; override with `--dart-define=API_BASE_URL=...` for local dev).

## Essential commands

| Command | Purpose |
|---|---|
| `corepack pnpm dev` | Start the web app (port 3000) |
| `corepack pnpm build` | Production build |
| `corepack pnpm -w run test` | Run the backend test suite (vitest) |
| `corepack pnpm exec tsc --noEmit` (per package) | Typecheck |
| `corepack pnpm openapi:generate` | Regenerate the OpenAPI route inventory after adding/changing a route |
| `flutter analyze` / `flutter test` | Mobile static analysis / test suite |
| `flutter build apk --release` | Mobile release build |

Database migrations are applied with `prisma migrate deploy` — hand-written for PostGIS/enum
changes (see `AGENTS.md`); never run against a shared database without explicit go-ahead.

## Documentation index

- **`AGENTS.md`** — mandatory reading order, conventions, and approval-gated actions for any
  coding agent working in this repo.
- **`.docs/ARCHITECTURE.md`** — module boundaries, DB/API/auth conventions, UI tokens, external
  integrations, deployment, security/privacy, and an indexed pointer into the decision log.
- **`.docs/FEATURES.md`** — every feature: purpose, roles, business rules, workflow,
  web/mobile implementation, API routes, DB dependencies, edge cases.
- **`.docs/PROJECT_STATUS.md`** — current branch/commit, active work, known bugs/blockers, test
  results, next recommended task.
- **`.docs/CHANGELOG.md`** — date-wise history of everything shipped.
- **`.docs/DECISIONS.md`** — the full Architecture Decision Record (ADR) log — the *why* behind
  every non-trivial technical choice, including superseded decisions.
- **`.docs/API.md`** — full REST reference (narrative; machine-readable OpenAPI at
  `GET /api/openapi`).
- **`.docs/DEPLOYMENT.md`**, **`.docs/PRODUCTION_INTEGRATIONS.md`**, **`.docs/openapi/*`** —
  CI/CD, third-party vendor table, auth-matrix/facade-registry.
- **`project doc/MODULAR_MONOLITH_IMPLEMENTATION_PLAN.md`** — the still partially-open modular
  monolith migration plan (`/api/v2` and legacy-facade deletion remain gated).
- **`project doc/HLD.md`, `LLD.md`, `SOS_DISPATCH_PLAN.md`, `SOS_E2E_TESTING.md`** — historical
  design snapshots (2026-08-01), superseded by the documents above; kept for reference.
