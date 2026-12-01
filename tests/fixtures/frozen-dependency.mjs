import { readFileSync } from "node:fs";
import {
  githubClient,
  repository,
} from "../../scripts/ci/dependency-github.mjs";
import { integrate } from "../../scripts/dependency-prs.mjs";

// The tape contains read responses at the same provider boundary as githubClient.
// Freeze both green runs, including the one belonging to an obsolete main.
export async function inspectFrozenBatch() {
  const tape = JSON.parse(
    readFileSync(new URL("./stale-green.json", import.meta.url), "utf8"),
  );
  if (tape.repository !== repository)
    throw new Error("Unexpected fixture repository");
  const responses = new Map(
    tape.reads.map(({ operation, args, result }) => [
      JSON.stringify([operation, ...args]),
      result,
    ]),
  );
  if (responses.size !== tape.reads.length)
    throw new Error("Duplicate frozen provider read");
  const reads = [];
  const unknown = [];
  function read(operation, args) {
    const key = JSON.stringify([operation, ...args]);
    if (!responses.has(key)) {
      unknown.push(key);
      throw new Error("Frozen provider has no recorded read for " + key);
    }
    reads.push({ operation, args });
    return globalThis.structuredClone(responses.get(key));
  }
  const client = githubClient({
    request: (...args) => read("request", args),
    invoke: (...args) => read("invoke", args),
    finishTask() {
      throw new Error("The frozen provider is read-only");
    },
  });
  const report = await integrate(tape.numbers, { client });
  // Even optional request failures must be visible when a fixture drifts.
  if (unknown.length)
    throw new Error("Unrecorded provider calls: " + unknown.join(", "));
  return { ...report, fixture: "stale-green", reads };
}
