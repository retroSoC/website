# retroSoC website

The official retroSoC website and hardware documentation use Next.js, Fumadocs and a shared shadcn/ui theme. The workspace also builds the Medusa backend. Repository content is in English.

## Start developing

Install the Node version in `.node-version` and the pnpm version in the root `packageManager` field. Run these commands from the repository root on Windows or Linux.

```sh
pnpm install --frozen-lockfile
pnpm run doctor
pnpm dev:web
```

Open [the English homepage](http://localhost:3000/en) or [hardware documentation](http://localhost:3000/en/docs). Both work without Docker, database access or cloud credentials. Edit pages in `apps/storefront` and public documentation in `content/docs/en`.

## Verify a change

| Command            | Result                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run doctor`  | Checks Node, pnpm, the workspace packages and the root lockfile.                                                                |
| `pnpm verify:fast` | Checks formatting, ESLint, TypeScript and local Markdown links and anchors.                                                     |
| `pnpm build`       | Creates the Next.js production build and the Medusa application under `apps/backend/.medusa/server`.                            |
| `pnpm smoke:web`   | Starts the built storefront on an available loopback port, checks the redirect, homepage, docs and missing page, then stops it. |

GitHub Actions runs these checks on pull requests to `main`. See the [dependency matrix](docs/engineering/dependency-matrix.md) for pinned versions, license information and validation scope. Commerce runtime, identity, transactions and deployment are later milestones.

## Project documents

- [Website technical plan v3.0](docs/plans/website-v3.en.md) and [launch acceptance criteria](docs/plans/website-v3.en.md#launch-acceptance)
- [Agent-centered engineering workflow](docs/engineering/agent-workflow-proposal.md)
- [Contributor and agent instructions](AGENTS.md)
- [Apache License 2.0](LICENSE)

[CI link probe](docs/engineering/intentional-missing-target.md)
