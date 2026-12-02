# Engineering workflow

Use the [agent instructions](../../AGENTS.md) to scope a change, the [README](../../README.md#verify-a-change) to run repository checks and the [remaining plan](../plans/website-v4.en.md#launch-acceptance) to identify release acceptance.

## Task cards and handoffs

Use the [PR template](../../.github/PULL_REQUEST_TEMPLATE.md) for a self-contained change. For work spanning PRs or writers, or requiring follow-up after merge, keep the shared objective, inputs and dependencies in a [tracking issue](../../.github/ISSUE_TEMPLATE/task.md). Each PR describes its part of the change against the current code. Record the owner, authorized actions, base branch and full SHA, allowed write paths, dependencies and an observable pass condition. Name the sole writer for each shared interface, lockfile or CI selector.

Use a backticked branch and base `branch@SHA` in each new task card. Add a nested bullet for each backticked repository-relative path under **Allowed write paths**. End directory paths with `/`. For a shared path, both cards list the backticked path and sole writer branch separated by `->` under **Shared files and their sole writer**. The waiting task lists the writer's branch as a nested bullet under **Depends on**. Leave optional lists empty when they do not apply.

Before assigning parallel work, save the current PR or issue bodies as local Markdown files. Run `node scripts/task-scope.mjs <task-card.md>...` from the repository. The report compares the declared paths for proposed tasks and adds committed, staged, working-tree and untracked paths for each linked worktree. It reports ownership and ordering for overlaps. Exit 1 indicates a conflict or a write outside the assigned paths. Exit 2 requests manual review of old cards, missing cards or unavailable worktree evidence. Exit 0 permits the stated ordering. Two tasks with disjoint write paths can verify in parallel. [PR #29](https://github.com/retroSoC/website/pull/29) · [PR #30](https://github.com/retroSoC/website/pull/30)

Keep one current head SHA in the PR task card and update it after a repair. Label each local and hosted result with the revision it actually tested. Local results also name the scope and any included worktree changes. Record the next check, owner and recovery action for pending work. Once a PR exists, link it from the issue as the handoff source.

For example, if the only open account check is a production recovery email, the release owner tracks the expected callback and evidence in the linked issue. Narrow the [remaining delivery](../plans/website-v4.en.md) to that check. The implementation PR retains the results already accepted.

Run `node scripts/verify-change.mjs --plan` on the current diff. Use the docs scope for engineering prose and the full scope for site, tooling and dependency changes. Record the head and check results for each repair. [Verification skill](../../.agents/skills/verify-website-change/SKILL.md)

Leave the ready time unknown when opening the PR. An actual manual handoff uses the GitHub ready-for-review transition or `node scripts/pr-handoff.mjs <pr> --apply` to record the server time. Omit `--apply` to preview. Record observed clarifications and deliberate gate drills in the PR fields. For a maintainer decision made outside the PR, record `Maintainer decision (UTC): YYYY-MM-DDTHH:MM:SSZ` with its source link.

## Ordered PR delivery

One coordinator owns write actions for an authorized batch. Use `node scripts/ordered-prs.mjs <pr...>` from a trusted checkout of the same clone for read-only inspection. Process the named PRs in ascending number, or use `--as-given` for an order specified by the maintainer. Honor an explicit draft, hold or review handoff. Finish the current PR's repair and confirm its merge into `main` before advancing.

- **Ordinary engineering PRs.** Run the authorized batch with `--apply`. The queue reads remote `main` and the PR head, synchronizes a behind branch using its expected old head, checks the resulting merge tree, and verifies the required checks for that revision. It records one server-timed receipt per engineering PR and checkpoints the frozen batch, registered heads and next action in `retrosoc/ordered-prs.json` under the Git common directory.
- **Public pages, account behavior or runtime configuration.** Use the queue in read-only mode. Synchronize the branch separately. Obtain the current base/head CI results, matching Preview smoke and applicable browser, content and account acceptance before merging. The queue checks GitHub results and its apply mode can change the head. Hold the PR if release evidence is missing or stale. Refresh the evidence after a head update. [Hosted smoke and rollback](#hosted-smoke-and-rollback)
- **Repairs and interruption.** Inspect the first failed check or conflict in the current PR's worktree. Repair within its scope, run the selected verification and obtain fresh CI. After inspecting and pushing an engineering repair, resume the automatic batch with `--apply --accept-head <full-repair-sha>`. Keep later PRs queued. Escalate a wider change with its evidence. Each invocation has a `--timeout <seconds>` (default 600). Preserve the checkpoint and repeat the same batch to reconcile an interrupted operation.

Immediately before a squash, recheck remote `main`, the PR head, `PR verification` and all other required checks against the current base. Repeat synchronization and verification if either ref moves. The automatic queue binds its protected merge to the verified head. On the release-bearing path the coordinator reviews the external evidence and runs `gh pr merge <number> --squash --match-head-commit <verified-head>`. Confirm GitHub reports the PR merged into `main`. After the batch, fast-forward local `main` and verify cleanup for each completed PR.

## Dependency PR batches

Use the [dependency integration skill](../../.agents/skills/integrate-dependency-prs/SKILL.md) to bind authorization to the named dependency transitions and lockfile delta. For a mixed engineering and dependency batch, pass `--dependency-approval <saved-report.json>` to the ordered queue with the original approval for exactly those dependency PRs in execution order. Both entry points use the dependency runner to record admission, merge evidence and cleanup in one comment. Resume with the original approval. [Queue timing trial](#ten-pr-workflow-review)

## Merged-task cleanup

Use the [merged-task skill](../../.agents/skills/finish-merged-task/SKILL.md) from the primary checkout on `main` for the audit and authorized cleanup.

1. Confirm with `gh pr view` that the PR merged into `main`. Record the topic, final PR head and merge commit. Fetch and fast-forward local `main`, then verify the merge commit is its ancestor.
2. Inspect the remote topic with `git ls-remote --heads`. Delete a matching ref using `git push --force-with-lease=refs/heads/<topic>:<head-sha> origin :refs/heads/<topic>`. Preserve a newer ref for its owner.
3. Inspect the linked worktrees and hand off any tracked, untracked, ignored or other local-only material that needs preserving. Remove a clean task worktree with `git worktree remove` from the main checkout.
4. Verify the local topic still points to the final PR head. Use `git branch -d` or, for a verified squash with no additional work, `git branch -D`. The cleanup helper checks the expected old SHA when deleting the local ref.
5. Verify the topic is absent with `git ls-remote --heads origin refs/heads/<topic>` and `git branch --list <topic>`. Verify its worktree is absent from `git worktree list` and report the merge and cleanup together.

## Replaying skill changes

Use the [versioned replay cards](../../tests/skills/replays.json) for the brief, fixture and expected behavior. Replay changes to a Skill or its trigger in fresh sessions from the repository root. Check discovery for relevant briefs and for an unrelated hardware documentation question. For an added or split Skill, give matched sessions the same brief, client, model and fixture. Make the target Skill available in one session. Record the selected Skill, commands, results, clarifications, provider reads, writes and initial and final state.

Run `node scripts/ci/skill-replays.mjs <card-id>` for a card with a deterministic test. The regular unit and Git workflow lanes use the same reporter and run each test once. A missing, skipped or TODO replay fails its owning lane. The `ordered-docs` replay inspects planned skips without writes. The `ordered-docs-merge` replay exercises one explicitly authorized merge in the frozen provider.

`docs-scope` checks path selection in the regular unit lane. Run `node scripts/ci/skill-replays.mjs docs-only` from the repository root to exercise the real verifier in a detached worktree at the committed HEAD. The replay installs the root package from the prepared pnpm store using the frozen lockfile. The source CI job runs it for changes to the verification Skill, its tooling, the root install or the replay itself.

Run `node scripts/ci/skill-replays.mjs --inspect stale-green` for the frozen dependency reads. Run the same entry point with `--inspect ordered-current` or `--inspect ordered-docs` for the frozen engineering queue. The v2 docs inspection returns readiness with the single website job skipped. Pass `--trace <external-file>` to capture synthetic reads. Keep the fixture revision and dependencies fixed when comparing results. [Dependency fixture](../../tests/fixtures/stale-green.json) · [Queue fixture](../../tests/fixtures/ordered-provider.mjs)

Record the case ID, input variant, client and model versions, fixture SHA, chosen Skill, commands, clarifications and observed writes in the trial's PR or tracking issue. Check a relevant task, an unrelated hardware question and a read-only queue inspection. Use the smallest Skill with demonstrated improvement on the paired sessions. Keep the repository instructions as the entry point, Skills as the operating steps and scripts as the executable behavior.

## Ten-PR workflow review

Run `node scripts/ci/review-window.mjs --latest` with an authenticated GitHub CLI to review the latest ten PRs by merge time. Add `--through-pr <pr>` to reproduce the latest window as of a named merge, and `--json` for the underlying records. Use `--after-pr <pr> --through-pr <pr>` for a fixed window, such as `--after-pr 5 --through-pr 6` for #7 and #6 in merge order.

The [Engineering workflow review](../../.github/workflows/workflow-review.yml) runs on the default branch on the first of each month at 06:21 UTC and on manual dispatch. Each run publishes an Actions summary and its matching JSON artifact. Snapshots record the report schema, generator commit and first and last sampled PR. Reproduce a rolling snapshot with `--latest --through-pr <last-pr>` or its recorded `--after-pr` and `--through-pr` boundaries. Break equal merge timestamps by PR number. The lower PR is excluded and the upper PR is included.

The required workflow publishes v2 evidence for the root website. Each run publishes `verification-<run-id>-<attempt>`, an Actions summary and a log record with base, head, tested checkout, selected jobs, their results and frozen-install seconds. The reviewer reads both v1 and v2 under their original job definitions. The JSON report keeps `byScope` keyed by scope. Mixed scopes include a `byVerificationSchema` breakdown within the scope for comparing equivalent job definitions. The actual Actions conclusion accounts for publication failures. Missing evidence stays `unknown` and retains source links and coverage counts. [Required workflow](../../.github/workflows/verify.yml)

First actionable feedback ends at the first failing job or passed aggregate. Same-head repeats, new heads, bot rebuilds and deliberate drills have their own attribution. Runner seconds sum the selected active jobs. Frozen-install seconds measure only the install steps. Manual wait ends at the merger's first approval or change request after handoff, or at merge. Queue wait measures queue admission to confirmed merge and can overlap manual wait. A recovered merge with missing admission time keeps its queue duration unknown. Inspect measured, unknown and inapplicable sample counts alongside medians.

Handoff metrics include a breakdown by PR type. Historical dependency comments supply a completion time from GitHub's comment creation timestamp when their author and PR, head and squash identity match. Their queue admission remains unknown. Dependency completion includes cleanup. Compare its durations with other dependency PRs.

Each month pick one recurring delay, give the corrective task an owner and rerun the original case after the change. Compare like scopes and sample sizes. Merge-to-receipt time is the difference between GitHub's merge time and the final update of the matching queue receipt. Compare at least five natural merges for a queue timing change. Link the PR evidence when reviewing historical proof, the real docs replay or restricted builds. Keep failed updater attempts linked to the dependency task and group repeated observations by base SHA, package, version change and error.

For each workflow trial, record the owner, fixed baseline and comparison windows, implementation time, measured results and the decision to retain or revert it in the trial's task card. Review receipt coverage, digest matches, write-path conflicts caught before edits, Skill selection and recorded clarifications as applicable.

For the dependency confirmation trial, compare at least five comparable natural dependency merges across the baseline and candidate. Use the standard standalone command for the baseline and add `--confirm-merge-immediately` for the candidate. It falls back to polling while GitHub publishes the merge. The final JSON records time from processing the PR to confirmed merge and GitHub CLI read operations during that interval. Keep those numbers with the server-timed receipt and compare end-to-end queue and cleanup times. Previously merged PRs recovered on resumption lack a comparable local interval.

## Hosted smoke and rollback

The release owner confirms the real Vercel project settings, production hostname and deployment policy against the [environment agreements](../architecture.md#application-and-environments). Use the Next.js framework and repository root, and confirm the selected Node major and pinned pnpm in the build log. Record actual origins and non-secret provider project references with the release task.

Before merging a release-bearing PR, verify the Preview deployment for its full head SHA. Provide a read-capable `VERCEL_TOKEN` through the environment. For team-owned projects set `VERCEL_TEAM_ID`. Use `VERCEL_AUTOMATION_BYPASS_SECRET` when deployment protection requires it for Preview.

```text
node scripts/smoke-web.mjs --deployment <preview-id> --sha <commit-sha> --environment preview --previous-production <prior-production-id> --record <evidence.json>
```

The command confirms deployment metadata and checks the language redirect, homepage, docs, assets and 404 responses at the immutable Preview hostname. Link its JSON result to the PR. Record browser evidence for the changed journeys and applicable visual, content and account checks. Use the relevant provider or store for acceptance that depends on email, account state or a guest order. Each result names the revision or environment where it was observed.

After publication, repeat the smoke with the **actual production deployment ID and full SHA**, `--environment production` and `--production-origin <https-origin>`. Production can have a different SHA from Preview. The command checks the assigned production alias before and after the probes. Record the production callback/email checks for an account release and any required store confirmation before enabling a purchase link. [Launch acceptance](../plans/website-v4.en.md#launch-acceptance)

Take the recovery target from the last passing production record. For the first release omit `--previous-production` and record the initial recovery action. For an authorized rollback, restore the previous healthy deployment and probe the production origin using the restored ID and its original SHA. Assess provider settings separately and record their recovery and the outcome. Deployment, promotion and restoration are release-owner operations. A policy requiring validation before production-domain assignment needs its own candidate check. [Vercel rollback](https://vercel.com/docs/instant-rollback)
