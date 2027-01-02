# BIKIE — Agent Instructions

BIKIE is a monorepo (Next.js 16 web app + Flutter mobile app + shared packages). This file is
the mandatory entry point for any coding agent (Claude Code, Cursor, or otherwise) working in
this repository. `CLAUDE.md` at the repo root is a one-line `@AGENTS.md` pointer to this file —
edit here, not there.

## Mandatory reading order

Before starting any non-trivial task, read, in this order:

1. **`README.md`** — what BIKIE is, tech stack, repo layout, local setup.
2. **`.docs/ARCHITECTURE.md`** — module boundaries, layering rule, DB/API/auth conventions, UI
   tokens, external integrations, deployment, and an index into the full decision log.
3. **`.docs/FEATURES.md`** — the feature you're touching: purpose, roles, business rules,
   workflow, web/mobile implementation, API routes, DB dependencies, edge cases.
4. **`.docs/PROJECT_STATUS.md`** — current branch/commit, what's active, known bugs/blockers,
   the next recommended task. Check this before assuming something is or isn't done yet.
5. **`.docs/DECISIONS.md`** — the full Architecture Decision Record (ADR) log. Read the specific
   ADRs `ARCHITECTURE.md`/`FEATURES.md` reference for the area you're touching, not the whole
   file, unless you're doing a project-wide audit.
6. **`.docs/CHANGELOG.md`** — date-wise history, if you need to know when/why something shipped
   or what test counts looked like at a given point.

Do not load every documentation file in full for a small, scoped task — read the sections
relevant to the area you're touching. These files are the source of truth; don't contradict them
without updating them (see "Documentation update requirements" below).

Secondary/reference docs, read only when the task needs them: `.docs/API.md` (full REST
reference), `.docs/DEPLOYMENT.md` (CI/CD), `.docs/PRODUCTION_INTEGRATIONS.md` (third-party
vendor table), `.docs/openapi/*` (auth-matrix, facade registry — the generated OpenAPI schema
itself is served at `GET /api/openapi`, regenerate with `pnpm openapi:generate`), `project
doc/MODULAR_MONOLITH_IMPLEMENTATION_PLAN.md` (the still-partially-open modular-monolith
migration plan). `project doc/HLD.md`, `LLD.md`, `SOS_DISPATCH_PLAN.md`, `SOS_E2E_TESTING.md`
are historical, point-in-time design snapshots (2026-08-01) superseded by `ARCHITECTURE.md` /
`FEATURES.md` / `DECISIONS.md` — useful for archaeology, not current behavior.

## Workflow

1. Read the relevant docs above for the area you're touching.
2. Check `.docs/PROJECT_STATUS.md` for what's already active/blocked and what depends on what.
3. Implement only what's requested — don't refactor unrelated code.
4. Follow the existing layering (`UI → Route Handler → @bikie/services (application) → Port →
   @bikie/database repository/adapter → Prisma`) and the existing design tokens; don't introduce
   a second styling system or a second data-access pattern.
5. Write/extend tests in the same package (`vitest` for TS packages, `flutter test` for mobile)
   and run `tsc --noEmit` / `flutter analyze` on everything you touched.
6. After finishing a task, follow the "Future feature workflow" below for documentation updates.

## Future feature workflow

Whenever a new feature (or a non-trivial change to an existing one) is requested:

1. Understand the requirement.
2. Review `.docs/ARCHITECTURE.md` and the relevant `.docs/FEATURES.md` section(s) for affected
   features and existing conventions.
3. Identify dependencies, risks, and possible regressions (check `.docs/PROJECT_STATUS.md` for
   anything already in flight in the same area).
4. Add the planned feature to `.docs/PROJECT_STATUS.md` (Active tasks / Pending features).
5. Obtain owner approval where required (see below).
6. Implement using the existing architectural conventions.
7. Test the feature and any affected existing modules.
8. Update `.docs/FEATURES.md` (new numbered section, or extend an existing one).
9. Update `.docs/ARCHITECTURE.md` only if the module boundaries, layering, auth model, or an
   external integration changed.
10. Update `.docs/PROJECT_STATUS.md` with the verified implementation/testing status.
11. Record the change in `.docs/CHANGELOG.md` (date-wise entry: what shipped, bug fixes,
    technical changes, migrations, test results).

If the change represents a genuinely new architectural decision (not just an application of an
existing one), add a numbered ADR entry to `.docs/DECISIONS.md` — continue the existing
numbering (currently up to **ADR-123**; ADR-118 is unused — it was reserved for a UAT-environment draft that was dropped on 2027-01-02, never committed; don't reuse the number). Two identifier collisions have existed in this log, both
now resolved, both documented with an inline HTML comment at the renumbered entry rather than by
silently rewriting history: the **ADR-089–092 → ADR-090–093** branch-merge collision, and
**ADR-018**, which two unrelated entries (mobile color tokens, SOS multi-channel fan-out) both
used — the SOS entry kept **018** (the original holder, per ADR-020's own cross-reference), and
the mobile-color-tokens entry was renumbered to **ADR-100**. See `.docs/ARCHITECTURE.md`'s
"Approved architectural decisions (index)" section for the full note, including one deliberately
unfixed stale reference in a historical `project doc/` snapshot. Mark any decision a new ADR
supersedes as superseded rather
than deleting it.

## Development restrictions

- Package manager: **pnpm** via `corepack pnpm ...`. Dev server: `pnpm dev`, fixed to port
  **3000** (ADR-003).
- No `@prisma/client` import outside `packages/database`.
- Relative imports between TS source files inside `packages/*` must **not** use a `.js`
  extension (Turbopack doesn't rewrite it the way `tsc` does) — the one legitimate exception is
  importing the actual generated Prisma client output (`./generated/prisma/client.js`), which is
  real compiled JS.
- Real secrets only ever go in `apps/web/.env.local` (gitignored). `.env.example` at the repo
  root documents variable names only — never real values.
- Don't add a second styling system, a second data-access pattern, or a second notification/SMS
  pipeline alongside an existing one — extend what's there (see ADR-077's "exactly three DLT
  templates" and ADR-096's single channel-availability gate as the canonical examples of this
  rule in practice).
- Prefer Prisma's atomic conditional-update ("claim before you act") pattern for any new
  concurrency-sensitive write — see ADR-052 and `.docs/ARCHITECTURE.md`'s security/concurrency
  section for the established examples (`acceptOffer`, `claimAlertForEscalation`, etc.).
- Hand-write Prisma migrations for anything involving PostGIS indexes, enum changes, or when the
  dev database's migration history has drift the `prisma migrate dev` shadow-DB diff can't
  handle — this has been the repo's practice since early on (see ADR-004 and many later ADRs).

## Testing and documentation-update requirements

- Backend: `pnpm -w run test` (vitest) and `tsc --noEmit` on every touched package, plus
  `next build` for web-visible changes.
- Mobile: `flutter analyze` and `flutter test` on every touched file; regenerate
  `build_runner`/freezed/json_serializable output where the model changed (this toolchain's
  `build_runner` has a known, recurring Dart-SDK/`analyzer` version incompatibility — see the
  "mobile codegen" note in `.docs/ARCHITECTURE.md` if it crashes; hand-patching the generated
  file at every site freezed/json_serializable would produce is the established workaround, not
  a shortcut to avoid).
- Regenerate the OpenAPI inventory (`pnpm openapi:generate`) after adding or changing a route.
- Don't claim a live/production behavior is verified unless you actually exercised it against a
  real environment — distinguish "typechecks and unit-tests clean" from "verified end-to-end on
  a device/browser" in whatever you write to `PROJECT_STATUS.md`/`CHANGELOG.md`. This project's
  own history has repeated, costly examples of a feature being code-complete for weeks before
  anyone noticed its migration, env var, or webhook registration was never actually applied in
  production (see ADR-060, ADR-089/094 "not yet applied to production" notes) — don't add to
  that list silently.

## Actions requiring owner approval

- Applying any Prisma migration against a shared (dev/staging/production) database.
- Deleting or overwriting any existing documentation file, or any file outside the seven primary
  docs and this file.
- Creating an additional primary Markdown file beyond `AGENTS.md`, `README.md`,
  `.docs/ARCHITECTURE.md`, `.docs/FEATURES.md`, `.docs/PROJECT_STATUS.md`, `.docs/DECISIONS.md`,
  `.docs/CHANGELOG.md`.
- Committing, pushing, or deploying.
- Any destructive git operation (`reset --hard`, `push --force`, branch deletion) or any action
  affecting production configuration, secrets, or live data.
- Rotating or exposing a credential, even one already committed in this repo (see the seed
  accounts below) — flag it, don't silently "fix" it.

## Documentation rules

- One authoritative location per fact. `DECISIONS.md` owns *why* a decision was made and its
  full history (including superseded decisions); `FEATURES.md` owns *current* behavior;
  `PROJECT_STATUS.md` owns *current state only* (move completed-task detail to `CHANGELOG.md`
  once it's done); `CHANGELOG.md` owns the date-wise *what shipped, when*.
- Don't document an assumption or an unverified claim as implemented functionality — say so
  explicitly ("not yet applied to production," "not verified in this environment," etc.).
- Preserve ADR identifiers and historical decisions; mark superseded decisions as superseded,
  never delete them.
- Preserve generated OpenAPI files, legal documents, migration files, and tooling-required
  documentation (`.cursor/**`, `apps/mobile/ios/**/LaunchImage.imageset/README.md`, etc.).

## Seed / test accounts (already committed, non-production data)

| Role | Email | Password |
|---|---|---|
| ADMIN | admin@bikie.app | Admin@12345 |
| PARTNER | partner@bikie.app | Partner@12345 |
| RENTER | rider@bikie.app | Rider@12345 |
| RENTER | Riteshkumar.nitk21@gmail.com | 12345678 |

These are pre-existing seed/demo accounts, not production secrets — but note that the last row
pairs what looks like a real personal Gmail address with a trivial password in a plaintext,
checked-in file; worth the owner's own judgment call on whether to replace it with a
non-personal address, independent of this documentation pass.
