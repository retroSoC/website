---
name: integrate-dependency-prs
description: Inspect a named batch of retroSoC website Dependabot PRs, wait for current required checks, and integrate the explicitly authorized dependency changes in order. Use for dependency PR triage, merge readiness or an authorized batch.
---

# Integrate a dependency batch

Start at the repository root with an authenticated GitHub CLI and frozen workspace dependencies. Run `node scripts/dependency-prs.mjs <pr...>` to inspect exactly the requested PRs. The [batch command](../../../scripts/dependency-prs.mjs) returns JSON. A status request finishes with the observed changes, readiness, run links and outstanding actions.

For a merge request, save the read-only JSON outside the checkout. Check the repository, target branch, ordered PR numbers, every manifest or pinned action transition, and any additional resolution in the lockfile against the maintainer's current authorization. Name unexpected transitions to the maintainer. The immutable diff link and lockfile digest identify what was reviewed.

From the primary checkout on `main`, run `node scripts/dependency-prs.mjs <pr...> --apply --approval <saved-report.json>` for the authorized batch. Keep one writer for the same batch. A rebuild can change the head. The command compares its dependency and lock delta with the saved approval, waits for the current GitHub gate and binds the squash to that head. Resume interruptions with the same saved report. A wider delta needs a new maintainer decision.

Report the final PR head, tested revision when available, merge commit, [cleanup](../../../AGENTS.md#finish-a-merged-task) and evidence link. Preserve changed refs and local work for handoff.
