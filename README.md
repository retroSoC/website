# retroSoC website

The official retroSoC website serves a single brand landing page at `/en`.

## Start developing

Use the Node version in `.node-version` and the pnpm version in the root `packageManager` field. Start at the repository root on Windows or Linux. The first command works before dependency installation and prints the actual executable paths. If a version differs, activate the pinned Node or pnpm in the current terminal and repeat it.

```sh
node scripts/verify-change.mjs --toolchain
pnpm install --frozen-lockfile
pnpm run doctor
pnpm dev
```

Open the [local landing page](http://localhost:3000/en). The root redirects to it. Edit the [page component](src/app/en/page.tsx) and [global stylesheet](src/app/globals.css).

## Build and deploy

Run `pnpm build` from the repository root and `pnpm start` to serve that build. The site runs without credentials. To enable production indexing, set `SITE_ORIGIN` to the exact public HTTPS origin at build time. Vercel supplies the target environment. Set `WEBSITE_ENV=preview` to exercise the Preview indexing policy locally. [Environment example](.env.example) · [Hosted smoke and rollback](docs/engineering/agent-workflow.md#hosted-smoke-and-rollback)

## Verify a change

Run `node scripts/verify-change.mjs --plan` to see the selected scope, reasons and commands. Run `node scripts/verify-change.mjs` to execute them. Both use the merge base with `origin/main` and include committed, staged, unstaged and untracked changes. Use `--base <ref>` for another base. To inspect a committed PR diff, use `--plan --base <base-sha> --head <head-sha>`. An empty diff selects the full suite. After a dependency mismatch, inspect the reported versions and run the frozen install with the matching tools.

| Command              | Result                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm run doctor`    | Checks Node, pnpm, the single root package and the lockfile.                                    |
| `pnpm verify:docs`   | Checks engineering prose formatting, local links and anchors.                                   |
| `pnpm verify:fast`   | Checks formatting, lint, route types, unit tests, repository skills and local links.            |
| `pnpm test:workflow` | Exercises Git cleanup in disposable repositories.                                               |
| `pnpm build`         | Creates the Next.js production build.                                                           |
| `pnpm smoke:web`     | Checks the redirect, landing page, favicon, indexing policy and retired URLs on the built site. |

GitHub Actions uses the same selector and commands. Engineering prose uses the documentation checks. Full verification covers source checks, the production build and HTTP smoke. The required `PR verification` summary records the PR head, checked-out SHA, job results and selection reasons for the current base. [Dependency matrix](docs/engineering/dependency-matrix.md) · [Verification skill](.agents/skills/verify-website-change/SKILL.md)

## Ordinary engineering PRs

Follow the [ordered PR procedure](docs/engineering/agent-workflow.md#ordered-pr-delivery) for batch inspection, synchronization, verification and merge. It identifies the additional evidence for changes to public pages or runtime configuration.

## Integrate dependency PRs

Use the [dependency integration skill](.agents/skills/integrate-dependency-prs/SKILL.md) for a named batch and the [dependency PR guidance](docs/engineering/agent-workflow.md#dependency-pr-batches) for mixed batches and timing evidence.

## Project documents

- [Website architecture](docs/architecture.md) describes the landing page, stack and environment settings.
- [Agent instructions](AGENTS.md) and [engineering workflow](docs/engineering/agent-workflow.md) cover task planning, checks and handoffs.
- [Apache License 2.0](LICENSE)
