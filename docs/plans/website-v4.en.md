# retroSoC Website Technical Plan

Version 4.0 · 2026-12-02 · Asia/Singapore

## Website responsibilities

The official website introduces retroSoC and publishes technical material. Developers use it to find the chip profile, hardware revision, CLI, documentation and downloads that match their work. A future website account gives users a stable identity for online services. Visitors buy hardware as guests on the independent WooCommerce store.

The website runs as one Next.js App Router application at the repository root. It uses TypeScript, Tailwind CSS, local shadcn/ui components and Fumadocs with MDX under `content/docs/en`. Vercel hosts the website. WooCommerce owns purchase configuration, prices, stock, cart, checkout, payments, orders, refunds and transaction support on its own hosting and release schedule.

## Pages and visual design

The English homepage and hardware documentation are the baseline for this migration. Preserve the wafer hero, restrained typography and spacing, technical resource links, keyboard navigation and existing assets. The root redirects to `/en`. English is the published locale. Add `/zh-cn` when reviewed Chinese content is available.

| Route                                                                                  | Purpose                                                                                          | Delivery |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------- |
| `/`, `/en`, `/en/docs/...`                                                             | Language entry, brand homepage and hardware documentation                                        | Existing |
| `/en/chips`, `/en/chips/[slug]`                                                        | Chip families, architecture, status and release-specific specifications                          | Planned  |
| `/en/products`, `/en/products/[slug]`                                                  | Boards and products with compatibility, revision, imagery, resources and an optional buying link | Planned  |
| `/en/showcase`, `/en/showcase/[slug]`                                                  | Applications with attribution and links to reproduce the work                                    | Planned  |
| `/en/tools/retro`, `/en/downloads`                                                     | CLI workflows, software releases and downloads by version and platform                           | Planned  |
| `/en/support`, `/en/about`                                                             | Technical support, project information and a link to store help when available                   | Planned  |
| `/en/login`, `/en/signup`, `/en/forgot-password`, `/en/update-password`, `/en/account` | Website authentication, recovery and account                                                     | Planned  |

Use original retroSoC images, accessible headings and links, and the existing component and theme conventions. Pre-render public content where possible. Keep page metadata and technical resources readable without a website session. Provide keyboard access, visible focus, responsive layouts and meaningful alternative text for published content.

Tie technical claims to an approved upstream commit, hardware revision or software release. Product content records compatible resources and support status. Label implemented configurations, measured results, design targets and reference examples in the copy. Release downloads record version, platform, source, license and checksum. The current docs identify the draft status of the publications they reference. [Hardware source snapshot](https://github.com/retroSoC/retroSoC/tree/963b5c7ead70dc68551df8fa4aaafaf12fe36c90)

## Purchase links

When purchase links are implemented, maintain an optional `storeUrl` in site settings and an optional `purchaseUrl` in each product record. `storeUrl` defines the approved store origin and supplies the navigation destination. A product uses its reviewed WooCommerce product page as its destination. Require an absolute HTTPS URL on the configured store origin for a product link. Omit the navigation or product action when its destination is absent, malformed or unapproved. Test with fixture URLs until the store owner supplies the actual destinations.

Use a regular public link with a clear label such as “Buy from the store.” The browser navigates directly to the product page without a sign-in step on the official website. Links carry no account tokens or personal or transaction data. WooCommerce presents current prices and availability and handles guest checkout for eligible hardware products. The store owner enables guest checkout and verifies that a visitor can complete the actual journey without an account. The official site can point to the store's order help while handling technical support through its own support page. [WooCommerce account and checkout settings](https://woocommerce.com/document/configuring-woocommerce-settings/accounts-and-privacy/)

The official site can build and serve public pages independently of store availability. The store and website release independently. Purchase links, product records and guest checkout acceptance are tracked for the product launch.

## Website accounts

Implement the account phase with Supabase Auth and the official `@supabase/ssr` integration. The first account release supports email registration, address verification, password sign-in, recovery, sign-out and a protected account page. Use the Supabase user ID as the stable identifier for future service authorization. The account page shows website identity and service information. Keep sessions scoped to the website host and use host-specific authentication configuration per environment.

Create the server Auth client per request. Verify claims for protected routes and validate each resource operation against the verified identity. Fetch current user state from Auth when the operation requires it. Auth callbacks are unprefixed and return to a validated local website path. Session refresh runs only on relevant routes. Propagate refreshed cookies and the appropriate private cache headers to the final response, including redirects. Keep account and session responses out of public caches. Configure approved redirect URLs and production email delivery before launching registration or recovery. [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client) · [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [Password authentication](https://supabase.com/docs/guides/auth/passwords)

Public content remains available with the account provider unconfigured. When service data is introduced, use ownership keyed by Supabase user ID and enable Row Level Security on exposed tables. Add Storage and Realtime when a service needs them.

## Development, preview and production

Use the Node version in `.node-version` and the pnpm pin in `package.json`. Install the root lockfile with `pnpm install --frozen-lockfile` and run `pnpm dev`. Run `pnpm build` and `pnpm start` for the actual production build and serving commands. The public site runs with no provider configuration.

Set the Vercel project framework to Next.js and the Root Directory to the repository root. Configure the runtime to match the supported Node major and the repository package manager pin. Use Development, Preview and Production settings for their own deployment targets. The future account phase uses a controlled test Supabase project for local development and Preview, plus an independent production Supabase project. Allow the intended test origins for test callbacks. Set the production Site URL and callback allowlist to the exact production endpoints. Publishable Auth keys can enter the browser configuration, with privileged credentials confined to their server-side environment if a later feature needs them. [Vercel Next.js](https://vercel.com/docs/frameworks/full-stack/nextjs) · [Vercel environments](https://vercel.com/docs/deployments/environments)

Deliver each reviewable change through the protected PR workflow. Verify the public routes and assets on the Preview corresponding to the build SHA before production promotion. For a website rollback, restore the preceding healthy deployment and check the same routes. Verify provider settings and logout separately when an account release changes them.

## Delivery sequence

1. **Verification reader compatibility.** Merge a standalone change that teaches the queue and workflow review to read v1 and v2. Keep the current workflow publishing v1 for this change and verify it through the existing required check.
2. **Repository baseline.** Once the compatible readers are on `main`, move the site to the single root app and switch CI to v2 together. Run the queue from that updated primary checkout. Release evidence consists of a frozen install, public build and HTTP checks, plus tests of the source gate and its historical records.
3. **Public content and buying links.** Add the reviewed chip, product, showcase, download and support pages. Configure approved store destinations and test a guest purchase on an eligible product in the store's test environment.
4. **Website account launch.** Configure the test and production Auth environments and deliver the account flows with service-side authorization and session handling. Schedule further service features when their data and access requirements are known.

## Launch acceptance

| ID       | Check                                           | Evidence                                                                                                                                                                                                                                        |
| -------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BUILD-01 | Single root app and reproducible build          | Clean frozen install, doctor, fast checks, Git workflow checks, production build and HTTP smoke pass without provider credentials.                                                                                                              |
| WEB-01   | Public website works                            | Root redirects to `/en`. The homepage, English documentation and existing asset URLs work. Missing pages and retired application endpoints return 404. The published pages have keyboard navigation, visible focus and a usable mobile layout.  |
| DOCS-01  | Technical publications are traceable            | Validate local links and identify the matching hardware revision, source, release status and download checksum where applicable.                                                                                                                |
| GATE-01  | Required verification covers the selected scope | An engineering prose change runs the documentation checks. A site or tooling change runs source checks, production build and HTTP smoke. Missing or failed selected jobs hold the gate. Older run records still describe their original checks. |
| STORE-01 | Guest purchase on WooCommerce                   | With a configured link, use a signed-out browser to confirm the product destination, current purchase details, guest order and store receipt. Verify that absent or unapproved destinations omit the action.                                    |
| AUTH-01  | Website account lifecycle                       | In the test project, exercise registration, verification, sign-in, recovery and sign-out. Check session refresh, protected account access, callback validation and private caching.                                                             |
| ENV-01   | Preview and production are isolated             | Confirm the build revision and allowed URL configuration per environment, exercise release and rollback, and verify account callbacks against their respective projects when Auth launches.                                                     |

Record repository validation separately from hosted deployment, real store checkout and account integration. The root migration targets BUILD-01, the current public portion of WEB-01, DOCS-01 and GATE-01. Store and account acceptance belong to their subsequent delivery stages.
