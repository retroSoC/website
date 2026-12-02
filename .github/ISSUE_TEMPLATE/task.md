---
name: Engineering task
about: Define an independently verifiable change.
title: ""
labels: ""
assignees: ""
---

## Goal and scope

Describe the intended outcome and the change from current behavior. For work spanning PRs, keep the shared goal, dependencies and unresolved inputs here. Link each PR for its own design and evidence.

- Owner:
- Authorized actions:
- Base branch and full SHA:
- Branch:
- Allowed write paths:
- Shared files and their sole writer:
- Depends on:
- Dependencies and affected consumers:

Use the [task card format](https://github.com/retroSoC/website/blob/main/docs/engineering/agent-workflow.md#task-cards-and-handoffs) for the branch, base, write paths and dependencies.

## Acceptance and checks

Give the observable pass condition and the environment needed to verify it. Link applicable [website acceptance IDs](https://github.com/retroSoC/website/blob/main/docs/plans/website-v4.en.md#launch-acceptance) or state the engineering assertion. Use the [task design guidance](https://github.com/retroSoC/website/blob/main/AGENTS.md#plan-and-execute-a-change) for the contracts, user states or recovery details this change needs.

## Handoff

Before there is a PR, record the current branch and full head SHA, outstanding worktree changes and verification evidence here. After opening a PR, link to its current handoff. For an outstanding check, name its environment, owner, next action and pass condition. For a failure, include the first failing command and recovery action.
