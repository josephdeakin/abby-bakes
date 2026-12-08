# Architecture decisions

Baseline reviewed 8 December 2026. These decisions record how the current storefront can grow into the modular monolith described in the [implementation plan](../IMPLEMENTATION_PLAN.md).

## ADR 001 · Keep one Astro application

**Accepted.** The current build produces ten static HTML pages, including four product pages and the 404 page. Astro serves the layout and browse pages, and React islands handle basket state, purchase controls, checkout and confirmation. Inline browser scripts handle filtering, the gallery and the mobile menu. The Astro configuration has no Node adapter, database or server endpoints today.

Keep the single Astro application and use the official Node adapter in standalone mode when the first task needs request-time rendering. Keep static pages prerendered where they can rebuild with their data. With database-backed merchandising in 2.2, select request-time rendering for pages that must reflect publication changes without a redeploy. Check the homepage, shop listing and product details together because they all read the catalogue. Task 2.1 can verify PostgreSQL connectivity independently of storefront rendering. One PostgreSQL database with Drizzle migrations supports cross-module transactions and keeps deployment and recovery straightforward. [Astro Node adapter](https://docs.astro.build/en/guides/integrations-guide/node/)

The preview basket stores product slugs, variant IDs and quantities under `abby-bakes:basket:v1`. The simulated order is a tab-local `abby-bakes:demo-order:v1` snapshot created from fixtures and saved with the demo contact fields. Neither storage mechanism establishes an authoritative quote, paid order or durable record. Keep previews clearly marked and use sample contact details. Preserve stable fixture identifiers or explicitly handle old saved baskets when server-backed catalogue and pricing arrive.

## ADR 002 · Extend the existing feature boundaries

**Accepted.** Keep `src/features` for storefront UI, browser state and the demonstration flow. Routes compose views in `src/pages`, shared chrome lives in `src/layouts`, and shared GBP formatting lives in `src/lib/money.ts`. Introduce a flat `src/modules/<domain>` directory when a task delivers a real server capability. Add internal files or folders when the module has enough code to need them.

- Use a public `server.ts` entry for server use cases and a `shared.ts` entry only when the browser needs a contract. Browser code imports browser-safe contracts, UI and pure functions. Keep credentials, database clients and adapters in server-only files or `src/infrastructure`.
- Astro pages, Actions and endpoints call public use cases. Use explicit in-process calls and concrete Drizzle functions. A module writes its own tables, with a shared transaction passed by the orchestrating operation when atomic work crosses module boundaries.
- Keep the server dependency direction acyclic. Checkout coordinates Basket, Fulfilment and Orders. Orders receives the validated purchase snapshot and owns its persistence and lifecycle. Move method ownership to Fulfilment in its scheduled task. The current demo checkout UI imports order submission, which imports checkout validation. Those individual files are acyclic, and the preview relationship stays in `src/features` until persistent checkout replaces it.
- The architecture tests check relative source imports for unresolved code paths, file-level cycles, access to module internals and browser imports that reach server-only code. They cover Astro frontmatter and scripts and conservatively treat ordinary TSX files and public shared contracts as browser entry points. Validation of database ownership and runtime transaction behaviour belongs to integration tests when persistence exists. Extend the import check alongside any new project import aliases. [Architecture tests](../tests/architecture.test.ts)

## ADR 003 · Use Astryx for internal routes

**Accepted strategy.** Package metadata is compatible with the storefront toolchain. The beta library still needs an integration smoke test in 2.3. Keep the tested Node and locked framework versions for that work.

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

Use Astro routing and a small React view under the internal layout, with one documented Theme provider and the precompiled component and theme CSS. Keep imports out of the shared customer layout and only add the reset if the admin smoke test requires it. Verify the intended Vite and Tailwind cascade, entry assets, server rendering, hydration, and that dialogs and menus keep theme variables and keyboard behaviour when rendered in portals. The beta upgrade and compatibility risks stay with the pinned internal integration. Resolve any incompatibility before building the sign-in UI. [Astryx styling](https://astryx.atmeta.com/docs/styling-overview) · [Astro React integration](https://docs.astro.build/en/guides/integrations-guide/react/)
