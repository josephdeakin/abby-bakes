# Abby Bakes

A storefront preview for an independent British bakery. Customers can browse a sample menu, select box sizes, build a basket and place a simulated guest order.

## Run locally

Use Node 24 LTS (Astro requires Node 22.23.4 or later) and npm.

```sh
npm ci
test -f .env || cp .env.example .env
docker compose up -d --wait db
npm run db:migrate
npm run db:seed
npm run dev
```

Open the URL printed by Astro. Run type checks, unit tests and the production build with:

```sh
npm run check
npm test
npm run build
npm start
```

Set `SITE_URL` to the verified storefront origin when building for a real domain. Astro builds a standalone Node server and static assets in `dist/`. The build works without a running database. The server needs a migrated and seeded database to render catalogue pages. Checkout and confirmation are marked `noindex`.

## Local database

The example credentials are for the two loopback-only Compose services. Development PostgreSQL listens on port 55432 and stores its data in a named volume. Database commands use `DATABASE_URL` from the shell or `.env`. `db:generate` creates migrations from the catalogue schema, `db:check` checks migration metadata and `db:migrate` applies pending migrations. `db:seed` inserts the four demo products and their categories and variants. Reruns preserve existing products and their publication settings.

Use the isolated test service for integration and browser tests.

```sh
docker compose up -d --wait db-test
npx playwright install chromium
npm run test:integration
npm run test:e2e
docker compose stop db-test
```

Both suites require `TEST_DATABASE_URL` and verify the database and role before applying migrations. Playwright seeds the test catalogue and points its Astro process at the test database. Test data lives in temporary storage that clears when the service stops.

## Architecture

| Area | Implementation |
| --- | --- |
| Pages | Astro renders catalogue, basket and checkout routes on request. Confirmation is prerendered. The catalogue filters and sorts its server-rendered markup in the browser, with shareable query parameters. |
| Catalogue | `src/modules/catalogue/server.ts` reads published products and their variants from PostgreSQL. The existing product slugs, box IDs, categories, prices and gallery images are seeded as demo data. |
| Basket | React islands use the published catalogue supplied with the page to preview availability and totals in pence. Nano Stores persists quantities in local storage by product slug and variant ID. |
| Checkout | The checkout schema and sample fulfilment options live outside the React form. Zod validates contact details, postcode and method-specific requirements. |
| Orders | Demo submission resolves selected lines against the catalogue supplied to checkout and saves the order preview in the current tab’s session storage. Confirmation handles missing or malformed snapshots. |
| Motion | The homepage adapts the [React Bits Animated Content](https://reactbits.dev/animations/animated-content) fade and rise for the hero on page load. Taste Skill's picture-develops transition runs once on the kitchen photograph. Both respect reduced motion. |

The [implementation plan](IMPLEMENTATION_PLAN.md) and [architecture decisions](docs/architecture-decisions.md) describe the remaining steps for authoritative quotes and persistent orders.

## Design tokens

Defined in `src/styles/storefront.css` through Tailwind CSS v4. Display headings and the temporary wordmark use Fraunces for its soft, food-editorial shapes and italic. DM Sans handles forms, navigation and supporting text. Both are self-hosted.

| Token | Value | Role |
| --- | --- | --- |
| Soft Ivory | `#FFF9F2` | Main canvas and text on jam |
| Vanilla Cream | `#FCEBD2` | Summary, category and footer surfaces |
| Peach | `#E98E66` | Accent |
| Buttercream Pink | `#F5B5AC` | Basket count |
| Golden Biscuit | `#F4CB80` | Reserved brand accent |
| Chocolate Brown | `#49332B` | Body text |
| Jam | `#79352E` | Display text, controls and focus |
| Peach Wash | `#F8D8C4` | Hero and editorial surfaces |

## Preview content and production readiness

- The repository contained no supplied logo, so the current wordmark is a text treatment using the palette in the brief. Replace it with the approved logo and confirm brand copy and social links.
- The eight photographs in use are generated placeholders exported locally as WebP. Five catalogue images are crops from an OpenAI ImageGen contact sheet. The landing hero, bakery kitchen photograph and boxed-order photograph were generated separately. The hero has four responsive widths, and five product views have 256px versions. Replace these with approved Abby Bakes photography.
- The catalogue, prices, availability, box sizes, fulfilment methods and charges are fixtures. Confirm the real menu, ingredients, allergen declarations, storage instructions, availability, delivery zones and collection arrangements before taking orders.
- The demo form asks for sample contact details. It sends no email, accepts no payment and stores the latest simulated order in the current tab. Production needs authoritative pricing, inventory and fulfilment rules, a durable order store, payment and webhook handling, confirmation messages and approved customer policies.

## Verification

Run `npm exec -- prettier --check <edited-files>` on files you edit and use `--write` to format those files. The Astro plugin is configured in `.prettierrc.json`. `npm test` includes the source import boundary checks.

Vitest covers basket operations, variant pricing, corrupt saved baskets and conditional checkout validation. Playwright covers navigation, keyboard controls, filter history, the gallery, persistence, an end-to-end simulated order, empty states and automated axe checks. The visual suite captures each of the six primary routes at widths from 320 to 1920px. It checks for horizontal overflow, broken images and whether the homepage hero and shopping link fit the first screen. The captures use a populated basket, delivery checkout and completed order where relevant.

See [visual QA](docs/visual-qa.md) for screenshots and findings.
