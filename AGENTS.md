# Working on Abby Bakes

`README.md` records the current architecture and preview assumptions.

- Use strict TypeScript. Keep catalogue data, basket operations, checkout validation and order submission in their feature domains.
- Co-locate feature components and browser behaviour with their domains. Keep route files focused on page composition and put the shared storefront shell in `src/layouts`. Express guarantees in types and validate browser input and stored data at their boundaries.
- Render browse and content pages in Astro. Use React islands for client-side state and interactions. Keep basket storage versioned and resilient to malformed data.
- Store and calculate money in integer pence and format it as GBP. Treat all client-side totals and availability as previews until the server verifies them.
- Keep offer copy, food information and imagery tied to approved sources. Clearly identify sample products, food information and fulfilment options. Keep demo submissions separate from real order or payment handling.
- Use the shared Tailwind theme, British English, accessible native controls, descriptive labels, visible focus and reduced-motion support. Preserve the bakery's warm palette, strong photography and editorial hierarchy.
- Use Taste Skill for storefront design changes. Check the rendered routes from mobile through large desktop. Run `npm run check`, `npm test`, `npm run test:e2e` and `npm run build` before handoff.
