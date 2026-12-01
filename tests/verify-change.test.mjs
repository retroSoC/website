import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  changedPaths,
  classify,
  describeSelection,
} from "../scripts/ci/check-plan.mjs";
import { nodeDeclarationErrors } from "../scripts/verify-change.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

test("the workspace and both application type packages support the pinned Node major", () => {
  const types = { storefront: "26.6.11", backend: "26.6.11" };
  assert.deepEqual(nodeDeclarationErrors("26.14.0", "26.x", types), []);
  assert.match(
    nodeDeclarationErrors("26.14.0", "24.x", types)[0],
    /engines\.node/,
  );
  assert.match(
    nodeDeclarationErrors("26.14.0", "26.x", {
      ...types,
      backend: "24.19.4",
    })[0],
    /backend/,
  );
  assert.match(
    nodeDeclarationErrors("26.14.0", "26.x", {
      ...types,
      storefront: undefined,
    })[0],
    /storefront/,
  );
});

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), "website-verify-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

function gitFixture(t) {
  const cwd = temporary(t);
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "-c",
        "commit.gpgSign=false",
        ...args,
      ],
      { cwd, encoding: "utf8" },
    ).trim();
  git("init", "--quiet", "-b", "main");
  git("config", "core.autocrlf", "false");
  return { cwd, git };
}

test("local planning accounts for all four Git layers and CI uses only the committed diff", (t) => {
  const { cwd, git } = gitFixture(t);
  for (const dir of ["docs", "content/docs/en", "packages/contracts"])
    mkdirSync(join(cwd, dir), { recursive: true });
  writeFileSync(join(cwd, "README.md"), "Base\n");
  writeFileSync(join(cwd, "docs/existing.md"), "Initial\n");
  writeFileSync(join(cwd, "docs/indexed.md"), "Initial\n");
  writeFileSync(join(cwd, "content/docs/en/article.mdx"), "Article\n");
  git("add", ".");
  git("commit", "-qm", "Base");
  const base = git("rev-parse", "HEAD");
  appendFileSync(join(cwd, "README.md"), "Committed\n");
  git("commit", "-qam", "Docs");
  const head = git("rev-parse", "HEAD");
  git("mv", "content/docs/en/article.mdx", "docs/renamed.md");
  appendFileSync(join(cwd, "docs/existing.md"), "Unstaged only\n");
  appendFileSync(join(cwd, "docs/indexed.md"), "Staged\n");
  git("add", "docs/indexed.md");
  writeFileSync(join(cwd, "docs/indexed.md"), "Initial\n");
  writeFileSync(join(cwd, "packages/contracts/new.ts"), "export {};\n");
  const committed = changedPaths(cwd, base, head);
  assert.deepEqual(committed.paths, ["README.md"]);
  assert.equal(classify(committed.paths), "docs");
  assert.deepEqual(changedPaths(cwd, base).paths, [
    "README.md",
    "content/docs/en/article.mdx",
    "docs/existing.md",
    "docs/indexed.md",
    "docs/renamed.md",
    "packages/contracts/new.ts",
  ]);
  assert.equal(classify(changedPaths(cwd, base).paths), "full");
});

test("the Node and Git selector preserves committed scopes and reasons", (t) => {
  const { cwd, git } = gitFixture(t);
  mkdirSync(join(cwd, "content/docs/en"), { recursive: true });
  writeFileSync(join(cwd, "content/docs/en/article.mdx"), "Existing article\n");
  git("add", ".");
  git("commit", "-qm", "Base");
  const base = git("rev-parse", "HEAD");
  const output = join(cwd, ".git", "test-output");
  const check = (head, paths, expected) => {
    writeFileSync(output, "");
    const changes = changedPaths(cwd, base, head);
    assert.deepEqual(changes.paths, paths);
    assert.equal(classify(changes.paths), expected);
    const log = execFileSync(
      process.execPath,
      [join(root, "scripts/ci/check-plan.mjs")],
      {
        cwd,
        encoding: "utf8",
        env: {
          ...process.env,
          BASE_SHA: base,
          HEAD_SHA: head,
          GITHUB_OUTPUT: output,
        },
      },
    );
    assert.equal(readFileSync(output, "utf8"), `scope=${expected}\n`);
    assert.ok(
      log.startsWith(describeSelection(changes, expected, true) + "\n"),
    );
  };
  check(base, [], "full");
  for (const [path, expected] of [
    ["README.md", "docs"],
    ["apps/storefront/src/example.tsx", "web"],
    ["apps/backend/src/example.ts", "backend"],
    ["unclassified.txt", "full"],
  ]) {
    git("switch", "--quiet", "--detach", base);
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), "Revision\n");
    git("add", "--", path);
    git("commit", "-qm", "Change " + path);
    check(git("rev-parse", "HEAD"), [path], expected);
  }
  git("switch", "--quiet", "--detach", base);
  mkdirSync(join(cwd, "docs"));
  git("mv", "content/docs/en/article.mdx", "docs/moved.md");
  git("commit", "-qm", "Move the article");
  check(
    git("rev-parse", "HEAD"),
    ["content/docs/en/article.mdx", "docs/moved.md"],
    "web",
  );
});

test("a mismatched pnpm exits before running any selected package command", (t) => {
  const dir = temporary(t);
  const win = process.platform === "win32";
  const shim = join(dir, win ? "pnpm.cmd" : "pnpm");
  const calls = join(dir, "calls");
  writeFileSync(
    shim,
    win
      ? '@echo off\r\n>>"%TEST_PNPM_CALLS%" echo %*\r\necho 0.0.1\r\n'
      : '#!/bin/sh\nprintf "%s\\n" "$*" >> "$TEST_PNPM_CALLS"\necho 0.0.1\n',
  );
  chmodSync(shim, 0o755);
  const run = spawnSync(
    process.execPath,
    ["scripts/verify-change.mjs", "--job", "quality", "--scope", "docs"],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: dir + delimiter + process.env.PATH,
        TEST_PNPM_CALLS: calls,
      },
    },
  );
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /Activate .*pnpm/);
  assert.equal(readFileSync(calls, "utf8").trim(), "--version");
});

test("a failing aggregate still writes the tested revision and every job outcome", (t) => {
  const dir = temporary(t);
  const file = join(dir, "summary.md");
  const artifact = join(dir, "verification.json");
  const head = "a".repeat(40);
  const tested = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  const result = spawnSync(process.execPath, ["scripts/ci/verification.mjs"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      HEAD_SHA: head,
      SCOPE: "web",
      PLAN_RESULT: "success",
      QUALITY_RESULT: "success",
      WEB_RESULT: "skipped",
      BACKEND_RESULT: "skipped",
      GITHUB_STEP_SUMMARY: file,
      VERIFICATION_FILE: artifact,
      BASE_SHA: "b".repeat(40),
      PR_NUMBER: "6",
      GITHUB_RUN_ID: "12",
      GITHUB_RUN_ATTEMPT: "1",
      GITHUB_REPOSITORY: "retroSoC/website",
    },
  });
  assert.equal(result.status, 1);
  const recorded = JSON.parse(readFileSync(artifact, "utf8"));
  assert.equal(recorded.result, "failure");
  assert.equal(recorded.testedSha, tested);
  assert.equal(recorded.jobs.length, 4);
  const summary = readFileSync(file, "utf8");
  for (const value of [
    head,
    tested,
    "web: expected success",
    "Outside web scope",
    "pnpm smoke:web",
  ])
    assert.ok(summary.includes(value), value);
});
