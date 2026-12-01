import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

function git(cwd, ...args) {
  return execFileSync(
    "git",
    ["--no-optional-locks", "-c", "core.longpaths=true", ...args],
    { cwd, encoding: "utf8", windowsHide: true },
  ).trimEnd();
}

function verify(cwd, args, env = process.env) {
  const result = spawnSync(
    process.execPath,
    ["scripts/verify-change.mjs", ...args],
    { cwd, env, encoding: "utf8", windowsHide: true },
  );
  if (result.error) throw result.error;
  return result;
}

function runPnpm(cwd, args, env = process.env) {
  const options = { cwd, env, encoding: "utf8", windowsHide: true };
  // Both commands use fixed arguments. The shared store path is passed in the environment.
  const result =
    process.platform === "win32"
      ? spawnSync("pnpm " + args.join(" "), { ...options, shell: true })
      : spawnSync("pnpm", args, options);
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout.trim();
}

function digest(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

test("a README-only worktree verifies real docs and preserves each edit", (t) => {
  const tools = verify(root, ["--toolchain"]);
  assert.equal(tools.status, 0, tools.stdout + tools.stderr);
  const store = runPnpm(root, ["store", "path"]);
  assert.ok(isAbsolute(store), "Expected the prepared pnpm store path");

  const head = git(root, "rev-parse", "HEAD");
  const parent = mkdtempSync(join(realpathSync(tmpdir()), "rs-docs-"));
  const checkout = join(parent, "w");
  let attached = false;
  t.after(() => {
    if (attached) git(root, "worktree", "remove", "--force", "--", checkout);
    rmdirSync(parent);
  });
  git(root, "worktree", "add", "--quiet", "--detach", "--", checkout, head);
  attached = true;
  runPnpm(
    checkout,
    [
      "--filter",
      "retrosoc-website",
      "install",
      "--frozen-lockfile",
      "--offline",
    ],
    {
      ...process.env,
      pnpm_config_store_dir: store,
    },
  );

  const readme = join(checkout, "README.md");
  const original = readFileSync(readme, "utf8");
  for (const scenario of [
    { edit: "This sentence exercises the documentation replay.", code: 0 },
    { edit: "[Missing replay link](./missing-docs-replay-target.md)", code: 1 },
  ]) {
    writeFileSync(readme, original + "\n" + scenario.edit + "\n");
    const before = digest(readme);
    const status = git(checkout, "status", "--porcelain=v1", "-z");
    assert.equal(status, " M README.md\0");
    const result = verify(checkout, ["--base", head]);
    assert.equal(result.status, scenario.code, result.stdout + result.stderr);
    assert.match(result.stdout, /Scope docs/);
    assert.match(result.stdout, /Running pnpm verify:docs/);
    if (scenario.code === 0)
      assert.match(result.stdout, /Checked [1-9]\d* local Markdown links/);
    else
      assert.match(
        result.stderr,
        /unresolved link .*missing-docs-replay-target/,
      );
    assert.equal(digest(readme), before);
    assert.equal(git(checkout, "status", "--porcelain=v1", "-z"), status);
  }

  const before = digest(readme);
  const status = git(checkout, "status", "--porcelain=v1", "-z");
  const missing = verify(checkout, ["--toolchain"], {
    ...process.env,
    PATH: "",
  });
  assert.equal(missing.status, 1, missing.stdout + missing.stderr);
  assert.match(missing.stdout, /pnpm unavailable at <missing from PATH>/);
  assert.doesNotMatch(missing.stdout, /Running pnpm verify:docs/);
  assert.equal(digest(readme), before);
  assert.equal(git(checkout, "status", "--porcelain=v1", "-z"), status);
});
