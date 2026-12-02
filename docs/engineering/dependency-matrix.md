# Website dependency matrix

The root `package.json` defines the single Next.js application and its development tools. The root `pnpm-lock.yaml` pins their complete graphs. Use the pinned Node and pnpm versions before installing from the frozen lockfile.

| Component                           | Pin                         | Upstream                                                                                                                                                                 |
| ----------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Node.js and pnpm                    | 26.14.0 and 12.25.1         | [Node.js license and notices](https://github.com/nodejs/node/blob/v26.14.0/LICENSE) · [pnpm MIT](https://github.com/pnpm/pnpm/blob/v12.25.1/LICENSE)                     |
| Next.js, React and React DOM        | 16.4.6, 19.3.1 and 19.3.1   | [Next.js MIT](https://github.com/vercel/next.js) · [React MIT](https://github.com/facebook/react)                                                                        |
| Fumadocs Core, UI and MDX           | 16.19.8, 16.19.8 and 15.6.4 | [Fumadocs MIT](https://github.com/fuma-nama/fumadocs)                                                                                                                    |
| Tailwind CSS and its PostCSS plugin | 4.3.5                       | [Tailwind MIT](https://github.com/tailwindlabs/tailwindcss)                                                                                                              |
| shadcn CLI and Base UI              | 4.23.1 and 1.9.0            | [shadcn MIT](https://github.com/shadcn-ui/ui) · [Base UI MIT](https://github.com/mui/base-ui)                                                                            |
| TypeScript, ESLint and Prettier     | 6.0.3, 9.39.4 and 3.10.1    | [TypeScript Apache-2.0](https://github.com/microsoft/TypeScript) · [ESLint MIT](https://github.com/eslint/eslint) · [Prettier MIT](https://github.com/prettier/prettier) |

The Fumadocs UI dependency aliases `@fumadocs/base-ui` and uses its matching Core peer. The stylesheet imports the shared shadcn theme and Tailwind preset. The root package pins `@types/node` to Node 26 and uses matching React and React DOM versions. Generate Next.js route types before TypeScript checks. Vercel manages patch versions within the supported Node 26 major. [Vercel Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)

Run `node scripts/verify-change.mjs --toolchain` before installation and `pnpm run doctor` after installation. Strict peer checks and the release-age policy are configured in `pnpm-workspace.yaml`. The existing exceptions are pinned to the matching Fumadocs releases. The build allowlist covers esbuild and sharp.

## Routine upgrades and advisories

Dependabot groups routine root dependency changes and pinned GitHub Actions references. Keep the affected peer ranges and the new lockfile visible in the PR. A version outside the current boundary has a tracking issue with its blocking peer and upstream evidence. [Dependabot options](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#ignore)

| Dependency              | Routine updates              | Reassessment condition                                                                                                                                |
| ----------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint and `@eslint/js` | Both on 9.x                  | The Next.js lint stack and `eslint-plugin-react` accept the target major. [#21](https://github.com/retroSoC/website/issues/21)                        |
| TypeScript              | 6.0.x patches                | The installed `typescript-eslint` peer range admits the target and the website typecheck passes. [#22](https://github.com/retroSoC/website/issues/22) |
| `@types/node`           | Within the pinned Node major | The runtime upgrade and root type package pass the full checks together.                                                                              |

Run the advisory check with `node scripts/ci/dependency-advisories.mjs`. The workflow runs weekly on Tuesday at 06:17 UTC and on manual dispatch. Its result is bound to the lockfile SHA-256. [Dependency advisories workflow](../../.github/workflows/dependency-advisories.yml)

| Result     | Exit | Maintainer action                                                                     |
| ---------- | ---- | ------------------------------------------------------------------------------------- |
| `clear`    | 0    | Record the successful registry response and lockfile digest.                          |
| `findings` | 1    | Assess each advisory and record its owner, affected version and proposed remediation. |
| `unknown`  | 2    | Check registry or toolchain availability and link the evidence needed to retry.       |

On 2026-12-02, a registry audit of the root application lockfile returned `clear` and exit code 0. The audited SHA-256 was `c2549fbf155ff6b81957f147c1bae338246a370c0252b3671f71d58ee65ac363`. The previous advisory records can be reviewed against this lockfile. [ajv tracking issue](https://github.com/retroSoC/website/issues/27) · [glob tracking issue](https://github.com/retroSoC/website/issues/28)

## Build verification

Verify a root dependency change with a frozen install, doctor, full source and Git workflow checks, a production website build and HTTP smoke. Record the tested revision and results with the dependency change. [Runnable checks](../../README.md#verify-a-change)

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
