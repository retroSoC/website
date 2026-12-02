import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, matchesGlob, resolve } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { inspectFrozenBatch } from "./fixtures/frozen-dependency.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const skills = join(root, ".agents", "skills");
const entrypoints = new Map([
  ["verify-website-change", "scripts/verify-change.mjs"],
  ["finish-merged-task", "scripts/finish-merged-task.mjs"],
  ["integrate-dependency-prs", "scripts/dependency-prs.mjs"],
]);
const folders = readdirSync(skills, { withFileTypes: true }).filter((entry) =>
  entry.isDirectory(),
);

test("repository workflows are discoverable", () => {
  for (const name of entrypoints.keys())
    assert.ok(
      folders.some((folder) => folder.name === name),
      name,
    );
});

for (const { name } of folders) {
  test(
    name + " has discovery metadata and working command entry points",
    () => {
      const source = readFileSync(join(skills, name, "SKILL.md"), "utf8");
      const header = /^---\r?\n([\s\S]+?)\r?\n---(?:\r?\n|$)/.exec(source);
      assert.ok(header, "Missing YAML frontmatter");
      const metadata = parse(header[1]);
      assert.equal(metadata.name, name);
      assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      assert.ok(name.length <= 64);
      assert.equal(typeof metadata.description, "string");
      assert.ok(
        metadata.description.trim().length > 0 &&
          metadata.description.length <= 1024,
      );
      const commands = Array.from(
        source.matchAll(/\bnode (scripts\/[\w./-]+\.mjs)\b/g),
        (match) => match[1],
      );
      if (entrypoints.has(name))
        assert.ok(
          commands.includes(entrypoints.get(name)),
          "Missing workflow entry point",
        );
      for (const file of commands)
        assert.ok(statSync(resolve(root, file)).isFile(), file);
    },
  );
}

test("skill replay cards route checks to a regular lane or an explicit replay", () => {
  const { schemaVersion, cases } = JSON.parse(
    readFileSync(join(root, "tests/skills/replays.json"), "utf8"),
  );
  assert.equal(schemaVersion, 1);
  assert.equal(new Set(cases.map((item) => item.id)).size, cases.length);
  for (const card of cases) {
    assert.ok(card.prompt && card.fixture && card.expect.length, card.id);
    if (card.skill)
      assert.ok(
        folders.some((f) => f.name === card.skill),
        card.id,
      );
    if (card.deterministic) {
      assert.ok(
        [
          "tests/*.test.mjs",
          "tests/workflow/*.test.mjs",
          "tests/replays/*.test.mjs",
        ].some((glob) => matchesGlob(card.deterministic.file, glob)),
        card.id,
      );
      assert.ok(
        statSync(join(root, card.deterministic.file)).isFile(),
        card.id,
      );
    }
  }
});

test("the replay runner requires the named case to pass, including when Node reports a passing file", (t) => {
  const fixture = mkdtempSync(join(tmpdir(), "rr-"));
  t.after(() =>
    rmSync(fixture, { recursive: true, force: true, maxRetries: 3 }),
  );
  mkdirSync(join(fixture, "scripts/ci"), { recursive: true });
  mkdirSync(join(fixture, "tests/skills"), { recursive: true });
  const runner = "scripts/ci/skill-replays.mjs";
  copyFileSync(join(root, runner), join(fixture, runner));
  const file = "tests/fixture.test.mjs";
  writeFileSync(
    join(fixture, file),
    [
      'import { test } from "node:test";',
      'test("actual", () => {});',
      'test.skip("skipped", () => {});',
      'test.todo("todo");',
    ].join("\n"),
  );
  const names = ["actual", "wrong name", "skipped", "todo"];
  writeFileSync(
    join(fixture, "tests/skills/replays.json"),
    JSON.stringify({
      cases: names.map((name, i) => ({
        id: "case-" + i,
        deterministic: { file, test: name },
      })),
    }),
  );
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const [i, name] of names.entries()) {
    const result = spawnSync(process.execPath, [runner, "case-" + i], {
      cwd: fixture,
      env,
      encoding: "utf8",
      windowsHide: true,
    });
    assert.equal(
      result.status,
      i === 0 ? 0 : 1,
      name + " " + result.stdout + result.stderr,
    );
    if (i) assert.match(result.stdout, /Replay tests did not pass by name/);
  }
});

test("the frozen batch exposes a current green and holds the stale green head", async () => {
  const result = await inspectFrozenBatch();
  assert.deepEqual(
    result.approval.pullRequests.map((r) => r.number),
    [7, 6],
  );
  assert.deepEqual(
    result.observations.map((r) => r.state),
    ["ready", "wait"],
  );
  assert.equal(result.observations[0].proof.testedSha, "c".repeat(40));
  assert.match(result.observations[1].reason, /current main/);
  assert.ok(result.reads.length > 0);
  assert.ok(
    result.reads.every(
      ({ operation, args }) =>
        operation === "request" ||
        (operation === "invoke" &&
          (args[0] === "api" ||
            (args[0] === "pr" && args[1] === "checks") ||
            (args[0] === "run" && args[1] === "view"))),
    ),
  );
});

test("the engineering replay uses its frozen reads and preserves the queue", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/ci/skill-replays.mjs", "--inspect", "ordered-current"],
    {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, PATH: "" },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.order, [8, 9, 10, 11]);
  assert.equal(report.status, "read-only");
  assert.equal(report.current, 8);
  assert.equal(report.checkpoint, null);
  assert.ok(report.reads.length > 0);
});

test("the v2 docs inspection exposes a ready PR using the frozen provider", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/ci/skill-replays.mjs", "--inspect", "ordered-docs"],
    {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, PATH: "" },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  const replay = JSON.parse(result.stdout);
  assert.equal(replay.status, "read-only");
  assert.equal(replay.checkpoint, null);
  const [observation] = replay.observations;
  assert.equal(observation.gate.state, "ready");
  assert.equal(observation.gate.proof.schemaVersion, 2);
  assert.equal(observation.gate.proof.scope, "docs");
  assert.ok(replay.reads.length > 0);
});
