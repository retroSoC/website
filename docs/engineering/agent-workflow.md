# Engineering workflow

Use the current branch, verification and launch guidance. [Contributor instructions](../../AGENTS.md) · [Runnable commands](../../README.md#verify-a-change) · [Website acceptance](../plans/website-v4.en.md#launch-acceptance)

## Task cards and handoffs

Fill in the [PR task card](../../.github/PULL_REQUEST_TEMPLATE.md) for a self-contained change. Use a linked [tracking issue](../../.github/ISSUE_TEMPLATE/task.md) when work spans PRs or writers, or needs follow-up after merge. Give each task an owner, authorized actions, the base branch and full SHA, allowed write paths, dependencies and an observable acceptance condition. For a shared interface, lockfile or CI selector, name its sole writer.

When two tasks are active at the same time, compare their allowed write paths and actual diffs from their separate worktrees. Use `git diff --name-only <base>...HEAD` for committed files and `node scripts/verify-change.mjs --plan --base <base>` to include local edits. For each shared path, record one writer and the dependency or merge order on both task cards. Disjoint tasks can keep verifying in parallel. The queue evidence and advisory worktrees ran independently with separate write paths. [PR #29](https://github.com/retroSoC/website/pull/29) · [PR #30](https://github.com/retroSoC/website/pull/30)

Keep one current head SHA in the PR task card and update it after a repair. Label each local and hosted result with the revision it actually tested. Local results also name the scope and any included worktree changes. Record the next check, owner and recovery action for pending work. Once a PR exists, link it from the issue as the handoff source.

Run `node scripts/verify-change.mjs --plan` on the current diff. Use the docs scope for engineering prose and the full scope for site, tooling and dependency changes. Record the head and check results for each repair. [Verification skill](../../.agents/skills/verify-website-change/SKILL.md)

Leave the ready time unknown when opening the PR. An actual manual handoff uses the GitHub ready-for-review transition or `node scripts/pr-handoff.mjs <pr> --apply` to record the server time. Omit `--apply` to preview. Record observed clarifications and deliberate gate drills in the PR fields. For a maintainer decision made outside the PR, record `Maintainer decision (UTC): YYYY-MM-DDTHH:MM:SSZ` with its source link.

## Replaying skill changes

Use the [versioned replay cards](../../tests/skills/replays.json) for the brief, fixture and expected behavior. Replay changes to a Skill or its trigger in fresh sessions from the repository root. Check discovery for relevant briefs and for an unrelated hardware documentation question. For an added or split Skill, give matched sessions the same brief, client, model and fixture. Make the target Skill available in one session. Record the selected Skill, commands, results, clarifications, provider reads, writes and initial and final state.

Run `node scripts/ci/skill-replays.mjs <card-id>` for a card with a deterministic test. The regular unit and Git workflow lanes use the same reporter and run each test once. A missing, skipped or TODO replay fails its owning lane. The `ordered-docs` replay inspects planned skips without writes. The `ordered-docs-merge` replay exercises one explicitly authorized merge in the frozen provider.

`docs-scope` checks path selection in the regular unit lane. Run `node scripts/ci/skill-replays.mjs docs-only` from the repository root to exercise the real verifier in a detached worktree at the committed HEAD. The replay installs the root package from the prepared pnpm store using the frozen lockfile. The source CI job runs it for changes to the verification Skill, its tooling, the root install or the replay itself.

Use `node scripts/ci/skill-replays.mjs --inspect stale-green` for the [frozen dependency reads](../../tests/fixtures/stale-green.json) or `--inspect ordered-current` for the [frozen engineering queue](../../tests/fixtures/ordered-provider.mjs). Both run real read-only commands against the frozen providers. Pass `--trace <external-file>` to capture synthetic reads. Keep the fixture revision and dependencies fixed when comparing results.

## Ten-PR workflow review

Run `node scripts/ci/review-window.mjs --latest` with an authenticated GitHub CLI to review the latest ten PRs by merge time. Add `--through-pr <pr>` to reproduce the latest window as of a named merge, and `--json` for the underlying records. Use `--after-pr <pr> --through-pr <pr>` for a fixed window, such as `--after-pr 5 --through-pr 6` for #7 and #6 in merge order.

The [Engineering workflow review](../../.github/workflows/workflow-review.yml) runs on the default branch on the first of each month at 06:21 UTC and on manual dispatch. Each run publishes an Actions summary and its matching JSON artifact. Snapshots record the report schema, generator commit and first and last sampled PR. Reproduce a rolling snapshot with `--latest --through-pr <last-pr>` or its recorded `--after-pr` and `--through-pr` boundaries. Break equal merge timestamps by PR number. The lower PR is excluded and the upper PR is included.

The required workflow publishes v2 evidence for the root website. Each run publishes `verification-<run-id>-<attempt>`, an Actions summary and a log record with base, head, tested checkout, selected jobs, their results and frozen-install seconds. The reviewer reads both v1 and v2 under their original job definitions. The JSON report keeps `byScope` keyed by scope. Mixed scopes include a `byVerificationSchema` breakdown within the scope for comparing equivalent job definitions. The actual Actions conclusion accounts for publication failures. Missing evidence stays `unknown` and retains source links and coverage counts. [Required workflow](../../.github/workflows/verify.yml)

First actionable feedback ends at the first failing job or passed aggregate. Same-head repeats, new heads, bot rebuilds and deliberate drills have their own attribution. Runner seconds sum the selected active jobs. Frozen-install seconds measure only the install steps. Manual wait ends at the merger's first approval or change request after handoff, or at merge. Queue wait measures queue admission to confirmed merge and can overlap manual wait. A recovered merge with missing admission time keeps its queue duration unknown. Inspect measured, unknown and inapplicable sample counts alongside medians.

Handoff metrics include a breakdown by PR type. Historical dependency comments supply a completion time from GitHub's comment creation timestamp when their author and PR, head and squash identity match. Their queue admission remains unknown. Dependency completion includes cleanup. Compare its durations with other dependency PRs.

Each month pick one recurring delay, give the corrective task an owner and rerun the original case after the change. Compare like scopes and sample sizes. Merge-to-receipt time is the difference between GitHub's merge time and the final update of the matching queue receipt. Compare at least five natural merges for a queue timing change. Link the PR evidence when reviewing historical proof, the real docs replay or restricted builds. Keep failed updater attempts linked to the dependency task and group repeated observations by base SHA, package, version change and error.
