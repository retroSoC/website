# retroSoC website

The official retroSoC website introduces the project and helps developers find compatible hardware, documentation and software.

## Start developing

Use the Node version in `.node-version` and the pnpm version in the root `packageManager` field. Start at the repository root on Windows or Linux. The first command works before dependency installation and prints the actual executable paths. If a version differs, activate the pinned Node or pnpm in the current terminal and repeat it.

```sh
node scripts/verify-change.mjs --toolchain
pnpm install --frozen-lockfile
pnpm run doctor
pnpm dev
```

Edit pages in `src/app` and public documentation in `content/docs/en`. Open the public site locally without provider credentials. [English homepage](http://localhost:3000/en) · [Hardware documentation](http://localhost:3000/en/docs)

## Review the website design

Run `pnpm dev:review` from the root and open the [local website](http://127.0.0.1:3210/en). The command starts the site and a separate [local mailbox](http://127.0.0.1:3211/mailbox) on loopback. Use `--port` and `--mail-port` to select different ports. The preloaded account is `casey@field-lab.example` with password `Fieldkit-Review-42`. New accounts use an address ending in `.example`. Follow registration and recovery links in the local mailbox. Accounts and messages expire when the process stops.

Follow **Explore chips → Aster S1 → Field Kit → Field Kit bring-up**. Download the CLI and profile, run the command in the guide, and compare the output. Search the documentation for `AS1-CONTROL` to find both guide text and a manual. Studio Board has a release without a packaged asset and links to its development guide.

All product and provider data in this review is **fake data**. [Design records](src/lib/design-data.ts) identify the owner and replacement materials for each group. The two revision-specific MDX chapters and the generated Field Kit artwork belong to those records. The [local Auth fixture](tests/fixtures/review-auth.mjs) owns the synthetic users, inbox and sessions. Keep these annotations in engineering materials. Follow the [repository-wide rule](AGENTS.md) and [release task](https://github.com/retroSoC/website/issues/50) before introducing real content. Store actions require configured, reviewed HTTPS destinations. A reserved shop origin in a fixture is exercised in tests.

### Deployment settings

Use the [environment example](.env.example). Development and Vercel Preview include the design records. A standard production build omits them and their direct asset URLs. Build the production deployment for its own environment. Set `SITE_ORIGIN` to its exact HTTPS origin for canonical URLs and indexing. A deployment without a production origin disables indexing.

Account configuration requires a project URL, a publishable key and the exact website origin. Remote projects also require `SUPABASE_PROJECT_ENV=test` for development/Preview or `production` on the production site. Use separate Supabase projects and restrict redirect allowances to the intended website origins. In both email templates configure the link from the request's approved callback URL:

- Confirmation uses `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email`.
- Recovery uses `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`.

The callback path is `/auth/callback`. Test email delivery, expiry, rate limits and actual hosted sessions before exposing a real service. The local provider never sends mail. With Auth unconfigured the site hides account actions and denies private routes.

## Build and deploy

Run `pnpm build` from the repository root and `pnpm start` to serve the production build. For a Vercel release, follow the [hosted smoke and rollback procedure](docs/engineering/agent-workflow.md#hosted-smoke-and-rollback).

## Verify a change

Run `node scripts/verify-change.mjs --plan` to see the selected scope, reasons and commands. Run `node scripts/verify-change.mjs` to execute them. Both use the merge base with `origin/main` and include committed, staged, unstaged and untracked changes. Use `--base <ref>` for another base. To inspect a committed PR diff, use `--plan --base <base-sha> --head <head-sha>`. An empty diff selects the full suite. After a dependency mismatch, inspect the reported versions and run the frozen install with the matching tools.

| Command              | Result                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `pnpm run doctor`    | Checks Node, pnpm, the single root package and the lockfile.                                                  |
| `pnpm verify:docs`   | Checks engineering prose formatting, local links and anchors.                                                 |
| `pnpm verify:fast`   | Checks formatting, lint, route types, unit tests, repository skills and local links.                          |
| `pnpm test:workflow` | Exercises Git cleanup in disposable repositories.                                                             |
| `pnpm build`         | Creates the Next.js production build.                                                                         |
| `pnpm smoke:web`     | Checks catalogue, search, assets, indexing, 404s and isolated local email account journeys on the built site. |

GitHub Actions uses the same selector and commands. Engineering prose uses the documentation checks. Full verification covers source checks, the production build and HTTP smoke. The required `PR verification` summary records the PR head, checked-out SHA, job results and selection reasons for the current base. [Dependency matrix](docs/engineering/dependency-matrix.md) · [Verification skill](.agents/skills/verify-website-change/SKILL.md)

## Ordinary engineering PRs

Follow the [ordered PR procedure](docs/engineering/agent-workflow.md#ordered-pr-delivery) for batch inspection, synchronization, verification and merge. It identifies the additional evidence for changes to public pages, accounts or runtime configuration.

## Integrate dependency PRs

Use the [dependency integration skill](.agents/skills/integrate-dependency-prs/SKILL.md) for a named batch and the [dependency PR guidance](docs/engineering/agent-workflow.md#dependency-pr-batches) for mixed batches and timing evidence.

## Project documents

- [Product and architecture](docs/architecture.md) defines the standing agreements.
- [Remaining v4.1 deliveries](docs/plans/website-v4.en.md) lists the open work and [acceptance evidence](docs/plans/website-v4.en.md#launch-acceptance).
- [Agent instructions](AGENTS.md) and [engineering workflow](docs/engineering/agent-workflow.md) cover task planning, checks and handoffs.
- [Apache License 2.0](LICENSE)
