# Working in retroSoC/website

Keep engineering documents, code comments, issues, commits and pull requests in English. Public localized content uses its intended language. Use the v4 plan and acceptance criteria for delivery scope. The plan contains outstanding deliveries only: remove accepted tasks and keep their history in the merged PR or tracking issue. [README](README.md) · [Technical plan](docs/plans/website-v4.en.md) · [Launch acceptance](docs/plans/website-v4.en.md#launch-acceptance)

The root Next.js application owns public pages and documentation. Consult its installed Next.js documentation for version-specific APIs. Public MDX lives in `content/docs/en`. Keep hardware claims tied to the revision that supports them.

Use one short-lived branch per reviewable change. Use a separate worktree for simultaneous edits. Run `pnpm run doctor`, `pnpm verify:fast`, `pnpm test:workflow`, `pnpm build` and `pnpm smoke:web` for application, tooling or dependency changes. Report the exact commands, results, outstanding cases and recovery implications in the PR.

Record each task in its PR or tracking issue with an owner, authorized actions, a base SHA, write paths and an observable acceptance condition. Assign one writer per shared interface, lockfile or CI selector. Independent read-only checks may run alongside implementation. [Engineering workflow](docs/engineering/agent-workflow.md#task-cards-and-handoffs) · [Verification skill](.agents/skills/verify-website-change/SKILL.md)

## Merge pull requests in order

After opening a PR for an authorized change, follow it through CI and automatically merge it into `main` once the checks pass. Honor an explicit request to leave a PR in draft, hold it, or hand it off for review.

For changes to public pages, account behavior or runtime configuration, also complete the plan's required Preview and applicable browser, content and account acceptance for the current head before merging. Recheck this evidence after any head update. Hold a release-bearing PR with missing or stale release evidence. Engineering-prose-only changes do not require hosted acceptance.

1. Process the PRs opened for the task or assigned for merging in ascending PR number, unless the maintainer specifies an order. Handle the current PR's repairs and merge before advancing to the next.
2. Read the latest remote `main` and the current PR head. Bring a behind branch up to date. Wait for the GitHub Actions `PR verification` gate and all other required checks to pass for that head tested against that base.
3. If the current PR has a conflict or failed check, inspect the failure, repair it within scope and obtain a fresh CI result. Keep later PRs queued. If the repair needs a maintainer decision, report the blocking PR and its evidence.
4. Immediately before merging, recheck the base, head and required results. If either ref moved, repeat step 2. Squash-merge under branch protection with `gh pr merge <number> --squash --match-head-commit <verified-head>`. Confirm GitHub reports the PR merged into `main` before processing the next one.

Use the [local ordered queue](README.md#ordinary-engineering-prs) to inspect, wait for and resume these checks. The queue validates GitHub checks, not hosted release evidence, and can update a branch head while running. Use its read-only mode for release-bearing PRs, then perform branch synchronization, evidence review and the expected-head merge as separate steps. One coordinating agent owns write actions. A repair agent works in the current PR's worktree and reports the verified repair SHA.

After the batch, fast-forward local `main` and follow the [merged-task cleanup](#finish-a-merged-task) for each completed PR.

## Finish a merged task

Use the [merged-task skill](.agents/skills/finish-merged-task/SKILL.md) for the read-only audit and authorized cleanup.

1. Use `gh pr view` to confirm the PR was merged into `main`. Record its final head SHA, branch and merge commit. Fetch and fast-forward local `main`, then verify that the merge commit is an ancestor of it.
2. Check the remote topic ref with `git ls-remote --heads`. If present, delete only its expected SHA using `git push --force-with-lease=refs/heads/<topic>:<head-sha> origin :refs/heads/<topic>`. Preserve branches with newer work.
3. From the main checkout, inspect linked task worktrees, including untracked and local-only material. Hand off any remaining work before removing each clean task worktree with `git worktree remove`.
4. Verify the local topic still points to the final PR head. Delete it with `git branch -d`. After a squash, `git branch -D` is appropriate only for that verified merged branch with no additional work. The helper verifies the same merge and worktree conditions and supplies the expected old SHA when deleting the local ref.
5. Confirm the topic is absent with `git ls-remote --heads origin refs/heads/<topic>` and `git branch --list <topic>`. Confirm `git worktree list` contains no worktree for the completed task. Report the merge and cleanup together.
