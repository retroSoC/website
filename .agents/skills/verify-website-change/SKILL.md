---
name: verify-website-change
description: Select and run the retroSoC website checks for a worktree or pull request, diagnose a verification failure, and hand off the evidence. Use for change verification or a requested check plan.
---

# Verify a website change

Start in the repository root shown by `git rev-parse --show-toplevel`. Read the current PR task card or its linked tracking issue for authorization, base, acceptance and write scope. The [engineering workflow](../../../docs/engineering/agent-workflow.md#task-cards-and-handoffs) identifies the handoff source when either record is available. For a local request, use the maintainer's stated task boundaries.

1. Run `node scripts/verify-change.mjs --plan`. Pass `--base <ref>` when the task specifies a different base. The [verification entry point](../../../scripts/verify-change.mjs) reports the resolved tools, changed paths and commands. A plan request finishes with this read-only result.
2. For execution, resolve any tool mismatch using the pins in the [README](../../../README.md#start-developing). When dependencies are missing, use the frozen install after the toolchain check passes. Run `node scripts/verify-change.mjs` with the same base. An unsafe fixture environment or unavailable tool produces a failed check. Record the diagnostic and the first command to retry. Keep credential values private.
3. Record the base, head and working-tree changes tested, scope, actual commands, outcomes and remaining cases in the [handoff](../../../.github/PULL_REQUEST_TEMPLATE.md). A CI run has its own checked-out SHA. Link its aggregate summary when available. Use the environment and revision that produced each result.
