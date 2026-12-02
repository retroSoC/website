## Goal and scope

Use this section as the task card for a self-contained change. Link the tracking issue for work spanning PRs or writers, or needing follow-up after merge.

- Owner:
- Authorized actions:
- Base branch and full SHA:
- Branch:
- Current head SHA:
- Allowed write paths:
- Shared files and their sole writer:
- Depends on:
- Dependencies and affected consumers:

Use the [task card format](../docs/engineering/agent-workflow.md#task-cards-and-handoffs) for the branch, base, write paths and dependencies.

## Acceptance

State the engineering assertion or applicable v4 IDs and the actual outcome.

## Verification commands, results and evidence

Keep the current head SHA in the task card above. Link the Actions run summary and label each result with its actual tested revision. Record exact local commands, profile, scope and results, including working-tree changes covered by each run.

## Remaining work and recovery impact

Name skipped cases, the next owner and the recovery action. Leave the handoff time unknown when opening the PR. At an actual manual handoff, mark the draft ready for review or run the documented handoff command. Record observed clarification counts and deliberate drill attempts as run-id/attempt. Link a maintainer decision made outside the PR and record its UTC time.

- Ready for maintainer (UTC): unknown
- Handoff clarifications: unknown
- Gate drill attempts: unknown
