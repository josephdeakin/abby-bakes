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

The example credentials are for the two loopback-only Compose services. Development PostgreSQL listens on port 55432 and stores its data in a named volume. Database commands use `DATABASE_URL` from the shell or `.env`. `db:generate` creates migrations from the catalogue and identity schemas, `db:check` checks migration metadata and `db:migrate` applies pending migrations. `db:seed` inserts the four demo products and their categories and variants. Reruns preserve existing products and their publication settings.

Use the isolated test service for integration and browser tests.

```sh
docker compose up -d --wait db-test
npx playwright install chromium
npm run test:integration
npm run test:e2e
docker compose stop db-test
```

Both suites require `TEST_DATABASE_URL` and verify the database and role before applying migrations. Playwright seeds the test catalogue and points its Astro process at the test database. Test data lives in temporary storage that clears when the service stops.

## Administrator sign-in

Set `ADMIN_ORIGIN` in `.env` to the exact browser origin, such as `http://127.0.0.1:4321` when developing locally. Use HTTPS outside loopback. Generate a unique `BETTER_AUTH_SECRET` for each environment with `openssl rand -hex 32` and store it in `.env` locally or in the deployment secret store. Apply migrations before provisioning administrators.

Provision an administrator from a trusted shell with access to the target database. Use a unique password of 14–128 characters. This example reads it without echo and passes it on standard input.

```sh
printf 'Administrator password: '
read -rs abby_admin_password
printf '\n'
printf '%s\n' "$abby_admin_password" | npm run admin:provision -- admin@example.com
unset abby_admin_password
```

Open `/admin/sign-in/` at the configured origin. Sessions expire eight hours after sign-in and signing out revokes the session in PostgreSQL. The sign-in route allows five attempts per client IP within its one-minute rate-limit window. The local Node adapter uses the connecting address. A deployment with a reverse proxy must establish a trusted client-address boundary before relying on per-client limits at the edge.

The protected workspace opens at `/admin/`. Account shows the email address for the current session. Use the sidebar on desktop or open the navigation drawer on mobile. Sign out is available in the workspace header.

Open **Business settings** to enter verified public contact details and pause or resume preview storefront checkout. Contact values are empty until supplied and are shown in the public footer only when configured. Availability prevents basket quote and sample order creation when paused. This preview switch cannot enable live ordering or payments. Currency remains GBP and business dates use Europe/London; those are fixed application rules. Fulfilment, catalogue and production rules remain in their feature modules.

Open **Orders** to search and filter sample orders by customer, status and placed date, review the immutable customer and item snapshot, add administrator-only notes, and move orders through pending, accepted, ready, completed or cancelled. Cancellation releases its collection slot once. These are unpaid test orders: status changes do not send email, accept payment, issue refunds or trigger fulfilment.

Open **Production** for a daily worksheet of accepted sample orders by fulfilment date and to set a demonstration daily limit. The initial limit is 24 ordered units per date; pending orders reserve units, and accepted orders move them to confirmed. Cancellation releases the allocation. The demonstration counts each selected variant quantity as an ordered unit. Recipe yields, actual production units and commercial capacity targets have not been confirmed, so these settings are not an operational production plan or a commercial capacity measure.

Open Catalogue to manage categories, product drafts and variants. Enter prices in pounds and pence, for example `12.50`. Category, product and variant IDs stay fixed after creation so saved references keep the same identifiers. Archiving preserves these records. A category can be archived once its products have been moved or archived.

Publishing a draft requires a demo gallery and an active variant. Publication updates the demo storefront and checkout remains simulated. The editor offers existing sample galleries for previews. `catalogue_audit` stores administrator IDs and the before-and-after values for changes.

Open **Fulfilment** in the admin workspace to edit preview method names, enablement, fees, minimum basket subtotals and eligible postcode outward codes. A blank postcode list allows any valid UK postcode; a populated list matches exact outward codes. Collection is the only enabled seeded method. The disabled local-delivery area (`SW1A`) and fees are demonstration fixtures, not Abby Bakes service terms. Changes are revision-checked and recorded in `fulfilment_audit`. Checkout hides disabled methods and the server quote validates the configured fee, minimum and postcode area. Live ordering remains disabled.

Use **Manage product images** on an active product to upload JPEG, PNG or WebP files, set descriptive alt text, reorder the gallery or remove an image. Uploads are limited to 8 MB and 40 megapixels, decoded from their contents and re-encoded as WebP. The local adapter stores files in `var/product-images` (ignored by Git) and serves them from `/product-images/`; back up this directory with the database if you need to retain development uploads. Set `PRODUCT_IMAGE_STORAGE_DIR` to choose another local directory. Uploaded files and database references are not shared between machines.

Production object storage is an explicit `ProductImageStorage` contract in `src/modules/catalogue/images.server.ts`. It must provide private writes and deletion, reads or a durable public image URL, and persistent storage before a production adapter is connected. The current factory rejects uploads and reads in production until that adapter exists. Keep image uploads unavailable on production deployments until durable storage and its backup policy are configured.

Food information is edited separately for each product. Record the ingredients, intentional allergen declarations and any assessed cross-contact declarations with their recipe, supplier or assessment source. The editor lists the UK’s 14 regulated allergen categories and asks for specific cereals or nuts where selected. Public product pages clearly mark declarations awaiting verification and show approved declarations only after an administrator confirms them against the source. The private source reference stays in the admin workspace. Saving a changed declaration withdraws its approval until it is reviewed again. No sample declarations are prefilled. The categories and distinction between allergen ingredients and cross-contact information follow [Food Standards Agency guidance for food businesses](https://www.gov.uk/government/publications/allergen-guidance-for-food-businesses/allergen-guidance-for-food-businesses) and its [best-practice guidance on voluntary allergen information](https://www.food.gov.uk/business-guidance/allergen-information-for-non-prepacked-foods-best-practice-voluntary-information).

Food approval is a prerequisite for live readiness, but this preview has no live publication or purchasing path enabled. Demo publication does not represent approval for commercial sale.

## Architecture

| Area       | Implementation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages      | Astro renders catalogue, basket and checkout routes on request. Confirmation is prerendered. The catalogue filters and sorts its server-rendered markup in the browser, with shareable query parameters.                                                                                                                                                                                                                                                                                                                                                                                                       |
| Catalogue  | `src/modules/catalogue/server.ts` reads published products and their variants from PostgreSQL. The existing product slugs, box IDs, categories, prices and gallery images are seeded as demo data. Food declarations and approval checks live in the catalogue feature’s server-only module.                                                                                                                                                                                                                                                                                                                   |
| Basket     | React islands use the published catalogue supplied with the page to preview availability and totals in pence. Nano Stores persists quantities in local storage by product slug and variant ID.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Checkout   | Fulfilment settings live in the fulfilment module and PostgreSQL. The public checkout receives enabled methods for its preview; server quotes revalidate method availability, minimum subtotal, configured fee and postcode area. Contact and address fields are validated with Zod. Collection is the only enabled seed method until the business confirms its fulfilment model.                                                                                                                                                                                                                              |
| Orders     | Checkout revalidates the confirmed quote, catalogue, method and slot in one PostgreSQL transaction. It stores an immutable sample order and fulfilment snapshot, allocates the slot, and returns a scoped confirmation token. Idempotency keys bind retries to the original request. Confirmation reads the order through the private token; contact and address details are not kept in browser storage. Administrators can search and filter orders, add internal notes and record explicit lifecycle changes in an append-only event history. Cancellation releases its allocation in the same transaction. |
| Production | A protected daily worksheet aggregates accepted order variant quantities by the fulfilment business date. Each quantity is labelled as a demonstration ordered unit. A transactional per-date limit tracks reserved and confirmed units; the initial 24-unit limit is illustrative and is not a real production capacity.                                                                                                                                                                                                                                                                                      |
| Settings   | A singleton Business Settings record owns optional public contact details and preview storefront availability. Its admin mutation is session and origin checked. No contact values are seeded; a paused storefront is enforced on quote and order creation. GBP, Europe/London, fulfilment, catalogue and production settings stay with their existing owners.                                                                                                                                                                                                                                                 |
| Motion     | The homepage adapts the [React Bits Animated Content](https://reactbits.dev/animations/animated-content) fade and rise for the hero on page load. Taste Skill's picture-develops transition runs once on the kitchen photograph. Both respect reduced motion.                                                                                                                                                                                                                                                                                                                                                  |

The [implementation plan](IMPLEMENTATION_PLAN.md) and [architecture decisions](docs/architecture-decisions.md) describe the remaining commerce work.

## Design tokens

Defined in `src/styles/storefront.css` through Tailwind CSS v4. Display headings and the temporary wordmark use Fraunces for its soft, food-editorial shapes and italic. DM Sans handles forms, navigation and supporting text. Both are self-hosted.

| Token            | Value     | Role                                  |
| ---------------- | --------- | ------------------------------------- |
| Soft Ivory       | `#FFF9F2` | Main canvas and text on jam           |
| Vanilla Cream    | `#FCEBD2` | Summary, category and footer surfaces |
| Peach            | `#E98E66` | Accent                                |
| Buttercream Pink | `#F5B5AC` | Basket count                          |
| Golden Biscuit   | `#F4CB80` | Reserved brand accent                 |
| Chocolate Brown  | `#49332B` | Body text                             |
| Jam              | `#79352E` | Display text, controls and focus      |
| Peach Wash       | `#F8D8C4` | Hero and editorial surfaces           |

## Preview content and production readiness

- The repository contained no supplied logo, so the current wordmark is a text treatment using the palette in the brief. Replace it with the approved logo and confirm brand copy and social links.
- The eight photographs in use are generated placeholders exported locally as WebP. Five catalogue images are crops from an OpenAI ImageGen contact sheet. The landing hero, bakery kitchen photograph and boxed-order photograph were generated separately. The hero has four responsive widths, and five product views have 256px versions. Replace these with approved Abby Bakes photography.
- The catalogue, prices, availability, box sizes, fulfilment methods and charges are fixtures. Confirm the real menu, ingredients, allergen declarations, storage instructions, availability, delivery zones and collection arrangements before taking orders.
- The 30-day daily 10:00–12:00 schedule is also a preview fixture in Europe/London. It exists to exercise sample checkout and must be replaced with the bakery’s real opening and collection times.
- The form accepts sample contact details and stores an unpaid test order in PostgreSQL. Without a Stripe test key, it takes no payment and does not trigger fulfilment. The 30-day daily collection schedule is an illustrative fixture. Production needs confirmed service terms and collection times, production planning and capacity enforcement, payment and webhook handling, confirmation messages, retention rules and approved customer policies.

Stripe hosted Checkout can be exercised only when `STRIPE_SECRET_KEY` is a test key (`sk_test_…`) and `SITE_URL` is the exact HTTPS storefront origin (loopback HTTP is allowed for local work). The server builds line items from the saved order snapshot, stores a 60-minute payment-attempt deadline, and uses Stripe idempotency outside the order transaction. It rejects non-test session IDs, non-GBP totals, live-mode responses and amount mismatches. Returning from Stripe never changes the order's `unpaid` status; webhook verification and reservation expiry are not implemented yet. Never configure an `sk_live_` key for this preview.

## Verification

Run `npm exec -- prettier --check <edited-files>` on files you edit and use `--write` to format those files. The Astro plugin is configured in `.prettierrc.json`. `npm test` includes the source import boundary checks.

Vitest covers basket operations, variant pricing, corrupt saved baskets and conditional checkout validation. Playwright covers navigation, keyboard controls, filter history, the gallery, persistence, an end-to-end simulated order, empty states and automated axe checks. The visual suite captures each of the six primary routes at widths from 320 to 1920px. It checks for horizontal overflow, broken images and whether the homepage hero and shopping link fit the first screen. The captures use a populated basket, enabled collection checkout and completed order where relevant.

See [visual QA](docs/visual-qa.md) for screenshots and findings.
