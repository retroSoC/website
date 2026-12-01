# Developing with the fixture catalog

The fixture catalog serves synthetic prices and availability using the versioned contracts shared by the storefront and Medusa. Use it to develop and test market-specific UI without a customer account.

## Start the preview

Use the pinned toolchain in the [workspace README](../../README.md). From the root of the checkout, run:

```sh
pnpm install --frozen-lockfile
pnpm run doctor --profile=fixture
pnpm run dev --profile=fixture --port=3101
```

The launcher binds to loopback and prints the preview URL, API URL and nonsecret namespace. Open [Fixture catalog](http://127.0.0.1:3101/en/preview/catalog). Select Singapore and reload the page. The selected market is encoded in the URL.

| SKU            | US fixture | Singapore fixture | Availability |
| -------------- | ---------- | ----------------- | ------------ |
| `FIX-BOARD-01` | USD 49.00  | SGD 69.00         | Available    |
| `FIX-CABLE-01` | USD 8.50   | SGD 12.00         | Out of stock |

Read the [US response](http://127.0.0.1:3101/api/catalog?lang=en&market=us) or [Singapore response](http://127.0.0.1:3101/api/catalog?lang=en&market=sg) to inspect the wire format. Version 1 returns each amount as a two-decimal string in major currency units. The SKU and product ID match across markets within one namespace. A missing, repeated or unsupported query parameter returns `400`. Both surfaces use `no-store`. The preview page also declares `noindex`.

## Use two worktrees

On Windows, use short temporary worktree paths such as `%TEMP%\r3\a` to leave room for the nested pnpm store. The merged-task audit reports recognized build and install paths separately from handoff material. Inspect the provenance and contents of each path before removing generated output. Personal files inside an ignored directory still belong to the task owner.

Run frozen installation in each checkout. Start the first with `--port=3101` and the second with `--port=3102`. Each has its own Next.js development directory. Compare the namespace printed by each launcher and the product IDs returned for the same SKU. Restarting a worktree gives the same IDs. Different worktrees and GitHub Actions runs derive separate namespaces. To select one explicitly, use a unique lowercase `FIXTURE_NAMESPACE` of up to 63 letters, digits or hyphens, starting with a letter or digit.

## Diagnose a refused environment

The launcher enables `CATALOG_MODE=fixture` and defaults a local shell to `APP_ENV=development`. It reads the storefront's Next.js development environment files before validation. No environment file, Docker service, database or payment account is needed for local fixtures. The [example configuration](../../.env.example) lists safe inputs.

- For a deliberately configured Vercel PR Preview, set `APP_ENV=preview`, `CATALOG_MODE=fixture` and a deployment-specific `FIXTURE_NAMESPACE`. The platform's `VERCEL_ENV` must also be `preview`, with a matching target environment when present.
- A disabled or refused catalog returns `404` from both the preview page and API. Use `pnpm run doctor --profile=fixture` in the checkout to diagnose configuration. It reports conflicting key names. Check the shell and storefront environment files for database, Redis, payment, Storage or privileged service bindings. Keep their values private.
- Staging and production reject fixture initialization. Ordinary website development uses `pnpm dev:web`. Database-backed services, durable event delivery and cache invalidation have separate integration milestones.

## Verify a change

Run `pnpm verify:fast` and `pnpm build`, followed by `pnpm smoke:web` and `pnpm smoke:event`. The HTTP smoke runs disabled, refused and isolated catalogs. The event smoke loads the producer from Medusa's generated server directory, validates it with the storefront consumer and checks the scope on replay. Use `pnpm verify:docs` for engineering prose.

The selector reads the complete diff from the merge base, including both sides of a rename. The aggregate explains why a job was skipped and rejects any selected job that did not succeed. The feature PR records the [incompatible DTO failure](https://github.com/retroSoC/website/actions/runs/46536915479), [selected backend job skipped](https://github.com/retroSoC/website/actions/runs/46537300274) and [full passing run](https://github.com/retroSoC/website/actions/runs/46537775138). When `main` advances, update the PR and obtain a current `PR verification` result from GitHub Actions before merging.
