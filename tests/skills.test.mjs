import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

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

test("skill replay cards point to existing skills and deterministic test files", () => {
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
    if (card.deterministic)
      assert.ok(
        statSync(join(root, card.deterministic.file)).isFile(),
        card.id,
      );
  }
});
