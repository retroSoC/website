---
name: Engineering task
about: Define an independently verifiable change.
title: ""
labels: ""
assignees: ""
---

## Goal and scope

State the outcome and fill in the task boundaries.

- Owner:
- Authorized actions:
- Base branch and full SHA:
- Branch:
- Allowed write paths:
- Shared files and their sole writer:
- Depends on:
- Dependencies and affected consumers:

Use the [task card format](../../docs/engineering/agent-workflow.md#task-cards-and-handoffs) for the branch, base, write paths and dependencies.

## Acceptance and checks

Give an observable pass condition and the environment needed to verify it. Link the applicable v4 acceptance IDs for website changes. For engineering work, describe the behavior to exercise and the expected result.

## Handoff

Before there is a PR, record the current branch and full head SHA, outstanding worktree changes and verification evidence here. After opening a PR, link to its current handoff. If blocked, include the first failing command, the next observable check, its owner and the recovery action.
