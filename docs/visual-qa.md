# Storefront visual QA

Chromium rendered each primary route at 320, 375, 390, 768, 820, 1024, 1440 and 1920px. The Playwright visual suite captured 48 full-page screenshots and checked the rendered pages for broken images, JavaScript exceptions and horizontal overflow. Checkout and confirmation use a sample collection time from the preview schedule. Delivery and postage are disabled until the business confirms its fulfilment model.

| Route        | Desktop                                      | Mobile                                     |
| ------------ | -------------------------------------------- | ------------------------------------------ |
| Landing      | [1440px](screenshots/home-1440.webp)         | [390px](screenshots/home-390.webp)         |
| Catalogue    | [1440px](screenshots/catalogue-1440.webp)    | [390px](screenshots/catalogue-390.webp)    |
| Product      | [1440px](screenshots/product-1440.webp)      | [390px](screenshots/product-390.webp)      |
| Basket       | [1440px](screenshots/basket-1440.webp)       | [390px](screenshots/basket-390.webp)       |
| Checkout     | [1440px](screenshots/checkout-1440.webp)     | [390px](screenshots/checkout-390.webp)     |
| Confirmation | [1440px](screenshots/confirmation-1440.webp) | [390px](screenshots/confirmation-390.webp) |

The homepage hero ends at the opening fold, with the shopping link and photograph visible. Portrait tablets and phones stack the copy above the image. Category links sit on the same grid as the product cards. The fulfilment panel presents enabled preview options and links back to the shop. The product gallery, basket summary and collection checkout fields stack on phones.

Automated axe scans reported no violations in the selected WCAG rules across the primary routes and the populated mobile checkout. Keyboard tests cover the mobile menu, Escape and gallery controls. The browser review used Chromium. Cross-browser and assistive technology testing and real-user performance measurements remain open.

## Taste Skill finish gate

The earlier run found 33 issues. The homepage now uses shared content edges and aligned columns, with distinct sections for the catalogue, kitchen and fulfilment. The hero names the offer directly and the preview banner and checkout still identify orders as simulated. The kitchen photo has a higher-resolution source that stays sharp in the tall phone crop. Its one-off picture-develops transition and the hero animation respect reduced motion.

The final run returned `GATE: PASS` with zero open failures and seven non-blocking warnings covering navigation, copy, spacing, share metadata and the expected kitchen transition. The separate layout check reported zero findings at 390, 768, 820, 1024 and 1440px. Copy lint returned zero errors and warnings.

The hero image takes the larger column next to the shopping copy. The gate’s single-product image-width finding is waived for this catalogue homepage. [Recorded waiver](../.taste-skill/waivers.json)

The local performance check recorded zero failures, broken requests or layout shift at 390px and 1440px. It warned that two below-the-fold photos are wider than its phone-width budget. The higher-resolution kitchen source keeps the portrait crop sharp.

## New preview photography

Both assets were made with built-in ImageGen and exported as WebP. They illustrate the preview catalogue.

**Boxed order.** “Use case: photorealistic-natural. Asset: editorial closing photo for the Abby Bakes demo storefront. Show an unlabelled closed kraft bakery box tied with simple chocolate-brown baker’s twine, and two loose chocolate chunk cookies beside it on wrinkled pale-peach parchment. Natural warm window light, soft shadows and warm cream tabletop, tactile bakery editorial photography. Square composition from a 45-degree overhead angle, subject centred with room around the edges for a landscape crop. Keep it simple, with no labels, text, logos, people or other props.” [Image](../public/images/fulfilment.webp)

**Bakery kitchen.** “Use case: photorealistic-natural. Create one near-square documentary food photograph for the About section of an independent British bakery demo storefront. Close-up of a baker’s two flour-dusted hands breaking open a realistically baked chocolate chunk cookie; on the counter just beneath, a shallow metal tray lined with parchment and several whole cookies. The hands, one cookie and tray are the main subject. Crop out the baker’s face. Mid-distance framing that keeps hands and the broken cookie completely inside the middle of the image for both a 4:3 and a portrait crop. Warm natural window light, cream apron and wood and parchment tones. Authentic food textures, simple scene, no props competing for attention, no text, no logos.” [Image](../public/images/kitchen-editorial.webp)
