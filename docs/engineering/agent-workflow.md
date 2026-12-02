# Engineering workflow

Use the current branch, verification and launch guidance. [Contributor instructions](../../AGENTS.md) · [Runnable commands](../../README.md#verify-a-change) · [Website acceptance](../plans/website-v4.en.md#launch-acceptance)

## Task cards and handoffs

Fill in the [PR task card](../../.github/PULL_REQUEST_TEMPLATE.md) for a self-contained change. Use a linked [tracking issue](../../.github/ISSUE_TEMPLATE/task.md) when work spans PRs or writers, or needs follow-up after merge. Give each task an owner, authorized actions, the base branch and full SHA, allowed write paths, dependencies and an observable acceptance condition. For a shared interface, lockfile or CI selector, name its sole writer.

Use a backticked branch and base `branch@SHA` in each new task card. Add a nested bullet for each backticked repository-relative path under **Allowed write paths**. End directory paths with `/`. For a shared path, both cards list the backticked path and sole writer branch separated by `->` under **Shared files and their sole writer**. The waiting task lists the writer's branch as a nested bullet under **Depends on**. Leave optional lists empty when they do not apply.

Before assigning parallel work, save the current PR or issue bodies as local Markdown files. Run `node scripts/task-scope.mjs <task-card.md>...` from the repository. The report compares the declared paths for proposed tasks and adds committed, staged, working-tree and untracked paths for each linked worktree. It reports ownership and ordering for overlaps. Exit 1 indicates a conflict or a write outside the assigned paths. Exit 2 requests manual review of old cards, missing cards or unavailable worktree evidence. Exit 0 permits the stated ordering. Two tasks with disjoint write paths can verify in parallel. [PR #29](https://github.com/retroSoC/website/pull/29) · [PR #30](https://github.com/retroSoC/website/pull/30)

Keep one current head SHA in the PR task card and update it after a repair. Label each local and hosted result with the revision it actually tested. Local results also name the scope and any included worktree changes. Record the next check, owner and recovery action for pending work. Once a PR exists, link it from the issue as the handoff source.

Run `node scripts/verify-change.mjs --plan` on the current diff. Use the docs scope for engineering prose and the full scope for site, tooling and dependency changes. Record the head and check results for each repair. [Verification skill](../../.agents/skills/verify-website-change/SKILL.md)

Leave the ready time unknown when opening the PR. An actual manual handoff uses the GitHub ready-for-review transition or `node scripts/pr-handoff.mjs <pr> --apply` to record the server time. Omit `--apply` to preview. Record observed clarifications and deliberate gate drills in the PR fields. For a maintainer decision made outside the PR, record `Maintainer decision (UTC): YYYY-MM-DDTHH:MM:SSZ` with its source link.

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

For the dependency confirmation trial, compare at least five comparable natural dependency merges across the baseline and candidate. Use the standard standalone command for the baseline and the immediate probe flag for the candidate. The final JSON records time from processing the PR to confirmed merge and GitHub CLI read operations during that interval. Keep those numbers with the server-timed receipt and compare end-to-end queue and cleanup times. Previously merged PRs recovered on resumption lack a comparable local interval.

## Hosted smoke and rollback

From the website checkout, supply the Vercel deployment ID and the full Git SHA being released. Provide a read-capable `VERCEL_TOKEN` through the environment. For team-owned projects set `VERCEL_TEAM_ID`. Use `VERCEL_AUTOMATION_BYPASS_SECRET` when deployment protection requires it for Preview.

```text
node scripts/smoke-web.mjs --deployment <preview-id> --sha <commit-sha> --environment preview --previous-production <prior-production-id> --record <evidence.json>
```

Take the previous production ID from the last passing production record. Omit it for an initial deployment. The command checks Vercel metadata, probes the immutable Preview hostname and records the route results. Link the JSON evidence from the release task.

For promotion and an authorized rollback, repeat the smoke with `--environment production --production-origin <https-origin>`. For a rollback, use the restored deployment ID and its original Git SHA. The command verifies that the production alias serves that deployment before and after the probes. Record the promotion or rollback outcome separately from the PR gate. [Launch acceptance](../plans/website-v4.en.md#launch-acceptance) · [Vercel rollback](https://vercel.com/docs/instant-rollback)
