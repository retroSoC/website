# retroSoC website

The official retroSoC website and hardware documentation use one root Next.js application, Fumadocs and a shared shadcn/ui theme. The v4.1 plan defines the remaining public content and Supabase account deliveries, with direct purchase links to a separately hosted WooCommerce store. The first complete website release includes usable accounts; public content can ship earlier as an interim release. Engineering content is in English; public localized content uses its intended language.

## Start developing

Use the Node version in `.node-version` and the pnpm version in the root `packageManager` field. Start at the repository root on Windows or Linux. The first command works before dependency installation and prints the actual executable paths. If a version differs, activate the pinned Node or pnpm in the current terminal and repeat it.

```sh
node scripts/verify-change.mjs --toolchain
pnpm install --frozen-lockfile
pnpm run doctor
pnpm dev
```

Edit pages in `src/app` and public documentation in `content/docs/en`. Both public routes run locally without provider credentials. [English homepage](http://localhost:3000/en) · [Hardware documentation](http://localhost:3000/en/docs)

## Build and deploy

Run `pnpm build` to create the production build and `pnpm start` to serve it. In Vercel, select the Next.js framework and the repository root as the Root Directory. Use the repository's Node major and pnpm pin. Account deployment and store setup follow their own release acceptance. [Website technical plan](docs/plans/website-v4.en.md)

Use the deployment smoke command to record the public checks for a specific Preview or production deployment. [Hosted smoke and rollback](docs/engineering/agent-workflow.md#hosted-smoke-and-rollback)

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

After opening a PR, follow the [ordered merge workflow](AGENTS.md#merge-pull-requests-in-order) through CI, any repairs, and branch cleanup.

## Ordinary engineering PRs

`node scripts/ordered-prs.mjs <pr...>` prints a read-only JSON plan for the named PRs in ascending order. Use `--as-given` when the maintainer explicitly chooses another order. A handoff can run the trusted queue entry point from another worktree of the same clone.

Changes to public pages, account behavior or runtime configuration also need the plan's Preview and applicable browser/content/account evidence for the current head. The queue does not validate that evidence and may synchronize the branch, changing its head. For these release-bearing PRs, use the read-only plan and follow the separate synchronization, evidence review and expected-head merge steps in [AGENTS](AGENTS.md#merge-pull-requests-in-order). Engineering-prose-only PRs can use the automatic queue below.

For the authorized batch, repeat the command with `--apply`. It records the frozen PR list, branch identities, registered heads, observed main and next action in `retrosoc/ordered-prs.json` under the Git common directory. Each current engineering PR gets one server-timed queue receipt. The command synchronizes a behind branch using its expected old head and verifies the resulting merge tree. Immediately before squashing it checks GitHub's required checks on the exact tested revision and binds the merge to the head SHA.

A nonzero result names the active PR or the unavailable operation. A repair belongs in that PR's worktree. Inspect the change against its task card and run the suggested verification. After pushing an in-scope repair, resume the same ordered batch with `--apply --accept-head <full-repair-sha>`. A wider change needs a maintainer decision. `--timeout <seconds>` bounds each invocation (default 600). Repeating the same invocation reconciles remote results and resumes from the checkpoint. Keep the checkpoint when investigating an interrupted batch.

For a mixed batch, pass `--dependency-approval <saved-report.json>` with the [dependency skill's](.agents/skills/integrate-dependency-prs/SKILL.md) original approval covering exactly its dependency PRs in their execution order. The dedicated dependency runner verifies each semantic update and handles its existing handoff. Final cleanup of engineering PRs uses the [merged-task rules](AGENTS.md#finish-a-merged-task); local material is preserved for handoff.

## Integrate dependency PRs

From a checkout with frozen dependencies, use `node scripts/dependency-prs.mjs <pr...>` for the named batch's read-only JSON report. The [dependency integration skill](.agents/skills/integrate-dependency-prs/SKILL.md) explains how to bind current authorization to the reported transitions, handle a new head, and resume safely. Publish the report or change remote state only with the maintainer's authorization for that batch.

The authorized queue records each dependency PR's admission time in a GitHub comment. After its merge and cleanup are confirmed, the queue updates that comment with the final head, squash commit and verification evidence. Standalone and mixed batches use the same receipt. Resume with the original approval to recover the recorded timestamps after interruptions.

Use the standalone runner with `--confirm-merge-immediately` to trial a single confirmation probe after GitHub accepts the squash. The runner falls back to polling while GitHub publishes the merge. Keep the JSON result from each natural merge. [Queue timing review](docs/engineering/agent-workflow.md#ten-pr-workflow-review)

Rehearse the same decision offline with `node scripts/ci/skill-replays.mjs --inspect stale-green`. The [skill replay guide](docs/engineering/agent-workflow.md#replaying-skill-changes) describes named-test verification and fresh-session comparisons.

## Project documents

- [Website technical plan v4.1](docs/plans/website-v4.en.md) and [launch acceptance criteria](docs/plans/website-v4.en.md#launch-acceptance)
- [Engineering workflow and handoffs](docs/engineering/agent-workflow.md)
- [Contributor and agent instructions](AGENTS.md)
- [Apache License 2.0](LICENSE)
