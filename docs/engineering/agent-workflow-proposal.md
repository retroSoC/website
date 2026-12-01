# Agent-centered engineering workflow proposal

## Delivery status at 2026-12-01

The [technical plan](../plans/website-v3.en.md#launch-acceptance) owns launch requirements. The [README](../../README.md#verify-a-change) lists runnable commands. Sections 1–9 below preserve the original proposal and its implementation order.

| Evidence | Delivered or pending |
| --- | --- |
| [PR 2](https://github.com/retroSoC/website/pull/2) | Pinned workspace, frozen install, production builds, source checks and HTTP smoke. |
| [PR 3](https://github.com/retroSoC/website/pull/3) and [PR 4](https://github.com/retroSoC/website/pull/4) | Fixture contracts, compiled event smoke, merge-base selection and the required aggregate. The accepted full and docs runs took 71 and 35 seconds respectively. The incompatible DTO and deliberately skipped backend job were gate drills. |
| Repository tooling | [Verification and handoff](../../.agents/skills/verify-website-change/SKILL.md), [merged PR cleanup](../../.agents/skills/finish-merged-task/SKILL.md), frozen v1 compatibility samples and weekly grouped dependency updates. |
| Staging release | GitHub has a staging environment. At inspection it had a branch policy, zero environment variables or secrets and zero repository deployment records. Confirm the isolated provider target and deploy identity first. Record the first healthy staging deployment as the recovery baseline. Then exercise a failed candidate and recovery using the manually dispatched, environment-serialized release in [section 7](#release-procedure-to-rehearse). Record source SHA, lockfile digest, contract versions, deployment IDs and effective Node versions for both builds and Functions. Record build, health and scenario outcomes separately. |

### Replaying skill changes

When a skill is introduced or its trigger changes, use fresh sessions at the repository root and in the storefront. Record the selected skill, actual commands, exit status and observed state in the PR. Use the same task brief for later comparisons.

| Task to replay | Observable result |
| --- | --- |
| Verify a README-only edit in a fresh worktree. Repeat with an incorrect tool version. | The verification skill runs the docs check on the pinned toolchain. The mismatch run reports the actual binary and exits before installation or execution. |
| Audit a merged PR with its topic already absent. Repeat in a disposable checkout whose local topic has moved. | The cleanup skill reports the merge, refs and worktrees without applying changes. The moved topic survives and the audit identifies the SHA to hand off. |
| Ask what the fixture payload version represents. | The session answers from the owning contract, with zero verification or cleanup operations. |

Use the [versioned replay cases](../../tests/skills/replays.json) for the task brief, fixture, expected state and deterministic test where available. Record the model/client version, selected skill, commands, resulting state and clarification count in the PR. For a new skill, run its identical brief and fixture in two fresh sessions, with and without the skill available.

Run `node scripts/ci/skill-replays.mjs <card-id>` to exercise a card's exact named test. The normal unit and Git workflow lanes use the same pass-event reporter. Each lane runs its tests once. A missing, skipped or TODO case fails its lane even if Node counts the enclosing file as passed.

For a fresh-session comparison, use two short, isolated checkouts of the same source with the same frozen dependencies. Make only the target `SKILL.md` available in the treatment checkout. Give both sessions the same brief. For the dependency readiness case, run `node scripts/ci/skill-replays.mjs --inspect stale-green` from the checkout root on Windows or Linux. This command feeds the [recorded provider reads](../../tests/fixtures/stale-green.json) to the production dependency reader. Use `--inspect ordered-current` to read the engineering queue through its [frozen provider](../../tests/fixtures/ordered-provider.mjs). Both modes print the observed reads and return the decisions of the corresponding production command without contacting GitHub. Add `--trace <external-file>` to append each invocation's synthetic reads to a separate file for each session. Record initial and final Git refs/status, clarification count, provider reads, writes and the actual decision. Compare the results using the same fixture revision.

### Ten-PR workflow review

Starting with the first ten PRs merged after this workflow lands, use the [PR handoff](../../.github/PULL_REQUEST_TEMPLATE.md) and linked Actions timeline. For each PR record its scope, elapsed time from run creation to the first actionable failure or successful aggregate, elapsed time from ready-for-maintainer to decision, clarification count, and unexpected reruns of the same SHA. Record intentional gate drills separately. Publish the sample count and median per scope when reviewing the ten PRs.

Run `node scripts/ci/review-window.mjs` from an authenticated GitHub CLI environment to review up to ten merged PRs after #5. Add `--json` for the underlying records and job timings. For a reproducible historical cutoff, `node scripts/ci/review-window.mjs --after-pr 5 --through-pr 6` ends at the merge of #6, after #7. It reports two merged PRs, three distinct green heads, one Dependabot rebuild and the three upgrade candidates blocked by peer resolution. The command reads GitHub through the authenticated CLI.

Each PR run publishes `verification.json` in the artifact `verification-<run-id>-<attempt>`, including failed verification. Schema version 1 records repository, PR, base/head/checked-out SHAs, scope, run identity/link, selection result, error and per-job outcomes, reasons and frozen-install seconds. The Actions summary renders the same record, and its job log includes a compact JSON copy. The local review consumes the log and links the artifact. Read the actual Actions conclusion to include failures during artifact publication. The review looks up each attempt’s job timestamps and keeps composite setup time separate from its nested frozen install. Older runs use their aggregate logs when available. Expired or absent evidence yields unknown fields and links back to the run. When GitHub omits attempt history or the PR timeline, counts show confirmed observations and identify partial coverage.

The sample follows merge time. A linked PR number identifies a run. For historical runs missing that link the review uses the source repository, branch and PR lifetime. A Dependabot force-push timeline event identifies a rebuilt head. Same-head repeats and explicit gate drills have separate counts. The first failing job or successful aggregate determines first actionable feedback. The median for each scope names the number of measured attempts. The PR handoff supplies the UTC ready time and clarification count. Its first decision is the actual merger’s first approval or change request after handoff, or the merge itself. Record an off-PR decision as `Maintainer decision (UTC): YYYY-MM-DDTHH:MM:SSZ` with its source link. Missing manual fields stay `unknown`.

Failed Dependabot update jobs appear separately from PR verification. Errors for the same base, package, versions and error type share a record with links to all source attempts. Unavailable logs or unclassified failures retain their run links for inspection.

Leave the ready time unknown in the opening body. For an actual manual handoff, GitHub's ready-for-review transition or `node scripts/pr-handoff.mjs <pr> --apply` supplies a server timestamp after creation. Omit `--apply` to preview the event. A maintainer's engineering handoff comment is updated in place. Automatic delivery measures time from reaching the front of the local queue to the confirmed merge. Manual waiting and queue processing can overlap. The review reports the number of measurable, inapplicable and unknown samples for each, together with the missing-evidence reason. A recovered merge with no observed queue start keeps its duration unknown.

The per-scope runner metric sums completed active job seconds per attempt. The install metric sums the separately measured frozen installs in the selected source, web and backend jobs. Their medians report their own sample counts. Use per-job timings to investigate the critical path once ten PRs have merged.

Review one recurring source of delay each month. Replay the original case after changing its script, skill or instructions. Try store caching only when repeated runs in the same scope identify installation as a leading cost. Compare cold and warm runs at the same SHA, including runner time and invalidation. Add change failure rate and failed deployment recovery time when production deployment records exist.

### Original proposal

**Decision requested at the initial baseline.** Start with one reproducible pnpm workspace and a fast PR check. Use the first deployment experiment to establish that the Medusa API and Worker can run on Vercel. Then prove, in staging, that the pair can complete and recover a transaction. Build reusable skills from the procedures that pass those tests.

**Basis.** The [website technical plan v3.0](../plans/website-v3.en.md) defines the architecture. Its [38 launch scenarios](../plans/website-v3.en.md#launch-acceptance) supply the acceptance IDs used below. This proposal was prepared on 2026-11-30. Platform statements link to official documentation reviewed on that date. The proposed commands, templates and controls below await implementation.

## 1. Starting point and ownership

The initial commit, `6e1974e` on `main`, contains the Apache 2.0 `LICENSE`. The local remote points to `retroSoC/website`. This documentation change adds an English technical plan, this proposal and the README index. There is no package manifest, lockfile, application, migration, test, workflow, deployment configuration or repository skill at this baseline. GitHub rules, subscription entitlements, cloud projects and production access have not been verified.

The first contributor can start today by following the README to the plan, finding the relevant acceptance ID and choosing a change from the [PR sequence](#first-prs). The first implementation PR supplies the workspace and fast checks. The following ownership map describes the intended repository.

| Owner or location | Responsibility | Evidence a reviewer should expect |
| --- | --- | --- |
| `apps/storefront` and `packages/brand` | One Next.js site for chips, CLI, docs, store, checkout and accounts. Use Apple page references, retroSoC assets, shadcn/ui Base UI controls and a shared Fumadocs theme. | Five rendered reference pages and interaction results for UI-01/02. shadcn documents Base UI as the default for new projects. [shadcn changelog](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default) |
| Storefront BFF and `packages/contracts` | Verify Supabase sessions, authorize each resource, maintain server-side commerce sessions and publish request, response and event schemas. | Typed contracts and two-user, two-market tests. Browser code receives only intended public fields. |
| `apps/backend` and `infra/medusa` | Medusa owns customers, prices, inventory, payments, orders and fulfillment. Its API runs in server mode and its Worker in worker mode. | One Customer under concurrent first login, one charge/order after retries and a recoverable Worker. [Medusa deployment guide](https://docs.medusajs.com/learn/deployment/general) · [Third-party customer login](https://docs.medusajs.com/resources/storefront-development/customers/third-party-login) |
| `supabase/migrations` | Website-owned schemas, role grants, RLS, Storage and Realtime policies. Medusa migrations own its commerce tables. | An owner can use the intended resource, a second user and guests receive the intended denials, and raw commerce tables stay outside the Data API. |
| `content` and the upstream hardware publication owner | Import reviewed snapshots with commit, profile, revision, status, artifact and checksum. | A reader can trace a chip claim or CLI download to the approved release. |
| `infra/release` and a release operator | Isolated environments, serialized migrations, promotion, rollback and reconciliation. | A release record ties the tested source SHA to effective configuration, migrations, deployment IDs and transaction results. |

The English plan is the versioned design baseline. Record adopted deviations with their rationale in a dated ADR and link affected plan sections. An issue or PR owns implementation status. Scripts, manifests and recorded runs establish what works today. A runbook describes a procedure an operator has exercised. Keep reader-facing material in `content` and engineering guidance in `docs`. Write both in English in this repository. The plan preserves the future `/zh-cn` route and market model. The source of any localized site copy is a decision for the content workstream.

## 2. Minimum repository instructions and reusable skills

Keep the root `AGENTS.md` short enough to read on every task. Put a local file in an application only when its commands or constraints genuinely differ. A skill describes a repeatable task. A script performs deterministic work and CI invokes the same script as a contributor. Keep each rule with one owner.

### Draft root AGENTS.md

This draft fits the documentation baseline. The bootstrap PR should update the command paragraph after it demonstrates the commands on a clean checkout.

```markdown
# Working in retroSoC/website

Read README.md, then the relevant section and acceptance IDs in
docs/plans/website-v3.en.md. Use docs/engineering/agent-workflow-proposal.md
to find the proposed implementation order. Keep repository content in English.

The storefront owns pages and the BFF. Supabase owns website identity
and application data. Medusa owns commerce state. Shared wire formats
belong in packages/contracts. Take hardware claims from approved releases.

At the documentation baseline, there are no project build or test scripts.
Inspect the root package manifest when it exists. Use the commands documented
in the README and record the exact commands and results for your change.

Use one short-lived branch per reviewable change and a separate worktree
for concurrent edits. Name the owner of shared contracts, migrations and
lockfile changes. Include the acceptance IDs, evidence, remaining gaps
and recovery implications in the handoff.

Consult the matching repository skill once it has been implemented. Keep
credentials server-side and validate payment and Worker behavior in the
isolated staging project.
```

### Where skills load

Codex's documented repository search walks from the working directory up to the repository root for `.agents/skills`. Its instruction lookup walks the other way, collecting applicable `AGENTS.md` files from the root down. Skills initially expose their name and description and load the body when selected. The local CLI reported `0.166.0` during this review. Repository discovery still needs a smoke test after a skill exists. [Codex skills](https://learn.chatgpt.com/docs/build-skills) · [Codex project instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md)

Use `.agents/skills/<name>/SKILL.md` as the canonical path. The Agent Skills format requires a name and description. GitHub Copilot CLI also documents this directory. Claude Code documents `.claude/skills` for project skills. If the team adopts another client, test discovery from the root and a nested app, then try an in-scope task and an unrelated control task. Add a thin pointer or generated adapter only where a chosen client needs it. Verify it loads the canonical instructions on the team's platforms. [Agent Skills specification](https://agentskills.io/specification) · [Copilot CLI skills](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills) · [Claude Code skills](https://code.claude.com/docs/en/skills)

### Skill candidates

All five entries are drafts. Promote a candidate once the procedure has been exercised on a real change and another contributor can reproduce the result. Keep long reference material outside the skill body.

| Candidate and trigger | Inputs and procedure to capture | Completion, diagnosis and recovery |
| --- | --- | --- |
| `change-supabase-data` for schema, grant, RLS, Storage or Realtime policy changes | Owning schema, affected roles, prior migration and disposable local stack. Create the migration, replay it, regenerate types and run role fixtures. | DB-01 and relevant ACL-01, FILE-01 or LIVE-02 cases pass on a fresh database and an upgrade. Diagnose grants and policies independently. Stop on a shared target or unexpected schema owner. |
| `change-commerce-flow` for identity, cart, stock, payment or refund changes | Pinned Medusa/provider versions, contract, deterministic SKUs and provider test mode. Trace one operation through the BFF, API and Worker, then repeat it after an interruption. | AUTH-03/04, STOCK-01 or relevant PAY cases have authoritative order and provider results. An unknown outcome triggers lookup and reconciliation using the existing operation key. Stop on inconsistent totals or a live provider. |
| `release-vercel-services` for a staging rehearsal, candidate, promotion or recovery | Accepted SHA, target project IDs, migration versions, queue compatibility and prior deployment. Use the release runner and record API/Worker rollout plus a test transaction in staging. | VCL-01, WORKER-01/02 and DEPLOY-01/02 include the actual deployment and run IDs. On mismatch, hold promotion, inspect the migration ledger and reconcile the queue. Production operations require a separately authorized release. |
| `build-apple-page` once multiple page teams reuse the five approved references | Applicable reference page, owned assets, shared tokens and fixtures. Compose shadcn controls, capture desktop and mobile states and exercise keyboard and reduced motion. | UI-01/02 and the applicable PERF-01 budget pass. Compare image, font and layout differences before accepting a new baseline. Hold a baseline update until the visual change is explained. |
| `publish-tech-content` once release imports recur | Approved manifest, source commit, version, license and checksum. Validate references, render the page, inspect labels and check the download. | CONTENT-01 passes. If a source, checksum or claim status differs, keep the last approved snapshot and return the discrepancy to its owner. |

### Representative SKILL.md draft

The proposed path is `.agents/skills/change-supabase-data/SKILL.md`. Enable it after the data suite, type generation and isolated environment are available. The commands in this draft belong to the proposed interface in Section 4.

```markdown
---
name: change-supabase-data
description: Use when a website-owned Supabase table, grant, RLS policy, Storage policy, or Realtime authorization rule changes.
---

Read sections 7, 10 and 11 of the website plan. Identify the owner, the
old schema version, the caller roles and the intended positive and negative
cases. Route Medusa-owned table changes through Medusa migrations.

1. Run pnpm doctor --profile=full. Confirm the target is the task's
   disposable database. Stop if its identity or migration history is unclear.
2. Create the migration using the pinned Supabase CLI. Specify the schema,
   grants for current and future objects, and policies for each operation.
3. Run the data suite against a fresh database and a copy of the prior
   revision. Regenerate types. Review the generated diff against consumers.
4. Run pnpm verify:integration --suite=data and pnpm verify:fast. Exercise
   owner, other user and guest reads and writes through the intended API.
5. Record migration IDs, exact commands, results and outstanding staging
   cases. On failure, identify whether grants, RLS, schema exposure or the
   fixture caused it. Rerun on a fresh disposable database. For an applied
   shared migration, use the release owner's forward-repair procedure.

Completion requires the intended access to work, forbidden access to fail,
and both clean install and upgrade to produce compatible contracts.
```

Use the Supabase migration workflow and test policies through caller roles. Privileged setup clients can seed fixtures, but they cannot demonstrate end-user RLS. [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations) · [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

## 3. Short-lived branches and parallel work

Start each independent change from current `main`. Suggested names include `docs/cli-guide`, `chore/bootstrap-ci`, `feat/cart-drawer`, `fix/commerce-session-refresh` and `spike/vercel-worker-lifecycle`. Aim for a change reviewable within hours to two days where practical. Split a larger task at a contract or observable user outcome. Squash an accepted PR and remove its merged branch. [GitHub flow](https://docs.github.com/en/get-started/using-github/github-flow)

For example, once these tasks are assigned, two contributors can work from the same base in separate directories. [Git worktree](https://git-scm.com/docs/git-worktree)

```sh
git fetch origin
git worktree add -b feat/cart-drawer ../website-cart origin/main
git worktree add -b docs/cli-guide ../website-cli origin/main
```

Give each task an owner, write scope, contract version, base SHA and acceptance IDs. Agree on the DTO and example response first. The storefront contributor can then build the bag against a fixture while the backend contributor implements the same contract. Visual pages and documentation import can proceed alongside the Vercel experiment. Order migrations, incompatible event changes, lockfile integration and production promotion have a single owner and an explicit sequence.

Reserve resources for each worktree. For example, task A can use web/API ports 3101/9101 and task B 3102/9102. Allocate distinct database and Supabase project IDs, all local stack ports, Redis instances or proven isolated queue/lock namespaces, Storage paths, test accounts and mail inboxes. Assign distinct provider test object IDs. A Worker must listen only to its task's queue. A scoped seed reset may operate only on resources whose environment and run ID match the task.

On conflict, the contract owner resolves the shared schema first and consumers regenerate types and rerun affected suites. The data owner orders migrations and replays them from the previous accepted schema. The dependency owner reconciles manifests and regenerates the one lockfile using pinned pnpm. For unfinished work, hand off the branch/base SHA, uncommitted changes, current contract, exact failing command and next observable test. Preserve the worktree until changes have been transferred.

After genuine CI results exist, configure protection for `main` to require a PR, resolved discussions and the observed stable check name, and prevent force pushes and deletion. Assign ownership for contracts, migrations, commerce and releases in `CODEOWNERS` once the team has actual maintainers. Match required approvals to available independent reviewers. Ruleset availability depends on visibility and plan. Verify the organization's entitlement before enabling a rule. [GitHub rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)

## 4. Reproducible environments and commands

Choose a supported Node LTS and an exact pnpm release only after a clean install satisfies the engines and peer requirements of the selected Next.js, React, Fumadocs, shadcn, Medusa and payment packages. Record the evidence, versions, sources and licenses in `dependency-matrix.md`. Commit one root `pnpm-lock.yaml`, the workspace definition, a Node version file and the `packageManager` pin. CI and both container entry points must use the same tested versions. From a clean checkout, the intended sequence is one root `pnpm install --frozen-lockfile`, a profile-specific doctor check and the matching dev command. [pnpm install](https://pnpm.io/cli/install)

Keep a typed environment schema for each consumer. Provide `.env.example` with variable names and synthetic values. Require `APP_ENV` plus expected project, database, queue and provider-mode identifiers for a full profile. A mismatched resource must fail before any write or Worker startup. Report missing variable names without printing values. Allowlist browser exports. Mark BFF, admin, Redis, S3 and payment modules server-only and test that a client import fails the build. [Next.js server and client boundaries](https://nextjs.org/docs/app/getting-started/server-and-client-components)

The following interface is **proposed**. Add each root script only when it performs the listed work and a clean run demonstrates it. An unavailable dependency must produce a specific failure for a requested full check.

| Proposed command | Behavior and evidence |
| --- | --- |
| `pnpm doctor --profile=fixture` or `--profile=full` | Check runtime versions, lockfile, configuration and allocated ports. The full profile also checks disposable database, Redis and provider mode. Print the selected profile and nonsecret resource IDs. |
| `pnpm dev --profile=fixture` or `--profile=full` | Fixture mode serves pages, docs and typed commerce examples without Docker. Full mode starts local Supabase, dedicated Redis, Medusa API and a distinct Worker, then the storefront. Show endpoints and dependency health. |
| `pnpm verify:fast` | Run formatting, types, static rules, relevant unit and contract tests, plus Markdown links and content structure. The first PRs implement only real checks for the files they introduce. |
| `pnpm verify:integration` | Replay migrations, seed deterministic data and run role, session, cart, payment, Worker and cache cases. A selector such as `--suite=data` narrows local feedback. CI expands to all suites affected by the change. |
| `pnpm verify:e2e` | Run browser journeys for anonymous and signed-in users, including keyboard use, responsive states and checkout. Record fixture or full-stack mode in the result. |
| `pnpm verify:release` | On the trusted release runner, verify the SHA, environment identities, migration state, queue compatibility and candidate health. Make preflight read-only. Migration and promotion remain separate release steps. |

Seed an anonymous session, customers A and B, an operator, two markets with different prices and a single-unit SKU. Include a deterministic clock, stable operation keys, a guest cart, an expired credential and a previous event format. Keep synthetic IDs repeatable within a run and namespace writes by worktree or CI run. Use provider test mode for the full payment journey. Store only redacted examples of signed callback outcomes.

Documentation work is possible today without Docker. After PR 2, an agent using fixture mode can implement an interface against contract examples, run fast checks and inspect responsive pages. Queue durability, database permissions and payment callbacks require the integration runner or full staging. Supabase documents a container-based local stack and also an experimental native runtime for some Linux and Apple silicon environments. Treat that runtime as a future experiment if fixture mode becomes a bottleneck. It does not provide Medusa or a Vercel Daemon. [Supabase local development](https://supabase.com/docs/guides/local-development/cli/getting-started)

## 5. CI, acceptance and evidence

Run one lightweight PR workflow on every PR to `main`. Plan the required jobs from the diff against the merge base. Classify unknown paths, shared contracts, lockfiles and changes to the classifier or CI conservatively. A deletion or rename must consider both old and new paths. Keep a copy-only route inexpensive. Use the same root commands locally and in CI.

| Change | Required evidence on the PR | Additional evidence before release |
| --- | --- | --- |
| Engineering prose or copy only | Markdown render and links, English repository text, applicable content schema and source links. For changed hardware facts, verify the upstream version and claim status. | Technical owner reviews changed claims under CONTENT-01. |
| Brand, storefront or docs layout | Fast checks, affected page render, browser keyboard path and approved desktop/mobile snapshots. Test loading, empty, error, focus and reduced-motion states. | Human review of the five reference pages, device performance and mobile payment UI where touched (UI-01, UI-02, PERF-01). |
| Schema, identity bridge, Storage or Realtime policy | Clean and previous-version migration replay, two-user and guest access through the API, concurrent first sign-in, session invalidation and private file/channel tests (DB-01, AUTH-02/03/04, ACL-01, FILE-01, LIVE-02). | Check the actual Auth callback, service boundary and channel revocation window with staging resources. |
| Catalog, cart, checkout, cache or Worker | Integration and browser tests for guest-to-customer transfer, changed channel, last item, amount changes, timeout, repeated events and cache separation (CART-01/02, STOCK-01, PAY-01–04, CACHE-01). Verify one durable business outcome for each stable operation key. | Worker restart and overlap, signed provider callback over the actual route, reconciliation, old-format jobs and scoped cache invalidation (PAY-05, WORKER-01/02, CACHE-02). |
| Dependencies, shared contracts, route, image or release configuration | Frozen install, clean production build, contract producer/consumer compatibility, environment boundary tests and affected integration suites. | Target account/region build, cold start, pool budget, secrets/configuration compatibility and rollback drill (BUILD-01, VCL-01–03, ENV-01/02, DEPLOY-01/02). |

Use one stable aggregate, for example `PR verification`. Trigger its workflow without top-level path filters. Run the aggregate after all dependencies even when a job failed or was skipped. It must require a valid plan and a successful result for every job the plan selected. Show a reason for each unselected job. Missing, skipped or cancelled required results fail the aggregate. Before making the observed name required, try a docs-only PR, a selected test deliberately failing and a selected job skipped. Test the classifier separately with a payment-code change, a renamed migration and a lockfile change. Assert which suites each must select so an omitted suite cannot pass unnoticed. Add `merge_group` coverage if a merge queue is enabled. [GitHub required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)

For UI-01, keep approved screenshots for home, one chip, one product, checkout and one docs page. Pin the browser, OS, fonts, fixtures, viewport and animation settings. Compare desktop and mobile side by side with the design reference and explain intentional diffs before updating a baseline. For UI-02, walk through the bag and checkout using only the keyboard, including dismissal, focus return and field errors. Flag accessibility failures even if the screenshots match. Field Core Web Vitals and device tests provide separate performance evidence. [Playwright visual comparisons](https://playwright.dev/docs/test-snapshots)

For CONTENT-01, validate manifest schema, approved commit, hardware revision, software version, release status, asset license, checksum and target links. Render the summary alongside the upstream claim. Keep implemented configurations, measured results, design targets and reference examples distinct. A missing CLI package cannot produce a working download button. Retain the previous published snapshot if an import fails.

## 6. Dependencies, credentials and maintenance

- Give PR jobs `contents: read` by default. Add individual permissions only to jobs that need them. Run untrusted changes in disposable runners with synthetic data, a read-only token and no production secrets. Keep fork code and artifacts out of privileged checkout or execution paths. A trusted, separately triggered staging job tests a reviewed SHA with test credentials. [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use) · [GitHub PR event security](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target)
- Pin third-party Actions to reviewed full commit SHAs. Keep readable release tags in comments. Schedule small dependency update PRs for workspace packages and Actions, run the affected suites and review license and peer changes. Use Dependabot where its support matches the chosen lockfile format. GitHub currently lists its workflow dependency lockfile under Enterprise Cloud. Check entitlement before considering it for transitive action pinning. [GitHub Actions dependency locking](https://docs.github.com/en/actions/how-tos/secure-your-work/lock-workflow-dependencies) · [Dependabot ecosystem support](https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories)
- Keep production payment, database, Redis, S3 and migration credentials on their designated trusted runners or runtime services. A Vercel Services project shares project environment variables. Check client bundles with synthetic canary values and verify the public variable allowlist. Remove authorization headers, cookies, tokens, raw callback bodies, customer addresses and private attachment contents from logs, screenshots and traces. [Vercel Services](https://vercel.com/docs/services)
- Give each risky area an actual owner or team. Review ownership after team changes. For a failing dependency update, retain the last working lockfile, capture the incompatible package pair and record the affected acceptance case. Keep fast feedback available while the package owner evaluates a compatible release.

## 7. Environments, release and recovery

| Environment | Configuration and write boundary | What constitutes evidence |
| --- | --- | --- |
| Local or disposable CI | `APP_ENV=development`, task-specific fixtures or full local Supabase/Redis/API/Worker. Reset only the allocated scratch resources. | Fast feedback, migration replay, authorization behavior and deterministic job retries. |
| PR Preview | `APP_ENV=preview`, fixture or read-only catalog by default. Omit credentials that could write to staging or production databases, queues, Storage or payment providers. Fail startup on an unexpected target. | UI, SSR, BFF contract and cache-header checks. A writable Preview needs its own complete resource set and an explicit record of Worker coverage. |
| Full staging | `APP_ENV=staging` with Vercel Production in `retrosoc-staging`. Use a separate test Supabase project, Redis, mail, payment mode and real Worker. | Provider callback through deployment protection, application authorization on bindings, cold start, SIGTERM, replay, compensation, migrations and recovery. |
| Production | `APP_ENV=production` with Vercel Production in `retrosoc-production`. Bind production resources explicitly and restrict migration credentials to the release job. | Controlled candidate smoke, promotion, service health and business reconciliation linked to the accepted SHA. |

**Verified platform behavior.** Vercel documents Services and Container Runtime as Beta and Daemons as Public Beta. Daemons run on Production deployments and do not start for Preview or `vercel dev`. Bindings provide internal runtime access and bypass the public firewall, deployment protection and top-level middleware. Keep authorization in the BFF and Medusa. Account eligibility, acceptable cold starts, connection limits and a loss-free rolling Worker restart still require the v3 P0 experiment. [Vercel Services](https://vercel.com/docs/services) · [Container Runtime](https://vercel.com/docs/functions/runtimes/container) · [Daemon limits](https://vercel.com/docs/daemons/limits) · [Service bindings](https://vercel.com/docs/services/bindings)

Configure each project's Production resources before its first deployment. The multi-service Vercel Root Directory is the repository root, while `web` uses `apps/storefront`. Build the API and Worker from the same pinned source and root Docker context. Verify the HTTP port and server mode independently of Worker mode. Check actual project IDs, Supabase issuer, Redis destination and provider test/live modes before enabling writes. A candidate built for Production can reach live data even before it serves the production domain. [Vercel deployment environments](https://vercel.com/docs/deployments/environments)

### Release procedure to rehearse

1. On a trusted runner select an immutable source SHA, lockfile and content snapshot. Record the base database versions, configuration revision, image/build identifiers, event schema version, selected environment and previous healthy deployment.
2. Apply the Supabase-owned and Medusa-owned migrations in an explicit order in staging. Rehearse the same order from the last accepted schema. Check old readers against new data, redelivery of old queued events to the new Worker, and the previous Worker against events it could receive during rollback. Use additive changes and defer removals until old workers and queued messages have drained.
3. Promote the staging project's candidate to its Production deployment so the real test Daemon runs. Prove the provider can reach the exact hook, the original signature is verified, and retries/restarts result in one charge, order and stock movement. Also test failure after capture and a retried refund. Save redacted provider and business results against the SHA.
4. Disable automatic production-domain assignment. Serialize production migrations, promotion and rollback under one environment release lock. Keep an active release running to a known outcome. GitHub's default concurrency replaces an older pending run. Select release SHAs explicitly, record a superseded candidate, and preserve required migration ordering. If a run is interrupted, inspect the migration ledger and deployment state before resuming. When a migration has succeeded but the candidate fails, retain the compatible serving deployment. Resume from the first unapplied migration ID after reconciling the ledger. [GitHub Actions concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)
5. Apply compatible production migrations once in the controlled job. Build the accepted SHA with production configuration. Run read-only or narrowly controlled smoke checks, then promote the staged Production build by its deployment ID. A Preview-to-Production promotion rebuilds. A staged Production build promotes without rebuilding. Verify the actual Current deployment and Worker revision, queue lag and callback outcomes before closing the release. [Vercel promotion](https://vercel.com/docs/deployments/promoting-a-deployment) · [Vercel Daemon lifecycle](https://vercel.com/docs/daemons)
6. If a candidate fails, hold promotion. For a live incident, test old-code compatibility with current schema, secrets and queued events before restoring the previous deployment. A rollback restores application routing and configuration. Payments, inventory, sent mail, queued work and applied database migrations need their own reconciliation or forward repair. Record the operator, reason, state reconciled and outstanding exceptions. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback)

Keep the run record in a release artifact or deployment record, linked from the PR. Record separate outcomes for **built** (clean production build), **deployed** (target service revision healthy) and **scenario passed** (environment, assertion and business result). Log environment, source SHA, deployment ID, service/Worker version, request ID, nonsecret event key, attempt and outcome. Alert on oldest outstanding job, callback verification failures, unexpected retries, pool saturation and a growing count of unreconciled payments. Record measured recovery time and data loss in a restore drill that includes both the database and Storage objects. Adopt operational targets after the team has observed staging load and agreed on recovery needs.

## 8. Task, PR and handoff evidence

Use the following drafts for future issue and PR templates. Keep draft history and routine test output in the issue, PR or CI artifact so a new agent can find the latest result in one place.

| Field | Task brief before work | PR or handoff after work |
| --- | --- | --- |
| Goal and scope | User-visible outcome, excluded work, owner and write paths | Delivered change, touched modules and reviewers needed |
| Baseline and contracts | v3 section, acceptance IDs, source SHA, affected consumers, data owner | Implemented schema or contract version, migration and event compatibility |
| Verification | Fixture, integration and staging cases, expected result and environment | Exact commands, profile, commit tested, result and redacted artifact or run ID |
| Gaps and release impact | Prerequisites, data or provider dependencies and recovery plan | Skipped or blocked cases, reason, next owner, deployment impact and recovery procedure |

For example, a PAY-03 task can ask two identical test callbacks and an out-of-order event to leave one final payment transition. The PR must report the observed count in Medusa, the matching provider test result, the environment and the remaining staging cases. “Tests passed” alone gives the release operator too little information to decide whether the change is ready.

Track a few team-level measures from the first real PRs. Measure time from PR update to first actionable result, median and p95 CI duration by change class, how often a PR needs a repair after required CI, flaky reruns of an unchanged SHA, and rollbacks or manual transaction repairs per release. Review outliers with the affected workflow owner. Revisit slow suites before adding caches and prioritize regressions that escaped staging. Use the initial samples to establish a baseline and select targets.

<a name="first-prs"></a>

## 9. First implementation PRs

Here P0 means engineering infrastructure needed for the first trustworthy development and transaction loop, P1 means the next repeatable improvements and P2 means a measured optimization. The website delivery phases in v3 Section 16 have their own numbering. In the table, relative effort refers to implementation and review. A staging experiment also needs funded test resources and an operator.

| Order and priority | Proposed change and benefit | Cost and dependency | Acceptance evidence |
| --- | --- | --- | --- |
| 1 · P0 | **Bootstrap the workspace and quick CI.** Pin tools, add one lockfile, minimal real app packages, `dependency-matrix.md`, short `AGENTS.md` and a basic task/PR template. Implement doctor and fast checks for the code actually introduced. This gives contributors one install and one first result. | Medium. Starts from the documentation baseline. Resolve peer and engine constraints across the stack. | A clean checkout installs with the frozen lockfile, builds the minimal apps and produces an observed CI result for BUILD-01. An intentionally failing change makes the check fail. |
| 2 · P0 | **Establish shared contracts and fixture mode.** Version the BFF DTOs and the first Worker event, add a typed environment schema, equivalent fixtures and resource isolation. Implement the risk-based PR check plan. This enables concurrent frontend and backend work. | Medium. Requires PR 1 and agreement from each contract owner. | Frontend starts without Docker, an incompatible DTO fails, and wrong-environment configuration blocks writes. Exercise the aggregate and classifier cases in Section 5 before requiring the observed check on `main`. |
| 3 · P0 | **Prove Vercel runtime boundaries.** Add root-context image and separate API/Worker entry points, bindings, allowlisted routes and isolated test resources. This resolves the largest hosting uncertainty early. | High. Requires PRs 1–2, target-plan access, separate staging credentials and a defined latency/pool budget. | Record actual staging deployment ID, build inputs, cold start, pool occupancy and Worker restart. Test VCL-01–03, ENV-01/02 and PREVIEW-01. Record any v3 Section 14.12 fallback trigger in an ADR. |
| 4 · P0 | **Build website data access and the identity bridge.** Implement owned migrations, RLS, two-user fixtures and the integration command. Bind one verified Supabase subject to one Medusa Customer under concurrency. | High. Requires stable contracts and a full isolated stack. Hosted callback evidence depends on PR 3. | Replay from clean and prior schemas. Check DB-01, ACL-01 and AUTH-01–04 through both the BFF and intended database interfaces. |
| 5 · P0 | **Exercise one complete purchase.** Create one test product, guest and signed-in carts, a real provider test callback and durable Worker recovery. Add the first browser journey and reconciliation evidence. | High. Requires PRs 3–4, test merchant access and isolated Redis. Use deterministic stock and operation keys. | Staging passes cart, last-unit, applicable PAY, WORKER-01/02 and cache isolation cases. Correlate callback receipt, signature verification and final order and payment. |
| 6 · P0 | **Rehearse a controlled release.** Add the trusted release job, preflight, configuration fingerprint, migration ledger, logs and recovery runbook. This makes a version traceable and recoverable. | Medium to high. Requires a previous compatible version, PR 5 and an assigned release owner. | Rehearse candidate failure, promotion, Worker overlap, application rollback, reconciliation and database/object restore on test resources. Record OPS-01 and DEPLOY-01/02. |
| 7 · P1 | **Approve visual and technical publishing references.** Add five reference pages, a pinned browser baseline, an upstream release import and a verified documentation/download path. | Medium. Design and import work can start after PR 2 in parallel with PR 3. Purchase-state evidence depends on PR 5. | UI-01/02, CONTENT-01 and the agreed PERF-01 checks include desktop/mobile output and reviewed provenance. |
| 8 · P1 | **Codify repeated procedures and routine upkeep.** Ship the first three skills only as their runbooks become reproducible. Automate reviewed dependency refreshes, assign owners and test redaction. | Low to medium per procedure. Depends on real runs from PRs 3–6 and a maintainer able to repeat them. | A fresh agent discovers each applicable skill from root and app directories, produces the same evidence, and stops on a mismatched environment. An update PR exercises the real dependency checks. |
| 9 · P2 | **Optimize a measured bottleneck.** Consider shared build caching, a larger task orchestrator, extra client adapters or the two optional skills once actual runs show repeated cost. | Variable. Requires baseline timings or repeated tasks, cache storage or client support, and an owner for invalidation and upkeep. | Compare equivalent cold and warm runs, inspect stale-output and cross-environment risks, and retain the change only when the measured benefit justifies its ongoing cost. |

Start implementation with PR 1. PR 3 can establish runtime feasibility or trigger the fallback. PRs 5–6 supply transaction and recovery evidence. Opening the store requires the applicable v3 launch criteria to pass. The project still needs to confirm hosting entitlements and operating costs, acceptable latency and recovery targets, merchant test access, an approved hardware release, and named maintainers. Record the results in the PR or ADR that resolves each question.
