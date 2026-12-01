# Bootstrap dependency matrix

The root `pnpm-lock.yaml` pins the complete graph. These are the direct choices for the first website build. The workflow uses the same Node and pnpm versions as local development. The website plans, hardware source and website code have independent revisions.

| Component                                | Pin                                                   | License and upstream                                                                                                                                                                                 | Compatibility constraint                                                                                                                                                                                                                 |
| ---------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js / pnpm                           | 26.14.0 / 12.25.1                                     | [Node license and bundled notices](https://github.com/nodejs/node/blob/v26.14.0/LICENSE), [pnpm MIT](https://github.com/pnpm/pnpm/blob/v12.25.1/LICENSE)                                             | Windows and CI use the exact Node LTS pin in `.node-version`. Both apps declare Node 26 types. Vercel accepts `26.x` and manages its patch releases.                                                                                     |
| Next.js / React / React DOM              | 16.4.6 / 19.3.1 / 19.3.1                              | [Next.js MIT](https://github.com/vercel/next.js), [React MIT](https://github.com/facebook/react)                                                                                                     | App Router with matching React and React DOM. Generate Next route types before checking the storefront.                                                                                                                                  |
| Tailwind CSS / PostCSS integration       | 4.3.5 / 4.3.5                                         | [MIT](https://github.com/tailwindlabs/tailwindcss)                                                                                                                                                   | A single stylesheet imports Tailwind, the Fumadocs shadcn theme bridge and its preset.                                                                                                                                                   |
| shadcn CLI / Base UI                     | 4.23.1 / 1.9.0                                        | [shadcn MIT](https://github.com/shadcn-ui/ui), [Base UI MIT](https://github.com/mui/base-ui)                                                                                                         | Generate the local Accordion from the Base UI registry. Keep its source in the storefront.                                                                                                                                               |
| Fumadocs Core / UI / MDX                 | 16.19.8 / 16.19.8 / 15.6.4                            | [Fumadocs MIT](https://github.com/fuma-nama/fumadocs)                                                                                                                                                | `fumadocs-ui` aliases `@fumadocs/base-ui`. Its exact Core peer is 16.19.8. MDX accepts Core ^16.18.3 and Next 16.                                                                                                                        |
| Medusa API, framework, CLI and Admin SDK | 2.23.1                                                | [Medusa release license](https://github.com/medusajs/medusa/blob/c2e715d7ee2aafae72bf7d4866b8795536e968c5/LICENSE)                                                                                   | API requires the matching framework, which requires the matching CLI. The published Node minimum is 22.22.0. The Admin SDK manifest omits a license field. Upstream distinguishes MIT core and separately licensed Enterprise materials. |
| TypeScript / ESLint / Prettier           | 6.0.3 / 9.39.4 / 3.10.1                               | [TypeScript Apache-2.0](https://github.com/microsoft/TypeScript), [ESLint MIT](https://github.com/eslint/eslint), [Prettier MIT](https://github.com/prettier/prettier)                               | The React ESLint plugin in the Next configuration declares support through ESLint 9. Review an upgrade with that peer.                                                                                                                   |
| Component utilities and icons            | clsx 2.1.1, tailwind-merge 3.7.1, lucide-react 1.84.0 | [clsx MIT](https://github.com/lukeed/clsx), [tailwind-merge MIT](https://github.com/dcastil/tailwind-merge), [Lucide ISC and icon notices](https://github.com/lucide-icons/lucide/blob/main/LICENSE) | Base UI and Lucide accept the selected React release.                                                                                                                                                                                    |

Use `node scripts/verify-change.mjs --toolchain` before installation and `pnpm run doctor` for installed workspace checks. The workspace keeps required peer checks enabled. Its public hoist patterns follow [Medusa's monorepo instructions](https://docs.medusajs.com/learn/configurations/pnpm). pnpm records exact release-age exceptions for the two matched Fumadocs packages. Native build decisions are explicit in the workspace configuration.

The pnpm 12 lockfile includes a boot document for the pinned package manager. Dependabot supports version updates on this format. GitHub's dependency graph currently omits packages resolved from two-document pnpm lockfiles, which limits its alerts and security updates. Review upstream advisories alongside grouped updates. Verify these capabilities when the lockfile format or GitHub support changes. [GitHub ecosystem support](https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories#pnpm)

The shared contracts workspace directly pins [Zod 4.6.7 (MIT)](https://github.com/colinhacks/zod). Both applications resolve its compiled CommonJS entry and TypeScript declarations through `workspace:*`. The storefront uses `@next/env` 16.4.6 (MIT) for the same environment loading as Next, and `server-only` 0.0.1 (MIT) to keep its catalog reader on the server.

## Routine upgrades and advisories

The repository maintainer owns the following version-update boundaries. Dependabot considers eligible releases of `eslint` and `@eslint/js` in one weekly group. Keep strict peer checks enabled. Record a candidate that crosses a boundary on the linked tracking issue with its base SHA, versions, blocking peer and updater run. Reuse the same issue for later observations. The [failed updater attempt](https://github.com/retroSoC/website/actions/runs/46567307896/attempts/1) records all three blocked candidates. [Dependabot options](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#ignore)

| Dependency                | Routine updates                 | Reopen the migration when                                                                                                                                                                     | Tracking issue                                       |
| ------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `eslint` and `@eslint/js` | Both on 9.x                     | The installed Next lint stack accepts the target major. Its `eslint-plugin-react` 7.37.5 peer list ends at `^9.7`. Rehearse the pair together with frozen installation and full verification. | [#21](https://github.com/retroSoC/website/issues/21) |
| `typescript`              | 6.0.x patches                   | The installed `typescript-eslint` 8.74.0 peer range (`>=4.8.4 <6.1.0`) admits the candidate. Check the other consumers and run the full suite against that version.                           | [#22](https://github.com/retroSoC/website/issues/22) |
| `@types/node`             | Within the selected types major | The maintainer selects a new Node runtime major and verifies the types in both applications as part of that toolchain change.                                                                 | —                                                    |

The read-only dependency PR report lists the declared group, actual updates and the other configured members at their observed versions. It uses the immutable workspace lockfile importers or Actions manifests and links to each source. A matching updater log can explain a held member. Missing logs leave the reason `unknown`. An unavailable or incomplete inventory has `coverage: unknown`. Group observations are supplemental to the saved approval. Strict peer resolution and current full CI govern compatibility. [PR #12](https://github.com/retroSoC/website/pull/12) · [Updater evidence](https://github.com/retroSoC/website/actions/runs/46586794076/attempts/1)

Dependabot's SemVer ignore rules apply to routine version candidates. The [Dependency advisories workflow](../../.github/workflows/dependency-advisories.yml) runs weekly on Tuesday at 06:17 UTC and on manual dispatch. It queries the checked-out lockfile with `pnpm audit --json` under read-only repository permissions. The maintainer can run the identical check locally with `node scripts/ci/dependency-advisories.mjs`. Its JSON output and Actions summary contain the lockfile SHA-256 and the following outcomes.

| Result     | Exit | Maintainer action                                                                                                                       |
| ---------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `clear`    | 0    | Record a complete registry response with zero reported advisories.                                                                      |
| `findings` | 1    | Review each advisory source and affected package. Evaluate fixes, including a cross-boundary migration if needed, in a separate change. |
| `unknown`  | 2    | Check toolchain or registry availability and retry. Use the run link to track missing evidence.                                         |

Raw registry messages and dependency paths stay out of the report. The advisory workflow runs independently of PR verification. [pnpm audit](https://pnpm.io/cli/audit)

The first hosted registry check completed on 2026-12-01 at 13:56:38 UTC on `40554c09340eb2aa4f01f4d7fabe160ede5a9d34`. It reported `findings` for lockfile SHA-256 `ba89f9d9bfe709bd82942b25a45893f3eab38f42b1d99a8018cfdec1edb6dc75`. The local audit returned the same two moderate findings. The dependency maintainer owns both records. [Actions run](https://github.com/retroSoC/website/actions/runs/46661722642/attempts/1)

- `ajv@8.13.0` is in the Medusa production dependency graph through the dashboard resolver and migration tooling. Reassess when the parent dependency graph admits the patched 8.x release or staging establishes exposure. [GHSA-2g4f-4pwh-qvx6](https://github.com/advisories/GHSA-2g4f-4pwh-qvx6) · [#27](https://github.com/retroSoC/website/issues/27)
- `glob@14.0.2` is in the Medusa production dependency graph through its CLI, admin bundler and framework. Reassess when the graph resolves `14.0.6` or later or staging identifies affected use. [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) · [#28](https://github.com/retroSoC/website/issues/28)

Deployed reachability is unverified for both findings. Record later observations on the existing issue for each advisory ID.

## Build evidence

On 2026-12-01 an isolated Windows x64 checkout at `767c548f4fbd32a7633078a460f105944e47226a` rehearsed a grouped patch with Node 24.22.3 and pnpm 12.25.1. After updating the pnpm pin, `pnpm install --lockfile-only --no-frozen-lockfile` migrated the lockfile. `pnpm add -Dw --save-exact --lockfile-only @eslint/js@9.39.5 eslint@9.39.5` updated both packages from 9.39.4. Frozen install, both ordinary and fixture doctor, fast verification, both production builds and both smoke commands passed. The frozen install took 49 seconds, the build 223 seconds and the smoke commands 7 seconds combined. The rehearsal exercised the existing ESLint 9 compatibility line. A dependency update PR owns adoption of that patch. [ESLint release](https://registry.npmjs.org/eslint/9.39.5)

BUILD-01 covers a frozen install, environment checks, formatting, ESLint, TypeScript, documentation links, both production builds and HTTP checks on the built storefront. On Windows x64, Next.js produced the static home and MDX routes, and Medusa produced `medusa-config.js` and the Admin bundle under `.medusa/server`. The Medusa development build loads TypeScript configuration through `ts-node` 10.9.2. The production HTTP smoke passed for the root redirect, both pages and the missing-document 404. Local keyboard testing in Edge verified Enter to expand, Space to collapse, navigation to the docs and direct reload. The implementing PR links the GitHub Actions runs. Medusa database connectivity, migrations, payment and Worker operation belong to the integration milestones.

The homepage wafer is an original conceptual illustration generated for this site. Product and publication descriptions in the MDX page link to the reviewed retroSoC source snapshot.

## Vendored Accordion notice

The generated shadcn/ui component carries the upstream license below.

```text
MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
