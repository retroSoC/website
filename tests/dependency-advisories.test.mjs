import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import {
  classifyAudit,
  findAudit,
} from "../scripts/ci/dependency-advisories.mjs";

const emptyCounts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
const example = {
  id: 123,
  module_name: "@example/fixture",
  severity: "moderate",
  github_advisory_id: "GHSA-2222-3333-4444",
  url: "https://untrusted.invalid/private-value",
  findings: [{ paths: ["private-value"] }],
};

function audit(advisories, counts = emptyCounts) {
  return JSON.stringify({
    advisories,
    metadata: { totalDependencies: 10, vulnerabilities: counts },
  });
}

test("a completed empty registry report clears the lockfile", () => {
  assert.deepEqual(classifyAudit(0, audit({})), {
    status: "clear",
    advisories: [],
  });
});

test("findings expose package, severity and a canonical advisory source", () => {
  const counts = { ...emptyCounts, moderate: 1 };
  const result = classifyAudit(1, audit({ 123: example }, counts));
  assert.deepEqual(result, {
    status: "findings",
    advisories: [
      {
        package: "@example/fixture",
        severity: "moderate",
        id: "GHSA-2222-3333-4444",
        source: "https://github.com/advisories/GHSA-2222-3333-4444",
      },
    ],
  });
  assert.equal(
    classifyAudit(0, audit({ 123: example }, counts)).status,
    "findings",
  );
  const npmOnly = { ...example, github_advisory_id: undefined };
  assert.equal(
    classifyAudit(1, audit({ 123: npmOnly }, counts)).advisories[0].source,
    "https://www.npmjs.com/advisories/123",
  );
});

test("unavailable, malformed and inconsistent responses stay unknown without raw diagnostics", () => {
  for (const [exitCode, body] of [
    [null, ""],
    [2, audit({})],
    [1, audit({})],
    [0, "private-value"],
    [1, '{"error":{"message":"private-value"}}'],
    [0, "null"],
    [0, "{}"],
    [0, audit([], emptyCounts)],
    [0, audit({}, { low: 0 })],
    [0, audit({}, { ...emptyCounts, unexpected: 1 })],
    [1, audit({}, { ...emptyCounts, high: 1 })],
    [1, audit({ 123: example }, emptyCounts)],
    [
      1,
      audit(
        { 123: { ...example, module_name: "private-value\n::error::" } },
        { ...emptyCounts, moderate: 1 },
      ),
    ],
  ]) {
    const result = classifyAudit(exitCode, body);
    assert.equal(result.status, "unknown");
    assert.doesNotMatch(JSON.stringify(result), /private-value/);
  }
});

test("an unreachable registry produces a redacted unknown Actions summary", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "website-advisory-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const windows = process.platform === "win32";
  const shim = join(dir, windows ? "pnpm.cmd" : "pnpm");
  const summary = join(dir, "summary.md");
  const record = join(dir, "audit.json");
  const output = join(dir, "output");
  const calls = join(dir, "calls");
  const response = '{"error":{"message":"secret-sentinel"}}';
  const script = windows
    ? [
        "@echo off",
        '>"%AUDIT_CALLS%" echo %*',
        "echo " + response,
        "echo secret-sentinel 1>&2",
        "exit /b 1",
      ].join("\r\n")
    : [
        "#!/bin/sh",
        'printf "%s\\n" "$*" > "$AUDIT_CALLS"',
        "echo '" + response + "'",
        "echo secret-sentinel >&2",
        "exit 1",
      ].join("\n");
  writeFileSync(shim, script);
  chmodSync(shim, 0o755);
  const run = spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../scripts/ci/dependency-advisories.mjs", import.meta.url),
      ),
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: dir + delimiter + process.env.PATH,
        AUDIT_CALLS: calls,
        GITHUB_STEP_SUMMARY: summary,
        DEPENDENCY_AUDIT_FILE: record,
        GITHUB_OUTPUT: output,
      },
    },
  );
  assert.equal(run.status, 2, run.stderr);
  assert.equal(readFileSync(calls, "utf8").trim(), "audit --json");
  const evidence = JSON.parse(run.stdout);
  assert.equal(evidence.status, "unknown");
  assert.equal(evidence.schemaVersion, 1);
  assert.match(evidence.commitSha, /^[a-f0-9]{40}$/);
  assert.ok(Number.isFinite(Date.parse(evidence.checkedAt)));
  const actualDigest = createHash("sha256")
    .update(readFileSync(new URL("../pnpm-lock.yaml", import.meta.url)))
    .digest("hex");
  assert.equal(evidence.lockfileSha256, actualDigest);
  assert.deepEqual(JSON.parse(readFileSync(record, "utf8")), evidence);
  assert.equal(
    readFileSync(output, "utf8"),
    `artifact=dependency-advisories-${actualDigest}\n`,
  );
  const markdown = readFileSync(summary, "utf8");
  assert.match(markdown, /\*\*unknown\*\*/);
  assert.doesNotMatch(markdown + run.stdout + run.stderr, /secret-sentinel/);
});

test("looking up a changed lockfile requires evidence from the main audit workflow", () => {
  const digest = "a".repeat(64);
  const next = "b".repeat(64);
  const head = "c".repeat(40);
  const artifact = {
    id: 123,
    name: "dependency-advisories-" + digest,
    expired: false,
    created_at: "2026-12-02T01:00:00Z",
    workflow_run: { id: 42, head_branch: "main", head_sha: head },
  };
  const request = (path) => {
    if (path.startsWith("actions/artifacts?name="))
      return [
        { artifacts: [artifact, { ...artifact, id: 124, expired: true }] },
      ];
    assert.equal(path, "actions/runs/42");
    return {
      path: ".github/workflows/dependency-advisories.yml",
      status: "completed",
      head_branch: "main",
      head_sha: head,
      conclusion: "failure",
    };
  };
  assert.equal(findAudit(digest, request).status, "found");
  assert.deepEqual(
    findAudit(digest.toUpperCase(), request),
    findAudit(digest, request),
  );
  assert.match(
    findAudit(digest, request).artifactUrl,
    /runs\/42\/artifacts\/123$/,
  );
  assert.deepEqual(findAudit(next, request), {
    lockfileSha256: next,
    status: "missing",
  });
  assert.equal(
    findAudit(digest, (path) => {
      const value = request(path);
      return Array.isArray(value)
        ? value
        : { ...value, path: ".github/workflows/verify.yml" };
    }).status,
    "missing",
  );
  assert.equal(
    findAudit(digest, () => {
      throw new Error("Network unavailable");
    }).status,
    "unknown",
  );
});
