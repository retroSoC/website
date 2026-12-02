# retroSoC Website Technical Plan

Version 4.1 · 2026-12-02 · Asia/Singapore

This forward plan contains outstanding deliveries only. Remove each task once its acceptance evidence is recorded in the merged PR or tracking issue; keep completed work in Git history rather than a completed-task section. The architecture below constrains future work. Existing development and verification procedures live in the [README](../../README.md) and [engineering workflow](../engineering/agent-workflow.md).

## Website responsibilities

The official website introduces retroSoC and helps developers choose a chip profile and board revision, find compatible documentation and software, and start development. Website accounts provide a stable identity for future online services. Visitors buy eligible hardware through ordinary links to the independent WooCommerce store.

Use the root Next.js App Router application with TypeScript, Tailwind CSS, local shadcn/ui components and Fumadocs. Public content and typed metadata remain in Git; public documentation lives under `content/docs/en`. Vercel hosts the website. Supabase Auth owns website authentication. WooCommerce owns its customer accounts, prices, stock, cart, checkout, payments, orders, refunds and transaction support on separate hosting.

The first complete website release includes the approved public content, usable email accounts and hosted release evidence. Public content may ship earlier as an explicitly scoped interim release; that does not complete account delivery. Purchasing launches independently when approved product destinations and store acceptance are ready.

Public pages must build and run without Auth credentials or a reachable store. A normal outbound purchase link needs no WooCommerce API, shared session, cross-origin data request or order synchronization. Add application data, Storage or Realtime only when a defined online service needs them.

## Delivery inputs and ownership

Record a named owner and the following inputs in each delivery PR or tracking issue before implementation depends on them.

| Input                 | Responsible role                | Decision or material needed                                                                                                       |
| --------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Publication set       | Maintainer and technical editor | Initial chip profiles, board revisions, software releases, documentation scope, approved source revisions and publication status. |
| Visual content        | Design and content owner        | Approved images, usage rights, copy, and desktop/mobile review of representative layouts.                                         |
| Purchase destinations | Store owner                     | Approved HTTPS store origin and product URLs, eligible guest-checkout products, and transaction-support destination.              |
| Account configuration | Account release owner           | Test and production Supabase project references, allowed origins, email delivery configuration and test identities.               |
| Hosted release        | Release owner                   | Production hostname, actual Vercel deployment policy, acceptance evidence location and recovery target.                           |

When an input is unavailable, record its owner and next action. Fixtures are for development and tests. Do not publish invented specifications, releases, testimonials, download assets or purchase destinations.

## Pages and visual design

Extend the existing English homepage and documentation using the wafer hero and shared theme. Use Apple's website as the visual reference for page composition, typography, spacing and restrained motion, while retaining original retroSoC assets and local shadcn/ui conventions. Preserve public routes and asset links. The following table describes remaining content and interactions; it is not a list of completed routes.

| Page or route                                                                          | Remaining delivery                                                                                                                                                                |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/en`                                                                                  | Add a clear chip-to-board-to-development journey and navigation to published content, with account and store actions reflecting actual availability.                              |
| `/en/chips`, `/en/chips/[slug]`                                                        | Publish chip profiles with architecture, status, revision-specific specifications, compatible boards and technical resources. Include a static comparison table on the catalogue. |
| `/en/products`, `/en/products/[slug]`                                                  | Publish boards with revision, chip relationship, imagery, compatibility, getting-started resources and an optional approved purchase link.                                        |
| `/en/docs/...`                                                                         | Add the agreed local getting-started guidance, revision-aware navigation and a traceable index of external technical publications.                                                |
| `/en/tools/retro`, `/en/downloads`                                                     | Explain supported CLI workflows and list actual releases by version and platform, including source, license and checksum where supplied.                                          |
| `/en/support`, `/en/about`                                                             | Explain technical support, contributions, project information and the separate store-support route when available.                                                                |
| `/en/showcase`, `/en/showcase/[slug]`                                                  | Publish at least one reviewed application with attribution, compatible hardware/software and reproducible resources.                                                              |
| `/en/login`, `/en/signup`, `/en/forgot-password`, `/en/update-password`, `/en/account` | Deliver the website account lifecycle and useful identity/service information.                                                                                                    |

Approve the initial publication set before splitting page work. Start with one real chip profile and one compatible board, then expand the same content contract. Hide navigation to unpublished sections; an empty page shell does not satisfy a content task. Compare actual supported configurations in the initial static table. Defer a dedicated interactive comparison page until the catalogue makes it useful.

Approve representative homepage, technical-detail and documentation layouts before expanding the page family, followed by the account layouts in that phase. Use original or licensed retroSoC assets, clear headings, readable technical tables and restrained motion. Check desktop and mobile layouts, keyboard navigation, visible focus, alternative text, contrast and reduced-motion behavior. Keep loading, error and empty states understandable. Record browser evidence; HTTP checks alone do not establish visual or accessibility acceptance.

## Content records and technical evidence

Use typed Git-managed records for structured metadata and MDX for longer prose. Assign one writer to the shared content contract before parallel page implementation.

| Record                | Minimum content and relationships                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chip/profile          | Stable ID and slug, generation/configuration, status, supported specifications and their source, compatible board IDs, documentation and software references. |
| Board/product         | Stable ID and slug, hardware revision, chip/profile ID, images and attribution, compatibility, development resources, optional approved `purchaseUrl`.        |
| Software release      | Tool name, version, supported platforms and hardware, immutable release/source link, license, asset URLs and published checksums where available.             |
| Technical publication | Title, format, source revision, related chip/board revision, draft or released status, destination and content owner.                                         |
| Showcase              | Title, attribution, chip/board and software references, reproducible source or instructions, and publication approval.                                        |

Validate required fields, unique IDs/slugs, relationships and URL rules before rendering. Use these records consistently in cards, detail pages, comparison tables and downloads. Check local links automatically; review external publications and assets when publishing or updating their records without making ordinary builds depend on live upstream availability.

Distinguish implemented configurations, measured results, design targets and reference examples. Keep chip configurations separate from board revisions. Preserve the approved [hardware source snapshot](https://github.com/retroSoC/retroSoC/tree/963b5c7ead70dc68551df8fa4aaafaf12fe36c90) until the technical editor approves a replacement; published claims must not silently track a moving branch.

A developer must be able to follow a real homepage → chip → board/reference design → documentation/software path. If a release is unavailable, explain that status and link to an approved development resource rather than fabricating a download.

## Documentation and search

Define the first documentation delivery as local MDX guidance for selecting the correct revision, following the supported development path and finding compatible versioned resources. Keep full external hardware publications linked unless the editor explicitly approves selected chapters for local maintenance. A resource index is not a claim that the complete hardware manuals have been migrated.

Each publication identifies its owner, source revision and review status. Updates go through a PR that checks affected chip, board and download references. Retain links needed for supported older revisions. Do not add automatic upstream mirroring for the first release.

Enable basic documentation search when local guidance is published. Its acceptance scope is local MDX and indexed publication titles/metadata; external PDF bodies are outside that index. Make this scope clear in the interface. Defer broader search across chip, product and download records until a separate requirement justifies it.

## Purchase links

Maintain an optional `storeUrl` in site settings and optional `purchaseUrl` values in product records. The reviewed `storeUrl` supplies the store navigation destination and approved origin. Require absolute HTTPS URLs without embedded credentials; product URLs must use that origin. Omit navigation or product actions when their destination is absent, malformed or unapproved. Keep fixture destinations out of production content.

Use a regular public link such as “Buy from the store.” It takes the visitor to the reviewed WooCommerce product page without a website login. Do not place account tokens, personal data or transaction data in the link. Let the store present current prices, availability and purchase details instead of duplicating live commerce state on the website.

The store owner enables guest checkout for eligible hardware and verifies a signed-out product-to-receipt journey in the store's test environment. Confirm the production destination and checkout configuration before exposing the link. Technical support stays on the website; transaction support points to the store. [WooCommerce account and checkout settings](https://woocommerce.com/document/configuring-woocommerce-settings/accounts-and-privacy/)

Website login does not log the visitor into WooCommerce or grant access to order history or paid services. If a later service depends on a purchase, plan verified account binding, trusted purchase events and refund/revocation handling as a separate integration.

## Website accounts

Deliver Supabase Auth with the official `@supabase/ssr` integration as part of the first complete website release. Support email registration, verification, password sign-in, recovery, sign-out and a protected account page. Use the Supabase user ID for future service authorization. Show real website identity and service information, and keep sessions scoped to the website host.

Create the server Auth client per request. Verify claims for protected routes and authorize resource operations against the verified identity; fetch current Auth user state when an operation needs it. Use an unprefixed callback endpoint and validate any return destination as a local website path. Refresh sessions only on relevant routes, propagate refreshed cookies and private cache headers to the final response including redirects, and exclude account/session responses from public caches. [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client) · [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

Configure production email delivery, templates, redirect URLs and appropriate rate limits before enabling registration or recovery. Handle expired or reused email links, delivery errors and recovery retries with clear states. Verify the entire flow in the controlled test project and the necessary production callback/email checks before account launch. [Password authentication](https://supabase.com/docs/guides/auth/passwords)

When Auth is deliberately unconfigured, hide account actions, fail closed on private endpoints and keep public content usable. A provider outage must not break public pages. Test private access, caching and logout isolation with two browser sessions. Introduce user-owned tables and Row Level Security with the first service that needs them, including two-user isolation tests; do not add speculative service, team or subscription tables now.

## Development, preview and production

Use the pinned toolchain and scope-selected verification in the [README](../../README.md#start-developing). Keep public development independent of provider configuration. Introduce an environment-variable example and configuration validation alongside Auth, with clear public/server-only boundaries and optional-disabled behavior.

Use one Vercel Next.js project with the repository root as Root Directory and the supported Node major and pnpm pin. Local development and Preview use a controlled test Supabase project; Production uses a separate project. Restrict Preview callback allowances to intended project/branch origins. Production uses its exact Site URL and callback endpoints. Publishable Auth keys may enter browser configuration; privileged credentials belong only to a server operation that actually requires them. [Vercel Next.js](https://vercel.com/docs/frameworks/full-stack/nextjs) · [Vercel environments](https://vercel.com/docs/deployments/environments)

Use protected `main` as the initial production branch, with automatic production-domain assignment after a successful Vercel build. Confirm that policy in the actual project settings during release preparation. Before merging a release-bearing change, obtain its selected CI results, Preview smoke evidence and the relevant browser/content/account acceptance. Preview and production may have different commit SHAs and configuration; validate each actual deployment.

Use the existing [hosted smoke and rollback procedure](../engineering/agent-workflow.md#hosted-smoke-and-rollback):

1. Record the Preview deployment ID, full build SHA and passing smoke JSON, plus browser evidence for the changed user journeys.
2. After publication, run the production smoke against the actual production deployment ID, full SHA and formal production origin. Complete production callback/email checks for an account release.
3. Keep the production evidence with its domain, non-secret project/configuration references, provider changes and previous healthy production deployment ID. Take the recovery target from a prior passing production record; the first production release has no such predecessor.
4. If the release fails acceptance, the release owner restores the previous healthy deployment and reruns production smoke using that deployment's original SHA. Review provider configuration separately because reverting website code does not restore provider settings. Record the outcome or the initial-release recovery action.

The current production smoke verifies the deployment bound to the production alias before and after probes. It is a post-publication check; it does not deploy, promote, roll back or validate an unassigned staged candidate as production. A future policy requiring a production check before domain assignment needs an explicit candidate-validation design. A successful CI run alone does not establish production acceptance.

Publish correct titles, descriptions, canonical URLs, sharing metadata, sitemap and robots behavior. Index only published public production content. Keep Preview and private/account routes out of indexing, and verify those settings on their actual origins. Retain useful redirects for renamed public content while preserving appropriate 404s for unknown pages and retired private endpoints. [Next.js metadata](https://nextjs.org/docs/app/getting-started/metadata-and-og-images)

## Delivery sequence

Each delivery PR names its owner, inputs, write scope and acceptance evidence. Remove a delivery from this plan when accepted; do not retain a “Done” row. A merged implementation PR is not sufficient evidence for hosted account, production or store acceptance.

| Order | Outstanding delivery                                                      | Observable result                                                                                                                                                                                                                               |
| ----- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Approve the publication set, content contract and representative layouts. | Named owners and reviewed source material; typed chip/board/release/publication relationships; approved desktop/mobile samples. Establish CONTENT-01 and the UX review baseline.                                                                |
| 2     | Deliver the public product and developer experience.                      | Published chip/product pages and static comparison, local guidance and documentation search, CLI/download resources, support/about and a reviewed showcase. Meet CONTENT-01, JOURNEY-01, DOCS-01 and UX-01 for these pages.                     |
| 3     | Deliver website accounts.                                                 | Configured test and production Auth, working account lifecycle, private access and recovery behavior. Meet AUTH-01, AUTH-02 and the account portion of ENV-01. Work may run alongside public pages after shared interfaces have a single owner. |
| 4     | Accept the first complete website release.                                | Passing Preview and actual production evidence, public/account browser journeys, metadata/indexing checks and a recorded recovery procedure. Meet DEPLOY-01, SEO-01, ENV-01, UX-01 and the preceding content/account criteria.                  |

**Independent product-launch delivery:** implement and enable approved purchase links when product and store inputs are ready, and meet STORE-01. Store readiness does not block the public website or account release.

Schedule interactive comparison, broader site search, GitHub sign-in, Chinese publication and online services separately when their inputs and acceptance are defined. Chinese publication uses reviewed localized content and locale-aware navigation/metadata. Engineering documents, code comments and PRs remain in English; public localized content uses its intended language.

## Launch acceptance

The criteria below define remaining delivery evidence. Existing repository regression checks still apply through the scope selector; they are not outstanding implementation tasks. Record repository checks separately from hosted deployment, account-provider and store results.

| ID         | Acceptance                                                 | Evidence                                                                                                                                                                                                                      |
| ---------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CONTENT-01 | Published technical content is coherent and traceable.     | Approved records and required pages; unique IDs/slugs and valid relationships; revision/status/source attribution; licenses and available checksums; no production fixtures or invented claims.                               |
| JOURNEY-01 | Developers can reach compatible resources.                 | Browser walkthrough from homepage to a real chip, compatible board and matching documentation/software, with an explicit approved alternative where a release is unavailable.                                                 |
| DOCS-01    | Documentation scope is fulfilled.                          | Agreed local guidance, revision-aware resource navigation and basic search over the declared local/indexed content; external manuals clearly identified and links checked.                                                    |
| UX-01      | Published interfaces are usable.                           | Reviewed desktop/mobile layouts, readable tables, keyboard/focus/contrast and reduced-motion checks, meaningful error/loading/empty states and browser screenshots for representative public/account pages.                   |
| STORE-01   | An optional purchase link reaches a usable guest purchase. | Approved origin/product mappings; missing and invalid destinations hide the action; signed-out test-store order and receipt; production destination/configuration confirmation before enabling the link.                      |
| AUTH-01    | Website account lifecycle works.                           | Registration, verification, sign-in, recovery and sign-out in the test project; controlled production email/callback checks; protected account access and session refresh.                                                    |
| AUTH-02    | Private state stays private and failure is recoverable.    | Invalid/expired sessions and unsafe callback destinations are rejected; expired/reused email links and rate/delivery errors handled; two-session cache/logout isolation; public pages work with Auth disabled or unavailable. |
| ENV-01     | Environments and configuration are isolated.               | Actual build SHAs, origins and Supabase project references; intended redirect allowances; no privileged browser credentials; configuration changes and recovery implications recorded without secrets.                        |
| DEPLOY-01  | The delivered website is verified on its hosted versions.  | Separate passing Preview and production smoke records from the existing tool, deployment IDs/full SHAs and production-alias verification; recovery target/procedure and any rollback outcome recorded.                        |
| SEO-01     | Published content has correct discovery behavior.          | Production canonical/social metadata and sitemap; actual Preview no-index behavior; private routes excluded; renamed public links and unknown-route behavior checked.                                                         |

Store acceptance applies when purchasing is enabled. Complete website acceptance includes public content and accounts even when the store is not yet launched. Keep future service authorization and data isolation in that service's own plan.
