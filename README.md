# retroSoC website

The official retroSoC website and hardware documentation use Next.js, Fumadocs and a shared shadcn/ui theme. The workspace also builds the Medusa backend. Repository content is in English.

## Start developing

Use the Node version in `.node-version` and the pnpm version in the root `packageManager` field. Start at the repository root on Windows or Linux. The first command works before dependency installation and prints the actual executable paths. If a version differs, activate the pinned Node or pnpm in the current terminal and repeat it.

```sh
node scripts/verify-change.mjs --toolchain
pnpm install --frozen-lockfile
pnpm run doctor
pnpm dev:web
```

Open [the English homepage](http://localhost:3000/en) or [hardware documentation](http://localhost:3000/en/docs). Both work without Docker, database access or cloud credentials. Edit pages in `apps/storefront` and public documentation in `content/docs/en`.

## Preview the fixture catalog

Run `pnpm run doctor --profile=fixture`, then `pnpm run dev --profile=fixture --port=3101`. Open [/en/preview/catalog](http://127.0.0.1:3101/en/preview/catalog) to switch between the US and Singapore test markets. The read-only API accepts `GET /api/catalog?lang=en&market=us`. Normal website mode keeps both entry points closed. See the [fixture development guide](docs/engineering/fixture-development-guide.md) for market examples, parallel worktrees and environment diagnostics.

## Verify a change

Run `node scripts/verify-change.mjs --plan` to see the selected scope, reasons and commands. Run `node scripts/verify-change.mjs` to execute them. Both use the merge base with `origin/main` and include committed, staged, unstaged and untracked changes. Use `--base <ref>` for another base. To inspect a committed PR diff, use `--plan --base <base-sha> --head <head-sha>`. An empty diff selects the full suite. After a dependency mismatch, inspect the reported versions and run the frozen install with the matching tools.

| Command            | Result                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run doctor`  | Checks Node, pnpm, the workspace packages and the root lockfile.                                                                |
| `pnpm verify:docs` | Checks engineering prose formatting, local links and anchors.                                                                   |
| `pnpm verify:fast` | Builds contracts and checks formatting, lint, types, unit tests, v1 compatibility, repository skills and local links.           |
| `pnpm build`       | Creates the Next.js production build and the Medusa application under `apps/backend/.medusa/server`.                            |
| `pnpm smoke:web`   | Starts the built storefront on an available loopback port, checks the redirect, homepage, docs and missing page, then stops it. |
| `pnpm smoke:event` | Exercises the compiled Medusa event producer and its storefront consumer after the backend build.                               |

Full verification also runs `pnpm test:workflow` to exercise Git cleanup in disposable repositories. GitHub Actions uses the same selector and commands, with separate web and backend runners. The required `PR verification` summary records the PR head, checked-out SHA, job results and selection reasons. An up-to-date PR targeting `main` must pass this check. See the [dependency matrix](docs/engineering/dependency-matrix.md) for pins and validation evidence, and the [verification skill](.agents/skills/verify-website-change/SKILL.md) for handoff. Commerce runtime, identity, transactions and deployment are later milestones.

After opening a PR, follow the [ordered merge workflow](AGENTS.md#merge-pull-requests-in-order) through CI, any repairs, and branch cleanup.

## Ordinary engineering PRs

`node scripts/ordered-prs.mjs <pr...>` prints a read-only JSON plan for the named PRs in ascending order. Use `--as-given` when the maintainer explicitly chooses another order. A handoff can run the trusted queue entry point from another worktree of the same clone.

For the authorized batch, repeat the command with `--apply`. It records the frozen PR list, branch identities, registered heads, observed main and next action in `retrosoc/ordered-prs.json` under the Git common directory. Each current engineering PR gets one server-timed queue receipt. The command synchronizes a behind branch using its expected old head and verifies the resulting merge tree. Immediately before squashing it checks GitHub's required checks on the exact tested revision and binds the merge to the head SHA.

A nonzero result names the active PR or the unavailable operation. A repair belongs in that PR's worktree. Inspect the change against its task card and run the suggested verification. After pushing an in-scope repair, resume the same ordered batch with `--apply --accept-head <full-repair-sha>`. A wider change needs a maintainer decision. `--timeout <seconds>` bounds each invocation (default 600). Repeating the same invocation reconciles remote results and resumes from the checkpoint. Keep the checkpoint when investigating an interrupted batch.

For a mixed batch, pass `--dependency-approval <saved-report.json>` with the [dependency skill's](.agents/skills/integrate-dependency-prs/SKILL.md) original approval covering exactly its dependency PRs in their execution order. The dedicated dependency runner verifies each semantic update and handles its existing handoff. Final cleanup of engineering PRs uses the [merged-task rules](AGENTS.md#finish-a-merged-task); local material is preserved for handoff.

## Integrate dependency PRs

From a checkout with frozen dependencies, use `node scripts/dependency-prs.mjs <pr...>` for the named batch's read-only JSON report. The [dependency integration skill](.agents/skills/integrate-dependency-prs/SKILL.md) explains how to bind current authorization to the reported transitions, handle a new head, and resume safely. Publish the report or change remote state only with the maintainer's authorization for that batch.

Rehearse the same decision offline with `node scripts/ci/skill-replays.mjs --inspect stale-green`. The [skill replay guide](docs/engineering/agent-workflow.md#replaying-skill-changes) describes named-test verification and fresh-session comparisons.

## Project documents

- [Website technical plan v3.0](docs/plans/website-v3.en.md) and [launch acceptance criteria](docs/plans/website-v3.en.md#launch-acceptance)
- [Engineering workflow and handoffs](docs/engineering/agent-workflow.md)
- [Original engineering proposal](docs/engineering/agent-workflow-proposal.md)
- [Contributor and agent instructions](AGENTS.md)
- [Apache License 2.0](LICENSE)
