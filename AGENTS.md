# Working in retroSoC/website

Start with the maintainer's request, the [product and architecture agreements](docs/architecture.md) and the relevant [remaining delivery](docs/plans/website-v4.en.md). Check the current branch, worktrees, local changes and latest available `main`. Preserve local work. Read the code, configuration and tests that own the behavior. Consult the installed Next.js documentation for version-specific APIs and follow the [publishing conventions](docs/architecture.md#publishing-and-visual-design).

## Plan and execute a change

During the current layout and style review, use generated **fake data for every data-backed surface**. This includes chip profiles, boards, specs, guides, publications, releases, CLI examples, showcases, support destinations, accounts and store fixtures. Keep real retroSoC product data and live customer/provider data out of the preview. Preserve the site's visual identity. Mark the data as fake in source or engineering records and identify its owner and the evidence needed to replace it. Render the ordinary interface without placeholder labels, watermarks or replacement instructions. Use these records in local development, tests and Preview. Exclude them from production pages, search, metadata, sitemaps and purchase destinations. Replace a record only after the maintainer authorizes real content and its source and rights have been reviewed.

Record the authorized scope, base, owner and observable acceptance on the existing [PR or issue task card](docs/engineering/agent-workflow.md#task-cards-and-handoffs). Use a short-lived branch per reviewable change, separate worktrees for concurrent edits and one writer per shared interface, lockfile or CI selector. Include enough detail for the writer to implement the change and the reviewer to judge the result.

- For a clear, reversible change, state the goal and pass condition and proceed directly.
- For an ordinary feature, describe the current behavior, requested change, affected paths, relevant data or interfaces, user-visible states and verification on the card. Link a dedicated design for larger or cross-module changes that need a lasting reference.
- For authentication, permissions, data models, environment boundaries or cross-system changes, establish key contracts, failure behavior and recovery first. Use a bounded investigation for a consequential unknown.
- Keep unscheduled ideas at the level of direction, constraints and dependencies.

Compare discrepancies with the governing requirement and recorded decisions. Correct superseded plan text, keep an agreed but missing behavior open, or document an authorized design change with its reason, alternatives and impact. Use a short decision note or ADR when the reasoning has lasting value.

Carry clear, authorized work through delivery. Investigate before asking the maintainer to resolve a boundary change needing direction, a significant tradeoff or a missing input that affects correctness. Present the options and their effects.

Use the [verification skill](.agents/skills/verify-website-change/SKILL.md). Record actual commands, revisions, results, remaining evidence and recovery in the handoff. Update affected agreements and [narrow or remove accepted work](docs/plans/website-v4.en.md) as evidence arrives.

## Merge pull requests in order

Use the automatic queue for authorized ordinary engineering PRs and honor an explicit draft, hold or review handoff. For public pages, account behavior or runtime configuration, use read-only queue inspection and obtain the applicable current-head Preview and browser/content/account evidence before the protected, expected-head squash. [Ordered PR delivery](docs/engineering/agent-workflow.md#ordered-pr-delivery)

## Finish a merged task

Verify the merge on `main`, preserve newer refs and local material, and report cleanup with the merge. [Cleanup procedure](docs/engineering/agent-workflow.md#merged-task-cleanup) · [Merged-task skill](.agents/skills/finish-merged-task/SKILL.md)
