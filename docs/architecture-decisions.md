# Architecture decisions

Baseline reviewed 8 December 2026. These decisions record how the current storefront can grow into the modular monolith described in the [implementation plan](../IMPLEMENTATION_PLAN.md).

## ADR 001 · Keep one Astro application

**Accepted.** The Task 2.0 baseline produced ten static HTML pages. Astro serves the layout and browse pages, and React islands handle basket state, purchase controls, checkout and confirmation. Inline browser scripts handle filtering, the gallery and the mobile menu.

Keep the single Astro application and use the official Node adapter in standalone mode. Public storefront routes render on request so catalogue reads and global preview availability/contact settings come from PostgreSQL. Confirmation also renders on request to use the configured shell. The custom 404 renders on request so the product route can rewrite to it. Task 2.1 verified PostgreSQL connectivity independently of storefront rendering. One PostgreSQL database with Drizzle migrations keeps transactions, deployment and recovery in one place. [Astro Node adapter](https://docs.astro.build/en/guides/integrations-guide/node/)

The browser basket stores product slugs, variant IDs and quantities under `abby-bakes:basket:v1`. The basket module resolves saved selections against current catalogue data and issues authoritative quotes. Orders are persisted as unpaid sample orders with immutable snapshots and private confirmation tokens. An optional Stripe test-mode Checkout session is created from that saved snapshot; its return does not alter payment status. Verified payment remains the responsibility of a later webhook task.

## ADR 002 · Extend the existing feature boundaries

**Accepted.** Keep `src/features` for storefront UI, browser state and the demonstration flow. Routes compose views in `src/pages`, shared chrome lives in `src/layouts`, and shared GBP formatting lives in `src/lib/money.ts`. Introduce a flat `src/modules/<domain>` directory when a task delivers a real server capability. Add internal files or folders when the module has enough code to need them.

- Use a public `server.ts` entry for server use cases and a `shared.ts` entry only when the browser needs a contract. Browser code imports browser-safe contracts, UI and pure functions. Keep credentials, database clients and adapters in server-only files or `src/infrastructure`.
- Astro pages, Actions and endpoints call public use cases. Use explicit in-process calls and concrete Drizzle functions. A module writes its own tables, with a shared transaction passed by the orchestrating operation when atomic work crosses module boundaries.
- Keep the server dependency direction acyclic. Checkout coordinates Basket, Fulfilment and Orders. Orders receives the validated purchase snapshot and owns its persistence and lifecycle. Move method ownership to Fulfilment in its scheduled task. The current demo checkout UI imports order submission, which imports checkout validation. Those individual files are acyclic, and the preview relationship stays in `src/features` until persistent checkout replaces it.
- The architecture tests check relative source imports for unresolved code paths, file-level cycles, access to module internals and browser imports that reach server-only code. They cover Astro frontmatter and scripts and conservatively treat ordinary TSX files and public shared contracts as browser entry points. Validation of database ownership and runtime transaction behaviour belongs to integration tests when persistence exists. Extend the import check alongside any new project import aliases. [Architecture tests](../tests/architecture.test.ts)

## ADR 003 · Use Astryx for internal routes

**Accepted.** The Task 2.3 smoke test verified the pinned beta library on the existing Node and Astro toolchain.

| Package or runtime            | Baseline or selected pin   | Compatibility evidence                                                                                             |
| ----------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Node and npm                  | 24.23.0 and 11.21.3 tested | Astro requires Node 22.23.4 or later. Astryx CLI requires 22.13.0 or later. The existing `.nvmrc` selects Node 24. |
| Astro and `@astrojs/react`    | 7.4.14 and 7.0.1 locked    | The Astro React integration accepts React and React DOM 19.                                                        |
| React and React DOM           | 19.3.1 each, locked        | Meets the Astryx Core peer range of 19.0.0 or later.                                                               |
| `@astryxdesign/core`          | 0.7.20 for 2.3             | Core publishes ESM and precompiled CSS, with React, React DOM and StyleX peers.                                    |
| `@astryxdesign/theme-neutral` | 0.7.20 for 2.3             | Matches Core exactly and exposes a prebuilt theme.                                                                 |
| `@stylexjs/stylex`            | 0.19.2 for 2.3             | Meets Core’s `^0.19.0` peer range.                                                                                 |
| `@astryxdesign/cli`           | 0.7.20 for 2.3, dev only   | Matches the selected Core and theme releases.                                                                      |

The selected Astryx and StyleX packages carry MIT licences. Pins are recorded for the smoke test, with the installed package documentation and registry metadata to be checked again before adoption. Keep CLI-generated guidance alongside existing repository instructions. [Astryx Core](https://www.npmjs.com/package/@astryxdesign/core/v/0.7.20) · [Neutral theme](https://www.npmjs.com/package/@astryxdesign/theme-neutral/v/0.7.20) · [CLI](https://www.npmjs.com/package/@astryxdesign/cli/v/0.7.20) · [StyleX](https://www.npmjs.com/package/@stylexjs/stylex/v/0.19.2)

Use Astro routing and small React views under the internal layout, with the documented Theme provider and the precompiled component and theme CSS. The smoke test verified the Vite and Tailwind cascade, internal-only entry assets, server rendering, hydration and modal theming and focus return. The internal layout owns the page reset and the Neutral theme provides the component styles. The beta upgrade and compatibility risks stay with the pinned internal integration. [Astryx styling](https://astryx.atmeta.com/docs/styling-overview) · [Astro React integration](https://docs.astro.build/en/guides/integrations-guide/react/)

The protected workspace uses one Astryx AppShell island. Astro supplies each page's server-rendered content through the layout slot. TopNav provides shared session controls, and SideNav supplies both the desktop rail and the mobile drawer from a single destination list. The admin stylesheet applies Abby Bakes colours and typography around the Neutral theme. Keep operational destinations in the shell's navigation once their routes are implemented. [Astryx layout](https://astryx.atmeta.com/docs/layout)

## ADR 004 · Use Better Auth for administrator identity

**Accepted.** Better Auth 1.7.30 (MIT) supports the locked Drizzle, PostgreSQL, React and Vitest versions. The identity module owns the Drizzle tables generated from the email-and-password configuration. Astro exposes the sign-in form and a protected sign-out endpoint and calls Better Auth in process. It checks the configured origin before either mutation, and only the local provisioning command can create an account. The database stores hashed passwords, session state and rate-limit counters. Sessions expire after eight hours and sign-out revokes them. HTTPS sessions use a host-only Secure, HttpOnly, SameSite Strict cookie scoped to `/admin`. [Better Auth Astro integration](https://better-auth.com/docs/integrations/astro) · [Session management](https://better-auth.com/docs/concepts/session-management) · [Rate limits](https://better-auth.com/docs/concepts/rate-limit)

Astro middleware guards matched administrator routes before page rendering. Workspace routes render on demand and can use the verified account email from request locals. Sign-in and sign-out keep their endpoint-specific checks. Privileged use cases and Astro Actions still enforce authorisation at their own entry points. [Astro middleware](https://docs.astro.build/en/guides/middleware/)

## ADR 005 · Store product images through a bounded storage contract

**Accepted.** Keep ordered image metadata, including alt text and dimensions, on the catalogue product record and in its existing audit trail. The local development adapter writes generated WebP objects under the ignored `var/product-images` directory and serves them from an ID-based route. Uploads check authorization and origin before reading a bounded multipart request, inspect file signatures and decode JPEG, PNG or WebP contents, enforce byte and pixel limits, and re-encode before storage. The admin workflow owns upload, order, alt text and removal.

Use Sharp 0.35.6 (Apache-2.0), which supports the repository’s Node runtime. Production is not configured to accept uploads yet. Its adapter must implement `ProductImageStorage` with durable writes, reads, removal and public URLs before production uploads are enabled. The local filesystem directory and database need separate backups. [Sharp security guidance](https://sharp.pixelplumbing.com/security/) · [Sharp package metadata](https://www.npmjs.com/package/sharp/v/0.35.6)

## ADR 006 · Keep production capacity demonstrative until owner requirements are confirmed

**Accepted for the unpaid preview only.** Capacity uses the worksheet's generic ordered-unit measure and an initial limit of 24 units per Europe/London business date. Checkout reserves units while an order is pending; accepting it moves the allocation from reserved to confirmed; cancellation releases either counter in the same transaction as the order and collection-slot change. Ready and completed orders remain confirmed because their production demand has already been consumed.

Daily limits are editable in the protected Production workspace, are audited, and cannot be lowered below existing allocations. Migration `0012_production_capacity` backfills pending orders as reserved and accepted, ready or completed orders as confirmed. Database row locks and bounded-counter checks prevent concurrent overselling. This limit is a reversible demonstration fixture, not an operational recommendation. The owner must confirm whether production capacity is needed and which real unit and targets to use before commercial ordering.

## ADR 007 · Keep hosted payment sessions test-mode only until verified

**Accepted for test integration.** Use Stripe's hosted Checkout REST endpoint from the server, with a strictly `sk_test_` secret and explicitly configured `SITE_URL`. The payment module derives line items and GBP total from the immutable saved order snapshot, stores a per-order idempotency key and 60-minute expiry, and performs the Stripe request outside the database transaction. It accepts only `cs_test_` sessions from Stripe's hosted domain whose response says `livemode: false`, `status: open`, `payment_status: unpaid`, `currency: gbp` and whose amount matches the saved order.

The app redirects to the returned hosted URL only after the session is persisted. A return to the confirmation route reads the existing private token from same-origin session storage and continues to show the order as unpaid. The return URL never updates payment state. Keep the feature unavailable without both test credentials and a valid site origin. Webhook reconciliation and reservation-expiry handling are separate required tasks before any commercial payment flow. [Stripe Checkout Session API](https://docs.stripe.com/api/checkout/sessions/create)
