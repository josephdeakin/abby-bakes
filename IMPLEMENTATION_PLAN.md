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

The Astro storefront runs on Node and reads the published demo catalogue from PostgreSQL. Customers can browse and filter the sample bakes, choose box sizes, save a basket and complete a simulated guest checkout. Confirmation still reads the demo order from the current tab. Provisioned administrators can sign in through the Astryx workspace to edit categories, products and variants and manage demo publication. Verification is recorded below. Real branding, photography, products, allergens, pricing and fulfilment remain unapproved. Keep live ordering disabled until the launch gates pass.

## Architecture specification

## Baseline and decisions

Preserve the existing Astro storefront, React islands, Tailwind v4, Nano Stores, Zod, Vitest, Playwright and Taste Skill. The homepage adapts a React Bits motion pattern in CSS. Adopt one Node-deployed Astro application and one PostgreSQL database with Drizzle migrations as the server tasks arrive. Keep static prerendering where publication does not require request-time data. Better Auth owns administrator sessions from Task 2.3. Stripe hosted Checkout is the proposed payment boundary. Use S3-compatible storage and a transactional email provider when needed. Use direct in-process calls. [Architecture decisions](docs/architecture-decisions.md)

## Mandatory internal UI design system — Meta Astryx

All non-customer-facing web interfaces, including administrator sign-in, dashboards, catalogue editing, orders, fulfilment, production, inventory, reporting and settings, must use Meta Astryx as their primary component library and be fully responsive. This is a mandatory cross-cutting acceptance criterion for every task introducing or changing internal UI. Customer-facing pages retain the existing bespoke design system, Taste Skill and selective React Bits usage.

Official references: https://github.com/meta/astryx and https://astryx.atmeta.com/. Astryx is currently beta and requires React 19+. The 2.0 review selected package pins and the 2.3 smoke test verified runtime integration before the sign-in UI was built. Extend the verified integration in Task 2.4. Use npm and recheck the setup against installed-version documentation when upgrading. [Astryx compatibility decision](docs/architecture-decisions.md#adr-003--use-astryx-for-internal-routes)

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
- [x] 2.2: Catalogue persistence
- [x] 2.3: Administrator authentication
- [x] 2.4: Admin shell
- [x] 2.5: Product management
- [x] 2.6: Food information
- [x] 2.7: Product image management
- [x] 2.8: Authoritative basket validation
- [x] 2.9: Fulfilment configuration
- [x] 2.10: Fulfilment scheduling
- [x] 2.11: Persistent checkout
- [x] 2.12: Administrative order management
- [x] 2.13: Production planning
- [x] 2.14: Production capacity enforcement
- [x] 2.15: Business settings
- [x] 2.16: Commerce foundation audit
- [ ] 3.1: Stripe payment integration (in progress; awaiting test-mode session verification)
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

### 2.6 · Food information · 2026-12-13

- **Status.** Complete.
- **Summary and changed files.** Added revisioned ingredient and allergen declarations in `catalogue_food_information`, with per-product approval actor, timestamp and private source reference. Added the protected food editor and explicit approval step to the admin catalogue. Product pages show declarations awaiting verification and expose approved declarations only. The catalogue server checks approval for publication and purchase eligibility. The checkout endpoint rejects direct live purchase attempts, and a separate live publication request stays disabled in preview. Updated README guidance, generated migration `0004_catalogue_food_information`, and added PostgreSQL integration and browser coverage.
- **Decisions.** Modelled the 14 UK regulated allergen categories, including separate `contains` and `may contain` declarations and specific cereal and tree-nut details. Store no sample food claims. Approval is tied to the saved revision and the recorded source; a changed declaration or source clears approval in the same transaction. Demo publication remains independent of verified food information, while every live path fails closed. Public pages never receive the private source reference. [Food Standards Agency guidance for food businesses](https://www.gov.uk/government/publications/allergen-guidance-for-food-businesses/allergen-guidance-for-food-businesses) · [FSA best practice on voluntary allergen information](https://www.food.gov.uk/business-guidance/allergen-information-for-non-prepacked-foods-best-practice-voluntary-information)
- **Commands and results.** With Node 24.23.0 and an isolated PostgreSQL 16.16 service, `npm run db:check`, `npm run check` (zero diagnostics), `npm test` (22 tests), `npm run test:integration` (five tests across four files), `npm run build`, `npm run test:e2e -- --workers 2` (17 tests) and `npx astryx doctor --built dist` all passed. A final targeted food editor browser run passed after the approval guidance copy was updated. Prettier and `git diff --check` passed.
- **Acceptance evidence.** Integration coverage verified anonymous and cross-origin denial, revision conflicts, approval metadata, private-source isolation, live publication and direct checkout rejection, mixed baskets, and approval withdrawal after edits. Browser coverage exercised the save and approve workflow, edits after approval, unverified and verified product views, accessibility and touch targets. Reviewed editor captures at 320, 375, 390, 768, 1024 and 1440px and shopper product captures at mobile and desktop widths. No real food declaration was introduced.
- **Outstanding issues and prerequisites.** Product imagery remains sample content pending 2.7 image management and approved bakery assets. Commercial ordering remains disabled until business inputs and launch prerequisites are verified. Task 2.7 can begin using the protected catalogue routes and the existing audit and authorization patterns.
- **Next recommended task.** 2.7 · Product image management.

## Task 2.7: Product image management

### Objective and scope

Add local development storage adapter, production storage contract, authenticated uploads, file validation and image ordering/alt text.

### Acceptance criteria

Invalid uploads rejected; images persist and render; storage setup documented.

### 2.7 · Product image management · 2026-12-13

- **Status.** Complete.
- **Summary and changed files.** Added an Astryx image manager to the protected product workspace with upload, gallery ordering, alt-text editing and removal. Added a bounded multipart upload endpoint and local filesystem adapter under `var/product-images`. Product metadata remains on the catalogue product record and uses the existing audit trail. Added a public WebP read route, the `ProductImageStorage` interface for a future production adapter, and migration-free integration with existing gallery reads. Updated `.env.example`, `.gitignore`, README, ADR 005 and this ledger. Pinned Sharp 0.35.6.
- **Decisions.** Accept JPEG, PNG and WebP only; check signatures and decoded format, cap source files at 8 MB and 40 megapixels, resize to at most 2400px, and re-encode to WebP. Upload checks session and origin before parsing at most 8 MB plus multipart overhead. Use random UUID names and a local directory for development. Production storage remains unavailable until a durable adapter supplies writes, reads, removal and public URLs. This keeps development uploads clearly separate from deployable production assets. [Sharp security guidance](https://sharp.pixelplumbing.com/security/) · [Sharp 0.35.6 package metadata](https://www.npmjs.com/package/sharp/v/0.35.6)
- **Commands and results.** `npm run check` returned zero diagnostics; `npm test` passed 22 tests; `npm run test:integration` passed six PostgreSQL tests across five files; `npm run test:e2e -- --workers 1` passed all 18 tests, including the final responsive image manager workflow; `npm run build`, `npx astryx doctor --built dist`, `npm run db:check`, Prettier and `git diff --check` passed. A two-worker run exposed intermittent timing failures in existing storefront gallery and sign-out browser checks. The gallery passed on isolated rerun; the sign-out test now waits for the native redirect before replaying the session. The final serial run passed. The production dependency audit still reports the nine previously identified moderate advisories in the Astro/SVGO and Drizzle Kit/esbuild chains; it reported none for Sharp.
- **Acceptance evidence.** Real PostgreSQL tests exercised unauthorised and cross-origin denial, malformed and oversized uploads, decoded WebP persistence and serving, failed production adapter configuration, stale image lists, ordering, featured-image preservation, alt-text changes, audit records and file removal. Browser coverage uploaded a generated image, confirmed it rendered on the product page, reordered it with the keyboard, changed its alt text, removed it, verified the empty-gallery and invalid-upload feedback states, and checked no hydration or console errors apart from the expected rejected upload response. Playwright checked the protected route at 320, 375, 390, 768, 1024 and 1440px with axe and 44px targets; storefront responsive regressions passed. Mobile and desktop captures were visually reviewed.
- **Outstanding issues and prerequisites.** The production image-storage adapter and its backup policy must be implemented before production uploads are enabled. Local uploads require backing up both the configured directory and PostgreSQL. Product photography remains unapproved sample material. Task 2.8 can use the existing catalogue reads and preview basket.
- **Next recommended task.** 2.8 · Authoritative basket validation.

## Task 2.8: Authoritative basket validation

### Objective and scope

Resolve stable variant IDs and current prices server-side; issue expiring quotes and report stale or invalid items.

### Acceptance criteria

Tampered prices ignored; changes require confirmation; stale basket tests pass; no order creation.

### 2.8 · Authoritative basket validation · 2026-12-13

- **Status.** Complete.
- **Summary and changed files.** Added the basket quote module, public server entry and `/api/basket/quote/` endpoint. Added the `basket_quotes` migration for expiring, server-priced quote snapshots. Checkout now requests a quote before its existing demo submission, displays an updated line and subtotal review when prices differ, and requires a separate confirmation request. Added PostgreSQL and browser coverage in `tests/basket-quotes.integration.ts` and `tests/storefront.spec.ts`; updated Drizzle configuration and catalogue's public variant resolver.
- **Decisions.** The server accepts only stable product slugs, variant IDs and validated quantities as identity; any submitted price is used only to detect a stale preview and never for calculations. Published products, active categories, unarchived variants and availability are re-read from PostgreSQL. Quotes expire after 15 minutes; pending price reviews expire after five minutes. Confirmation re-resolves the catalogue and returns a new review if the snapshot changed again. Expired records are removed when new quotes are issued. Quotes do not reserve stock or create orders; the existing local demo order continues only after a confirmed quote. Totals beyond the database integer range are rejected.
- **Commands and results.** With Node 24.23.0 and a temporary isolated PostgreSQL 17 container: `npm run db:check`, `npm run check` (zero diagnostics), `npm test` (22 passed), `npm run test:integration` (8 passed across 6 files), `npm run test:e2e -- --workers 1` (19 passed), the focused changed-price browser test (1 passed after final checkout UI edits), `npm run build`, `npx astryx doctor --built dist` (26 pass, zero warnings/failures), Prettier and `git diff --check` passed.
- **Acceptance evidence.** Integration tests tampered with submitted prices, verified the current database price and total in the quote, confirmed user review, changed the database price again during review, rejected sold-out items, and refused an expired quote. A Playwright checkout test changes a price between page render and submission and verifies the customer remains on checkout until confirming the new price. The changed review stays within the viewport at 390px and 1440px; existing responsive route checks passed from 320px through 1920px.
- **Outstanding issues and prerequisites.** Quotes are previews only and reserve no inventory; Task 2.11 must revalidate quotes within its order-creation transaction. Live ordering remains disabled. Unverified food information and fulfilment eligibility remain protected by existing live-checkout gates and later plan tasks.
- **Next recommended task.** 2.9 · Fulfilment configuration.

## Task 2.9: Fulfilment configuration

### Objective and scope

Add configurable collection/delivery/postage methods, fees, minimums and postcode eligibility; admin editing and quote integration.

### Acceptance criteria

Disabled methods unavailable; eligibility and fees tested; no scheduling yet.

### 2.9 · Fulfilment configuration · 2026-12-13

- **Status.** Complete.
- **Summary and changed files.** Added the fulfilment domain with constrained method IDs, PostgreSQL configuration and audit tables, migration `0006_fulfilment_configuration`, read and resolution services, and a protected admin editor. Checkout now loads enabled methods from the database. Basket quotes snapshot the selected method and fee, calculate the server-side total, and revalidate method state, minimum subtotal, fee and postcode eligibility when confirming. Updated demo checkout snapshots, admin navigation, README, browser and integration coverage.
- **Decisions.** The business fulfilment model remains unconfirmed, so the reversible demonstration configuration enables local collection only. Local delivery and UK postage remain disabled, with clearly labelled illustrative fees and an `SW1A` delivery fixture. No sample service term is represented as a real offer. Postcode eligibility compares normalized UK outward codes exactly; an empty list allows all valid UK postcodes. Method changes require the current revision and are recorded in `fulfilment_audit`. No slots, scheduling or live ordering were added.
- **Commands and results.** With Node 24.23.0 and a fresh temporary PostgreSQL database on port 55437: `npm run check` (zero diagnostics), `npm test` (22 passed), `npm run test:integration` (10 passed across 7 files), `npm run test:e2e -- --workers 1` (20 passed), `npm run build`, `npm run db:check`, `npx astryx doctor --built dist` (26 pass, zero warnings/failures), Prettier and `git diff --check` passed.
- **Acceptance evidence.** Integration tests verify admin session and origin protections, revision conflicts, audit events, no-op edits, disabled methods, configured fees, minimum subtotal and exact postcode eligibility. Browser coverage confirms disabled methods are absent by default, configures delivery from the admin, verifies the fee and minimum in checkout, rejects an ineligible postcode, and completes an eligible simulated order. Responsive visual checks passed from 320px through 1920px; the admin editor was reviewed at 390px and 1440px.
- **Outstanding issues and prerequisites.** The owner must confirm actual collection, delivery and postage services, fees, minimums and eligible areas before enabling them for real customers. Current settings are preview fixtures and live ordering remains disabled. Scheduling is deferred to Task 2.10.
- **Next recommended task.** 2.10 · Fulfilment scheduling.

## Task 2.10: Fulfilment scheduling

### Objective and scope

Implement slots, blackout dates, notice and cutoffs, Europe/London DST handling and transactional allocation/release primitives.

### Acceptance criteria

Concurrent slot allocations cannot exceed limit; DST and boundary tests pass; no checkout persistence yet.

### 2.10 · Fulfilment scheduling · 2026-12-13

- **Status.** Complete.
- **Summary and changed files.** Added schedule settings, business-date blackouts, London-local slots with UTC instants, and reservation/allocation tables in migrations `0007_fulfilment_scheduling` and `0008_fulfilment_scheduling_indexes`. The fulfilment domain now creates non-overlapping slots, lists bookable slots, applies notice/cutoff/horizon and blackout rules, allocates capacity under database locks, and supports idempotent retry and one-time release. Protected schedule and blackout mutations write to the fulfilment audit trail.
- **Decisions.** Seeded preview policy is 24 hours’ minimum notice, a two-hour cutoff, 60 days ahead and eight places per slot. These are demonstration defaults only; no future collection slots are seeded until the scheduling flow is added in 2.11. Wall-clock slot times use `Europe/London`; nonexistent spring-change times and ambiguous autumn-change times are rejected instead of silently shifted. Checkout selection and order creation remain for 2.11.
- **Commands and results.** With Node 24.23.0 and a fresh temporary PostgreSQL 16 database: `npm run check` (zero diagnostics), `npm test` (25 passed), `npm run test:integration` (11 passed across 8 files), `npm run test:e2e -- --workers 1` (20 passed), `npm run build`, `npm run db:check`, `npx astryx doctor --built dist` (26 pass, zero warnings/failures), Prettier and `git diff --check` passed.
- **Acceptance evidence.** The PostgreSQL concurrency test raced twelve distinct reservations against a one-place slot and observed exactly one allocation. It also verified slot listing against blackouts, idempotent retry, mismatched-key rejection, and idempotent release. Unit tests checked winter/summer UTC conversion, spring gaps, autumn ambiguity, London business-date rollover, notice boundaries, blackouts and capacity limits.
- **Outstanding issues and prerequisites.** The owner must confirm real notice, cutoff, horizon, capacity and collection times before a real schedule is published. No checkout or durable order creation is part of this task.
- **Next recommended task.** 2.11 · Persistent checkout.

## Task 2.11: Persistent checkout

### Objective and scope

Coordinate validated quote, fulfilment and order snapshot creation in one transaction; allocate slots; idempotency and scoped confirmation token; test/unpaid orders only. Checkpoints: order schema and snapshot service; transactional allocation and idempotency; checkout UI and confirmation privacy. Revalidate quote and slot at submission; test changed prices and mismatched idempotency payloads.

### Acceptance criteria

Duplicate retries return same order; rollback leaves no partial allocation; confirmation privacy tested; no payments.

### 2.11 · Persistent checkout · 2026-12-13

- **Status.** Complete.
- **Summary and changed files.** Added immutable order and idempotency records in migrations `0009_persistent_orders` and `0010_order_module_boundary`. Checkout now locks and revalidates the confirmed quote, current catalogue rows, fulfilment settings and selected slot in one PostgreSQL transaction. The transaction allocates slot capacity, saves the test order snapshot and binds the request key. The checkout UI selects a time, posts only the quote ID and customer details, then redirects to a token-scoped confirmation page. Updated the checkout schema ownership, API routes, visual QA screenshots, README and regression tests.
- **Decisions.** Orders are marked `pending` and `unpaid`, use `AB-TEST-…` references, and never trigger payment, email or fulfilment. The migration seeds a clearly labelled 30-day daily sample schedule from 10:00 to 12:00 Europe/London; collection is enabled, while local delivery and postage remain disabled. A 256-bit random confirmation token is returned to the customer; only its SHA-256 hash is stored, and the confirmation API looks up the order by that hash with `no-store` and `no-referrer` protections. Idempotency keys are locked transactionally and bound to a hash of the quote, slot, customer details and token. Contact details are stored only in the database snapshot, not browser storage. Cross-module reads and writes go through public server entries.
- **Commands and results.** With Node 24.23.0 and a fresh temporary PostgreSQL 16 database: `npm run check` (zero diagnostics), `npm test` (25 passed), `npm run test:integration` (12 passed across 9 files), `npm run test:e2e -- --workers 1` (20 passed), `npm run build`, `npm run db:check`, `npx astryx doctor --built dist` (26 pass, zero warnings/failures), Prettier and `git diff --check` passed.
- **Acceptance evidence.** PostgreSQL integration coverage changes a product price after quote confirmation and verifies no order is created; retries the same request concurrently and gets one order/reference; rejects a changed payload on the same key; forces an insert failure after slot allocation and verifies the counter rolls back; verifies confirmation lookup succeeds only for the private token and stores only the token hash. Browser coverage completes sample checkout, reloads its token-scoped confirmation, checks an unrelated token receives no customer details, and passes the price-review flow. Responsive storefront checks passed at 320–1920px; updated checkout and confirmation captures were reviewed at 390px and 1440px.
- **Outstanding issues and prerequisites.** Schedule times and service terms are sample fixtures, and all created orders are unpaid tests with no operational order management. Confirm business collection times and fulfilment rules; add order administration and lifecycle transitions in 2.12. Payment, email, data-retention policy and live ordering remain out of scope.
- **Next recommended task.** 2.12 · Administrative order management.

## Task 2.12: Administrative order management

### Objective and scope

Build order list/detail, filters, notes, explicit lifecycle transitions and audit history; cancellation releases slots.

### Acceptance criteria

Invalid transitions denied; cancellation idempotent; historical snapshots unchanged; no refunds.

### 2.12 · Administrative order management · 2026-12-13

- **Status.** Complete.
- **Summary and changed files.** Added the order lifecycle event migration `0011_order_operations`, protected admin order list and detail routes, search and filters, internal notes, transition actions, and a transactionally coupled slot release on cancellation. Added order operation use cases and browser-safe status contracts in the orders module, the Orders navigation item, integration and browser coverage, and README documentation.
- **Decisions.** Kept the original order snapshot immutable and stored notes and status changes as append-only events. Permitted pending → accepted/cancelled, accepted → ready/cancelled and ready → completed/cancelled. Concurrent cancellation is idempotent. Dates in filters use Europe/London; status operations do not trigger payment, email or fulfilment. Orders remain sample and unpaid.
- **Commands and results.** With Node 24.23.0 and the isolated PostgreSQL 16.16 test database, `npm run check` returned zero diagnostics, `npm test` passed 25 tests, `npm run test:integration` passed 13 tests across 10 files, `npm run test:e2e -- --workers 1` passed 21 tests, `npm run build`, `npm run db:check`, `npx astryx doctor --built dist` (26 pass, zero warnings/failures), Prettier and `git diff --check` passed.
- **Acceptance evidence.** PostgreSQL tests covered denied and cross-origin operations, invalid transitions, event/audit validation, lifecycle completion, immutable snapshots, London date boundaries and concurrent idempotent cancellation with allocation release. Browser tests created and cancelled a sample order, searched and filtered it, saved a note by keyboard, and checked empty and invalid-filter states. Responsive checks, axe, keyboard workflow and 44px targets passed at 320, 375, 390, 768, 1024 and 1440px. A browser-test cleanup bug discovered on the first full run was fixed to use its isolated test connection; the rerun passed all 21 tests.
- **Outstanding issues and prerequisites.** Business capacity need and its production unit are not specified. Per the review rule below, task 2.13 will use only an explicitly labelled demonstration worksheet and will not claim commercial readiness. Capacity enforcement must remain tied to this illustrative unit until the owner confirms real requirements. Payments, refunds, notifications, retention and live fulfilment remain out of scope.
- **Next recommended task.** 2.13 · Production planning.

## Task 2.13: Production planning

### Objective and scope

Map variants to production units; aggregate accepted orders by production date; admin daily worksheet and configurable capacity.

### Acceptance criteria

Quantities reconcile with order items; cancelled orders excluded; no enforcement yet.

### 2.13 · Production planning · 2026-12-13

- **Status.** Complete as the minimal demonstration scenario required by the review rule; commercial production requirements remain unconfirmed.
- **Summary and changed files.** Added a protected daily worksheet at `/admin/production/`, an Orders module read for accepted production lines, and a small Production module that aggregates quantities by product variant and fulfilment business date. Added the Production navigation item, responsive Astryx table/list views, integration and browser coverage, and README notes.
- **Decisions.** Count each order line quantity as one generic “ordered unit” for the demonstration. Do not infer piece counts, recipes, yields, staffing or production capacity from variant labels. Read accepted orders only; cancelled, pending, ready, completed and other-date orders are excluded. No customer details appear in the worksheet. Capacity configuration is deferred until the owner confirms whether it is needed and the operational unit.
- **Commands and results.** With Node 24.23.0 and the isolated PostgreSQL 16.16 test database, `npm run check` returned zero diagnostics, `npm test` passed 25 tests, `npm run test:integration` passed 14 tests across 10 files, and the targeted protected browser workflow passed (`npm run test:e2e -- --workers 1 --project admin --no-deps tests/admin-production.spec.ts`). `npm run build`, `npm run db:check`, `npx astryx doctor --built dist` (26 pass, zero warnings/failures), Prettier and `git diff --check` passed.
- **Acceptance evidence.** PostgreSQL tests aggregate two accepted order lines to five ordered units and exclude a cancelled order and an accepted order on another date; unauthorised reads and invalid dates are rejected. Browser coverage checks keyboard date filtering, populated, empty and invalid-date states, all six required widths, axe, minimum target sizes and absence of overflow. Reviewed 320px and 1440px captures.
- **Outstanding issues and next-task prerequisites.** No owner decision sets a real production unit or capacity requirement. Task 2.14 adds an explicitly labelled, reversible demonstration limit; the worksheet and limit do not indicate commercial readiness. Replace the illustrative unit and limit only after the owner confirms real requirements.
- **Next recommended task.** 2.14 · Production capacity enforcement.

## Task 2.14: Production capacity enforcement

### Objective and scope

Implement transactional capacity allocation/release and integrate checkout/cancellation; distinguish reserved and confirmed capacity.

### Acceptance criteria

Real concurrent DB tests prevent overselling; rollback and cancellation restore capacity; no payments.

### 2.14 · Production capacity enforcement · 2026-12-13

- **Status.** Complete as the reversible demonstration scenario allowed by the review rule; commercial capacity requirements remain unconfirmed.
- **Summary and changed files.** Added migration `0012_production_capacity` and the Production capacity tables, transaction helpers, admin limit form and protected mutation endpoint. Checkout now reserves daily production units in its order transaction. Pending orders count as reserved; acceptance moves units to confirmed; cancellation releases the matching counter in the same transaction as status and fulfilment-slot changes. Limits are audited and cannot be set below active allocations. Updated the orders and production modules, Drizzle config, README, architecture decisions, integration fixtures and responsive browser coverage.
- **Decisions.** Use the worksheet's generic ordered-unit measure and a clearly labelled initial demonstration limit of 24 per Europe/London business date. Do not present it as a recipe yield or real capacity target. Ready and completed orders remain confirmed because their production demand has already been consumed. Capacity changes are origin-checked, session-authorised and recorded in an append-only audit table. Existing pending orders are backfilled as reserved; accepted, ready and completed orders as confirmed. No payment handling was added.
- **Commands and results.** On Node 24.23.0 and a clean isolated PostgreSQL 16.16 test database, `npm run db:migrate` applied migration 0012 successfully; `npm run db:check` passed. `npm run check` returned zero diagnostics, `npm test` passed 25 tests, `npm run test:integration` passed 15 tests across 11 files, and `npm run test:e2e -- --workers 1` passed all 22 tests. `npm run build`, `npx astryx doctor --built dist` (26 pass, zero warnings/failures), Prettier and `git diff --check` passed.
- **Acceptance evidence.** Real PostgreSQL integration raced two 16-unit reservations against the 24-unit daily limit and permitted exactly one. A forced transaction rollback restored reserved counters; acceptance moved units from reserved to confirmed; cancellation returned both counters to zero and repeated release remained idempotent. Tests rejected a capacity reduction below allocated units, denied a cross-origin change, and verified checkout returns a capacity error without creating an order or retaining the collection-slot increment. Browser checks saved a daily limit, tested status feedback, and checked the worksheet at six widths with axe, keyboard form submission, 44px targets and no overflow. Reviewed 320px and 1440px captures.
- **Outstanding issues and next-task prerequisites.** The 24-unit default and ordered-unit measure are demonstration fixtures only. The owner must confirm whether production capacity is needed and the real unit and daily targets before commercial ordering. Orders remain unpaid and live ordering remains disabled.
- **Next recommended task.** 2.15 · Business settings.

## Task 2.15: Business settings

### Objective and scope

Add global contact and storefront availability configuration (GBP and Europe/London remain fixed); keep module-specific rules in their owners.

### Acceptance criteria

Settings validated and reflected in UI; live mode remains disabled; no duplicate settings ownership.

### 2.15 · Business settings · 2026-12-13

- **Status.** Complete for preview operation. Verified business contact details remain an owner input; none were invented.
- **Summary and changed files.** Added the singleton `business_settings` table and migration `0013_business_settings`, a validated settings module, protected Astryx admin page and mutation route, and public footer rendering for configured contact information. The storefront availability setting is visible across public routes and enforced by basket quote and order creation. Updated the protected admin navigation, storefront layout, confirmation route rendering mode, README and browser/unit coverage.
- **Decisions.** Leave email, phone and public address unset until verified. Validate contact values at the server boundary and keep output escaped. Default availability preserves the existing preview workflow; pausing it blocks new quotes and sample orders. Retries for an already-created idempotent order still return its existing result. This switch cannot enable live ordering, payments or email. GBP, Europe/London, and fulfilment, catalogue and production rules remain with their current owners.
- **Commands and results.** Applied migration 0013 to the isolated PostgreSQL test database. `npm run check` returned zero diagnostics, `npm test` passed 27 tests, `npm run test:integration` passed 15 tests across 11 files, and the full `npm run test:e2e -- --workers 1` passed all 22 tests. `npm run build`, `npm run db:check`, `npm audit --audit-level=low` (zero findings), `npx astryx doctor --built dist` (26 passes, zero warnings/failures), Prettier and `git diff --check` passed.
- **Acceptance evidence.** The admin browser workflow saves a verified-format email and paused availability, confirms the public footer link and paused notice, and verifies the quote endpoint returns 409. Unit validation covers malformed email and phone, control characters, empty optional contact fields and non-boolean availability. Existing live checkout rejection remains unchanged.
- **Outstanding issues and next-task prerequisites.** Owner must supply verified contact information before it is shown publicly. Availability pauses this demonstration storefront only; live selling remains disabled.
- **Next recommended task.** 2.16 · Commerce foundation audit.

## Task 2.16: Commerce foundation audit

### Objective and scope

Review module boundaries, migrations, security, concurrency, storefront regressions and admin visual QA; fix scoped defects.

### Acceptance criteria

All mandatory gates pass; unresolved blockers leave task incomplete; no new features; release candidate remains unpaid preview.

### 2.16 · Commerce foundation audit · 2026-12-13

- **Status.** Complete for the unpaid preview release candidate.
- **Review.** Checked module import boundaries, migration generation and application, authorization and origin guards, PostgreSQL transaction and concurrency coverage, storefront regression pages and admin responsive workflows. The existing architecture boundary suite passes. Migrations 0001–0013 apply to a clean isolated PostgreSQL database; Drizzle reports a consistent journal. The settings and production screens are exercised at 320, 375, 390, 768, 1024 and 1440px with axe and target-size checks; the storefront suite covers 320–1920px.
- **Finding and fix.** `npm audit` identified nine moderate transitive findings: `css-what` through SVGO and an old nested `esbuild` through Drizzle Kit. Added narrowly scoped npm overrides to `css-what@8.1.x` and the Drizzle Kit subtree's `esbuild@0.25.x`. The resulting full dependency audit reports zero vulnerabilities. No broad dependency upgrade or application feature was added.
- **Commands and results.** Clean-database `npm run db:migrate` and `npm run test:integration` passed (15 tests across 11 files). `npm run test:e2e -- --workers 1` passed all 22 tests. `npm run check` returned zero diagnostics, `npm test` passed 27 tests, `npm run db:check`, `npm run build`, `npm audit --audit-level=low`, Prettier, `npx astryx doctor --built dist` (26 pass, zero warnings/failures) and `git diff --check` all passed.
- **Remaining release boundaries.** The storefront remains an unpaid preview. Verified business contact details, real catalogue and food records, fulfilment terms, payment-provider credentials, deployment infrastructure and owner launch approval remain future task prerequisites; none was fabricated or enabled by this audit.
- **Next task.** 3.1 · Stripe payment integration. Implement only the provider's test mode and keep production payment activation impossible by default.

## Task 3.1: Stripe payment integration

### Objective and scope

Use Stripe test-mode hosted Checkout; persist attempts, create sessions idempotently outside DB transaction, link orders and reservation deadlines.

### Acceptance criteria

Test session opens with authoritative amount; redirects never mark paid; no live keys or webhook implementation yet.

### 3.1 · Stripe payment integration · in progress · 2026-12-13

- **Implementation.** Added `stripe_payment_attempts` migration 0014, strict `sk_test_` and HTTPS `SITE_URL` configuration, server-priced Checkout Session creation from the immutable order snapshot, persisted idempotency key and 60-minute deadline, fixed GBP currency/card-only method, and redirect to Stripe's returned hosted URL. Session creation is outside the order transaction and times out after ten seconds. The hosted return requires the returned session ID to match the ID saved in same-origin session storage; it displays the order as unpaid and never treats a redirect as payment evidence. With no configured test key and origin, the existing sample-order flow remains active.
- **Safety checks.** Provider responses must contain a `cs_test_` ID, hosted Stripe URL, GBP currency, matching authoritative total, `livemode: false`, and an open unpaid session. `sk_live_` values never activate the feature. No webhook or expiry runner is implemented; those belong to 3.2 and 3.3.
- **Verification so far.** Applied migration 0014 to a clean isolated PostgreSQL database. `npm run check` returned zero diagnostics, `npm test` passed 29 tests, `npm run test:integration` passed 15 tests across 11 files, and `npm run test:e2e -- --workers 1` passed all 22 tests with Stripe unavailable (the unpaid preview path). Drizzle migration check, Prettier and the full dependency audit passed. Unit validation rejects live/restricted keys and non-test or off-origin sessions. A PostgreSQL integration fixture injects a Stripe API response and checks the server-generated 1500p GBP line item, customer email, expiry, idempotency header, saved session reuse, and unchanged `unpaid` order status. Browser coverage checks that the confirmation token is usable only with the matching test session ID and that the order remains unpaid on return. The real Checkout Session cannot yet be verified because `STRIPE_SECRET_KEY` is absent and no `.env` exists. The task remains incomplete until a test-mode key is configured and an actual Stripe Checkout session opens.
- **Official API reference.** Stripe's current API documents session creation, line items, the returned hosted URL and a session expiry between 30 minutes and 24 hours. The implementation uses 60 minutes. [Create a Checkout Session](https://docs.stripe.com/api/checkout/sessions/create).
- **Next task.** Complete the configured Stripe test-session check, then proceed to 3.2.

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

### 2.2 · Catalogue persistence · 2026-12-12

- **Status** complete.
- **Summary and changed files.** Verified the existing catalogue implementation in `73603ff`. Migration `drizzle/0001_catalogue.sql` adds categories, products and variants with foreign keys, integer-pence prices and a draft default for products. `src/modules/catalogue/` owns the schema, demo seed and published reads. Astro uses those reads for the homepage, shop, product pages, basket and checkout. This session updated `playwright.config.ts` and this ledger.
- **Decision.** Playwright now probes the prerendered confirmation route for server readiness. It starts the web server before global setup migrates and seeds PostgreSQL, so probing the database-backed homepage made a fresh test database a startup blocker.
- **Commands and results.** With Node 24.23.0 and npm 11.21.3, `npm run db:check`, `npm run db:migrate` and two consecutive `npm run db:seed` runs passed. `npm run check` returned zero diagnostics and `npm test` passed 22 tests. `npm run test:e2e -- --workers 2` passed 13 tests against a disposable PostgreSQL 16.16 instance confirmed to have no catalogue tables before startup. `npm run test:integration` passed two tests on that instance. `npm run build` succeeded with the database environment variables unset. HTTP smoke checks of the built server returned 200 on all six primary routes and 404 for an unknown product.
- **Acceptance evidence.** A direct comparison with the pre-database fixtures matched all four demo products, categories, images, variant IDs, prices and availability. Integration tests verified seed reruns preserve publication settings. Browser tests covered category filtering, sort and back navigation, product galleries, variant pricing and draft exclusion from the homepage, shop and direct product URLs. Catalogue writes are limited to the demo seed and test fixtures. Playwright captured 48 screenshots across six routes at eight widths from 320px to 1920px. Visual review and automated layout and accessibility checks passed. The Taste Skill homepage gate recorded zero open failures and seven warnings with the existing split-hero waiver for the single-product image rule.
- **Outstanding issues and prerequisites.** Prettier passed for the changed Playwright config, catalogue module and database test helpers. A broader format check initially flagged 18 files from the existing implementation. This task formatted the Playwright config and left the other 17 alone. `git diff --check` passed. Task 2.3 starts with Better Auth compatibility and the scoped Astryx smoke test. It needs the isolated PostgreSQL test service and the mandatory responsive sign-in checks.
- **Next recommended task.** 2.3 · Administrator authentication.

### 2.3 · Administrator authentication · 2026-12-12

- **Status** complete.
- **Summary and changed files.** Added the identity module, generated schema and migration `0002_administrator_identity`, private `admin:provision` command, sign-in and sign-out routes, and protected account page. The internal Astro layout and React views use the pinned Astryx provider and precompiled CSS. The Astryx CLI appended its guidance to `AGENTS.md` and generated `src/astryx-themes.ts`. Updated the manifests, environment example, database and test configuration, README and ADRs. Added PostgreSQL integration tests and browser coverage for administrator workflows.
- **Decisions.** Use Better Auth 1.7.30 with the existing Drizzle adapter and keep only the app's two authentication mutations publicly reachable. Provisioning takes passwords from standard input and hashes them before opening the database transaction. The session cookie is scoped to `/admin`, with HTTPS required outside loopback. Sessions expire after eight hours and sign-out revokes them. Both mutations check the exact configured browser origin. The PostgreSQL rate limiter applies five sign-in attempts per client IP per minute. The browser enhances the native sign-in form with loading and focused error feedback.
- **Compatibility and commands.** Installed the plan's Astryx pins and Better Auth 1.7.30. Verified the official CLI component APIs and generated the initial identity schema with `auth@1.7.30 generate`. The temporary production smoke test passed server rendering, hydration, native modal theming and focus return, Tailwind coexistence and storefront asset isolation. Ran `npm run db:generate -- --name administrator_identity`, `npm run db:check`, Prettier for the edited application and test files, and `git diff --check`. `npm run check` returned zero diagnostics, `npm test` passed 22 tests, `npm run test:integration` passed three PostgreSQL tests, `npm run test:e2e -- --workers 2` passed 15 tests, `npm run build` passed with auth and database environment variables unset, and `npx astryx doctor --built dist` passed with zero failures.
- **Acceptance evidence.** PostgreSQL tests covered concurrent provisioning, hashed passwords, unauthorised and cross-origin mutations, HTTPS cookie attributes, expiry and concurrent rate limiting. Browser tests covered missing registration, direct mutation guards, invalid credentials, sign-in, sign-out and rejection of a revoked cookie. Reviewed signed-out and account screenshots at 320, 375, 390, 768, 1024 and 1440px plus mobile loading and error states. Axe, focus and 44px target checks passed without horizontal overflow or browser errors apart from the expected HTTP error for a failed login. The final storefront regression suite passed. A built-server browser smoke test verified sign-in and sign-out with JavaScript enabled and disabled.
- **Outstanding issues and prerequisites.** Taste Skill's standalone layout checker crashed. Its screenshot tool captured all six sign-in widths, and the Playwright responsive gate supplied automated layout and interaction coverage. The dependency audit still reports moderate findings in the existing Astro/SVGO and Drizzle Kit/esbuild chains, with zero high or critical findings. The eventual reverse proxy needs a trusted client-address boundary before relying on per-client rate limits behind it. Task 2.4 can build the responsive navigation and shell on the protected `/admin/` entry, the existing identity guard and the scoped Astryx provider.
- **Next recommended task.** 2.4 · Admin shell.

### 2.4 · Admin shell · 2026-12-12

- **Status** complete.
- **Summary and changed files.** Added the reusable Astryx workspace and protected Account route. Updated the shared Astro admin layout, admin stylesheet, existing Home route, browser tests, README and architecture decisions. Replaced the original standalone account view. `src/middleware.ts` checks the matched server route before rendering workspace pages and applies the existing private-response headers. The account view reads the verified email from request locals.
- **Decisions.** Use Astryx AppShell, TopNav and SideNav for the desktop rail, mobile drawer, skip link and shared sign-out control. Both navigation layouts use one list of implemented destinations. Astro renders each page's content into the shell. The Neutral component theme is paired with Abby Bakes typography and colours under the admin layout. Sign-in and sign-out retain their own endpoint checks, and further privileged mutations need their own authorisation checks.
- **Commands and results.** Used the installed Astryx CLI layout and component documentation. `npm run check` reported zero diagnostics, `npm test` passed 22 tests, `npm run test:integration` passed three tests, `npm run test:e2e -- --workers 2` passed 15 tests, and `npm run build`, `npx astryx doctor --built dist`, Prettier and `git diff --check` passed. Used a disposable PostgreSQL 16.16 database for verification. A standalone production smoke test confirmed direct requests to both workspace pages redirect without a session, signed-in requests return content with `Cache-Control: no-store`, and storefront HTML has no Astryx entry references.
- **Acceptance evidence.** Browser tests verified navigation links and selected states, skip-link focus, keyboard travel into and through the drawer, Escape and focus return, sign-out, rejection of a revoked cookie and direct access protection including an encoded Account URL. The integration suite also covered session expiry. Checked sign-in and both workspace pages at 320, 375, 390, 768, 1024 and 1440px. Reviewed Playwright captures of both workspace pages at all six widths and the open drawer at the three mobile widths. Target sizes, responsive layout, axe checks and storefront regressions passed. The selected navigation text has a contrast ratio of 7.60:1 against its cream surface.
- **Visual verification.** Reviewed 12 additional captures of the built Home and Account pages at the six required widths with Taste Skill's screenshot tool. A temporary loopback QA proxy supplied the disposable test session to the two protected GET routes during capture.
- **Next recommended task.** 2.5 · Product management. Use the protected layout for catalogue editing routes and retain per-mutation authorisation. Add catalogue links when the routes are implemented.

### 2.5 · Product management · 2026-12-12

- **Status** complete.
- **Summary and changed files.** Added the protected Astryx catalogue list, category editor, product creation and editing screens, variant forms and demo publication controls. Added the catalogue write service, its origin and session guard, archive fields and append-only audit records in migration `0003_catalogue_management`. Updated storefront queries, the workspace sidebar, Playwright configuration and local documentation.
- **Decisions.** Category, product and variant IDs stay fixed, and archiving retains the underlying rows. Category archive checks its active product references. Product row locks serialize variant changes and publication, and each successful mutation writes its before-and-after audit record in the same transaction. The editor converts GBP input to integer pence. Demo publication requires an existing sample gallery and an active variant. Checkout remains simulated.
- **Commands and results.** `npm run db:generate -- --name catalogue_management`, `npm run db:check`, `npm run check`, `npm test` (22 tests), `npm run test:integration` (four PostgreSQL tests), `npm run test:e2e -- --workers 2 --output test-results/catalogue-final` (16 browser tests), `npm run build`, `npx astryx doctor --built dist`, Prettier and `git diff --check` passed. Used a disposable PostgreSQL 16.16 service. The browser suite verifies the storefront before running admin publication tests against its shared test catalogue. Built-server checks confirmed the four protected routes require a session and return `Cache-Control: no-store` after sign-in. Storefront HTML contained no admin entry assets.
- **Acceptance evidence.** Verified category creation and rename, draft creation and editing, GBP precision, variant availability and restoration, publication, return to draft and archiving. A targeted mobile rerun checked keyboard interaction, confirmed a saved price change on an already-published product and verified that archiving it makes the shop URL return 404. PostgreSQL integration tests confirmed denied anonymous and cross-origin writes, transactional audit records, category archive versus product assignment, and rejection of simultaneous requests that would otherwise archive the final active variant. Playwright checked and captured all four admin catalogue routes at 320, 375, 390, 768, 1024 and 1440px. Touch targets, overflow, axe, loading and focused error feedback checks passed.
- **Visual verification.** Reviewed eight Taste Skill captures of the built catalogue routes at 390px and 1440px, in addition to the six-width Playwright captures. The mobile name-wrapping change initially broke server rendering when Astro markup was passed as a React prop. The list now renders its labels inside React, and the rerun confirmed both server rendering and full product names at 320px.
- **Next recommended task.** 2.6 · Food information. Extend the existing product editor and publication checks to handle verified declarations and live readiness. The gallery selector uses demo fixtures, with image management scheduled for 2.7.

## Review and change control

The owner decides business rules, live activation and material architecture changes. Record unresolved decisions rather than inventing requirements. A task may use clearly marked demo defaults only when reversible and safe. Do not implement all possible fulfilment or ordering models merely because they are listed: establish the simplest confirmed model, keep unapproved options disabled, and document deferred alternatives. Before 2.9 confirm the intended fulfilment model; before 2.13 confirm whether capacity is needed and its unit. If unavailable, implement only a minimal demonstration scenario and do not claim commercial readiness. Phase 5 is explicitly optional; launch work takes priority. Review the plan after each phase; change scope only with owner approval.

## Launch policy

Commercial launch requires verified business inputs, food information, payment and fulfilment configuration, privacy and legal review, tested deployment and recovery, and explicit owner approval. No agent may enable live payments or public ordering solely because a checklist is complete.
