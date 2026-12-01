---
name: finish-merged-task
description: Audit or finish cleanup of a merged retroSoC website PR, including its remote topic, local branch and linked worktree. Use after merge when asked to check or perform that cleanup.
---

# Finish a merged task

Use the PR number and the primary checkout on `main`. The [repository rules](../../../AGENTS.md#finish-a-merged-task) define the merge and cleanup evidence. The [cleanup helper](../../../scripts/finish-merged-task.mjs) uses Git and authenticated GitHub CLI access to the origin repository.

Run `node scripts/finish-merged-task.mjs <pr-number>` for a read-only audit. Report the final PR head, merge commit, local main and topic/worktree state. An audit request ends with these findings.

For a current request authorizing cleanup, run `node scripts/finish-merged-task.mjs <pr-number> --apply` from the primary checkout. A changed topic SHA, diverged main, or worktree material needing handoff stops the operation. Identify the affected ref or path and keep the work available for its owner. After an interruption repeat the audit. Report the final remote, local and worktree checks together with the merge evidence.
