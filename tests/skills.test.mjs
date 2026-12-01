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
]);
const folders = readdirSync(skills, { withFileTypes: true }).filter((entry) =>
  entry.isDirectory(),
);

test("both repository workflows are discoverable", () => {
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
