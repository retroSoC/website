# Working in retroSoC/website

Keep repository content, code comments, issues, commits and pull requests in English. Read the [README](README.md) for current commands. Use the [technical plan](docs/plans/website-v3.en.md) and its [acceptance criteria](docs/plans/website-v3.en.md#launch-acceptance) to define the expected outcome.

The Next.js storefront owns public pages and documentation. Consult the installed Next.js documentation in the storefront package for version-specific APIs. Public MDX lives in `content/docs/en`. The versioned catalog and event contracts live in `packages/contracts`. Keep fixture data server-side and validate its environment before initialization. Medusa owns commerce code in `apps/backend`. Keep hardware claims tied to the revision that supports them. The [engineering proposal](docs/engineering/agent-workflow-proposal.md) records later integration work.

Use one short-lived branch per reviewable change. Use a separate worktree for simultaneous edits. Run `pnpm run doctor`, `pnpm verify:fast`, `pnpm build`, `pnpm smoke:web` and `pnpm smoke:event` for shared contract, bootstrap or dependency changes. Report the exact commands, results, outstanding cases and recovery implications in the PR.

Use the [engineering workflow](docs/engineering/agent-workflow.md#task-cards-and-handoffs) to record each task in its PR or tracking issue. Give it an owner, authorized actions, a base SHA, write paths and an observable acceptance condition. Assign one writer per shared contract, lockfile or CI selector. Independent read-only checks may run alongside implementation. Use the [verification skill](.agents/skills/verify-website-change/SKILL.md) to select checks and hand off evidence.

## Merge pull requests in order

After opening a PR for an authorized change, follow it through CI and automatically merge it into `main` once the checks pass. Honor an explicit request to leave a PR in draft, hold it, or hand it off for review.

1. Process the PRs opened for the task or assigned for merging in ascending PR number, unless the maintainer specifies an order. Handle the current PR's repairs and merge before advancing to the next.
2. Read the latest remote `main` and the current PR head. Bring a behind branch up to date. Wait for the GitHub Actions `PR verification` gate and all other required checks to pass for that head tested against that base.
3. If the current PR has a conflict or failed check, inspect the failure, repair it within scope and obtain a fresh CI result. Keep later PRs queued. If the repair needs a maintainer decision, report the blocking PR and its evidence.
4. Immediately before merging, recheck the base, head and required results. If either ref moved, repeat step 2. Squash-merge under branch protection with `gh pr merge <number> --squash --match-head-commit <verified-head>`. Confirm GitHub reports the PR merged into `main` before processing the next one.

Use the [local ordered queue](README.md#ordinary-engineering-prs) to inspect, wait for and resume these checks. One coordinating agent owns its write actions. A repair agent works in the current PR's worktree and reports the verified repair SHA.

After the batch, fast-forward local `main` and follow the [merged-task cleanup](#finish-a-merged-task) for each completed PR.

## Finish a merged task

Use the [merged-task skill](.agents/skills/finish-merged-task/SKILL.md) for the read-only audit and authorized cleanup.

1. Use `gh pr view` to confirm the PR was merged into `main`. Record its final head SHA, branch and merge commit. Fetch and fast-forward local `main`, then verify that the merge commit is an ancestor of it.
2. Check the remote topic ref with `git ls-remote --heads`. If present, delete only its expected SHA using `git push --force-with-lease=refs/heads/<topic>:<head-sha> origin :refs/heads/<topic>`. Preserve branches with newer work.
3. From the main checkout, inspect linked task worktrees, including untracked and local-only material. Hand off any remaining work before removing each clean task worktree with `git worktree remove`.
4. Verify the local topic still points to the final PR head. Delete it with `git branch -d`. After a squash, `git branch -D` is appropriate only for that verified merged branch with no additional work. The helper verifies the same merge and worktree conditions and supplies the expected old SHA when deleting the local ref.
5. Confirm the topic is absent with `git ls-remote --heads origin refs/heads/<topic>` and `git branch --list <topic>`. Confirm `git worktree list` contains no worktree for the completed task. Report the merge and cleanup together.
