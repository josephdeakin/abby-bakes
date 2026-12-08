# Abby Bakes — Implementation plan

This root-level file is the canonical architecture, roadmap, task specification and progress ledger. It supersedes references to separate planning documents in the earlier prompt pack. Existing AGENTS.md repository rules still apply; reconcile conflicts before implementation.

## Agent execution protocol

When asked to continue this plan, select the first unchecked task on the commercial launch path (2 → 3 → 4 → 6) whose prerequisites are satisfied; execute Phase 5 only when explicitly requested. Execute **one task per session** unless the user explicitly authorises more. Phase 5 is optional before launch; Phase 6 requires phases 2–4, not Phase 5. Within each phase tasks are sequential unless explicitly documented otherwise. Do not start later work merely because it appears in this file.

1. Inspect the repository, existing AGENTS.md, current task, architecture and latest progress entry. Verify the baseline relevant to the task.
2. Implement only the selected task. Preserve existing functionality and avoid unrelated refactors. Do not create speculative modules or tables.
3. Follow the verification and task-size rules below; run checks appropriate to the change. For UI changes use Taste Skill and inspect desktop/mobile. For all internal UI changes enforce the mandatory Astryx and responsive acceptance gate below. Install the skill if absent (`npx skills add Leonxlnx/taste-skill`); documentation: https://www.tasteskill.dev/docs. Use https://reactbits.dev/ selectively and respect reduced motion.
4. Record actual commands/results, changed files, decisions, limitations and next-task prerequisites in the progress log below. Never claim unexecuted checks passed.
5. Mark the task complete only when all acceptance criteria are met. If blocked, leave it unchecked and document the blocker; do not skip required dependencies. Stop and report. Do not commit or push without authorisation.
6. Stop at the task boundary, even if time remains. The next session resumes from this file. Do not delete historical progress entries or silently change scope.

## Current baseline

Phase 1 is a static Astro storefront with catalogue browsing and filtering, box sizes, a persistent browser basket and simulated guest checkout. Order confirmation reads a tab-local demo record. Task 2.1 provides local PostgreSQL for development and tests while the preview continues to use its fixtures. There is no Node adapter, admin UI or payment integration in the preview. Verification is recorded below. Real branding, photography, products, allergens, pricing and fulfilment remain unapproved. Keep live ordering disabled until the launch gates pass.

## Architecture specification

## Baseline and decisions
Preserve the existing Astro storefront, React islands, Tailwind v4, Nano Stores, Zod, Vitest, Playwright and Taste Skill. The homepage adapts a React Bits motion pattern in CSS. Adopt one Node-deployed Astro application and one PostgreSQL database with Drizzle migrations as the server tasks arrive. Keep static prerendering where publication does not require request-time data. Better Auth remains a candidate for 2.3. Stripe hosted Checkout is the proposed payment boundary. Use S3-compatible storage and a transactional email provider when needed. Use direct in-process calls. [Architecture decisions](docs/architecture-decisions.md)

## Mandatory internal UI design system — Meta Astryx

All non-customer-facing web interfaces, including administrator sign-in, dashboards, catalogue editing, orders, fulfilment, production, inventory, reporting and settings, must use Meta Astryx as their primary component library and be fully responsive. This is a mandatory cross-cutting acceptance criterion for every task introducing or changing internal UI. Customer-facing pages retain the existing bespoke design system, Taste Skill and selective React Bits usage.

Official references: https://github.com/meta/astryx and https://astryx.atmeta.com/. Astryx is currently beta and requires React 19+. The 2.0 review found compatible declared package requirements and selected pins for the 2.3 smoke test. Runtime integration is a prerequisite to building the sign-in UI. Keep Astryx as the internal UI library and extend the verified integration in task 2.4. Use npm and recheck the setup against installed-version documentation. [Astryx compatibility decision](docs/architecture-decisions.md#adr-003--use-astryx-for-internal-routes)

```bash
npm install --save-exact @astryxdesign/core@0.7.20 @astryxdesign/theme-neutral@0.7.20 @stylexjs/stylex@0.19.2
npm install --save-dev --save-exact @astryxdesign/cli@0.7.20
npx @astryxdesign/cli init
```

Preserve existing agent instructions when running init. Consult Astryx CLI documentation for actual component APIs; do not invent imports or props. Use its supported theme/provider and precompiled CSS integration, scoped to internal routes; verify SSR, hydration, portals and Tailwind coexistence. Keep Astryx assets out of customer-facing bundles where practical and verify storefront visual regressions. Use Astro routing and the smallest cohesive React admin view needed for shared provider context; no separate deployable admin application.

Use Astryx components and documented patterns for navigation, forms, buttons, tables, dialogs, menus, feedback and other supported controls. Use a restrained Abby Bakes theme with accessible contrast; custom layout CSS is permitted, but do not recreate available primitives or introduce competing component libraries. Document any necessary exceptions. Avoid experimental packages unless explicitly approved.

### Responsive internal UI acceptance gate

- Validate every changed internal route at 320, 375, 390, 768, 1024 and 1440 CSS pixels; inspect actual browser screenshots using Taste Skill and Playwright.
- Desktop navigation may use a sidebar; mobile navigation must collapse into an accessible drawer or equivalent. All primary workflows must be usable on a phone without requiring desktop mode.
- Forms reflow into single columns on narrow screens; dialogs fit the viewport; actions remain reachable; no page-level horizontal overflow. Wide data tables may use a labelled, keyboard-accessible local scroll region or a responsive list with equivalent information and actions.
- Test keyboard navigation, focus management, accessible names, error feedback, touch targets, reduced motion and WCAG 2.2 AA contrast. Verify loading, empty, error and populated states.
- Add representative mobile Playwright workflows for each changed operational feature, not just screenshots. Verify no hydration or console errors and no storefront regressions. Record evidence and leave the task incomplete if mandatory checks fail.

## Engineering standards — simplicity first

These rules are mandatory for every task. Prefer the smallest correct implementation that meets the current acceptance criteria. Future requirements are context, not permission to build them.

- Apply KISS, YAGNI and separation of concerns. Prefer plain typed functions, explicit data flow and framework conventions. Do not introduce generic repositories, base classes, dependency injection containers, CQRS, event buses, service locators or factories without a demonstrated current need and a recorded justification.
- Keep a module flat until actual complexity warrants folders. Use a concrete Drizzle query module behind a public use-case function; introduce a persistence interface only when a real alternative or test boundary warrants it. Do not wrap every library API. Use direct in-process calls; no internal HTTP, microservices, Redis or queues as default infrastructure.
- Keep changes small and cohesive. Prefer descriptive domain names, early returns, explicit units and narrow types. Avoid clever abstractions, boolean flag proliferation, duplicated business rules, dead code and speculative configuration. Comments explain why, not what. Do not impose arbitrary file length limits.
- TypeScript strict mode; avoid explicit any, unchecked casts, non-null assertions and suppression directives unless narrowly justified. Validate external inputs with Zod at boundaries; use inferred types where appropriate. Model expected business failures explicitly; unexpected failures are logged safely and surfaced as generic errors. Never swallow errors.
- Use existing formatter, linter and package manager; if absent establish minimal ESLint/Prettier or equivalent compatible with Astro in 2.0 with approval for tooling changes. Commit the lockfile when authorised; use frozen installs in CI. Do not introduce a second package manager. Prefer platform and framework capabilities before adding dependencies; record rationale, maintenance, licence and compatibility for material additions. Avoid unrelated upgrades.
- Enforce server-only imports and public module boundaries with existing lint tooling or a small dependency check; test it. Avoid circular dependencies and importing another module's private schema/repository for writes. Read-only reporting may use explicit documented joins without duplicating business rules. Keep browser DTOs free of secrets and server dependencies.
- GBP and Europe/London are fixed business conventions for launch, not editable settings. Store integer pence, UTC instants and explicit local business dates. Do not implement multi-currency, multi-tenancy or general-purpose rules engines.
- Use semantic HTML, native controls where appropriate, WCAG 2.2 AA and UK English. Astryx remains mandatory for internal interfaces; do not create wrappers for every Astryx primitive. Use supported stable APIs and document beta risks. If compatibility cannot be established, stop and request a decision rather than replacing the library or upgrading unrelated dependencies.

### Verification and task size

For each task, identify the files and invariants affected, implement a small vertical slice, test it, then continue to the next checkpoint within that task. If a task cannot be completed safely within the session, record the completed slice and leave it unchecked; resume the same task next time. Never mark a partial task complete. Avoid unrelated cleanup.

Run formatting/lint checks, type checking, production build and relevant unit/integration tests for code changes. Run existing browser regression tests for changes affecting runtime behaviour; for documentation-only changes verify links, task references and consistency instead. Run full suites at phase audits and release gates. For UI changes run the applicable Taste Skill and responsive gate; infrastructure-only changes need not repeat visual screenshots unless rendering or dependencies change. Test observable behaviour and failure paths, not implementation details; use real PostgreSQL for transactional/concurrency tests. Never lower assertions or delete tests merely to obtain a pass. Record commands, results and any skipped checks with rationale. A required check that cannot run is a blocker, not a pass.

## Module ownership
Catalogue owns products, variants, categories, images and food declarations. Identity owns administrator sessions. Basket owns authoritative quotes. Checkout orchestrates order placement. Orders owns immutable purchase snapshots and operational transitions. Fulfilment owns methods, slots and allocations. Production owns requirements and capacity. Payments owns attempts, provider events and refunds. Notifications owns durable delivery jobs. Recipes owns versioned recipes and yields; Inventory owns ingredients and stock movements; Costing owns cost calculations; Reporting owns read projections; Settings owns global configuration (not other modules’ rules).

## Structure and dependencies
Keep storefront components, browser state and demo workflows in `src/features`. Add `src/modules/<domain>/` when a task introduces a server use case. Each module exposes `server.ts` for server use cases and adds a separate `shared.ts` only for browser-safe contracts. Astro pages, Actions and endpoints call the public use cases. Cross-module calls go through public entries, and each module writes its own tables. Put runtime adapters and credentials in server-only code. Pass a transaction explicitly when the orchestrator needs atomic cross-module work. The architecture test enforces import direction and server/client boundaries for the current source layout. [Module dependency rules](docs/architecture-decisions.md#adr-002--extend-the-existing-feature-boundaries)

## Consistency
One transaction context can be passed across module use cases for atomic checkout, slot and capacity allocation. Use row locks or conditional updates plus constraints; test concurrent requests against real PostgreSQL. Store GBP amounts as integer pence; timestamps UTC and business dates Europe/London. Preserve immutable order snapshots including price, variant and food declarations. Use stable IDs and non-guessable scoped confirmation tokens. Separate operational order status from payment status. Checkout quotes expire and require explicit reconfirmation if totals change. Idempotency keys bind to request content. External calls occur outside database transactions; introduce the smallest durable database-backed recovery mechanism in 3.3, then reuse it for notifications in 4.1. Do not build a general job framework in earlier tasks. Payment success comes from verified provider state, not redirect. Release reservations idempotently on expiry/cancellation; reconcile late payment without silently overselling.

## Security and launch
Every privileged use case checks authorization, including direct Action/API invocation. Deny by default; use secure cookies and session rotation/revocation where supported. Never expose confirmation tokens in logs; scope them to a single order, set expiry and prevent caching/referrer leakage on confirmation pages. Validate uploads by actual content and size; prohibit executable uploads. Use provider test credentials only until launch approval. No public admin registration. Validate inputs, uploads, CSRF/origin and rate limits; redact PII and secrets. Keep preview mode clearly marked, test data separate, live ordering disabled until approved food information, pricing, fulfilment, legal policies and payment configuration are verified. Never invent allergen declarations. Use least privilege, backups and tested restores. Maintain ADRs, QA evidence and a roadmap. Taste Skill applies to changed UI; use React Bits only for purposeful motion. Preserve accessibility and reduced motion.

## Progress tracker

- [x] 1 — Storefront preview
- [x] 2.0: Architecture baseline
- [x] 2.1: Database infrastructure
- [ ] 2.2: Catalogue persistence
- [ ] 2.3: Administrator authentication
- [ ] 2.4: Admin shell
- [ ] 2.5: Product management
- [ ] 2.6: Food information
- [ ] 2.7: Product image management
- [ ] 2.8: Authoritative basket validation
- [ ] 2.9: Fulfilment configuration
- [ ] 2.10: Fulfilment scheduling
- [ ] 2.11: Persistent checkout
- [ ] 2.12: Administrative order management
- [ ] 2.13: Production planning
- [ ] 2.14: Production capacity enforcement
- [ ] 2.15: Business settings
- [ ] 2.16: Commerce foundation audit
- [ ] 3.1: Stripe payment integration
- [ ] 3.2: Webhooks and reconciliation
- [ ] 3.3: Payment expiry and recovery
- [ ] 3.4: Refunds
- [ ] 4.1: Durable notification infrastructure
- [ ] 4.2: Transactional email templates
- [ ] 4.3: Notification administration
- [ ] 5.1: Ingredient catalogue
- [ ] 5.2: Recipes and yields
- [ ] 5.3: Purchasing and inventory
- [ ] 5.4: Product costing
- [ ] 5.5: Production worksheets
- [ ] 5.6: Allergen label generation
- [ ] 5.7: Business reporting
- [ ] 6.1: Security and privacy hardening
- [ ] 6.2: Deployment and CI/CD
- [ ] 6.3: Monitoring and disaster recovery
- [ ] 6.4: Real catalogue and configuration
- [ ] 6.5: Launch readiness and release

## Implementation tasks

Each task inherits the execution protocol above. Acceptance criteria are mandatory; do not implement future tasks.

## Task 2.0: Architecture baseline

### Objective and scope
Inspect repository, run baseline checks, reconcile this architecture with actual code, record ADRs and module dependency rules; assess Astryx compatibility and integration strategy without installing it yet.

### Acceptance criteria
Architecture and roadmap updated in the working tree; baseline failures documented and blocking failures resolved or explicitly accepted before proceeding; no functional changes or commits without authorisation.

## Task 2.1: Database infrastructure

### Objective and scope
Configure PostgreSQL Docker Compose, Drizzle, server-only connection, validated environment, migration scripts and isolated test DB. Use an infrastructure-only migration or connectivity probe.

### Acceptance criteria
Fresh setup and migrations verified; integration test passes; no commerce schemas or UI changes.

## Task 2.2: Catalogue persistence

### Objective and scope
Create product, variant and category schemas, constraints and seed data; implement catalogue read service and switch storefront reads to it using appropriate Astro rendering.

### Acceptance criteria
Seeded catalogue matches preview; filtering and PDP work; unpublished products excluded; no admin writes.

## Task 2.3: Administrator authentication

### Objective and scope
Review Better Auth compatibility; checkpoints: scoped Astryx smoke test; authentication and provisioning; protected sign-in UI and negative security tests. Establish the minimal scoped Astryx integration and responsive Astryx sign-in UI; implement secure provisioning, sign-in/out, sessions, route and mutation guards, rate limits and origin/CSRF protections.

### Acceptance criteria
Unauthorized access denied server-side; session expiry and login tested; no public registration; Astryx sign-in passes the responsive internal UI gate and storefront regression checks.

## Task 2.4: Admin shell

### Objective and scope
Build protected responsive layout, navigation and accessible shared controls using Astryx and Taste Skill; establish the reusable internal theme and layout patterns; only link implemented routes.

### Acceptance criteria
Mandatory Astryx and responsive internal UI gate passes; mobile navigation and keyboard workflows work; theme is scoped to internal routes; no fake metrics or CRUD.

## Task 2.5: Product management

### Objective and scope
Implement admin product/category/variant CRUD, pricing in pence, draft/archive and publication rules; audit changes. Checkpoints: category and product draft editing; variant and pricing editing; publication/archive and storefront regression. Test each before continuing.

### Acceptance criteria
Admin edits persist and appear on storefront; historical references protected; demo publication clearly separated from live readiness.

## Task 2.6: Food information

### Objective and scope
Model ingredient declarations and UK 14 allergen categories, intentional vs precautionary declarations and verification status; add admin editing and PDP display. Record approver and approval time; edits to approved food information invalidate approval and block live purchase until reapproved.

### Acceptance criteria
Unverified information clearly marked; live publication/purchase blocked until approved; edits invalidate approval; test direct server-side purchase attempts; no invented declarations.

## Task 2.7: Product image management

### Objective and scope
Add local development storage adapter, production storage contract, authenticated uploads, file validation and image ordering/alt text.

### Acceptance criteria
Invalid uploads rejected; images persist and render; storage setup documented.

## Task 2.8: Authoritative basket validation

### Objective and scope
Resolve stable variant IDs and current prices server-side; issue expiring quotes and report stale or invalid items.

### Acceptance criteria
Tampered prices ignored; changes require confirmation; stale basket tests pass; no order creation.

## Task 2.9: Fulfilment configuration

### Objective and scope
Add configurable collection/delivery/postage methods, fees, minimums and postcode eligibility; admin editing and quote integration.

### Acceptance criteria
Disabled methods unavailable; eligibility and fees tested; no scheduling yet.

## Task 2.10: Fulfilment scheduling

### Objective and scope
Implement slots, blackout dates, notice and cutoffs, Europe/London DST handling and transactional allocation/release primitives.

### Acceptance criteria
Concurrent slot allocations cannot exceed limit; DST and boundary tests pass; no checkout persistence yet.

## Task 2.11: Persistent checkout

### Objective and scope
Coordinate validated quote, fulfilment and order snapshot creation in one transaction; allocate slots; idempotency and scoped confirmation token; test/unpaid orders only. Checkpoints: order schema and snapshot service; transactional allocation and idempotency; checkout UI and confirmation privacy. Revalidate quote and slot at submission; test changed prices and mismatched idempotency payloads.

### Acceptance criteria
Duplicate retries return same order; rollback leaves no partial allocation; confirmation privacy tested; no payments.

## Task 2.12: Administrative order management

### Objective and scope
Build order list/detail, filters, notes, explicit lifecycle transitions and audit history; cancellation releases slots.

### Acceptance criteria
Invalid transitions denied; cancellation idempotent; historical snapshots unchanged; no refunds.

## Task 2.13: Production planning

### Objective and scope
Map variants to production units; aggregate accepted orders by production date; admin daily worksheet and configurable capacity.

### Acceptance criteria
Quantities reconcile with order items; cancelled orders excluded; no enforcement yet.

## Task 2.14: Production capacity enforcement

### Objective and scope
Implement transactional capacity allocation/release and integrate checkout/cancellation; distinguish reserved and confirmed capacity.

### Acceptance criteria
Real concurrent DB tests prevent overselling; rollback and cancellation restore capacity; no payments.

## Task 2.15: Business settings

### Objective and scope
Add global contact and storefront availability configuration (GBP and Europe/London remain fixed); keep module-specific rules in their owners.

### Acceptance criteria
Settings validated and reflected in UI; live mode remains disabled; no duplicate settings ownership.

## Task 2.16: Commerce foundation audit

### Objective and scope
Review module boundaries, migrations, security, concurrency, storefront regressions and admin visual QA; fix scoped defects.

### Acceptance criteria
All mandatory gates pass; unresolved blockers leave task incomplete; no new features; release candidate remains unpaid preview.

## Task 3.1: Stripe payment integration

### Objective and scope
Use Stripe test-mode hosted Checkout; persist attempts, create sessions idempotently outside DB transaction, link orders and reservation deadlines.

### Acceptance criteria
Test session opens with authoritative amount; redirects never mark paid; no live keys or webhook implementation yet.

## Task 3.2: Webhooks and reconciliation

### Objective and scope
Verify raw webhook signatures, deduplicate events, validate provider amount/currency/order, handle out-of-order events and reconcile provider state.

### Acceptance criteria
Replay and invalid signature tests pass; paid state only from verified provider; no live mode.

## Task 3.3: Payment expiry and recovery

### Objective and scope
Add minimal PostgreSQL-backed durable expiry/reconciliation job execution, reservation release, retry and late-success handling with explicit exception workflow. Define how jobs run after restart and in deployment; use safe concurrent claiming, bounded retries and visible failures. No external queue or generic workflow engine.

### Acceptance criteria
Expired attempts release once; late success cannot oversell; restart and race tests pass.

## Task 3.4: Refunds

### Objective and scope
Implement authenticated full/partial refunds with provider idempotency, amount limits, reconciliation and audit.

### Acceptance criteria
Refund retries safe; total cannot exceed captured amount; payment and order states remain separate.

## Task 4.1: Durable notification infrastructure

### Objective and scope
Reuse the durable job execution established in 3.3; add a transactional outbox for notification events, retry/backoff and development email sink; provider adapter. Do not build a second job runner. Document provider idempotency limitations and duplicate-send recovery.

### Acceptance criteria
Restart-safe jobs, duplicate handling and failure visibility tested; no real emails by default.

## Task 4.2: Transactional email templates

### Objective and scope
Create order received, paid, accepted, ready, dispatched and cancelled templates with verified event triggers.

### Acceptance criteria
Templates render and test sink receives correct events; no false payment claims or unnecessary PII.

## Task 4.3: Notification administration

### Objective and scope
Add protected delivery status view, safe retry controls and redacted errors.

### Acceptance criteria
Failed deliveries visible; retries authorized and audited; no duplicate logical jobs.

## Task 5.1: Ingredient catalogue

### Objective and scope
Add ingredient records, units, supplier references and verified allergen metadata; admin editing.

### Acceptance criteria
Units validated; allergen metadata not automatically treated as final product declarations.

## Task 5.2: Recipes and yields

### Objective and scope
Add versioned recipes, ingredient quantities, yields and variant mappings.

### Acceptance criteria
Scaling and unit conversion tested; historical recipe versions retained.

## Task 5.3: Purchasing and inventory

### Objective and scope
Record purchases and stock movements with quantities and costs; derive balances and adjustments.

### Acceptance criteria
Stock ledger reconciles; concurrent adjustments safe; no automatic purchasing.

## Task 5.4: Product costing

### Objective and scope
Calculate recipe ingredient, packaging and configurable overhead costs; show margin against selling price.

### Acceptance criteria
Known fixture calculations reconcile; missing costs flagged; estimates distinguished from actual profit.

## Task 5.5: Production worksheets

### Objective and scope
Generate daily recipe-scaled ingredient and baking requirements from accepted orders.

### Acceptance criteria
Totals reconcile with orders and recipe versions; printable view tested.

## Task 5.6: Allergen label generation

### Objective and scope
Generate printable labels from approved declarations and applicable product/packaging configuration; require business review.

### Acceptance criteria
Unverified labels blocked; layout tested; no claim of legal compliance without review.

## Task 5.7: Business reporting

### Objective and scope
Build read-only order, paid revenue, refunds and estimated margin summaries with date filters.

### Acceptance criteria
Metrics reconcile with source records; unpaid/test orders excluded from revenue; timezone tested.

## Task 6.1: Security and privacy hardening

### Objective and scope
Review auth, CSRF, uploads, secrets, PII, retention, dependencies and customer access; fix verified defects.

### Acceptance criteria
Security tests and findings recorded; legal/privacy approvals identified; no unsupported compliance claim.

## Task 6.2: Deployment and CI/CD

### Objective and scope
Configure Node deployment, managed PostgreSQL/storage, staging, CI checks and controlled migrations; document rollback.

### Acceptance criteria
Staging deployment and smoke tests verified; missing credentials leave deployment verification blocked; no live traffic switch.

## Task 6.3: Monitoring and disaster recovery

### Objective and scope
Add health checks, structured logs, alerting, job failure visibility, backups and restore procedure.

### Acceptance criteria
Restore drill and alert test evidenced; no PII in logs; unavailable infrastructure explicitly reported.

## Task 6.4: Real catalogue and configuration

### Objective and scope
Replace demo content with owner-approved branding, photos, prices, ingredients, allergens and fulfilment settings; verify policies.

### Acceptance criteria
Owner approval evidence recorded; missing data blocks live ordering; never fabricate content.

## Task 6.5: Launch readiness and release

### Objective and scope
Run staging checkout/payment/refund/email and operational tests, review compliance and rollback checklist; prepare release.

### Acceptance criteria
All mandatory gates evidenced; explicit owner approval required before enabling live payments or public ordering. Phase 5 is not a launch prerequisite; any legally required labelling must nevertheless be verified and available through an approved process.

## Progress log

Append one entry after every attempted task, including blocked attempts.

### Entry template
- Task ID and date:
- Status: complete / blocked / in progress
- Summary and changed files:
- Decisions and rationale:
- Commands executed and actual results:
- Acceptance criteria evidence:
- Outstanding issues and next-task prerequisites:
- Next recommended task:

### 2.0 · Architecture baseline · 2026-12-08

- **Status** complete.
- **Summary and changed files.** Updated `IMPLEMENTATION_PLAN.md` and `README.md`, added three decisions in `docs/architecture-decisions.md`, and added approved development tooling in `.prettierrc.json`, `package.json`, `package-lock.json` and `tests/architecture.test.ts`. Storefront source and assets were identical before and after the task.
- **Decisions.** Extend the current Astro and React application in place. Keep client preview code in `src/features` and add concrete server modules as their tasks need them. Use Prettier 3.10.2 and the official Astro plugin 1.1.2, both MIT-licensed and pinned as development dependencies. Format edited files incrementally. Use the existing TypeScript parser and Vitest to check source imports without a separate lint dependency. [Formatter setup](https://docs.astro.build/en/editor-setup/)
- **Commands and results.** On Node 24.23.0 and npm 11.21.3, ran `npm ci`, `npm run check`, `npm test`, `npm run build` and `npm run test:e2e` from fresh temporary copies before and after the approved tooling changes. The final install completed with zero audit findings and an advisory about the existing optional `fsevents` install script. Astro reported zero errors or warnings, Vitest passed 17 tests including five boundary checks, the build generated ten static pages, and Playwright passed 12 tests with 48 screenshots across six routes and eight widths. The generated JavaScript and CSS assets were identical. Of 40 screenshot comparisons outside confirmation, 39 were byte-identical and one differed only in the rasterisation of the native box-size option’s text. Demo order references vary per run.
- **Acceptance evidence.** Ran the existing Taste Skill `gate.mjs --start dist/index.html --root dist --kind product --category "cookies, brownies and treat boxes" --primary "Shop the bakes"` and then `gate.mjs` on the baseline build with the existing waiver. It returned `GATE: PASS`, zero open failures, one waiver and seven warnings. `npm exec -- prettier --check .prettierrc.json tests/architecture.test.ts docs/architecture-decisions.md`, a format-to-stdout check for an existing Astro page, the relative Markdown link and anchor check, and `git diff --check` passed.
- **Outstanding issues and prerequisites.** The shell’s default Node 22.19.0 is below Astro’s declared minimum. Use Node 24 for the next task. Astryx Core, Neutral and CLI 0.7.20 with StyleX 0.19.2 were checked via `npm view` and official documentation. The metadata matches the locked React stack, with SSR, hydration, portal theming and CSS isolation to verify in 2.3. No Astryx packages were installed. Task 2.1 needs Docker Compose, PostgreSQL and an isolated test database. No baseline failure blocks it. The storefront remains a demo.
- **Next recommended task.** 2.1 · Database infrastructure.

### 2.1 · Database infrastructure · 2026-12-08

- **Status** complete.
- **Summary and changed files.** Added `compose.yaml`, `.env.example`, `drizzle.config.ts`, the first migration and generated metadata under `drizzle/`, and server-only connection and environment modules under `src/infrastructure/db/`. Added environment unit tests and a separate Vitest integration suite. Updated npm scripts and lockfile, `.gitignore`, the [local database instructions](README.md#local-database) and this ledger.
- **Decisions.** Use PostgreSQL 16.16 for both Compose services, with loopback bindings and persistent storage for development and separate credentials and temporary storage for tests. Use stable Drizzle ORM 0.45.4 (Apache-2.0), Drizzle Kit 0.31.11 and node-postgres 8.23.1 (both MIT), with matching MIT-licensed `@types/pg`. The pool opens on demand. The baseline SQL runs a probe, and only the Drizzle journal persists. [PostgreSQL support policy](https://www.postgresql.org/support/versioning/) · [Drizzle migrations](https://orm.drizzle.team/docs/migrations)
- **Commands and results.** With Node 24.23.0, ran `docker compose config --quiet` and `docker compose up -d --wait db db-test` on the isolated Colima context. Both services became healthy on PostgreSQL 16.16. Ran `npm ci` in a fresh working copy using the example environment, then verified `npm run db:check`, repeated `npm run db:migrate`, and ran `npm run test:integration` against a fresh test service. The integration test verified the database and role, applied the migrations and checked that rerunning them left the same journal. A `psql` check found one journal entry and zero public tables in each database.
- **Acceptance evidence.** Prettier and `git diff --check` passed. `npm run check` reported zero diagnostics, `npm test` passed 22 tests, `npm run build` generated ten static pages, and `npm run test:e2e` passed 12 tests. All 24 built storefront assets matched Task 2.0 byte for byte. This task changed no UI or commerce schema.
- **Outstanding issues and prerequisites.** `npm audit --omit=dev` reported zero findings. The full audit reported four moderate entries from one esbuild development-server advisory in Drizzle Kit’s older development-only loader. The migration and journal commands do not start that server. Recheck this dependency when upgrading Kit. The task’s Colima profile and containers were stopped after verification, and the development volume was preserved. Task 2.2 needs a running local PostgreSQL service, a validated `DATABASE_URL` and the catalogue schema path added to Drizzle Kit before generating the first application migration. [Development dependency advisory](https://github.com/advisories/GHSA-67mh-4wv8-2f99)
- **Next recommended task.** 2.2 · Catalogue persistence.

## Review and change control

The owner decides business rules, live activation and material architecture changes. Record unresolved decisions rather than inventing requirements. A task may use clearly marked demo defaults only when reversible and safe. Do not implement all possible fulfilment or ordering models merely because they are listed: establish the simplest confirmed model, keep unapproved options disabled, and document deferred alternatives. Before 2.9 confirm the intended fulfilment model; before 2.13 confirm whether capacity is needed and its unit. If unavailable, implement only a minimal demonstration scenario and do not claim commercial readiness. Phase 5 is explicitly optional; launch work takes priority. Review the plan after each phase; change scope only with owner approval.

## Launch policy

Commercial launch requires verified business inputs, food information, payment and fulfilment configuration, privacy and legal review, tested deployment and recovery, and explicit owner approval. No agent may enable live payments or public ordering solely because a checklist is complete.
