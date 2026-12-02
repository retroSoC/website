# Website product and architecture

The official website presents retroSoC and its open-source RISC-V hardware. Developers should be able to choose a chip profile, find a compatible board revision and reach the documentation and software to start development. When purchasing is enabled, buyers follow a public link to the independent store for guest checkout. The website must also provide a stable account identity and an entry point for future online services.

The first complete website release includes approved public content, usable email accounts and hosted acceptance. Public content can ship earlier as a scoped interim release. Purchasing can launch independently when product destinations and guest checkout have been accepted. The [remaining deliveries](plans/website-v4.en.md) track what each release still needs.

## Application and environments

Use a single Next.js App Router application at the repository root with TypeScript, Tailwind CSS and local shadcn/ui components. Fumadocs serves Git-managed MDX from `content/docs/en`. Public pages must support local development, builds and access with Auth unconfigured or the store unreachable. The [Node version file](../.node-version), [package manifest](../package.json) and [lockfile](../pnpm-lock.yaml) own the toolchain pins, direct versions and resolved dependencies.

Use one Vercel Next.js project rooted at the repository. The intended initial production policy assigns the production domain after a successful build of protected `main`. The release owner confirms the actual project settings and the deployment serving each origin. For accounts, connect local development and Preview to a controlled test Supabase project. Use a separate project for Production with its exact Site URL and callback endpoints. Limit Preview callbacks to the intended project and branch origins. Only publishable Auth configuration belongs in the browser. Keep privileged credentials in the server operations that need them. [Vercel environments](https://vercel.com/docs/deployments/environments) · [Hosted verification and recovery](engineering/agent-workflow.md#hosted-smoke-and-rollback)

## Publishing and visual design

Engineering documents, code comments, issues, commits and pull requests use English. Public localized content uses its intended language. The English entry is `/en`, reached by a redirect from `/`. Chinese publication depends on reviewed translations and locale-aware navigation and metadata.

Use Apple's website as the reference for composition, typography, visual hierarchy, whitespace and restrained motion. Keep retroSoC's identity, wafer hero, shared theme and original or licensed assets. Technical tables must be readable on desktop and mobile. Provide keyboard navigation, visible focus, sufficient contrast, meaningful image alternatives, reduced-motion behavior and clear loading, error and empty states.

Link to published sections and expose account or store actions when available. Give published pages descriptive titles, descriptions, canonical URLs and sharing metadata. List only published public production URLs in the sitemap. Keep Preview and private routes out of search indexes. Preserve public resource links, redirect renamed content and return appropriate 404s for unknown pages and retired endpoints. [Next.js metadata](https://nextjs.org/docs/app/getting-started/metadata-and-og-images)

## Technical content

The current design review uses generated fake data across every data-backed surface, including documentation, software, account and purchasing fixtures. Track ownership and replacement requirements in source and the engineering task. Keep the rendered design free of editorial annotations. Production selection excludes generated records, including direct detail URLs, downloadable assets and search results. Introducing real project data requires maintainer approval.

Keep structured metadata in typed Git records and longer guidance in MDX. Validate required fields, unique IDs and slugs, relationships and URLs before rendering. Use the same records for catalogues, detail pages, comparisons and downloads. Compare supported configurations in a static table. Revisit interactive comparison when the catalogue becomes difficult to use that way.

- Identify chip generation, configuration, status and supported specifications. Link each board revision to its chip profile, compatible resources, images and attribution. Tie technical claims to an approved hardware revision, upstream commit or software release. Distinguish implemented configurations, measured results, design targets and reference examples. A technical editor approves changes to the [pinned hardware sources](../src/lib/resources.ts).
- Identify software by tool, version, platform and compatible hardware. Publish its immutable source or release link, license, assets and available checksums. If a release is unavailable, explain its status and link an approved development resource. Attribute each showcase and link reproducible sources or instructions for its hardware and software.
- Give publications an owner, title, format, source revision, related hardware revision, destination and review status. Retain references for supported older revisions. Review external resources when their records change and build public pages from local content. Link upstream hardware manuals and maintain local chapters when an editor accepts ownership. Basic documentation search covers local MDX and indexed publication titles and metadata. Make that scope visible. Expanding search to the wider catalogue needs a separate user requirement.

## Website accounts

Use Supabase Auth with `@supabase/ssr` for email registration, verification, password sign-in and recovery, sign-out and the protected account page. Show the user's website identity and applicable service information. Scope sessions to the website host. Create the server Auth client per request, verify claims for protected routes and authorize each resource operation for that identity. Fetch current Auth user state when the operation requires it. [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client)

Use an unprefixed callback with a validated local return path. Refresh sessions on relevant routes and propagate refreshed cookies and private cache headers through the final response, including redirects. Keep account responses out of public caches. With Auth disabled, hide account actions and deny private access. Public content remains usable during a provider outage. Account releases require working email delivery, templates, redirect allowances and appropriate rate limits, with recoverable states for failed delivery and expired or reused links. [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [Password authentication](https://supabase.com/docs/guides/auth/passwords)

Use the Supabase user ID for future service authorization. Introduce user-owned data, Storage or Realtime with a defined service need. Exposed user-owned tables require Row Level Security and two-user isolation checks. Additional sign-in providers such as GitHub depend on an account requirement.

## Independent purchasing

The website owns hardware descriptions and technical support. The separately hosted WooCommerce store owns customer accounts, price, stock, cart, checkout, payment, orders, refunds and transaction support. Website and store identities have independent sessions. Store single sign-on or order synchronization would change this boundary. A later purchase-based service would need a separate decision about account binding, trusted purchase events and entitlement revocation.

The website's integration consists of ordinary outbound links. An optional reviewed `storeUrl` supplies the store navigation destination and approved origin. Each optional `purchaseUrl` must use that origin. Require absolute HTTPS URLs free of embedded credentials. Hide an action when its destination is missing, malformed or unapproved. Keep fixtures in development and tests. Visitors may follow product links while signed out of the website. Keep tokens and personal or transaction data off those links. The store owner verifies guest checkout and the transaction-support destination. [WooCommerce checkout settings](https://woocommerce.com/document/configuring-woocommerce-settings/accounts-and-privacy/)
