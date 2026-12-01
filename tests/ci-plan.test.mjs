import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classify,
  commandsFor,
  needsDocsReplay,
  pathsFromDiff,
} from "../scripts/ci/check-plan.mjs";
import { verifyResults } from "../scripts/ci/verification.mjs";

test("the full docs replay is selected for its verification inputs", () => {
  assert.equal(
    needsDocsReplay(["README.md", "docs/engineering/guide.md"]),
    false,
  );
  assert.equal(needsDocsReplay(["apps/backend/package.json"]), false);
  for (const path of [
    ".agents/skills/verify-website-change/SKILL.md",
    "scripts/verify-change.mjs",
    "tests/replays/docs-only.test.mjs",
  ]) {
    assert.equal(needsDocsReplay(["README.md", path]), true, path);
    assert.equal(classify([path]), "full", path);
  }
});

test("merge-base changes choose the necessary checks", () => {
  for (const [paths, scope] of [
    [
      [
        "README.md",
        "docs/engineering/example.md",
        ".github/ISSUE_TEMPLATE/task.md",
      ],
      "docs",
    ],
    [
      [
        ".github/ISSUE_TEMPLATE/task.yml",
        ".github/PULL_REQUEST_TEMPLATE/docs.md",
      ],
      "docs",
    ],
    [["content/docs/en/index.mdx"], "web"],
    [["apps/storefront/src/app/[lang]/page.tsx", "README.md"], "web"],
    [["apps/backend/src/catalog/product-changed.ts"], "backend"],
    [["apps/backend/src/modules/payment/index.ts"], "full"],
    [["apps/backend/src/modules/x/migrations/V1.ts"], "full"],
    [["packages/contracts/src/index.ts"], "full"],
    [["apps/storefront/src/lib/catalog/policy.mts"], "full"],
    [["apps/storefront/src/lib/catalog/invalidation.mts"], "full"],
    [["pnpm-lock.yaml"], "full"],
    [["apps/storefront/pnpm-lock.yaml"], "full"],
    [["apps/backend/src/lib/env.ts"], "full"],
    [["apps/storefront/unknown-runtime-config"], "full"],
    [["apps/storefront/src/app/api/checkout/route.ts"], "full"],
    [["apps/backend/package.json"], "full"],
    [["scripts/ci/check-plan.mjs"], "full"],
    [[".agents/skills/verify-website-change/SKILL.md"], "full"],
    [[".agents/skills/example/scripts/check.mjs"], "full"],
    [[".github/workflows/verify.yml"], "full"],
    [["apps/backend/src/a.ts", "apps/storefront/src/b.ts"], "full"],
    [["unexpected/location"], "full"],
    [[], "full"],
  ])
    assert.equal(classify(paths), scope, paths.join(","));
});

test("both rename paths and deleted paths survive NUL-delimited Git output", () => {
  const moved = pathsFromDiff(
    "R100\0apps/backend/migrations/V1.ts\0docs/old.md\0D\0README.md\0",
  );
  assert.equal(classify(moved), "full");
  assert.deepEqual(moved, [
    "apps/backend/migrations/V1.ts",
    "docs/old.md",
    "README.md",
  ]);
  assert.deepEqual(pathsFromDiff("A\0docs/a\tb\nc.md\0"), ["docs/a\tb\nc.md"]);
  assert.deepEqual(pathsFromDiff(""), []);
  for (const malformed of ["M\0a", "R088\0old\0", "?\0path\0"])
    assert.throws(() => pathsFromDiff(malformed));
});

test("the aggregate enforces each selected job and explains legitimate skips", () => {
  for (const scope of ["docs", "web", "backend", "full"])
    assert.equal(
      commandsFor(scope).quality.includes("test:workflow"),
      scope === "full",
    );
  const all = {
    plan: "success",
    quality: "success",
    web: "success",
    backend: "success",
  };
  assert.equal(verifyResults("full", all).length, 3);
  const docs = verifyResults("docs", {
    ...all,
    web: "skipped",
    backend: "skipped",
  });
  assert.ok(docs.includes("web: skipped (docs scope)"));
  assert.doesNotThrow(() =>
    verifyResults("web", { ...all, backend: "skipped" }),
  );
  assert.doesNotThrow(() =>
    verifyResults("backend", { ...all, web: "skipped" }),
  );
  for (const job of Object.keys(all)) {
    for (const result of ["failure", "cancelled", "skipped", undefined])
      assert.throws(() => verifyResults("full", { ...all, [job]: result }));
  }
  for (const scope of ["", undefined, "unknown"])
    assert.throws(() => verifyResults(scope, all));
  assert.throws(() => verifyResults("docs", all));
});
