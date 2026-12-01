# Working in retroSoC/website

Keep repository content, code comments, issues, commits and pull requests in English. Read the [README](README.md) for current commands. Use the [technical plan](docs/plans/website-v3.en.md) and its [acceptance criteria](docs/plans/website-v3.en.md#launch-acceptance) to define the expected outcome.

The Next.js storefront owns public pages and documentation. Consult the installed Next.js documentation in the storefront package for version-specific APIs. Public MDX lives in `content/docs/en`. The versioned catalog and event contracts live in `packages/contracts`. Keep fixture data server-side and validate its environment before initialization. Medusa owns commerce code in `apps/backend`. Keep hardware claims tied to the revision that supports them. The [engineering proposal](docs/engineering/agent-workflow-proposal.md) records later integration work.

Use one short-lived branch per reviewable change. Use a separate worktree for simultaneous edits. Run `pnpm run doctor`, `pnpm verify:fast`, `pnpm build`, `pnpm smoke:web` and `pnpm smoke:event` for shared contract, bootstrap or dependency changes. Report the exact commands, results, outstanding cases and recovery implications in the PR.

Give each task an owner, a base SHA, write paths and an observable acceptance condition in the [task card](.github/ISSUE_TEMPLATE/task.md). Assign one writer per shared contract, lockfile or CI selector. Independent read-only checks may run alongside implementation. Use the [verification skill](.agents/skills/verify-website-change/SKILL.md) to select checks and hand off evidence. The maintainer decides merges and high-impact changes.

## Finish a merged task

Use the [merged-task skill](.agents/skills/finish-merged-task/SKILL.md) for the read-only audit and authorized cleanup.

1. Use `gh pr view` to confirm the PR was merged into `main`. Record its final head SHA, branch and merge commit. Fetch and fast-forward local `main`, then verify that the merge commit is an ancestor of it.
2. Check the remote topic ref with `git ls-remote --heads`. If present, delete only its expected SHA using `git push --force-with-lease=refs/heads/<topic>:<head-sha> origin :refs/heads/<topic>`. Preserve branches with newer work.
3. From the main checkout, inspect linked task worktrees, including untracked and local-only material. Hand off any remaining work before removing each clean task worktree with `git worktree remove`.
4. Verify the local topic still points to the final PR head. Delete it with `git branch -d`. After a squash, `git branch -D` is appropriate only for that verified merged branch with no additional work. The helper verifies the same merge and worktree conditions and supplies the expected old SHA when deleting the local ref.
5. Confirm the topic is absent with `git ls-remote --heads origin refs/heads/<topic>` and `git branch --list <topic>`. Confirm `git worktree list` contains no worktree for the completed task. Report the merge and cleanup together.
