# Technical Plan for the Official retroSoC Website

> Version v3.0 · Updated 2026-11-30 (Asia/Singapore)\
> Design and deployment baseline. Use the visual and interaction design of Apple's website, shadcn/ui, Supabase as the first choice for infrastructure, a complete store on the official website, and Vercel for production.\
> Document status. This implementation proposal supersedes the v2.0 deployment baseline. The review covered Vercel's documented capabilities. Site creation, deployment and integration testing are still pending. Services, Container Runtime and Daemons carry Beta labels. The proposed combination must pass the deployment tests in Sections 16–17. Official Medusa validation of this combination as a managed offering has not been established.

## Reading guide

- [Sections 1–4](#project-goals) cover goals, architectural decisions, Apple design references and the technology stack.
- [Sections 5–7](#site-routes) cover routes, repository structure, data ownership and database isolation.
- [Sections 8–11](#customer-identity) cover Supabase sign-in, the commerce identity bridge, transactions, real-time collaboration and Storage.
- [Sections 12–15](#technical-content) cover technical content, Vercel caching and runtime behavior, deployment configuration, environment isolation, releases and operations.
- [Sections 16–18](#implementation) cover implementation, acceptance and kickoff decisions.
- [Section 19](#official-sources) documents official sources and the limits of verification.

<a name="project-goals"></a>

## 1. Project goals and constraints

### 1.1 End-to-end user journeys

The website serves three audiences.

| Audience | Main journey | Outcome |
| --- | --- | --- |
| People exploring the project | Home → chip family → product or application showcase | Understand what retroSoC is for, each product's status and the applications it can support |
| Developers, students and hardware enthusiasts | Chip or reference board → documentation → CLI, SDK or downloads | Obtain traceable development resources that match their hardware revision |
| Buyers | Product or merchandise → cart → checkout → order or after-sales support | Complete a purchase and look it up later on the official website |

The first release includes a landing page, chip catalog and detail pages, retro CLI, reference board and end-product presentations, Showcase, online documentation, downloads, the official store, accounts and support pages.

### 1.2 Required constraints

1. **Use Apple's website as the direct reference for visuals and interaction.** Follow its approach to page hierarchy, product hero images, typography, whitespace, navigation, purchase configuration and motion timing. Use retroSoC's own branding, copy, chip illustrations and product assets.
2. **Use shadcn/ui on the frontend.** Build the site's first-party controls from local shadcn/ui source that the project maintains and customizes.
3. **Prefer Supabase for backend infrastructure.** Use it first for sign-in, application data, real-time communication and file storage. Its Cron, Queues and Edge Functions may handle suitable lightweight scheduled or asynchronous tasks.
4. **Keep the complete store on the official website.** Product, cart, checkout, order and account pages share one hostname, brand experience and account entry point.
5. **Prefer open-source, portable technologies.** The project owns and maintains its code, content, data models and release process, including its business logic when using hosted services.
6. **Preserve evidence and version information for technical content.** Label implemented configurations, design targets, measured results and reference examples separately.
7. **Keep this release focused on the website.** Allow for future collaboration features. Chip simulation, RTL builds and cloud EDA execution are outside the scope of this release.
8. **Deploy the production website on Vercel.** Vercel hosts the website, storefront, documentation and backend for frontend (BFF). The primary design also runs the Medusa API and Worker on Vercel. Supabase and Redis provide external persistence.

“On the official website” refers to the pages users see and the business journeys they follow. Payment SDKs, object storage and Realtime may contact their own service domains. A bank or wallet may temporarily open an external window or page for authorization and then return the user to the site. Test this behavior with each payment method offered. [S40]

### 1.3 Decisions carried forward or superseded in this version

| Area | Decision |
| --- | --- |
| Visual reference | Use Apple for visual acceptance. Earlier research on LIT and UNIQLO informs content planning. |
| Frontend controls | Build first-party controls on shadcn/ui and standardize on Base UI. |
| Documentation UI | Select the matching Base UI version of Fumadocs and use its shadcn theme bridge. |
| User authentication | Supabase Auth supplies website identities and replaces Medusa email/password as the main customer sign-in. |
| Commerce identity | Develop a Supabase → Medusa identity bridge and retain Medusa Customer records and order ownership. |
| Application database | Prefer Supabase Postgres. |
| File storage | Prefer Supabase Storage. Use the official S3 File Provider for Medusa product media. |
| Real-time communication | Use Supabase Realtime. Design order notifications, collaborator presence and persistent data separately. |
| Commerce logic | Continue to use Medusa for prices, inventory, payments, orders and fulfillment. |
| Backend runtime | Retain the Medusa API, Worker and the Redis instance they require in production. Use Supabase for its designated infrastructure responsibilities. |
| Production compute and delivery | Vercel Pro or above, with a Next.js service, a Medusa Container service and a Medusa Worker Daemon. |
| Internal access | Use Vercel service bindings and keep the raw Medusa Store API private for customer operations. |
| Test environment | Run the test Worker on a Production deployment of a separate Vercel staging project. |
| Caching and scaling | Use Vercel and Next.js framework caching and platform scaling. This supersedes the earlier single storefront container design. |
| Content publishing | Git/MDX and reviewed technical release artifacts remain the authoritative sources for published content. |

The main change is where the services run. Vercel Services supports multiple services and private bindings within a project. Container Runtime hosts HTTP containers and Daemons run continuous background processes. Medusa can therefore be evaluated on Vercel itself. Section 14 covers the Beta limitations and the fallback if validation fails. [V02] [V03] [V06] [V07]

## 2. Architecture and responsibilities

### 2.1 Recommended stack

**Vercel + Next.js App Router + TypeScript + Tailwind CSS 4 + shadcn/ui (Base UI) + Fumadocs + Supabase + Medusa v2.**

Each system has a defined responsibility for the user interface, identity and shared infrastructure, commerce operations or technical content.

| Layer | Primary technology | Responsibility |
| --- | --- | --- |
| Website frontend | Next.js, React and TypeScript on Vercel | All public pages, documentation, the store, accounts and collaboration interfaces |
| First-party UI | shadcn/ui, Tailwind 4 and CSS Variables | Navigation, controls, forms, overlays, cart and Apple-style page layouts |
| Documentation | Fumadocs Core/MDX/UI | Compilation, navigation tree, table of contents, version navigation and search |
| User identity | Supabase Auth | Registration, sign-in, verification, password reset, optional OAuth and sessions |
| Application data | Supabase Postgres | Profiles, favorites, content reviews, membership permissions and real-time status projections |
| Real-time features | Supabase Realtime | Private notifications, Broadcast, Presence and database change subscriptions where needed |
| Media and files | Supabase Storage | Product imagery, technical release files, submission attachments and private resources |
| Commerce engine | Medusa API in a Vercel Container service | Products, SKUs, prices, stock, carts, orders, payments and fulfillment |
| Persistent commerce data | Medusa-managed tables in Supabase Postgres | Commerce records |
| Background commerce processing | Medusa Worker in a Vercel Daemon, with Redis | Durable events, jobs, shared locks and workflow recovery |
| Website API layer | Next.js BFF in Vercel Node Functions | Server-side authentication, resource authorization, internal binding calls and safe responses |

Supabase supplies shared infrastructure. Medusa workflows calculate prices, reserve stock, compensate for payment failures and issue refunds. Medusa documents how to connect to a Supabase database and use Supabase S3 Storage. [S21] [S35]

### 2.2 Service relationships

```mermaid
flowchart TD
    Visitor["User browser"] --> Edge["Vercel website domain and routing"]
    subgraph Compute["Vercel project"]
        Edge --> Web["web: Next.js pages and BFF"]
        Web -->|"Private binding"| Commerce["commerce: Medusa HTTP container"]
        Worker["commerce-worker: Medusa Daemon"] -->|"Cache invalidation notice"| Web
    end
    Web --> Auth["Supabase Auth and application data"]
    Visitor --> Live["Supabase Realtime and Storage"]
    Commerce --> DB["Supabase commerce database"]
    Worker --> DB
    Commerce --> Redis["Redis locks, events and workflows"]
    Worker --> Redis
    Commerce --> Live
    Worker --> Auth
    Commerce --> Payment["Payment service"]
    Payment -->|"Designated webhook route"| Edge
    Edge -->|"Allowlisted payment callbacks only"| Commerce
```

Application and commerce data have separate owners and access boundaries. In the first release they may occupy different schemas in one Supabase project. The web build consumes Git content and reviewed technical artifacts. The running application queries products and orders. The API and Worker run as separate processes so background jobs can continue when the HTTP container stops.

### 2.3 One authoritative source for each fact

- Supabase Auth establishes the user's identity.
- Medusa determines which orders belong to the user and whether a product can be purchased.
- The Supabase order-status projection prompts timely UI refreshes. Payment confirmation and authorization to ship remain with Medusa.
- Git and technical release manifests establish the facts published about chips, software and documentation.
- Storage holds file bytes. The database records file ownership, status and version.
- Realtime delivers notifications and session state. Persistent comments, drafts and review outcomes must be written to the database.

## 3. Implementing the Apple design direction with shadcn/ui

### 3.1 Page references

| retroSoC page | Apple reference | Design priorities |
| --- | --- | --- |
| Home | Apple homepage | Simple navigation, a strong hero image, clear product-level headings and a small number of primary actions |
| Chip and hardware details | Long-form product pages such as Mac mini | Give each capability its own section, use large product images and occasional dark sections, and provide direct access to specifications and purchasing |
| Chip family | Mac family navigation and comparison | Family navigation, positioning, product status and model comparisons |
| Store | Apple Store | Category navigation, product cards, purchase configuration and service information |
| Checkout | The continuous Apple Store purchase journey | Limit distractions, show clear steps and a complete order summary, and make errors and confirmation easy to recognize |

These references establish page organization and visual language. Appearance alone does not identify Apple's technology stack. [S01] [S02] [S03]

Use white and light gray as the homepage base and make product imagery the focal point. Use dark sections to highlight demonstrations, architecture or particular capabilities. Keep documentation and forms at a comfortable reading density. Reserve promotional display sizes for short copy.

### 3.2 Initial design tokens

The table proposes starting values for design, frontend implementation and acceptance. No pixel-level measurements of Apple's source were used.

| Property | Proposed starting value |
| --- | --- |
| Light page background | `#f5f5f7` |
| Product surface | `#ffffff` |
| Primary text | `#1d1d1f` |
| Secondary text | `#6e6e73` |
| Primary action | `#0071e3` |
| Hero heading | `clamp(2.75rem, 6vw, 6rem)` |
| Body text | 16–18 px, with reading width controlled separately for documentation |
| Maximum width for standard content | 1200–1440 px |
| Vertical spacing between major sections | 80–144 px on desktop and 48–80 px on mobile |
| Product card radius | 24–32 px |
| Buttons | Pill-shaped primary CTAs. Use a separate, smaller radius for form controls. |
| Type | System sans-serif stack with legible system or open-source fallbacks for Chinese |
| Motion | Mostly fades, product transitions, navigation and contextual explanations. Support reduced motion. |

Map the shadcn `background`, `foreground`, `primary`, `card`, `muted`, `border` and `ring` variables to the same tokens. Define project variables for the size and spacing of brand sections. Give large product cards and input fields independently adjustable radii. [S05]

### 3.3 shadcn/ui as the source for first-party controls

New shadcn/ui projects default to Base UI at the time of this plan. Radix remains supported. Use Base UI throughout the new site and select the corresponding Fumadocs version. [S04] [S09]

| Directory or component | Usage |
| --- | --- |
| `components/ui` | Local shadcn Button, Dialog, Sheet, Input, Select, Tabs, Table, Skeleton and related controls |
| `components/brand` | Project-owned Hero, ProductStage, FeatureSection, ChipFamilyNav and SpecComparison |
| `components/commerce` | Product configuration, cart, checkout and orders composed from local controls |
| `components/auth` | Supabase sign-in, registration, verification and password-reset forms |
| `components/collaboration` | Presence avatars, comments, version conflict notices and notifications |
| Fumadocs UI | Keep the documentation-specific layout and apply site colors and fonts through the official theme bridge. |

Website components own product page layout, imagery, type hierarchy and motion. Build the finished site around those designs instead of shipping the shadcn demo pages.

Use a semantic Next Link or anchor with `buttonVariants` for navigation CTAs. Use Button for actions such as submission and adding to the cart. Adapt older Radix templates to the selected Base UI component APIs during migration. [S06]

### 3.4 Sharing a theme between Fumadocs and shadcn

Keep one Tailwind CSS entry point and include these imports.

```css
@import "tailwindcss";
@import "fumadocs-ui/css/shadcn.css";
@import "fumadocs-ui/css/preset.css";
```

These theme bridge imports also need the generated shadcn theme configuration and the project's tokens. Replace the default Fumadocs color import with the shadcn bridge to keep one global palette active. The Fumadocs preset affects default text, backgrounds and borders, so inspect brand pages, documentation and the store together. [S07]

Keep one owner for theme state. If the website already has a ThemeProvider, disable the built-in Fumadocs theme provider. Start with a light brand theme and style dark product sections locally. The unified theme may also provide a dark mode for documentation. [S08]

Fumadocs retains ownership of its built-in component source when the site applies the shadcn theme.

### 3.5 Reference pages for visual acceptance

Build and review five reference pages before extending the design across the site. Use the homepage, one chip detail page, one product detail page, checkout and one documentation page.

Review the rendered hero proportions, type sizes, line lengths, section spacing, mobile composition, purchase controls, focus states and loading placeholders. Apply the site's own assets, corner radii, icon sizes and button states across all areas.

### 3.6 Page templates and component placement

| Page | Recommended section order | shadcn and first-party components |
| --- | --- | --- |
| Home | Global navigation → brand hero → current chip families → reference products → CLI demonstration → developer resources → official merchandise → footer | First-party Hero and ProductStage, with shared controls for navigation, search and the shopping bag overlay |
| Chip details | Local product navigation → model positioning and status → architecture and capability sections → application demonstrations → specifications → resources and related products | First-party section layouts, Tabs, Table, Accordion and download buttons |
| Product and store item details | Product gallery → configuration and price → delivery information → product story → specifications and compatibility → support | First-party Gallery and Configurator with RadioGroup, Select, Button and Sheet |
| Store | Short title → category navigation → product cards → purchase support | First-party ProductCard, Tabs and filters, Skeleton and empty states |
| Documentation | Global navigation → documentation sidebar, article and on-page contents → versions and related content | Fumadocs layout with consistent search, theme and code-control styling |
| Checkout | Simplified navigation → address, shipping and payment → persistent order summary → explicit outcome | Form, Input, RadioGroup, Alert and Button, with a separate adaptation for the payment provider's component |

The proposed global navigation includes Chips, Products, Developers and Store, with search, account and shopping bag on the right. Local product navigation may stick on desktop and collapse secondary items on mobile. Offer clear hero actions such as “Explore the product” or “Start developing.” Show a purchase CTA only for items actually on sale.

Design loading, unavailable, out-of-stock, repricing, submitting and error states for every purchase control. Include each state in the design deliverables alongside the populated, successful view.

## 4. Dependency baseline and integration strategy

### 4.1 Start with one frontend

Create one Next.js App Router application that integrates shadcn, Fumadocs, Supabase and commerce.

| Dependency | Baseline | Pinning requirements |
| --- | --- | --- |
| Next.js | 16.x App Router | Select a stable patch release that has passed a security review at implementation time. |
| React and React DOM | Matching, compatible 19.x releases | Satisfy the peer dependency requirements of Next, Fumadocs, shadcn and the payment components. |
| Tailwind CSS | 4.x | Follow the official Fumadocs integration. |
| shadcn/ui | Base UI | Pin the generator version and component sources. Track generated source in Git. |
| Fumadocs | Compatible Core, MDX and Base UI packages | Pin each package individually. Their version numbers may differ. |
| Supabase | Official JS SDK and `@supabase/ssr` | Pin released versions and verify SSR, Auth, Storage and Realtime. |
| Medusa | v2, with the workflow review based on v2.23.1 | Pin a compatible set of backend core, SDK and provider releases. |
| Node and package manager | Supported LTS satisfying all engines, and a pinned pnpm | Use the same versions in development, CI and images. |

The Fumadocs installation guide assumes Next.js 16 and Tailwind 4. The DTC starter reviewed earlier has different React and Tailwind dependencies. Reuse its commerce flows and adapt them to first-party components instead of combining entire frontend templates. [S09] [S57]

The kickoff deliverables must include `dependency-matrix.md` and a reproducible lockfile. Record exact versions, upstream sources, licenses, peer checks and production build results. Package declarations on development branches provide compatibility clues. Validate the released packages themselves.

### 4.2 Component and template conventions

- Customize local shadcn source as needed. Review diffs before updating the generator or components.
- Supabase provides shadcn-based Next.js authentication forms whose flows and controls can be reused. [S16]
- Keep a single project implementation of the Supabase client wrapper, `proxy.ts`, locale routing and global CSS.
- Keep the homepage, products, documentation and guest checkout publicly accessible. Remove site-wide sign-in redirects inherited from sample templates.
- Resolve dependency conflicts through an actual install, build and end-to-end tests. Passing with peer checks disabled is insufficient for acceptance.

### 4.3 Open source and portability

Production hosting is fixed to Vercel by the project constraint. Keep the Next.js and Medusa source and container builds portable. Ship first-party shadcn components, content, the identity bridge and business extensions with the project source. Record licenses for the dependencies and assets actually shipped, including the Redis-compatible engine, images and fonts. [S44] [S48]

Managed Supabase is the preferred infrastructure. Migration must address PostgreSQL data, Storage objects, Auth configuration and identities, and Realtime policies individually. A database backup alone cannot reproduce all of those platform behaviors.

### 4.4 Vercel capabilities and stability baseline

| Capability | Status at review | Project use |
| --- | --- | --- |
| Next.js hosting and Node Functions | Primary website runtime | Pages, SSR, Route Handlers and BFF |
| Services and service bindings | Beta | Same-project web and commerce services with internal calls |
| Container Runtime | Beta | Medusa HTTP API with traffic-based scaling |
| Daemons | Public Beta | Continuous Medusa Worker, initially with a fixed instance count |
| Supabase | External backend service retained | Auth, database, Realtime and Storage |

Platform support still requires project-specific Medusa compatibility testing. P0 must exercise cold starts, connection pools, SIGTERM, queue retries, payment callbacks and release rollback. If Beta availability or measured behavior is inadequate, use the fallback in Section 14.12. Production readiness requires successful validation. [V02] [V03] [V06] [V07]

<a name="site-routes"></a>

## 5. Pages and information architecture

### 5.1 Route plan

The example primary domain is `retrosoc.org`. Published pages use `/en` and `/zh-cn`. The table omits the language prefix.

| Path | Purpose | Access |
| --- | --- | --- |
| `/` | Landing page with entry points for the brand, chips, CLI, applications, development and store | Public |
| `/chips` | Chip families and current status | Public |
| `/chips/[slug]` | Chip hero, capabilities, architecture, specifications, resources and related hardware | Public |
| `/chips/compare` | Compare specifications on a common basis | Public |
| `/tools/retro` | CLI workflows, installation, versions and downloads | Public |
| `/products`, `/products/[slug]` | Development boards, reference designs and end products, optionally with purchase controls | Public |
| `/showcase`, `/showcase/[slug]` | Applications, authors, implementation and resources for reproducing the work | Public |
| `/docs/...` | Versioned online documentation | Public |
| `/downloads` | Downloads by product, software version and platform | Public |
| `/shop`, `/shop/[slug]` | Official products and merchandise available to buy, including their configurations | Public |
| `/cart`, `/checkout` | Cart, shipping and payment | Guests allowed |
| `/login`, `/signup`, `/forgot-password` | Sign-in, registration and password recovery initiation | Public authentication UI |
| `/update-password` | Set a new password during recovery | Validate the recovery state |
| `/orders/[id]` | Order confirmation, payment and shipping progress | Customer identity or guest access credential |
| `/account/...` | Account, orders, addresses, favorites and notifications | Supabase sign-in |
| `/studio/reviews/...` | Optional internal content review and basic collaboration | Sign-in and membership role |
| `/support`, `/about` | Support, delivery, after-sales service, project background and contribution information | Public |

Infrastructure paths such as `/auth/callback`, `/auth/confirm` and `/api/*` have no locale prefix. Exclude them and static assets from locale redirects. Give Supabase session refresh its own path allowlist. Private BFF routes can use that branch or their own Route Handler. Authentication callbacks set their own cookies and cache headers and return to a validated internal destination without passing through a forced sign-in redirect.

Redirect the bare root `/` to the configured default-language homepage and return 404 for invalid locales according to an explicit rule. Put public authentication UI in a separate `(auth)` group so it does not inherit mandatory sign-in from the account layout. Validate the recovery state separately on the password recovery page.

### 5.2 A shared identity for website products and store items

Store `canonical_url` and `commerce_product_id` for purchasable content.

- Present a development board and its purchase configuration at `/products/board-x`. Link there from the store listing.
- Present and sell merchandise at `/shop/merch-x`.
- Model chip architecture variants and sales packages separately and link them by ID.
- Third-party projects may link to chips, boards and source code. Inclusion in the showcase confers no official sales status.

In the first release, render `/products/[slug]` and `/shop/[slug]` pages with purchase controls per request. The server resolves the market before generating prices, availability and matching structured data. Only public product data fetched without user credentials is eligible for shared caching. Keep full HTML out of ordinary shared static-page caches. Presentation-only product pages can be generated statically. Fetch customer-group prices and private promotions through a separate private endpoint.

### 5.3 Language and market

`lang` controls content and interface language. `market` determines the sales region, currency, shipping and payment methods. The server maps an allowlisted market to a Medusa region, country and sales channel.

Changing language preserves the cart and market. Changing market requires recalculating prices and availability and reevaluating shipping and payment sessions. The Medusa region supplies the cart currency. The frontend must use the supported region and currency combinations. [S43]

## 6. Repository structure and frontend boundaries

### 6.1 Proposed layout

| Location | Responsibility |
| --- | --- |
| `apps/storefront` | Single Next.js website |
| `apps/storefront/src/app/[lang]/layout.tsx` | Single locale root layout, kept as a Server Component |
| `app/[lang]/(marketing)` | Brand, chips, products, tools and showcase |
| `app/[lang]/(docs)` | Fumadocs child layout |
| `app/[lang]/(docs)/docs/[[...slug]]/page.tsx` | Actual `/docs` entry point. A route group alone adds no URL segment. |
| `app/[lang]/(commerce)` | Store, cart, checkout and orders |
| `app/[lang]/(auth)` | Public sign-in, registration and independent recovery flow |
| `app/[lang]/(account)` | Signed-in user pages |
| `app/[lang]/(studio)` | Internal collaboration pages |
| `src/components/ui` | shadcn source |
| `src/lib/supabase` | Browser, server and admin or restricted server-side client wrappers |
| `src/lib/commerce` | Medusa service, identity bridge, cart and DTO adapters |
| `src/lib/realtime` | Channel contracts, reconnection and state refresh |
| `content` | Reviewed MDX, structured product content and documentation snapshots |
| `apps/backend` | Medusa API, Worker, extension modules, providers and subscribers |
| `supabase/migrations` | Website application tables, RLS, Storage and Realtime policies, and lightweight RPCs |
| `packages/contracts` | Schemas, DTOs, content types and event types |
| `packages/brand` | Tokens and shared brand asset definitions |
| `scripts/import-publications` | Technical release data import |
| `infra`, `tests` | Images, proxy, release tooling and critical acceptance tests |

Set the Vercel project's Root Directory to the repository root and configure Services and Daemons there. Set the `web` service root to `apps/storefront`. The storefront directory is too narrow for the multi-service project's Root Directory.

Add the following deployment files.

| Location | Purpose |
| --- | --- |
| `vercel.json` | Top-level Services, bindings, public routes and Daemons |
| `infra/medusa/Dockerfile` | Build an image from pinned dependencies for reuse by the API and Worker. |
| `infra/medusa/start-api.sh` | Select server mode and start the HTTP API. |
| `infra/medusa/start-worker.sh` | Select worker mode, handle signals and run background tasks. |
| `infra/release` | Scripts for migrations, candidate deployments, promotion, rollback and environment checks |

In services mode, place build, framework and functions configuration on the relevant service as specified by Vercel. Daemons accept a different set of fields and need their own configuration. [V05] [V08] [V22]

Route groups do not appear in URLs. Share one root layout across sections to avoid full-page navigation between separate root layouts. Give Fumadocs, the store and accounts their own child layouts. [S49]

### 6.2 Client and server responsibilities

- Keep sign-in and cart cookies out of the root layout so public content can be prerendered.
- Use small Client Components for global account state and the cart badge.
- Use the Supabase browser client for session synchronization and authorized Realtime, Storage and application data access.
- Perform verification and business calls on the server in Next Server Components and the BFF.
- Route commerce operations through the BFF. Keep the browser from connecting directly to authenticated Medusa Store API endpoints.
- Call shared services directly from Server Components, avoiding HTTP calls back to the application's own BFF. [S50]
- Authorize access to each resource according to the API's purpose. A Proxy sign-in check alone is insufficient.
- Keep public pages prerenderable. Displaying an avatar should require neither an Auth service call from the page nor dynamic rendering of the entire page.

Vercel service bindings are available only at server runtime. Builds and Proxy/Middleware cannot use them to call internal Medusa. Generate technical content from Git and read products during a Server Component request or BFF execution. `generateStaticParams`, build-time sitemaps and content prerendering cannot assume a live Medusa binding. [V03]

Fluid compute may handle multiple concurrent requests in one process. Create or pass Supabase user clients, customer JWTs, cart IDs and request headers per request. Keep them out of mutable globals. Reuse only objects safe to share, such as stateless connection pools, SDK configuration or suitable caches. [V12]

## 7. Supabase database and data ownership

### 7.1 Default deployment with one project and explicit schema and role isolation

Use one Supabase project per environment for the first release.

| Schema | Owner | Data API exposure |
| --- | --- | --- |
| System schemas such as `auth`, `storage` and `realtime` | Managed by Supabase | Use platform access mechanisms. Business migrations do not take ownership. |
| `public` | Default location for commerce tables, managed by Medusa migrations | **Remove from the website Data API's exposed schemas.** |
| `api` | Website profiles, favorites, collaboration, notifications and status projections | Expose as needed, with table-specific grants and RLS. |
| `app_private` | Internal server records, synchronization logs and internal authorization data | Private |

Medusa supports connecting to Supabase through a database URL. Retaining its default schema reduces the ORM, module-link and migration changes needed for the first release. [S21]

Establish the permission baseline before creating commerce tables.

1. Expose only explicitly approved application schemas through the Data API. Remove `public` from the exposed list.
2. Revoke existing browser-role grants on Medusa tables, sequences and functions.
3. Set default privileges for the migration roles that actually create tables so future tables stay private. For functions, also check the global default execute privileges of `PUBLIC` and regrant execution to intended callers.
4. Check reachability through REST, GraphQL, functions and views as well as through the frontend.
5. Exclude raw Medusa order, customer, address and payment tables from browser-facing Realtime subscriptions.
6. Run permission regression tests after every database migration.

Supabase requires explicit exposure and grants for custom schemas. Grant only the access this project needs. The blanket grants in the documentation examples are too broad for this design. [S23] [S24] [S25]

### 7.2 Migration and connection roles

- `medusa_migrator` manages commerce schema changes.
- `medusa_runtime` serves the Medusa API and Worker with the privileges they need at runtime.
- The website migration role manages only website-owned schemas. Run Storage and Realtime platform policy changes in a separate step with suitable privileges. The ordinary application role cannot assume ownership of system tables.
- `anon` and `authenticated` access data only through permitted APIs, RLS and Storage or Realtime policies.
- Prefer a restricted server-side database role for status projection writes. Code using a Supabase secret key must verify business permissions on the server first.

These role names are project proposals. Create and configure them explicitly in the selected deployment.

Each Medusa API Container instance and Worker Daemon uses a server-side database connection pool. Choose a Supabase direct connection or session pooler according to network capabilities. In IPv4-only environments, check the session pooler first. Prefer direct connections for migrations and backups. The transaction pooler has different session semantics and limits. Validate it before considering it as the default for the Medusa ORM or migrations. [S22]

Budget for maximum concurrent API instances × connections per instance, plus the Worker, migrations and Supabase system use. Container autoscaling multiplies connection demand. In P0 configure small pools, timeouts, connection recycling and capacity limits, then load-test concurrent requests. The Next BFF should normally use Supabase HTTP APIs and the internal Medusa binding to avoid opening a direct database connection for each request.

Place compute close to Supabase and Redis where possible. Section 14 includes a region example. Measure database round trips separately from CDN region selection.

### 7.3 Tables and write authority

| Data | Proposed owner | Writer or rule |
| --- | --- | --- |
| Sign-in identities and credentials | Supabase Auth | Official Auth flows |
| `api.profiles` | Supabase | Users can edit public profile fields. Keep administrator roles out of user-editable fields. |
| `api.favorites` | Supabase | Users manage their own favorites. |
| `api.workspaces`, `api.workspace_members` | Supabase | Manage workspaces and membership under role-based permissions. |
| `api.review_threads`, `api.review_comments` | Supabase | Workspace members read and write according to their permissions. |
| `api.content_drafts` | Supabase | Store structured drafts and revisions. Official technical specifications require separate publication. |
| `api.notifications` | Supabase | The server creates notifications. Users may update only their own read status. |
| `api.order_status_projection` | Supabase | The Worker writes minimal status. Users may read only their own projections. |
| Supabase subject → Medusa identity/Customer | Medusa Auth and the custom bridge module | Server-maintained. Users cannot edit the mapping. |
| Products, prices, inventory, carts, orders and refunds | Medusa | Medusa APIs and workflows |
| Published chip content and documentation | Git and release manifests | Technical review and release process |

Keep `order_status_projection` limited to the necessary order reference, user ownership, payment and fulfillment summary, version and synchronization time. Exclude addresses, card information and full order details. Query Medusa for the actual order.

### 7.4 Scaling and stronger isolation

If traffic, team permissions or recovery policies require stronger isolation, move the commerce database to a second Supabase project, disable browser-facing data access there and preserve stable identity mappings and service interfaces.

A dedicated `medusa` schema is another option. On the selected Medusa release, validate installation, migrations, module links, jobs and recovery end to end. The existence of a schema configuration option establishes no Supabase integration test result.

<a name="customer-identity"></a>

## 8. Supabase sign-in and the commerce identity bridge

### 8.1 One customer sign-in for the website

Use Supabase Auth for all website users. For the first release, the recommended login features are email registration, password sign-in, email verification and password reset. GitHub OAuth may be added for developers after the first integration. Build all forms with local shadcn controls.

Configure a production email service, templates, allowed callback URLs and rate limits. Use a dedicated sending service for public registration in production. Supabase's default email service is unsuitable for that purpose. [S56]

Distinguish the Supabase user, the Medusa Customer and the internal operator.

| Entity | Purpose | Creation |
| --- | --- | --- |
| Supabase User | Website identity | Auth registration or OAuth |
| Medusa AuthIdentity/ProviderIdentity | Link an external identity to a commerce actor | Custom Auth Provider |
| Medusa Customer | Customer information, addresses and order ownership | Medusa customer workflow |
| Medusa Admin User | Product, inventory, shipping and refund operations | Separate operations account and permissions |

Signing in as a website user grants no operational privileges. The initial operations console may use Medusa Admin's own login. Website customers sign in only once.

Use `authMethodsPerActor` to restrict `customer` to the project's `supabase` provider and `user` to the chosen admin provider. Reject unsupported actor and provider combinations. [S64]

### 8.2 SSR and cookies

Use the official `@supabase/ssr` package with a browser client and a separate server client per request. Authentication callbacks use PKCE or the official token verification flow. [S12] [S13]

**Manage the Supabase session and commerce credentials separately.**

- Standard Supabase SSR requires the browser to maintain its session. Setting all session cookies to `HttpOnly` would prevent this.
- Use the Supabase access token for the current user's Realtime, Storage and application table access.
- Store the Medusa-issued customer JWT in an external server-side session store such as Redis. Keep it out of the browser and retain it independently of any one Vercel Function's memory.
- Give the browser only a random commerce session identifier. Set its cookie to `HttpOnly`, `Secure` and an appropriate `SameSite` value.
- Bind guest carts server-side or use an unforgeable access credential. A cart ID supplied by the client is insufficient authorization.

This follows Supabase's official browser-managed SSR session design. A future requirement to keep all identity credentials server-side calls for a fully BFF-proxied authentication design. Changing cookie attributes alone is insufficient. [S13] [S15]

On token refresh, propagate the cookies and cache-related headers received by `setAll(cookiesToSet, headers)` to the final response, including on redirects. Responses containing sign-in state or refreshed cookies require private, unshareable caching. [S12]

Refresh sessions only on authentication, account and collaboration routes and BFF routes requiring user context. Avoid global Proxy calls to Auth that would disable caching for the public homepage, docs and chip pages. Allow guest access to the cart and checkout.

### 8.3 Verification and authorization

| Method or check | Project use |
| --- | --- |
| `getClaims()` | Verify the JWT signature, expiry and identity claims on ordinary protected requests. |
| `getUser()` | Obtain current server-side user state from Auth for the identity bridge, sensitive account operations and routes that must check session revocation. |
| `getSession()` | Extract the raw token when needed. The returned user object alone is insufficient for authorization. |
| Resource authorization | At every service endpoint, check the verified user's rights to the order, workspace or attachment. |

An unexpired JWT can outlive a change in server-side session state. Verify the current Supabase session before establishing a commerce identity across systems. Decoding a token alone is insufficient. [S12] [S13] [S14]

### 8.4 Custom Supabase Auth Provider

The identity bridge is a major integration to build. Medusa provides Auth Provider extension points and a third-party login flow. Customer endpoints require a Medusa Customer JWT. A Supabase JWT cannot be used directly in its place. [S17] [S18]

The proposed sign-in flow has eight steps.

1. The browser signs in with Supabase and calls the same-origin `POST /api/commerce/session`.
2. The BFF verifies the current Supabase user and session and extracts the access token.
3. The BFF calls Medusa's `/auth/customer/supabase` through the runtime `MEDUSA_INTERNAL_URL` binding. The project implements the `supabase` provider ID and defines the request field carrying the token.
4. The provider verifies the configured Supabase issuer, allowed audience and algorithms, signature, expiry and subject. Use server-verified results when user details are needed.
5. Use `issuer + sub` as the stable external identity key to retrieve or create the Medusa AuthIdentity. Use verified email only as contact information.
6. If the first sign-in finds no Customer, run the customer account creation flow. Enforce uniqueness, lock by external identity and reread and retry after a conflict to prevent concurrent requests from creating duplicate accounts.
7. Medusa binds the Customer to the identity metadata and issues a JWT with the correct customer role.
8. The BFF binds the commerce credential to the current Supabase user and session and returns a safe sign-in result.

On first third-party login, Medusa may have an identity without a Customer. Complete customer creation and update the token before calling customer endpoints. [S18] [S19]

`/api/commerce/session` is a project-owned BFF route. Record the actual, version-specific contracts for the provider, Customer creation and token update when implementing it.

```mermaid
sequenceDiagram
    participant Web as Website browser
    participant Auth as Supabase Auth
    participant BFF as Website BFF
    participant Shop as Medusa
    Web->>Auth: Register or sign in
    Auth-->>Web: Supabase session
    Web->>BFF: Establish commerce session
    BFF->>Auth: Verify current user and session
    Auth-->>BFF: Server verification result
    BFF->>Shop: Verify with custom provider and map identity
    Shop-->>BFF: Commerce identity token
    opt First account creation
        BFF->>Shop: Create and bind Customer, then update token
        Shop-->>BFF: Token with customer role
    end
    BFF-->>Web: Commerce session cookie and safe user summary
```

User-editable Supabase `user_metadata` must never determine admin roles, workspace permissions or a Customer ID. If the account lacks a verified email address, verify the required contact information first. OAuth and phone-based accounts may lack fields required for commerce account creation.

Do not merge accounts automatically on an existing email conflict. An email change leaves the `issuer + sub` mapping intact. A matching address cannot authorize taking over another customer's record.

### 8.5 Sign-out, refresh and revocation

Medusa refreshes tokens using its own existing identity. It does not automatically consult Supabase about sign-out. Deleting a Medusa session alone does not revoke all previously issued JWTs. [S20]

The project must implement all of the following.

- Restrict Medusa cart, customer, order, return and identity refresh endpoints, including those that allow guests by default, to the controlled BFF or internal network. The BFF verifies customer ownership or a guest credential. Expose only explicitly approved public catalog endpoints and payment callbacks. CORS alone provides no access isolation. [S63]
- Before each use of a commerce identity, the BFF checks its binding to the current Supabase session. Verify session state live for sensitive access.
- Give commerce JWTs an appropriately short lifetime and revalidate with Supabase before renewal.
- To sign out the current device, explicitly call Supabase `signOut({ scope: "local" })` and clear that device's BFF commerce session, caches, channels and private UI.
- For “Sign out all devices,” select global scope explicitly and invalidate server sessions and commerce bindings. Reserve the default global sign-out behavior for the all-device action. [S65]
- Define revocation latency through invalidation checks and tests. Clearing browser cookies alone cannot guarantee immediate revocation of every cross-system token.

In the primary Vercel design, web reaches commerce through a service binding. The binding provides internal connectivity, performs no customer verification and bypasses the public Firewall, Deployment Protection and top-level Middleware. The BFF and Medusa must enforce the identity bridge and order authorization themselves. Controls in the website Proxy or WAF alone are insufficient. [V03]

### 8.6 Guest carts and past orders

Guests can purchase directly. At sign-in, transfer only the current visitor's own cart to the corresponding Customer. Reject another customer's cart and avoid silently merging two existing carts. [S60]

Implement these constraints through BFF ownership checks and workflow validation. Verify the default cart-transfer endpoint against each project requirement.

Claim past guest orders using an expiring credential and verification of the original order contact email or original owner's authorization. A matching sign-in email must never trigger bulk reassignment. [S61]

Medusa supplies an order-transfer workflow. The project must provide credential expiry, notification of the original owner and the verification page. The default transfer token alone does not implement these features.

Grant access to guest order details through a short-lived credential or a verification email. An order ID in a public URL grants no read access.

## 9. The complete store on the official website

### 9.1 Pages and APIs

Keep the following purchase journey on the website.

`Product or store item details → cart → shipping and payment → on-site order confirmation → on-site orders and after-sales support`.

The single Next.js frontend renders every purchase page. Medusa Admin serves internal operations.

The project will implement the following BFF endpoints. They require explicit contracts and implementation.

| Endpoint | Purpose | Key constraints |
| --- | --- | --- |
| `GET /api/catalog` | Public product list adapted to the market | Validate `lang` and `market` query parameters explicitly and include both in the cache key. Read no personal session. |
| `POST /api/cart` | Create a guest or customer cart | Allowlisted market and controlled sales channel |
| `POST /api/cart/items` | Add or update items | Check SKU, quantity, channel, availability and cart ownership. |
| `POST /api/checkout/address` | Address and shipping options | Validate the shipping country and format server-side. |
| `POST /api/checkout/payment-session` | Prepare payment for the current total | Medusa supplies the amount. |
| `POST /api/checkout/complete` | Complete the cart and obtain the order | Deduplicate retries, check identity and support result lookup. |
| `GET /api/orders/[id]` | Order and fulfillment status | Customer ownership or guest credential |
| `POST /api/orders/[id]/support` | After-sales request | Check authorization and attachment ownership. |

Record paths and methods in OpenAPI or the contract files. Product cards may cache display prices, but checkout must recalculate them.

### 9.2 Prices, channels and inventory

- Medusa calculates prices, discounts, tax, shipping and totals. The client formats them for display.
- Medusa v2 represents amounts in major currency units with its own precision handling. Adapt each payment integration to its required units instead of assuming all amounts are in cents. [S42]
- Manage region, currency, shipping country and payment methods together in market configuration.
- Add read-only checks in the validate hooks of `addToCartWorkflow` and `completeCartWorkflow`. Reject items that no longer belong to the cart's allowed sales channel. Implement this project rule explicitly. Product list filtering and channel inventory checks alone are insufficient. [S62]
- Enable inventory management and disallow backorders for physical goods in the first release. Presales require their own policy and workflow.
- The standard cart completion flow reserves stock when the order is placed. Adding an item to a cart does not reserve it. [S39]

Show current availability in the cart. Omit reservation countdowns where no reservation exists. A future limited-quantity sale that locks stock will need separate expiry, release and compensation logic.

### 9.3 Checkout and payment

Users select products, enter addresses, choose shipping, supply payment information and confirm orders on the website. Embed the provider's payment component in `/checkout` where supported and let it handle card details.

Evaluate Stripe first for international markets. For mainland Chinese wallets, validate the provider against the operating entity, its ability to receive funds and the target market. Confirm merchant onboarding and payment method availability separately from framework selection.

Methods requiring 3DS, bank or wallet authorization may temporarily leave the page and return. The website owns the return URL and error recovery pages. [S40]

Distinguish these events and states throughout the transaction.

| Event or state | Meaning |
| --- | --- |
| Payment Session created | A server-side session is ready for payment. |
| Authorized | The provider permits a subsequent charge. Capture may still be pending. |
| Captured | The provider has completed the corresponding capture step. |
| Order created | Medusa has placed the order. Check the actual payment state separately. |
| Fulfilled or shipped | The applicable fulfillment action has been processed. Customer receipt is a separate event. |
| Refund status | Distinguish requested, processing, succeeded and failed. A successful refund does not automatically return goods to stock. |

For in-stock merchandise in the first release, explicitly choose automatic capture or a capture policy confirmed by operations. Check the Medusa Stripe provider defaults against that decision before adopting any starter settings. [S41] [S58]

After changes to address, quantity, discounts or shipping method, recalculate the total and update the relevant payment collection or session. Keep amount and line-item mutations out of the `completeCartWorkflow` validate hook. [S38]

### 9.4 Failure recovery and idempotency

Determine success from the completed order result returned by Medusa and the payment state. A browser redirect, success animation or Realtime message cannot substitute for server confirmation.

Medusa's current complete-cart workflow includes payment-failure compensation. It voids uncaptured authorizations, refunds captured payments according to the workflow and handles a concurrent request that already completed the order. [S38]

The project must also implement the following.

1. Assign stable operation keys to repeated clicks, client retries, duplicate webhook deliveries and repeated background execution.
2. After a network timeout, query cart or order state and provider state first. Record an unknown outcome separately from a failed payment.
3. Preserve the raw webhook request body. Verify signatures and process events according to the provider contract. Expose only the required callback paths.
4. Continue order processing via server events and recovery jobs after the browser closes.
5. Deduplicate custom side effects separately, including email, real-time projections and fulfillment notifications.
6. For failed refunds, retain the provider reference, status and retry history so retries address the same operation.
7. Reconcile anomalies across payments, orders and inventory regularly. Route records requiring human intervention to an operations queue.

After a timeout or failure response, the frontend should query and recover through the transaction workflow before taking action. It must not issue a refund on its own.

Vercel Containers may scale down when idle. The first callback or checkout request may incur a cold start. Test that case and record callback receipt, handoff to durable background processing, provider signature verification and the eventual business change separately. Never acknowledge success and leave required transaction work solely to `after()` or `waitUntil()`. [V06] [V29]

## 10. Supabase Realtime and real-time collaboration

### 10.1 First-release scope

Define real-time updates and collaborative editing as individually testable features.

| Capability | First-release treatment | Persistent data |
| --- | --- | --- |
| Order and notification refresh | Users see status changes on the website. | Medusa is authoritative. Supabase stores a minimal projection. |
| Review presence | Workspace members see who is viewing a document. | Presence handles online state. Individual join and leave events need no permanent record. |
| Content comments | Notify members of new comments and resolution changes in real time. | Postgres comment tables |
| Structured drafts | Check the revision and surface conflicts explicitly. | Postgres drafts and versions |
| Simultaneous rich-text editing | Separate later increment | CRDT documents, snapshots and change logs |

If multi-user content operations are unnecessary in the first release, keep `/studio` closed while retaining the data model and interfaces. Real-time commerce notifications may still launch. Availability of Realtime alone does not justify adding a full collaborative document product to the website schedule.

### 10.2 Private channels and permissions

Use channels with names such as the following.

- `user:{supabase-sub}` carries user notifications.
- `review:{workspace-id}:{document-id}` carries reviews, presence and draft changes.

Use private channels with authorization policies on `realtime.messages`. Control sending and receiving separately, and admit only current workspace members to workspace channels. A channel name grants no access. Disable public channel access if the application uses only private channels. [S27]

Subscribe only to channels used by the current page. Reevaluate authorization and subscriptions on membership removal, sign-out and token updates. Recheck permissions for server reads and writes. Reserve `realtime.messages` for channel authorization. Persist chat or comment history in its own tables. [S27]

Realtime caches channel authorization, so existing connections may survive membership removal. Define and test the revocation window arising from JWT lifetime and reauthorization. Send only necessary state or invalidation hints over channels. Serve private content through endpoints that check current membership. Voluntary client disconnection is part of normal operation and cannot guarantee revocation. [S27]

Use Presence for low-frequency online status and active-page information. Where high-frequency transient events such as cursor motion are genuinely needed, throttle Broadcast updates. Avoid writing every movement to the database or Presence. [S29]

### 10.3 Synchronizing order status

Use a private channel per registered customer. For guest orders, use authorized BFF queries and moderate polling. Guests can receive order updates without creating a Supabase account.

Follow this sequence to refresh order status.

`Medusa operation completes → durable event and Worker → read current order state → write minimal projection idempotently → notify via private Broadcast → UI queries again`.

Supabase documents how a database change can trigger Broadcast. Generate lightweight notifications from the projection table to keep raw commerce records out of customer broadcasts. [S28]

The implementation must meet these requirements.

- The Worker derives projections from authoritative records and records an event key, version or update time.
- Prevent older events from overwriting newer state and duplicate events from creating duplicate user notifications.
- Retry failed projection writes and fill gaps through periodic reconciliation.
- Treat Medusa writes and projection updates as separate operations. If introducing an outbox, document how it shares a transaction with the business write.
- Query the full state again after WebSocket disconnection. Fall back to polling or manual refresh when the connection cannot recover.
- Include only necessary resource references or invalidation hints. Exclude addresses, payment information and other private details from messages.

Realtime cannot guarantee that the application receives every notification. Use a separate transaction log and durable task queue where those guarantees are needed. [S30]

### 10.4 Minimal collaboration

Write review comments to the database before notifying other members. Use optimistic concurrency for structured drafts, for example by sending `expected_revision` with an update. On a revision mismatch, return a conflict and allow the user to compare or reload so changes are never silently overwritten.

Publish through drafts and comments → review → Git PR or controlled content release. Collaborative pages must have no direct write path to published chip specifications.

If concurrent editing like Google Docs becomes necessary, Yjs and an editor integration may sit above Supabase authorization and transport. Implement CRDT update persistence, reconnect replay, snapshots and compaction separately. Broadcast and Presence do not supply those editing semantics. [S31]

## 11. Supabase Storage and media handling

### 11.1 Bucket plan

| Bucket | Visibility | Contents and writers |
| --- | --- | --- |
| `brand-public` | Public read | Brand imagery and reviewed product assets, written by the release job |
| `products-public` | Public read | Store product images, written through Medusa or operations workflows |
| `releases-public` | Public read | Published PDFs, firmware or CLI packages and checksum manifests, written by the release job |
| `submissions-private` | Private | Original submission materials accessible to the submitter and reviewers |
| `support-private` | Private | After-sales attachments accessible to the customer and authorized support staff |

These are proposed bucket names. Public bucket reads bypass per-user read RLS. Writes still require explicit authorization. Read private files under user identity and policies, or issue a short-lived URL after server-side authorization. [S32] [S33]

A signed URL is an access credential for its lifetime. Use a controlled server download for material that requires stricter immediate revocation, and avoid issuing long-lived links for it.

### 11.2 Medusa product media

Use the official `@medusajs/medusa/file-s3`. Configure the Supabase S3 endpoint, region, bucket, access key and public file URL. Set `forcePathStyle` according to the official Supabase integration instructions. [S35]

Supabase S3 access keys are highly privileged and can bypass RLS. Limit their use to trusted server-side Medusa and release code. Ordinary users access only their authorized private paths via a Supabase user JWT or controlled signed upload, without receiving the S3 service key. See Section 14.6 for the shared variable boundary in one Vercel Services project. Per-service secret isolation cannot be assumed. [S34]

### 11.3 File versions, uploads and backups

- Use content hashes or versioned directories for public static assets so replacing a filename cannot leave cached files out of sync with the docs.
- Record the product or software version, platform, source commit, file size and checksum for official downloads.
- Restrict upload size, type and allowed paths. Generate filenames server-side and review submissions before publishing.
- Serve potentially executable or renderable attachments as safe downloads. Never execute user-uploaded HTML or SVG directly on the official website.
- Evaluate resumable uploads for large files. Determine file limits from the actual plan and project settings.
- Use only officially supported S3-compatible operations. Verify any needed AWS S3 semantics or versioning support. [S36]
- Database backups exclude Storage object bytes. Back up objects and manifests separately and test restoring the objects and database records together. [S37]

### 11.4 Uploads and downloads on Vercel

Upload large browser files directly to Supabase Storage. The BFF verifies identity, allocates object paths, issues limited upload permissions and confirms metadata. Serve public downloads from Storage or a CDN. Issue short-lived signed URLs after authorizing private downloads. Design a separate streaming path for exceptional files that need authorization on every proxied request.

Vercel Functions have a default request body limit of 4.5 MB. Some runtimes offer larger request bodies in Beta. Keep the first release within the default. Test the actual Medusa Admin image upload path and enforce size limits. Release jobs upload large documents, videos and CLI installers directly to Storage, bypassing the checkout and store APIs. [V10]

<a name="technical-content"></a>

## 12. Content, documentation, CLI and search

### 12.1 Published technical material follows the release process

The retroSoC source snapshot reviewed for this plan is `963b5c7ead70dc68551df8fa4aaafaf12fe36c90`. It distinguishes runnable Tiny and Mini profiles from the Std and Pro roadmap. It also distinguishes implemented behavior, design goals and hardware capabilities still awaiting verification. [S53]

Preserve those distinctions during website content import. Concise Apple-style copy must not present target frequencies, planned interfaces or reference examples as mass-produced or measured results.

The proposed model uses the following entities.

| Entity | Key fields |
| --- | --- |
| `ChipProfile` | family, profile, hardware_revision, status, source_commit |
| `TechnicalClaim` | Name, value and unit, implemented/measured/target/reference, conditions and evidence link |
| `TechnicalRelease` | version, source_commit, review status, manifest, PDF, data and checksum |
| `HardwareProduct` | Chip profile, board revision, compatible resources, images and optional commerce_product_id |
| `SoftwareRelease` | version, platform and architecture, file, checksum, release date and compatible hardware |
| `Showcase` | Author, chip or board, reproduction steps, source code, review status and assets cleared for use |

Manage product status and store inventory separately. Public visibility, draft technical documentation and availability for purchase each need their own field.

### 12.2 Importing technical release artifacts

The hardware repository already has a Python/Typst publication process that produces PDFs, structured data and a manifest. The website should consume reviewed outputs. Keep that toolchain out of web requests. [S54]

Import a technical release in six steps.

1. Select an approved source commit, profile and technical release version.
2. Generate and inspect material in the technical publication environment.
3. Export the fields, files and sources cleared for public website use.
4. Validate the JSON schema, reference integrity, file hashes, version and status.
5. Generate a content PR for the technical owner to review both the public-facing summary and the underlying data.
6. After merge, generate pages and search indexes and upload versioned files.

Automate imports only for approved snapshots. A dev commit in the hardware repository does not automatically constitute an official website release. Select material appropriate for readers when drawing on maintenance records and internal operating instructions.

### 12.3 Online documentation

Use Fumadocs and MDX. The proposed hierarchy is `product/documentation version/section`. Derive the version list from release manifests, preserve historical versions and give readers a clear path to the current version.

First-release documentation should cover the following.

- Getting Started covers choosing a board, obtaining tools and running a first example.
- Chips and hardware covers architecture, interfaces, constraints, specifications and versions.
- retro CLI covers installation, connection, configuration, common workflows and troubleshooting.
- SDK and firmware covers builds, interfaces, examples and the compatibility matrix.
- Reference provides entry points to registers, APIs and generated resources.
- Include migration notes, change history, FAQs and support.

Use stable canonical links and add redirects when names or directories change. Each page shows the applicable product and version, the basis for its update and an “Edit this page” link. Use Fumadocs navigation to organize the material. The website data model owns product version rules. [S10]

### 12.4 CLI presentation and downloads

Follow the structure of an Apple product page for the CLI. Explain the tool's purpose and supported workflows, then provide a terminal demonstration, installation and downloads, documentation and version information.

Record real commands and verified output for the terminal demo, with a static text fallback. Source installation instructions, platform support and versions from the actual release manifest. Display development status for unreleased platforms. Omit invented commands and empty download buttons.

The first release has no need to run actual chip tools in the browser. Interactive demonstrations may use deterministic local example data clearly labeled as a demo.

### 12.5 Unified search

Offer one search entry point with three result categories covering documentation, products and chips, and tools and downloads. Show the result category, applicable version and a direct link.

Fumadocs' built-in search uses ZBSearch at the time of this review. The Orama name in the older documentation URL refers to an earlier engine. [S11]

Use Fumadocs public-content search in the first release and adapt it to the site-wide index. Test Chinese word segmentation, chip model numbers, abbreviations, version filters and mixed Chinese and English text. Add a search service only if those tests reveal a real gap. Keep private orders, comments and accounts out of the public index.

### 12.6 Content operations

Publish the first release through Git and MDX. Supabase-backed draft reviews, comments and Presence in `/studio` are optional additions once there is a confirmed need for multiple editors. Operators may then collect material and comments there. Publication still requires review.

If nontechnical editors later need frequent drag-and-drop composition, a CMS may be added. Keep one content schema and render independently of any CMS's proprietary block structure. Introduce no parallel set of CMSs and editors in the first release.

## 13. Rendering, caching, performance and accessibility

### 13.1 Cache policy by page responsibility

| Page or data | Strategy | Invalidation |
| --- | --- | --- |
| Home, chips, CLI and showcase | Generate at build time or update incrementally under controlled conditions. | Content release |
| Documentation and download manifests | Versioned static content | New version or revision |
| Product or store item HTML with purchase controls | Resolve market per request and keep the full page out of shared caches. | Current request. Descriptions and public product data may be cached independently. |
| Store descriptions and public catalogs | Cacheable with language and market in the key | Medusa product or price changes |
| Personal prices and promotion eligibility | Dynamic and private | Current session and server calculation |
| Cart, checkout, orders and account | Dynamic and excluded from shared caches | Refresh after each business action. |
| Private collaboration and attachment authorization | Dynamic and private | Permissions, revision and authorization result |
| Auth callback and session refresh responses | `private, no-store` | Excluded from shared CDN caching |

Keep prices isolated across markets and customer groups. A CDN must not cache an authentication response containing `Set-Cookie` as a public page. [S12]

Use Vercel-managed Next.js caching and ISR. This version replaces the single frontend container and local cache directory design. It requires no additional shared Next file-cache layer for the first release. [V23]

Apply the following cache rules.

- Source build-time and rendered body content from reviewed Git or content snapshots. Group runtime product data by `lang + market + product`.
- Set explicit `no-store` for private sessions, carts, accounts, orders, payments and permission checks. Forward authentication refresh headers to the final response.
- On product changes the Worker calls the web service's authenticated invalidation endpoint. Verify the event identity and allowed resource scope before deriving the tag. Reject anonymous requests to invalidate arbitrary site data.
- With the pinned Next.js version, use `revalidateTag(tag, 'max')` for updates that tolerate briefly stale data. When immediate expiration is required, use an officially supported immediate-expiry method. `updateTag` has a different execution scope from a Route Handler and cannot simply be copied into a webhook. [V24] [V25]
- Vercel documents that App Router tag and path invalidation covers domains and deployments in the same project and environment. Invalidating a separate staging project's caches leaves production caches intact. [V23]
- Omit a second Vercel Runtime Cache from the first release. If one is added, specify its own invalidation mechanism. Next's tag API cannot be assumed to clear every cache. [V29]

Redeploying code cannot replace product event synchronization. Checkout always recalculates using Medusa. During rolling shutdown, an old Worker may still call the old deployment's binding. Keep the invalidation protocol backward compatible and record each result. [V03] [V07]

### 13.2 Performance budget for Apple-style pages

Calibrate the initial performance targets using the reference pages on real devices and networks.

- Display core content independently of scroll animations.
- Prioritize a static product image or poster above the fold and load video on demand.
- Supply responsive image sizes, explicit width and height, and modern formats.
- Load 3D and complex animations on demand and provide a lightweight mobile fallback.
- Keep background collaboration code, order tables and the full documentation search index out of the initial page load.
- Keep global account status and the cart badge from forcing full-page client rendering.
- Use Client Components only for elements that need interaction.

After launch, track the 75th percentile separately for mobile and desktop, targeting LCP ≤ 2.5 seconds, INP ≤ 200 milliseconds and CLS ≤ 0.1. Use prelaunch lab tests to find problems. Label them separately from real-user measurements. [S51]

### 13.3 Accessibility and interaction

Target applicable WCAG 2.2 AA page requirements, including keyboard navigation, visible focus, form labels, associated errors, contrast, zoom and assistive technology operation. [S52]

Test navigation menus, product configuration, Dialog and Sheet, checkout and payment controls, documentation search, code copying, errors and order status changes. Provide cues beyond color or motion alone.

Disable nonessential scrolling and parallax effects for users who request reduced motion. Keep natural scrolling through payment and checkout. Clearly locate form errors and prevent decorative animations from stealing focus.

### 13.4 SEO and measurement

- Give products and chips clear canonical URLs and avoid indexing duplicate pages for the same product entry.
- Generate metadata, hreflang, sitemaps and Open Graph data for each language.
- Populate Product and other structured data only with actual prices, availability and existing content.
- Exclude previews, accounts, checkout and private reviews from search indexes.
- Return the body content and main links of public pages from the server.
- Record searches with no results, documentation entry points, add-to-cart events and the checkout funnel. Keep private order details and attachment contents out of analytics.

## 14. Vercel production deployment, environments and releases

### 14.1 Production services and hosting plan

The primary design deploys website compute on Vercel using paid Pro or above. The official store is a commercial use case. The Hobby plan's use restrictions make it unsuitable as the production store baseline. [V20]

| Unit | Vercel or external service | Runtime responsibility |
| --- | --- | --- |
| `web` | Vercel Next.js service | Website, documentation, product pages, BFF, accounts and content reviews |
| `commerce` | Vercel Container service | Medusa in server mode handling HTTP requests |
| `commerce-worker` | Vercel Daemon | Medusa in worker mode, continuously processing queues and background jobs |
| Supabase | Separate Supabase project | Auth, Postgres, Realtime and Storage |
| Redis | Paid Redis Cloud database recommended for the first release | TCP/TLS connections, persistent events, locks, workflows and commerce sessions |
| Payment, email and shipping | Respective service providers | Server-side calls and required callbacks |

Configure Services and Daemons in the same project, with different lifecycles for the HTTP container and continuous Worker. Run the API in server mode and the Worker in worker mode. Avoid duplicating shared mode across autoscaling HTTP instances. [V02] [V06] [V07]

Choose Redis according to the connection protocol, commands, event, locking and workflow providers Medusa actually uses. First validate a managed Redis service supporting TCP/TLS. A REST-only client cannot replace Medusa's Redis driver directly. In addition to setting `REDIS_URL`, explicitly enable the production Event, Locking and Workflow Engine modules and any other required modules. [S44]

Configure Redis Cloud with persistence, sufficient memory, `noeviction` and production/staging isolation. The payment event queue needs persistence, which rules out a free tier that lacks it. Verify the BullMQ/ioredis connections and commands used by the Medusa Redis Event Bus in integration tests. [V35] [V36] [V37]

### 14.2 Vercel configuration skeleton

The proposed `vercel.json` illustrates service boundaries. P0 must implement the directories, image entry points and startup scripts, then pass an actual Vercel build. Deployment of this configuration is pending.

The example assumes a Stripe provider ID of `stripe`, which gives the public callback path `/hooks/payment/stripe_stripe`. When changing providers, explicitly allowlist the actual route. [S58]

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "services": {
    "web": {
      "root": "apps/storefront",
      "framework": "nextjs",
      "bindings": [
        {
          "type": "service",
          "service": "commerce",
          "format": "url",
          "env": "MEDUSA_INTERNAL_URL"
        }
      ]
    },
    "commerce": {
      "root": ".",
      "runtime": "container",
      "entrypoint": "infra/medusa/Dockerfile",
      "command": ["/app/bin/start-medusa-api"]
    }
  },
  "daemons": {
    "commerce-worker": {
      "root": ".",
      "entrypoint": "infra/medusa/Dockerfile",
      "command": ["/app/bin/start-medusa-worker"],
      "instances": {
        "sin1": 1
      },
      "resources": {
        "requests": {
          "memory": "2Gi"
        }
      },
      "terminationGracePeriodSeconds": 60,
      "bindings": [
        {
          "type": "service",
          "service": "web",
          "format": "url",
          "env": "WEB_INTERNAL_URL"
        }
      ]
    }
  },
  "rewrites": [
    {
      "source": "/hooks/payment/stripe_stripe",
      "destination": {
        "service": "commerce"
      }
    },
    {
      "source": "/(.*)",
      "destination": {
        "service": "web"
      }
    }
  ]
}
```

The configuration establishes the following behavior.

- Use native Next.js hosting for the website. Medusa deployment does not require packaging the whole website as a single Docker HTTP service.
- Keep ordinary `/api/*` routes on the Next BFF and avoid a blanket rewrite to Medusa.
- Web reaches commerce through `MEDUSA_INTERNAL_URL`. Vercel injects the URL at runtime. Never hardcode a production address.
- The Worker uses `WEB_INTERNAL_URL` for cache invalidation notifications with application-level authentication.
- The Daemon root is its Docker build context. The example uses the repository root so pnpm's lockfile and shared packages are accessible. Docker cannot `COPY` files from outside the context.
- The project must create the image entry points `/app/bin/start-medusa-api` and `start-medusa-worker`. Medusa does not provide executables with these names.
- `sin1` is the Singapore region. Start with 2 GiB, 1 Worker and a 60-second termination grace period, then revise the values using measured behavior. [V13]
- Set the HTTP compute region for web and commerce in the project's Functions settings or supported runtime configuration as well as setting the Daemon region.
- The minimal example still needs the admin allowlist specified in the operations routing contract below.

Services and Daemons accept different configuration fields. Daemons reject service fields such as framework and runtime. [V05] [V08]

### 14.3 Images, builds and startup

Build compatible API and Worker images from the same source commit and dependency lock. Vercel may build the service and daemon separately. Do not assume they share a single uploaded image instance.

Build the API and Worker as follows.

1. Use a multi-stage Docker build to install pinned dependencies and generate Medusa runtime artifacts.
2. Create both entry points in the image. Set `MEDUSA_WORKER_MODE=server` in one and `worker` mode in the other. Disable Admin in Worker mode and have the Medusa configuration read these settings explicitly.
3. Keep `MEDUSA_WORKER_MODE` out of a single project-global setting that would force the API and Worker into the same mode.
4. Set `PORT=9000`, or another consistently chosen port, explicitly in the relevant Production and Preview environments of the production and staging projects. The Medusa API listens on `0.0.0.0:$PORT`. When `PORT` is unset, use Vercel's default port 80. Start the production artifact from the corresponding directory with the matching command. [V06]
5. The Worker handles SIGTERM by stopping intake, finishing or safely releasing active work, and closing connections.
6. Run migrations and seeds outside the image CMD, container startup and ordinary web build.
7. Use `.dockerignore` to exclude local environment files, logs, caches, large test files and unrelated artifacts. Keep runtime secrets out of build arguments, logs and image layers.
8. Pin code and content versions so both execution modes can be traced to the same release manifest.

A Container service command overrides the image CMD. A Daemon command overrides both ENTRYPOINT and CMD. Each startup script must perform its own required initialization and launch the final process with `exec`. An implicit entry point may already have been replaced in the Daemon. [V05] [V08]

The documented idle windows for the Container Runtime are 5 minutes in production and 30 seconds in Preview. It can scale down, so an HTTP API process may stop between requests. A Daemon runs continuously but can restart. It currently lacks autoscaling and a persistent local disk. Keep work and state in external databases and queues. [V06] [V09]

### 14.4 Public routes, Admin and payment callbacks

Customer pages use `retrosoc.org/<lang>/...`. The store, checkout, orders and account share a hostname. A separate operations entry point leaves the customer purchase journey on the website.

| Entry point | Destination | Rule |
| --- | --- | --- |
| Website pages and `/api/*` | web | Next BFF authorizes the user and the resource. |
| Exact hook path for each enabled payment method | commerce | Preserve the raw body and signature headers. Restrict method and purpose. |
| Medusa `/store/*`, customer authentication and customer token refresh | Internal binding only | No direct public rewrite to commerce |
| Allowlisted admin pages and APIs on the operations host | commerce or admin interface | Staff identity, permissions and additional access controls |
| Maintenance endpoints such as `/api/internal/revalidate` | web | Application-level service authentication, expiry and replay checks |

Services evaluates top-level rules first and forwards the original path to the target service. The `/api` prefix is retained unless explicitly handled. Route unmatched requests on the main domain to web. Keep commerce paths private except for intentionally exposed routes. [V04]

Admin may use `ops.retrosoc.org`. Use a host and path allowlist for the pinned version's required `/app`, static assets, `/admin/*` and staff sign-in endpoints. Restrict shared actor endpoints such as `/auth/session` and `/auth/token/refresh` to the staff `user` actor. Avoid exposing all of `/auth/*`. Verify Admin asset paths, backend URL, cookies, CORS, login and refresh together.

Reject unmatched ops-host requests or return 404 before the website catch-all. Create operations accounts only through controlled creation or invitation.

Prefer the exact rewrite above to deliver payment callbacks directly to Medusa and avoid an extra hop. If forwarding through the BFF instead, preserve the body byte for byte, forward signature headers and response status correctly, and verify payload limits.

In the reviewed Medusa flow, callback receipt, event enqueue, Worker signature verification and payment state processing are separate stages. HTTP 200 alone cannot establish payment or fulfillment. Monitor pending events and signature failures. Test duplicate callbacks, Worker pauses and provider reconciliation. Test signature validity and recovery after a long queue backlog. An enqueued event can still fail during payment processing. [V33] [V34]

Design Deployment Protection alongside test callbacks. An ordinary third-party service cannot complete an interactive login on the user's behalf. Use a verified route rule or a controlled automation bypass in staging. Keep the bypass secret in server configuration and out of the frontend and ordinary sharing links. [V18]

### 14.5 Production, staging and PR Preview

At the time of this plan, Daemons Beta **runs only in Production and supports neither Preview nor direct execution in `vercel dev`**. Map business environments as follows. [V07] [V09]

| Business environment | Vercel project or environment | Data and execution scope |
| --- | --- | --- |
| Local development | Local web and commerce, with the Worker running separately in Docker | Local or isolated development resources |
| PR Preview | Preview deployment | UI, content, SSR and BFF contracts. Use simulated transactions or controlled read-only data by default. |
| Full staging | Production deployment of `retrosoc-staging` | Test Supabase, test Redis, test payments and a real Worker |
| Production | Production deployment of `retrosoc-production` | Production Supabase, Redis, payments and Worker |

The staging project uses Vercel's Production execution mode to obtain a continuous Worker. All of its resources remain test resources.

Set `APP_ENV=production|staging|preview|development` separately to represent the business environment. Both staging and production receive `VERCEL_ENV=production`. Before enabling live payments or production mail, startup and release checks must verify the business environment, resource identifiers and provider mode together.

By default, a PR Preview cannot write orders to the shared staging commerce database or queue. For a writable preview, provision a matching isolated database, queue and identity resources. Record what can be tested without a continuous Worker. Keep jobs from different Preview API versions out of the staging Worker queue.

A later Supabase Preview Branch integration may isolate PR data. It supplies no Medusa Worker. Initially the team may manage two Supabase projects manually. Creating Supabase through Vercel Marketplace is optional. [V27] [V28]

Vercel documents that a new project's first deployment becomes a Production deployment even when it originates on another branch. Configure the project's intended Production resources before the first import and deployment. [V15]

### 14.6 Environment variables and the server trust boundary

Services in one Vercel project share project environment variables. Separate service definitions alone do not isolate their secrets. [V02]

Treat the Next server, Medusa API and Worker as a single controlled server-side trust domain. Expose only expressly public variables to browsers. If organizational permissions later require stronger separation, split projects or validate an independent secret injection mechanism.

| Variable category | Example or source | Project requirement |
| --- | --- | --- |
| Public browser configuration | `NEXT_PUBLIC_SUPABASE_URL`, publishable key and payment publishable key | Build per environment and export only allowlisted values. |
| Internal service URLs | `MEDUSA_INTERNAL_URL`, `WEB_INTERNAL_URL` | Inject via bindings at runtime. Keep production domains out of manual configuration. |
| Application and commerce runtime credentials | Restricted DB URL, Redis URL, Supabase server key and Medusa secrets | Trusted server code only. Exclude from logs. |
| Media, payment and notifications | S3 key, provider, webhook and email credentials | Assign each credential to its intended module and avoid arbitrary forwarding. |
| Migration credentials | Migrator DB URL and migration authorization | Only the controlled release job holds these. Omit from runtime services. |
| Site identity | `SITE_ORIGIN`, Auth callback allowlist and environment identifier | Match the production, staging and Preview mapping. |

Environment variable changes apply only to new deployments. Next embeds `NEXT_PUBLIC_*` in the build output. Changing a public Supabase URL or key requires a new build for that environment. [V14]

Set the Supabase Auth production Site URL to the official domain and staging to a stable test domain. If Preview needs sign-in, allow only callback patterns controlled by the team. Avoid arbitrary `*.vercel.app` callbacks. Check email templates, OAuth callbacks and the password-recovery redirectTo together. [V26]

### 14.7 Runtime, regions and resource budget

Run web server code on Node.js. Select a Node version supported by both Vercel and the pinned dependencies. Medusa uses the Node version pinned inside its container. The initial deployment runs commerce logic independently of Edge Runtime. [V11]

Apply the following runtime constraints.

- Function duration limits vary by runtime, plan and configuration. Set business timeouts for catalog, session and transaction endpoints. Transactions must not depend on the longest available timeout.
- The documented 800-second limit is generally supported for Node and other applicable runtimes on Pro and Enterprise. Longer limits remain conditional Beta features and need not be enabled by default. [V10]
- After a timeout, record the outcome as pending confirmation and query cart, order and payment state. Termination of a request does not roll back the transaction.
- Supabase Storage handles upload and download bytes. Vercel handles authorization and business metadata.
- Budget Redis and database connections as instances scale. Keep an external copy of sessions and locks independent of process-local Maps or temporary files.
- Start with one Worker instance and adjust for observed queue latency and load. Verify scheduler deduplication and workflow locking before increasing the count.

Vercel `sin1` is a possible starting region. Choose nearby Supabase and Redis regions, then finalize placement based on the main audience, service availability and measured latency. Static CDN placement and compute regions are separate settings. Place compute close to the database. [V13]

If mainland China is a launch market, test the homepage, Auth, Storage, Realtime and checkout on the main networks there. At the time of review Vercel has no mainland compute region or PoP. Global CDN coverage alone cannot establish regional availability. [V13]

### 14.8 Build, migration and release pipeline

Disable automatic assignment of production domains in the production project. Control deployment and promotion through the release process. A merge may trigger a candidate build. Promote it only after migrations and required checks have passed. [V15] [V16]

The following release sequence is recommended.

1. For each PR, check the dependency lock, types, content and UI, run a production build and generate a limited-scope Preview.
2. Apply the separate Supabase and Medusa migrations in staging and deploy the staging project's Production version.
3. Run full identity, payment, Worker, callback, cache and recovery tests.
4. Acquire the release concurrency lock, run the backward-compatible production migration once in sequence and record the database version.
5. Build a candidate deployment with Production configuration. Preserve the mapping between build, image and source.
6. Run only the read-only or controlled smoke tests allowed against the production candidate. After confirmation, promote it to Current.
7. Inspect web, commerce, Daemon instances, queues, callbacks and error metrics.
8. Record the deployment ID, source SHA, content snapshot, database migrations and effective environment configuration.

Keep production migrations out of `next build`, Preview builds and container startup. Exercise transaction failures, refunds and inventory contention in staging. A Production candidate can access production data before it has the production domain. [V15]

Services and the daemon belong to one release unit, but deployment cannot switch database, payment, inventory and process state atomically. Schemas, event formats and custom jobs must support old and new code coexisting at least through rollout.

### 14.9 Promotion, rollback and configuration versions

| Operation | Handling |
| --- | --- |
| Preview → Production | Rebuild using Production configuration to keep Preview test keys out of production. |
| Staged deployment already built with Production configuration → Current | Promote without rebuilding and use that deployment's configuration. |
| Instant Rollback | Restore the old deployment and its configuration. The database and external transaction state retain their current values. |

Follow the behavior documented by Vercel. Serialize promotion and rollback in the release pipeline so concurrent operations cannot overwrite release state. [V15] [V16] [V17]

Daemons roll when production is promoted or rolled back. Old and new instances may overlap briefly. Old tasks must finish, release safely or be safe to retry. Track queue completion independently of deployment success. [V07]

The rollback runbook must check the following.

- Is the current database still compatible with the old code?
- Can the old Worker process new-format jobs already in the queue?
- Are the old deployment's credentials still valid?
- How will existing orders, refunds, inventory movements and sent email remain consistent?
- After rollback, does automatic production domain assignment match the intended setting?

### 14.10 Scheduled jobs, durable processing and cache notifications

Keep commerce side effects in the Medusa Worker and production event and workflow modules. A webhook, user request or scheduler first records the work durably, then background processing performs it.

Use `after()` and `waitUntil()` for bounded post-response assistance. Payment, shipping and refunds require a durable execution mechanism. Vercel Cron invocations can be duplicated, overlap or fail. Implement idempotency and retries in the workflow. [V29] [V19]

Assign scheduled and background work as follows.

- Medusa scheduled jobs handle payment reconciliation, transaction anomalies and projection repair.
- Supabase Cron handles lightweight SQL maintenance for website application data.
- If Vercel Cron is used, call an authenticated BFF endpoint that triggers a job with an operation key. The trigger must never directly repeat a charge.
- Worker → web uses a binding to call the authenticated invalidation endpoint. Verify the signature in application code.
- Reuse Medusa's production queue modules for commerce. Additional Vercel queue offerings alone do not justify duplicating a transaction workflow.

### 14.11 Beta launch criteria

Development can proceed on the primary Vercel design. Before accepting public transactions, obtain these results in the target environment.

1. Services, Container Runtime and Daemons work for the selected account, plan and region.
2. Reproduce a build that includes the shared workspace and confirm that the API and Worker run the corresponding source commit.
3. The API wakes successfully after scaling down. Database connections and cold-start latency stay within budget.
4. Transaction jobs survive Worker SIGTERM, crash restarts, duplicate events and overlapping deployments.
5. Private bindings, public hooks and the operations allowlist each enforce authorization across their boundaries.
6. The complete staging flow passes. The team can explain and reverse the production candidate's cutover to live traffic.
7. Actual costs and availability targets allow the team to operate these Beta capabilities.

These criteria require future implementation tests. This plan records no passing result for them.

### 14.12 Fallback if validation fails

If the selected plan lacks a required capability, cold starts or connection pools miss transaction requirements, or the team requires a mature container runtime, move the same Medusa API and Worker image to a platform such as Render that supports both process models. Continue to host the website, storefront, documentation and BFF on Vercel.

Render Background Workers provide one officially documented execution model for this alternative. [V38]

Customers still complete purchases on the official website. Compute would then span providers. Record the trigger and deployment decision explicitly before changing the primary design.

Vercel has no automatic connection to another provider's private network. Use a controlled HTTPS origin, service-to-service authentication and access restrictions to keep customer transaction data behind the BFF. Preserve the Supabase integration, Storage, content model and commerce interfaces where possible.

A move to Medusa Cloud requires a separate evaluation of its managed database and Redis deployment against the preference for Supabase Postgres. It is outside the default fallback. [S44]

## 15. Permissions, operations and recovery

### 15.1 Permission model

| Role | Main permitted actions |
| --- | --- |
| Visitor | Browse, search and purchase as a guest |
| Registered user | Access own orders, addresses, favorites, submissions and notifications |
| Workspace reviewer | Read, comment and make limited draft updates in assigned workspaces |
| Content editor or approver | Prepare and review content and request publication |
| Store operator | Manage products, inventory, fulfillment and after-sales service |
| Platform administrator | Manage environments, credentials, databases and infrastructure |

Keep editable profile fields separate from role authority. Use RLS for both reads and writes. Give SQL functions a safe fixed search path and review each security-definer function individually. Enforce business authorization even with a privileged client. [S24] [S25] [S26]

Check request origin and apply appropriate CSRF protection to every cookie-authenticated state-changing endpoint. Rate-limit sign-in, order lookup and uploads for the actual business workload. First-release acceptance includes authorization tests across different users' orders, workspaces and attachments.

### 15.2 Operations console

Medusa Admin manages products, prices, inventory, orders, shipping and refunds. `/studio` handles website content reviews. Maintain chip knowledge, documentation text and promotional product fields separately, linking them by ID.

On Vercel, expose Medusa Admin through the separate operations host and path allowlist in Section 14.4. Keep other commerce routes private. Use an official production domain. Choose either apex or www as canonical and redirect the other. Configure DNS using the actual records in the project's Dashboard. [V32]

The initial operations manual covers listing products, stock adjustments, order exceptions, refund retries, attachments, content publication and version rollback. Administrators need an auditable action history. Show customers only the necessary status and next action.

### 15.3 Monitoring and recovery

Monitor at least the following.

- Auth registration, email and callback failure rates.
- BFF and Medusa errors, response times and correlated request IDs.
- Payment callbacks, failures to complete orders, anomalous payments and pending refunds.
- Worker latency, failed jobs and projection synchronization lag.
- Database connections, slow queries, Storage traffic and Realtime usage.
- Content release failures, broken links and public page performance.

On Vercel, also record deployment ID, service, request ID and business event key. Correlate BFF, Medusa API, Worker and payment callback records. Observe Container cold starts, scale changes, database pool use, Daemon restarts, SIGTERM, actual instance count and the age of the oldest queued job. [V21] [V31]

Check log retention on the actual plan and export critical transaction audit records for durable retention. Explicitly set noindex on the staging custom domain and verify access protection. Automatic Preview defaults cannot stand in for custom-domain settings. [V15]

Exercise recovery of the database, Storage objects, keys and configuration, content versions and pending jobs together. Set RPO and RTO according to budget and operations needs. Demonstrate recovery in a drill after enabling platform backups. [S37]

Budget for Vercel builds and delivery, Functions and Container compute, Daemon Active CPU and continuously allocated memory, image transformations and logs. Include Supabase database, storage, egress and Realtime, plus Redis, email, payment and backups. Budget for both production and staging.

A waiting Daemon still consumes billable provisioned memory. HTTP request volume alone cannot estimate Worker cost. Measure product count, media volume, traffic, active connections, Worker memory and processing rate, then check actual regional quotes. [V09]

Enable Vercel Spend Management budget alerts for the first release. Decide separately whether to allow automatic pausing. It affects the website and checkout and does not impose an exact, instantaneous spending cap. [V30]

<a name="implementation"></a>

## 16. Implementation phases and effort

### 16.1 Estimation assumptions

The project estimate depends on the following assumptions. Framework vendors give no delivery commitment.

- Two engineers are familiar with React, TypeScript and backend integration.
- One designer participates in the main pages, components and visual acceptance.
- The project supplies brand assets, real product information, product and shipping rules, and the conditions needed for merchant onboarding.
- The initial catalog is limited and the first release supports a defined set of markets and payment methods.
- The estimate includes optional basic review collaboration. It excludes a full CRDT editor, cloud EDA, complex multi-warehouse operations and subscription billing. If `/studio` stays disabled, remove the corresponding tasks.

Under these assumptions, allow **9–11 weeks** for the first release, including the first 1–2 weeks for Vercel runtime integration and identity and transaction prototypes. This includes the new Container and Daemon validation. If P0 requires the backend fallback, re-estimate from the actual blockers. Outstanding assets, merchant onboarding or technical content are independent launch prerequisites.

### 16.2 Phases and acceptance deliverables

| Phase | Indicative timing | Main deliverables | Completion criteria |
| --- | --- | --- | --- |
| P0 · Vercel and commerce integration | Weeks 1–2 | Services, Container, Daemon, two environments, database permissions, identity bridge, S3 and a minimal transaction | Staging runs a real API and Worker and passes the critical items in Section 14.11. |
| P1 · Visual design and content structure | Weeks 2–3 | Five Apple-style reference pages, tokens, routes and content model | Desktop and mobile pass visual review. Brand pages, docs and forms share one theme. |
| P2 · Public website | Weeks 3–6 | Home, chips, products, CLI, showcase, documentation, downloads and search | Content is traceable and the bilingual structure and SEO work. |
| P3 · Complete store | Weeks 4–8 | Product configuration, guest and customer carts, payments, orders, support and admin | Successful and failed purchase journeys work and operators can handle orders. |
| P4 · Real-time updates and optional reviews | Weeks 6–9 | Private notifications and projection sync, with Presence, comments and draft revisions when reviews are enabled | Reconnection, unauthorized access, conflicts and the revocation window have been tested. |
| P5 · Launch preparation | Weeks 9–11 | Performance, Vercel release and rollback, live-service integration, recovery drills and operations manual | Critical Section 17 cases pass and production configuration and content are ready. |

Phases can overlap. First validate P0 platform availability, private access, the identity bridge, database connectivity and a complete transaction prototype. Design work can proceed alongside P0. Store launch still requires actual backend recovery validation.

### 16.3 Questions P0 must answer

1. Do the selected Next, React, Fumadocs and shadcn releases install cleanly and produce a production build?
2. Can Medusa migrations, runtime permissions and application RLS coexist in one Supabase project without interfering?
3. Do concurrent first logins by the same Supabase user create exactly one commerce customer?
4. Can a signed-out Supabase session bypass the BFF to refresh a commerce identity?
5. Can the Medusa S3 provider upload, return and delete Supabase product media correctly?
6. Can the team complete a minimal purchase and verify payment recovery in the selected provider's actual test environment?
7. Can public pages be cached without reading a user session?
8. Can web, commerce and the Daemon run from the pinned build configuration in the target Vercel project and region?
9. Do allowlists isolate the commerce Store API, ops routes and payment hook, and do internal bindings retain application authorization checks?
10. Can connections, locks, jobs and payment outcomes recover after API scale-down, concurrent scale-out and Worker restart or rolling deployment?
11. Does the separate staging project run a full Worker, and are PR Previews prevented from writing to shared transaction queues?
12. Are the production candidate, promotion, environment variable changes and rollback compatible with database and job versions?

These tests will produce engineering artifacts and reports. Execution is pending at the date of this technical plan.

### 16.4 Deliverables

- Source for the website, BFF, Medusa extensions and infrastructure configuration.
- Vercel Services and Daemons configuration, container entry points, staging and production mapping, and release scripts.
- Dependency lockfile, version and license inventory, and build instructions.
- Apple-style design tokens, first-party shadcn components and five reference pages.
- Supabase migrations, RLS, Storage and Realtime policies, and permission documentation.
- Supabase–Medusa identity bridge module and contract.
- Product and market configuration, payment integration evidence and transaction recovery instructions.
- Content schemas, technical material import scripts and release workflows for documentation and downloads.
- Critical end-to-end and permission tests with their results.
- Monitoring, backup and recovery, launch and day-to-day operations runbooks.
- Vercel Beta validation results, release and rollback drills, capacity and cost records, and a backend migration fallback if needed.

<a name="launch-acceptance"></a>

## 17. Launch acceptance criteria

These are requirements for implementation and verification. Test execution is pending.

| ID | Scenario | Pass criteria |
| --- | --- | --- |
| UI-01 | Desktop and mobile references for home, chip, product, checkout and documentation pages | The pages match the approved Apple design direction and shared tokens, with one theme and no global style conflicts. |
| UI-02 | Keyboard use in navigation, overlays, forms, payment and search | Focus and error feedback work correctly and meet the agreed accessibility requirements. |
| BUILD-01 | Clean installation and production build | Dependencies are reproducible and peer errors have not been suppressed to hide conflicts. |
| AUTH-01 | Registration, verification, sign-in, reset and OAuth callback | Users complete each flow on the website. Callbacks cannot redirect to arbitrary external destinations. |
| AUTH-02 | Forged, expired or wrong-issuer tokens | The server rejects them. Client-supplied user data grants no privileges. |
| AUTH-03 | Concurrent first login by the same user | One external identity maps to exactly one valid Customer, with no duplicate account. |
| AUTH-04 | Current-device and all-device sign-out, password or session changes | Commerce sessions expire as specified. Medusa refresh cannot bypass invalidation. |
| DB-01 | Direct commerce table access by anon or authenticated roles | REST, GraphQL, RPC and newly created objects all preserve isolation. |
| ACL-01 | Another user's order, cart, workspace or attachment | Both reads and writes are denied. Underlying guest endpoints provide no route around the BFF. |
| CART-01 | Guest cart transfer on sign-in and past guest order claims | Other people's carts and orders stay with their owners. Claim credentials are verified and expire correctly. |
| CART-02 | A product loses sales-channel eligibility after it enters the cart | Cart completion checks eligibility again and rejects the disallowed item. |
| STOCK-01 | Concurrent purchases of the last unit | Inventory policy holds. Two orders cannot oversell the unit. |
| PAY-01 | Payment after changing address, quantity, promotion or shipping | The cart, payment session and actual payment agree on the amount. |
| PAY-02 | Decline, additional authorization, browser closure and repeated clicks | State is recoverable without duplicate orders or charges. |
| PAY-03 | Duplicate, out-of-order and temporarily failing webhooks | Signature verification and deduplication work. Backend reconciliation can recover the final state. |
| PAY-04 | Order placement fails after capture, followed by refund retries | Framework compensation and project operations agree. The frontend never issues a duplicate refund. |
| LIVE-01 | Reconnect after network loss, missed notification or delayed older event | The client fetches authoritative state again and older projections cannot overwrite newer state. |
| LIVE-02 | Member removal and expired JWT | Unauthorized private reads and writes are denied, and the channel revocation window has a documented test result. |
| EDIT-01 | With reviews enabled, two users edit the same draft revision | Conflicts remain visible and resolvable without silently overwriting either edit. |
| FILE-01 | Private attachments and public product media | Uploads and downloads respect ownership. S3 keys are absent from the frontend. |
| CONTENT-01 | Chip and CLI versions, status and resource links | Drafts, targets and measured results are correctly distinguished. Specifications and downloads are genuine. |
| CACHE-01 | Two users and two markets access the site concurrently | Caches keep sessions, orders and per-market prices isolated. |
| PERF-01 | Critical pages on target devices and networks | Pages meet the approved performance budget and provide image and animation fallbacks. |
| OPS-01 | Worker restart, database and object restoration, rollback drill | Transaction jobs continue, files agree with records and operators can execute recovery. |
| VCL-01 | Actual build and startup of Services, Container and Daemon | The target plan and region support them. The shared workspace, startup modes, PORT and image versions are correct. |
| VCL-02 | Bindings and public routing | The runtime can call internal commerce. Builds and Proxy are independent of the binding. The raw Store API has no public bypass. |
| VCL-03 | HTTP container cold start and scale-out | Latency and database pool budgets hold. Multiple instances do not fragment in-memory sessions or locks. |
| ENV-01 | Production, staging and Preview configuration | The database, Auth, Redis, Storage, email and payments all point to their intended environment. |
| ENV-02 | First deployment and public variable changes | Initial Production behavior is controlled and a new build uses the intended public configuration. |
| PREVIEW-01 | PR Preview write boundaries | Versions under preview cannot inject jobs into shared staging or production commerce queues. The scope of Preview verification is explicit. |
| WORKER-01 | Complete transaction in the separate staging project | A real test Daemon runs and executes the complete callback, signature verification, job and compensation flow. |
| WORKER-02 | SIGTERM, crash, overlapping deployments and retries | Jobs survive loss of process memory, repeated side effects are deduplicated, and old and new event formats are compatible. |
| PAY-05 | Payment callback through Vercel routing and protection | The provider can reach the endpoint, original bytes and signature headers are correct, and HTTP 200 is distinguished from subsequent processing. |
| OPS-02 | Admin host, assets and shared authentication endpoints | Staff workflows work. Customers cannot use ops routes to bypass Supabase session restrictions. |
| CACHE-02 | Product invalidation and updates across deployments and environments | Invalidation reaches its intended scope. Staging cannot clear production caches, and notifications from old Workers can still be processed. |
| DEPLOY-01 | Build, migration and promotion | Only the controlled release job runs migrations. Preview and production candidate behavior are documented and understood. |
| DEPLOY-02 | Rollback compatibility with secrets, database and queues | The old application can handle current data and jobs. Application rollback preserves external data state. |
| COST-01 | Worker resources, logs and budget alerts | Actual costs for both environments are recorded. The team understands continuous memory billing and the effects of automatic pausing. |

Prioritize automated coverage for identity, unauthorized access, transactions, migrations and cache isolation. Retain human acceptance where needed for visual design, technical accuracy, mobile payments and recovery drills.

## 18. Kickoff decisions and implementation baseline

### 18.1 Decisions ready to guide implementation

- One Next.js frontend serves every customer page.
- Deploy production to Vercel Pro or above and organize application compute as Services, Container and Daemon.
- Use Apple's website as the direct design reference and shadcn/ui Base UI as the basis for first-party controls.
- Give Fumadocs a consistent theme, dependency set and language structure.
- Prefer Supabase for identity, application data, Realtime and Storage.
- Keep commerce rules in Medusa and develop the server-side identity bridge.
- Web calls Medusa through a private binding. Expose payment callbacks and the operations console through exact allowlists.
- Start with one Supabase project per environment and explicit ownership of commerce and application tables.
- Run the test Worker in the Production environment of a separate Vercel staging project and define the narrower scope of PR Preview.
- Publish technical material after review. Consume approved outputs from the engineering repository and keep it separate from the live CMS.
- Implement order notifications in the first release. Basic review collaboration is optional. Evaluate CRDT editing separately.

### 18.2 Business parameters to record at kickoff

| Parameter | Engineering approach until confirmed |
| --- | --- |
| Official domain and migration from the existing site | Use a test domain and retain a redirect inventory. |
| Vercel account, paid plan, region and Beta capabilities | Validate in staging during P0. Full Medusa runtime compatibility remains to be demonstrated. |
| Supabase and Redis regions, capacity and runtime permissions | Decide together with HTTP and Worker placement and the connection pool budget. |
| Launch countries and regions, currencies and merchant entity | Keep market configuration separate and integrate a test provider first. |
| Initial products, SKUs, stock, shipping and returns policy | Use clearly marked test products and avoid making live sales commitments. |
| Actual CLI version and supported platforms | Display only verified releases. |
| Languages and initial content volume | Design for Chinese and English and confirm translation and publication status per page. |
| Internal collaborators and review process | Establish comment, draft and publishing permissions first. Keep the scope focused on content operations. |

Architecture and reference-page development can proceed while these parameters are being settled. Complete merchant onboarding, product rules and real product materials before accepting public transactions.

### 18.3 Engineering rationale

The added constraint fixes **Vercel as the production application platform** while retaining Apple's design direction, shadcn components, Supabase infrastructure and the Medusa commerce model.

First validate three native Vercel execution units. The Next.js service serves the website and BFF, the Container service handles Medusa HTTP, and a Daemon runs continuous background work. Supabase and Redis hold persistent state.

This design concentrates application compute on one platform. Its Beta capabilities and release lifecycle require validation. Sections 14–17 specify the environments, migration, rollback, validation and conditions for a fallback.

<a name="official-sources"></a>

## 19. Official sources and limits of verification

The source review was conducted on 2026-11-30. Official documentation can change. At implementation time, use the pinned releases, source and integration tests. Where possible, the key retroSoC and Medusa source references link to fixed commits.

Interfaces, table names, tokens, permission policies and phase estimates labeled as project proposals or recommendations are engineering designs that the project must implement. Apple's pages supply visual and experience references only. They provide no evidence of internal implementation.

The primary Vercel design combines documented platform capabilities with the Medusa service model. The review neither found nor performed project-level deployment certification for the complete combination. Verify Beta status, plan availability and quotas against the implementation account and official documentation. Earlier blanket claims that Vercel cannot run containers or continuous Workers are obsolete.

### 19.1 Brand and frontend

- [S01 · Apple website][S01], [S02 · Mac mini product page][S02], [S03 · Apple Store][S03].
- [S04 · shadcn Base UI default][S04], [S05 · shadcn theming][S05], [S06 · Base UI Button][S06].
- [S07 · Fumadocs theme bridge][S07], [S08 · Root Provider][S08], [S09 · Next.js installation requirements][S09], [S10 · Documentation navigation][S10], [S11 · Built-in search][S11].
- [S48 · Next.js self-hosting][S48], [S49 · Route Groups][S49], [S50 · BFF pattern][S50].
- [S51 · Core Web Vitals][S51], [S52 · WCAG 2.2][S52], [S57 · Pinned DTC starter dependency snapshot][S57].

### 19.2 Supabase identity, data and operations

- [S12 · SSR client][S12], [S13 · Advanced SSR guide][S13], [S14 · JWT][S14], [S15 · SSR cookies][S15].
- [S16 · shadcn authentication forms][S16], [S56 · Custom SMTP][S56], [S65 · Sign-out and scopes][S65].
- [S22 · Postgres connection options][S22], [S23 · Custom schemas][S23], [S24 · Data API permissions][S24], [S25 · RLS][S25], [S26 · API keys][S26].
- [S37 · Backup scope][S37], [S45 · Edge Functions limits][S45], [S46 · Queues][S46], [S47 · Cron][S47].

### 19.3 Realtime and Storage

- [S27 · Private Realtime channels, policies and cached authorization][S27], [S28 · Database changes and Broadcast][S28], [S29 · Presence][S29], [S30 · Real-time delivery guarantees and limits][S30].
- [S31 · Official Yjs documentation][S31].
- [S32 · Bucket visibility][S32], [S33 · Storage access control][S33], [S34 · S3 authentication][S34], [S35 · Medusa S3 Provider with Supabase][S35], [S36 · S3 compatibility][S36].

### 19.4 Medusa identity and commerce

- [S17 · Auth Provider interface][S17], [S18 · Third-party login and customer creation][S18], [S19 · Customer Accounts][S19], [S20 · Pinned token refresh implementation][S20].
- [S21 · create-medusa-app and Supabase][S21], [S44 · Production deployment][S44], [S59 · Medusa license][S59].
- [S38 · Complete cart and payment compensation][S38], [S39 · Inventory reservation lifecycle][S39], [S41 · Payment Flow][S41], [S42 · BigNumber and amounts][S42], [S43 · Create cart][S43].
- [S40 · Stripe payment confirmation and redirects][S40], [S58 · Medusa Stripe Provider][S58].
- [S60 · Update cart customer][S60], [S61 · Pinned order-transfer acceptance][S61], [S62 · Sales channel validation][S62], [S63 · Order retrieval authorization][S63], [S64 · Actor/provider restriction source][S64].

### 19.5 retroSoC project

- [S53 · Chip family positioning at the pinned snapshot][S53].
- [S54 · Technical publication workflow at the pinned snapshot][S54].
- [S55 · Official website repository README][S55].

### 19.6 Vercel application runtime and access

- [V02 · Services][V02], [V03 · Service bindings][V03], [V04 · Service routing][V04], [V05 · Service configuration][V05].
- [V06 · Container Runtime][V06], [V07 · Daemons][V07], [V08 · Daemon configuration][V08], [V09 · Daemon limits][V09].
- [V10 · Function limits][V10], [V11 · Edge Runtime scope][V11], [V12 · Fluid compute][V12], [V13 · Regions and reachability][V13].
- [V18 · Automated access and deployment protection][V18], [V20 · Hobby terms of use][V20], [V22 · Monorepos][V22], [V32 · Custom domains][V32].

### 19.7 Vercel releases, caching and operations

- [V14 · Environment variables][V14], [V15 · Deployment environments][V15], [V16 · Promoting deployments][V16], [V17 · Instant Rollback][V17].
- [V23 · ISR and invalidation scope][V23], [V24 · revalidateTag][V24], [V25 · updateTag][V25], [V29 · Functions helper APIs][V29].
- [V19 · Cron behavior and limits][V19], [V21 · Observability][V21], [V30 · Spend Management][V30], [V31 · Runtime Logs][V31].
- [V26 · Supabase redirect URLs][V26], [V27 · Vercel Preview Branch integration][V27], [V28 · Supabase Marketplace integration][V28].

### 19.8 Commerce backend and alternative runtime

- [V33 · Pinned Medusa payment hook][V33], [V34 · Pinned payment subscriber][V34].
- [V35 · Medusa Redis Event Bus][V35], [V36 · BullMQ production requirements][V36], [V37 · Redis Cloud persistence][V37].
- [V38 · Render Background Workers][V38].

[S01]: https://www.apple.com/ "Apple website"
[S02]: https://www.apple.com/mac-mini/ "Apple Mac mini"
[S03]: https://www.apple.com/store "Apple Store"
[S04]: https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default "shadcn Base UI Default"
[S05]: https://ui.shadcn.com/docs/theming "shadcn Theming"
[S06]: https://ui.shadcn.com/docs/components/base/button "shadcn Base UI Button"
[S07]: https://www.fumadocs.dev/docs/ui/theme "Fumadocs Theme"
[S08]: https://www.fumadocs.dev/docs/ui/layouts/root-provider "Fumadocs Root Provider"
[S09]: https://www.fumadocs.dev/docs/next/manual-installation "Fumadocs Next.js Installation"
[S10]: https://www.fumadocs.dev/docs/next/navigation "Fumadocs Navigation"
[S11]: https://www.fumadocs.dev/docs/headless/search/orama "Fumadocs Built-in Search"
[S12]: https://supabase.com/docs/guides/auth/server-side/creating-a-client "Supabase SSR Client"
[S13]: https://supabase.com/docs/guides/auth/server-side/advanced-guide "Supabase SSR Advanced Guide"
[S14]: https://supabase.com/docs/guides/auth/jwts "Supabase JSON Web Tokens"
[S15]: https://supabase.com/kb/troubleshooting/should-i-set-a-shorter-max-age-parameter-on-the-cookies-8sbF4V "Supabase SSR Cookies"
[S16]: https://supabase.com/library/docs/nextjs/password-based-auth "Supabase Password Auth UI"
[S17]: https://docs.medusajs.com/resources/references/auth/provider "Medusa Auth Provider"
[S18]: https://docs.medusajs.com/resources/storefront-development/customers/third-party-login "Medusa Third-party Login"
[S19]: https://docs.medusajs.com/resources/commerce-modules/customer/customer-accounts "Medusa Customer Accounts"
[S20]: https://github.com/medusajs/medusa/blob/c2e715d7ee2aafae72bf7d4866b8795536e968c5/packages/medusa/src/api/auth/token/refresh/route.ts "Medusa Token Refresh Pinned Source"
[S21]: https://docs.medusajs.com/resources/create-medusa-app "Create Medusa App"
[S22]: https://supabase.com/docs/guides/database/connecting-to-postgres "Supabase Postgres Connections"
[S23]: https://supabase.com/docs/guides/api/using-custom-schemas "Supabase Custom Schemas"
[S24]: https://supabase.com/docs/guides/api/securing-your-api "Supabase Securing Your API"
[S25]: https://supabase.com/docs/guides/database/postgres/row-level-security "Supabase RLS"
[S26]: https://supabase.com/docs/guides/getting-started/api-keys "Supabase API Keys"
[S27]: https://supabase.com/docs/guides/realtime/authorization "Supabase Realtime Authorization"
[S28]: https://supabase.com/docs/guides/realtime/subscribing-to-database-changes "Supabase Database Changes"
[S29]: https://supabase.com/docs/guides/realtime/presence "Supabase Presence"
[S30]: https://supabase.com/blog/realtime-or-pipelines-how-to-choose-the-right-tool "Supabase Realtime Delivery Boundaries"
[S31]: https://docs.yjs.dev/ "Yjs Documentation"
[S32]: https://supabase.com/docs/guides/storage/buckets/fundamentals "Supabase Storage Buckets"
[S33]: https://supabase.com/docs/guides/storage/security/access-control "Supabase Storage Access Control"
[S34]: https://supabase.com/docs/guides/storage/s3/authentication "Supabase S3 Authentication"
[S35]: https://docs.medusajs.com/resources/architectural-modules/file/s3 "Medusa S3 File Provider"
[S36]: https://supabase.com/docs/guides/storage/s3/compatibility "Supabase S3 Compatibility"
[S37]: https://supabase.com/docs/guides/platform/backups "Supabase Backups"
[S38]: https://docs.medusajs.com/resources/storefront-development/checkout/complete-cart "Medusa Complete Cart"
[S39]: https://docs.medusajs.com/resources/commerce-modules/inventory/reservations-lifecycle "Medusa Inventory Reservations"
[S40]: https://docs.stripe.com/js/payment_intents/confirm_payment "Stripe Confirm Payment"
[S41]: https://docs.medusajs.com/resources/commerce-modules/payment/payment-flow "Medusa Payment Flow"
[S42]: https://docs.medusajs.com/learn/fundamentals/data-models/big-numbers "Medusa Big Numbers"
[S43]: https://docs.medusajs.com/resources/storefront-development/cart/create "Medusa Create Cart"
[S44]: https://docs.medusajs.com/learn/deployment/general "Medusa Production Deployment"
[S45]: https://supabase.com/docs/guides/functions/limits "Supabase Edge Function Limits"
[S46]: https://supabase.com/docs/guides/queues "Supabase Queues"
[S47]: https://supabase.com/docs/guides/cron "Supabase Cron"
[S48]: https://nextjs.org/docs/app/guides/self-hosting "Next.js Self Hosting"
[S49]: https://nextjs.org/docs/app/api-reference/file-conventions/route-groups "Next.js Route Groups"
[S50]: https://nextjs.org/docs/app/guides/backend-for-frontend "Next.js Backend for Frontend"
[S51]: https://web.dev/articles/vitals "Core Web Vitals"
[S52]: https://www.w3.org/TR/WCAG22/ "WCAG 2.2"
[S53]: https://github.com/retroSoC/retroSoC/blob/963b5c7ead70dc68551df8fa4aaafaf12fe36c90/docs/soc-family-positioning.md "retroSoC Family Positioning Pinned Source"
[S54]: https://github.com/retroSoC/retroSoC/blob/963b5c7ead70dc68551df8fa4aaafaf12fe36c90/publications/README.md "retroSoC Publications Pinned Source"
[S55]: https://github.com/retroSoC/retroSoC.github.io/blob/main/README.md "retroSoC Website Repository"
[S56]: https://supabase.com/docs/guides/auth/auth-smtp "Supabase Custom SMTP"
[S57]: https://github.com/medusajs/dtc-starter/blob/2e5004fbb3e053869566f093532aac65a6797fbc/apps/storefront/package.json "Medusa DTC Storefront Pinned Dependencies"
[S58]: https://docs.medusajs.com/resources/commerce-modules/payment/payment-provider/stripe "Medusa Stripe Provider"
[S59]: https://github.com/medusajs/medusa/blob/c2e715d7ee2aafae72bf7d4866b8795536e968c5/LICENSE "Medusa License"
[S60]: https://docs.medusajs.com/resources/storefront-development/cart/update "Medusa Update Cart Customer"
[S61]: https://github.com/medusajs/medusa/blob/c2e715d7ee2aafae72bf7d4866b8795536e968c5/packages/core/core-flows/src/order/workflows/transfer/accept-order-transfer.ts "Medusa Order Transfer Pinned Source"
[S62]: https://docs.medusajs.com/resources/commerce-modules/cart/sales-channel-availability "Medusa Sales Channel Availability"
[S63]: https://docs.medusajs.com/resources/commerce-modules/order/secure-order-retrieval "Medusa Secure Order Retrieval"
[S64]: https://github.com/medusajs/medusa/blob/c2e715d7ee2aafae72bf7d4866b8795536e968c5/packages/medusa/src/api/auth/utils/validate-scope-provider-association.ts "Medusa Actor Provider Validation"
[S65]: https://supabase.com/docs/guides/auth/signout "Supabase Signout Scopes"

[V02]: https://vercel.com/docs/services "Vercel Services"
[V03]: https://vercel.com/docs/services/bindings "Vercel Service Bindings"
[V04]: https://vercel.com/docs/services/routing "Vercel Services Routing"
[V05]: https://vercel.com/docs/services/config-reference "Vercel Service Configuration"
[V06]: https://vercel.com/docs/functions/runtimes/container "Vercel Container Runtime"
[V07]: https://vercel.com/docs/daemons "Vercel Daemons"
[V08]: https://vercel.com/docs/daemons/config-reference "Vercel Daemon Configuration"
[V09]: https://vercel.com/docs/daemons/limits "Vercel Daemon Limits"
[V10]: https://vercel.com/docs/functions/limitations "Vercel Function Limits"
[V11]: https://vercel.com/docs/functions/runtimes/edge "Vercel Edge Runtime"
[V12]: https://vercel.com/docs/fluid-compute "Vercel Fluid Compute"
[V13]: https://vercel.com/docs/regions "Vercel Regions"
[V14]: https://vercel.com/docs/environment-variables "Vercel Environment Variables"
[V15]: https://vercel.com/docs/deployments/environments "Vercel Environments"
[V16]: https://vercel.com/docs/deployments/promoting-a-deployment "Vercel Promoting Deployments"
[V17]: https://vercel.com/docs/instant-rollback "Vercel Instant Rollback"
[V18]: https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation "Vercel Automation Bypass"
[V19]: https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs "Vercel Cron Management"
[V20]: https://vercel.com/legal/terms#hobby-plan "Vercel Hobby Terms"
[V21]: https://vercel.com/docs/observability "Vercel Observability"
[V22]: https://vercel.com/docs/monorepos "Vercel Monorepos"
[V23]: https://vercel.com/docs/incremental-static-regeneration "Vercel ISR and Revalidation"
[V24]: https://nextjs.org/docs/app/api-reference/functions/revalidateTag "Next.js Revalidate Tag"
[V25]: https://nextjs.org/docs/app/api-reference/functions/updateTag "Next.js Update Tag"
[V26]: https://supabase.com/docs/guides/auth/redirect-urls "Supabase Auth Redirect URLs"
[V27]: https://supabase.com/docs/guides/integrations/vercel-preview-branches "Supabase Vercel Preview Branches"
[V28]: https://supabase.com/docs/guides/integrations/vercel-marketplace "Supabase Vercel Marketplace"
[V29]: https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package "Vercel Functions Package"
[V30]: https://vercel.com/docs/spend-management "Vercel Spend Management"
[V31]: https://vercel.com/docs/logs/runtime "Vercel Runtime Logs"
[V32]: https://vercel.com/docs/domains/working-with-domains/add-a-domain "Vercel Custom Domains"
[V33]: https://github.com/medusajs/medusa/blob/c2e715d7ee2aafae72bf7d4866b8795536e968c5/packages/medusa/src/api/hooks/payment/%5Bprovider%5D/route.ts "Medusa Payment Hook Pinned Source"
[V34]: https://github.com/medusajs/medusa/blob/c2e715d7ee2aafae72bf7d4866b8795536e968c5/packages/medusa/src/subscribers/payment-webhook.ts "Medusa Payment Subscriber Pinned Source"
[V35]: https://docs.medusajs.com/resources/infrastructure-modules/event/redis "Medusa Redis Event Module"
[V36]: https://docs.bullmq.io/guide/going-to-production "BullMQ Production Guide"
[V37]: https://redis.io/docs/latest/operate/rc/databases/configuration/data-persistence/ "Redis Cloud Persistence"
[V38]: https://render.com/docs/background-workers "Render Background Workers"
