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

## Build and deploy

Run `pnpm build` from the repository root and `pnpm start` to serve the production build. For a Vercel release, follow the [hosted smoke and rollback procedure](docs/engineering/agent-workflow.md#hosted-smoke-and-rollback).

## Verify a change

Run `node scripts/verify-change.mjs --plan` to see the selected scope, reasons and commands. Run `node scripts/verify-change.mjs` to execute them. Both use the merge base with `origin/main` and include committed, staged, unstaged and untracked changes. Use `--base <ref>` for another base. To inspect a committed PR diff, use `--plan --base <base-sha> --head <head-sha>`. An empty diff selects the full suite. After a dependency mismatch, inspect the reported versions and run the frozen install with the matching tools.

| Command              | Result                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------- |
| `pnpm run doctor`    | Checks Node, pnpm, the single root package and the lockfile.                              |
| `pnpm verify:docs`   | Checks engineering prose formatting, local links and anchors.                             |
| `pnpm verify:fast`   | Checks formatting, lint, route types, unit tests, repository skills and local links.      |
| `pnpm test:workflow` | Exercises Git cleanup in disposable repositories.                                         |
| `pnpm build`         | Creates the Next.js production build.                                                     |
| `pnpm smoke:web`     | Checks the language redirect, homepage, docs, assets and 404 responses on the built site. |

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
