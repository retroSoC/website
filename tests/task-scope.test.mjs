import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  compareTaskScopes,
  inspectTaskScopes,
  parseTaskCard,
} from "../scripts/task-scope.mjs";

const code = (value) => `\x60${value}\x60`;
function card(
  branch,
  allowed,
  base = "a".repeat(40),
  owners = [],
  depends = [],
) {
  return [
    "- Base branch and full SHA: " + code("main@" + base),
    "- Branch: " + code(branch),
    "- Allowed write paths:",
    ...allowed.map((path) => "  - " + code(path)),
    "- Shared files and their sole writer:",
    ...owners.map(
      ([path, writer]) => "  - " + code(path) + " -> " + code(writer),
    ),
    "- Depends on:",
    ...depends.map((writer) => "  - " + code(writer)),
  ].join("\n");
}

const matrix = "docs/engineering/dependency-matrix.md";
const historicalPaths = {
  8: [
    ".node-version",
    matrix,
    "package.json",
    "scripts/verify-change.mjs",
    "tests/verify-change.test.mjs",
  ],
  9: [
    ".github/dependabot.yml",
    ".github/workflows/dependency-advisories.yml",
    matrix,
    "scripts/ci/dependency-advisories.mjs",
    "tests/dependency-advisories.test.mjs",
  ],
  29: [
    "scripts/ci/ordered-github.mjs",
    "scripts/ci/pr-verification.mjs",
    "scripts/ordered-prs.mjs",
    "tests/ordered-prs.test.mjs",
    "tests/pr-verification.test.mjs",
  ],
  30: [matrix],
};

test("historical PR pairs reveal disjoint work and the shared dependency matrix", () => {
  const task = (n, paths = historicalPaths[n], owners = [], after = []) => ({
    ...parseTaskCard(
      card("dev/pr-" + n, historicalPaths[n], undefined, owners, after),
    ),
    paths,
  });
  assert.deepEqual(compareTaskScopes([task(29), task(30)]).overlaps, []);
  const missingOwner = compareTaskScopes([task(8), task(9)]).overlaps;
  assert.equal(missingOwner.length, 1);
  assert.equal(missingOwner[0].path, matrix);
  assert.equal(missingOwner[0].status, "conflict");
  const order = [[matrix, "dev/pr-8"]];
  const ordered = compareTaskScopes([
    task(8, historicalPaths[8], order),
    task(
      9,
      historicalPaths[9].filter((path) => path !== matrix),
      order,
      ["dev/pr-8"],
    ),
  ]).overlaps[0];
  assert.equal(ordered.status, "ordered");
  assert.equal(ordered.writer, "dev/pr-8");
  const bothWriting = compareTaskScopes([
    task(8, historicalPaths[8], order),
    task(9, historicalPaths[9], order, ["dev/pr-8"]),
  ]);
  assert.equal(bothWriting.overlaps[0].status, "conflict");
  assert.deepEqual(bothWriting.tasks[1].ownershipViolations, [
    { path: matrix, writer: "dev/pr-8" },
  ]);
});

test("linked worktree preflight sees both sides of a rename and untracked edits", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "website-task-scope-"));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  const main = join(temp, "main");
  const worktree = join(temp, "topic");
  const git = (cwd, ...args) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  mkdirSync(join(main, "docs"), { recursive: true });
  git(main, "init", "-b", "main");
  writeFileSync(join(main, "docs", "old.md"), "old\n");
  git(main, "add", ".");
  git(
    main,
    "-c",
    "user.email=fixture@example.invalid",
    "-c",
    "user.name=Fixture",
    "commit",
    "-m",
    "Add fixture",
  );
  const base = git(main, "rev-parse", "HEAD");
  git(main, "worktree", "add", "-b", "dev/renames", worktree);
  git(worktree, "mv", "docs/old.md", "docs/new.md");
  writeFileSync(join(worktree, "untracked.md"), "untracked\n");
  const path = join(temp, "task.md");
  writeFileSync(path, card("dev/renames", ["docs/new.md"], base));
  const before = git(worktree, "status", "--porcelain");
  const report = inspectTaskScopes([path], main);
  assert.deepEqual(report.tasks[0].paths, [
    "docs/new.md",
    "docs/old.md",
    "untracked.md",
  ]);
  assert.deepEqual(report.tasks[0].outsideScope, [
    "docs/old.md",
    "untracked.md",
  ]);
  assert.deepEqual(report.manualReview, []);
  assert.equal(git(worktree, "status", "--porcelain"), before);
  writeFileSync(path, card("dev/renames", ["docs/"], base));
  assert.deepEqual(inspectTaskScopes([path], main).tasks[0].outsideScope, [
    "untracked.md",
  ]);
  writeFileSync(
    path,
    card("dev/renames", [], base).replace(
      "Allowed write paths:",
      "Allowed write paths: docs and notes.",
    ),
  );
  assert.match(
    inspectTaskScopes([path], main).manualReview[0].reason,
    /free-form/,
  );
});
