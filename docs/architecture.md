# Website architecture

## Application and environments

The website is a single Next.js App Router application at the repository root, built with React, TypeScript and Tailwind CSS. The workspace retains the shadcn/ui configuration and pinned Fumadocs and Supabase packages. The landing page renders statically and requires no service credentials. The [dependency matrix](engineering/dependency-matrix.md) identifies the toolchain and package versions.

Build for the target environment. Vercel supplies `VERCEL_ENV`. For a local Preview build, set `WEBSITE_ENV=preview`. In production, `SITE_ORIGIN` supplies the site's exact HTTPS origin for the canonical URL, robots rules and sitemap. The production sitemap lists only `/en`. Preview and builds without a production origin disable indexing and return an empty sitemap. [Environment example](../.env.example) · [Hosted verification](engineering/agent-workflow.md#hosted-smoke-and-rollback)

## Publishing and visual design

The root sends an HTTP 307 redirect to `/en`. The English landing page has the browser title and single main heading `retroSoC`. The dark wordmark is centered on a white background at desktop and mobile widths. The favicon, `/robots.txt` and `/sitemap.xml` are public resources. Retired and unknown page URLs return HTTP 404.

Engineering documents, code comments, issues, commits and pull requests use English.
