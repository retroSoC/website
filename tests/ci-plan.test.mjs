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
  assert.equal(needsDocsReplay(["src/app/[lang]/page.tsx"]), false);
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
    [["content/docs/en/index.mdx"], "full"],
    [["src/app/[lang]/page.tsx", "README.md"], "full"],
    [["src/app/globals.css"], "full"],
    [["public/images/wafer.webp"], "full"],
    [["pnpm-lock.yaml"], "full"],
    [["pnpm-workspace.yaml"], "full"],
    [["next.config.mjs"], "full"],
    [["package.json"], "full"],
    [["scripts/ci/check-plan.mjs"], "full"],
    [[".agents/skills/verify-website-change/SKILL.md"], "full"],
    [[".agents/skills/example/scripts/check.mjs"], "full"],
    [[".github/workflows/verify.yml"], "full"],
    [["unexpected/location"], "full"],
    [[], "full"],
  ])
    assert.equal(classify(paths), scope, paths.join(","));
});

test("both rename paths and deleted paths survive NUL-delimited Git output", () => {
  const moved = pathsFromDiff(
    "R100\0src/lib/guide.ts\0docs/old.md\0D\0README.md\0",
  );
  assert.equal(classify(moved), "full");
  assert.deepEqual(moved, ["src/lib/guide.ts", "docs/old.md", "README.md"]);
  assert.deepEqual(pathsFromDiff("A\0docs/a\tb\nc.md\0"), ["docs/a\tb\nc.md"]);
  assert.deepEqual(pathsFromDiff(""), []);
  for (const malformed of ["M\0a", "R088\0old\0", "?\0path\0"])
    assert.throws(() => pathsFromDiff(malformed));
});

test("the aggregate enforces each selected job and explains legitimate skips", () => {
  for (const scope of ["docs", "full"])
    assert.equal(
      commandsFor(scope).quality.includes("test:workflow"),
      scope === "full",
    );
  const all = {
    plan: "success",
    quality: "success",
    web: "success",
  };
  assert.equal(verifyResults("full", all).length, 2);
  assert.deepEqual(commandsFor("full").web, ["build", "smoke:web"]);
  const docs = verifyResults("docs", {
    ...all,
    web: "skipped",
  });
  assert.ok(docs.includes("web: skipped (docs scope)"));
  for (const job of Object.keys(all)) {
    for (const result of ["failure", "cancelled", "skipped", undefined])
      assert.throws(() => verifyResults("full", { ...all, [job]: result }));
  }
  for (const scope of ["", undefined, "unknown", "web", "backend"])
    assert.throws(() => verifyResults(scope, all));
  assert.throws(() => verifyResults("docs", all));
});
