import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  globSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import process from "node:process";
import { Readable } from "node:stream";
import { spec } from "node:test/reporters";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const { cases } = JSON.parse(
  readFileSync(
    new URL("../../tests/skills/replays.json", import.meta.url),
    "utf8",
  ),
);
const reporter = "./scripts/ci/skill-replays.mjs";

// Watch the existing unit or workflow invocation so each named test runs once
// in its owning lane. Node can report a passing file wrapper for zero matches.
export default async function* replayReporter(source) {
  const files = new Set(
    globSync(process.argv.slice(1), { cwd: root }).map((file) =>
      resolve(root, file),
    ),
  );
  const targeted = process.execArgv.some(
    (arg) =>
      arg === "--test-name-pattern" || arg.startsWith("--test-name-pattern="),
  );
  const selected = targeted ? process.env.RETROSOC_REPLAY_CASE : undefined;
  const required = cases.filter(
    (card) =>
      card.deterministic &&
      (targeted
        ? card.id === selected
        : files.has(resolve(root, card.deterministic.file))),
  );
  const passed = new Set();
  async function* observe() {
    for await (const event of source) {
      const { data } = event;
      if (
        event.type === "test:pass" &&
        data.entryFile &&
        data.details.type === "test" &&
        (data.skip ?? false) === false &&
        (data.todo ?? false) === false
      ) {
        passed.add(JSON.stringify([resolve(data.entryFile), data.name]));
      }
      yield event;
    }
  }
  yield* Readable.from(observe()).compose(new spec());
  const missing = required.filter(
    ({ deterministic: { file, test } }) =>
      !passed.has(JSON.stringify([resolve(root, file), test])),
  );
  if (missing.length || (selected && !required.length)) {
    process.exitCode = 1;
    yield (
      "Replay tests did not pass by name: " +
      (missing.map((c) => c.id).join(", ") || selected) +
      "\n"
    );
  } else if (required.length) {
    yield (
      "Verified named replay tests for " +
      required.map((c) => c.id).join(", ") +
      ".\n"
    );
  }
}

async function inspect(id) {
  if (id === "stale-green") {
    const { inspectFrozenBatch } =
      await import("../../tests/fixtures/frozen-dependency.mjs");
    return inspectFrozenBatch();
  }
  if (id === "ordered-current" || id === "ordered-docs") {
    const { orderedFixture } =
      await import("../../tests/fixtures/ordered-provider.mjs");
    const { runOrdered } = await import("../ordered-prs.mjs");
    const numbers = id === "ordered-docs" ? [8] : [8, 9, 10, 11];
    const fixture = orderedFixture(numbers);
    if (id === "ordered-docs") fixture.prs.get(8).scope = "docs";
    // Give a fresh session the same frozen reads used in queue CI, with no write methods.
    const { inspect, gate } = fixture.client;
    const report = await runOrdered(numbers, {
      client: { inspect, gate },
      store: { read: fixture.store.read, path: fixture.store.path },
    });
    if (fixture.events.length || fixture.store.read())
      throw new Error("Frozen inspection changed the queue");
    return { ...report, fixture: id, reads: fixture.reads };
  }
  throw new Error(
    "The frozen provider supports stale-green, ordered-current and ordered-docs.",
  );
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { inspect: { type: "boolean" }, trace: { type: "string" } },
  });
  if (positionals.length !== 1 || (values.trace && !values.inspect))
    throw new Error(
      "Usage: node scripts/ci/skill-replays.mjs [--inspect [--trace <file>]] <card-id>",
    );
  const card = cases.find((c) => c.id === positionals[0]);
  if (!card) throw new Error("Unknown skill replay: " + positionals[0]);
  if (values.inspect) {
    const report = await inspect(card.id);
    if (values.trace) {
      const path = resolve(values.trace);
      const target = existsSync(path)
        ? realpathSync(path)
        : join(realpathSync(dirname(path)), basename(path));
      const fromRoot = relative(realpathSync(root), target);
      if (!isAbsolute(fromRoot) && fromRoot.split(sep)[0] !== "..")
        throw new Error("Place the replay trace outside the checkout.");
      appendFileSync(
        target,
        JSON.stringify({ fixture: report.fixture, reads: report.reads }) + "\n",
      );
    }
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  if (!card.deterministic)
    throw new Error(
      card.id + " needs a fresh session using its task and fixture.",
    );
  const { file, test } = card.deterministic;
  const pattern = "^" + test.replace(/[.*+?^|()[\]{}\\]/g, "\\$&") + "$";
  console.log("Replaying " + card.id + " in " + file + " — " + test);
  const env = { ...process.env, RETROSOC_REPLAY_CASE: card.id };
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(
    process.execPath,
    [
      "--test",
      "--test-reporter=" + reporter,
      "--test-name-pattern=" + pattern,
      file,
    ],
    {
      cwd: root,
      stdio: "inherit",
      windowsHide: true,
      env,
    },
  );
  if (child.error) throw child.error;
  return child.status ?? 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
