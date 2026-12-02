import assert from "node:assert/strict";
import { test } from "node:test";
import childProcess from "node:child_process";
import { writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { githubCli } from "../scripts/ci/github.mjs";
import { orderedGithub } from "../scripts/ci/ordered-github.mjs";
import real from "./fixtures/verification/pr-10.json" with { type: "json" };
import {
  createPrVerification,
  mergeProof,
} from "../scripts/ci/pr-verification.mjs";
import {
  aggregateLog,
  verificationJobs,
} from "../scripts/ci/verification-record.mjs";

const {
  repository,
  pullRequest: number,
  baseSha: main,
  headSha,
  testedSha,
  runId,
  attempt,
  runUrl,
} = real;
const identity = { repository, pullRequest: number, headSha, runId, attempt };
const marker = (data) =>
  "PR verification\tRead summary\t2026-12-01T03:52:21Z VERIFICATION_JSON " +
  JSON.stringify(data);

function fixture(scope = "docs", schemaVersion = 2) {
  const branch = "dev/evidence-fixture",
    jobId = 96;
  const selection = verificationJobs(schemaVersion, scope);
  const record = {
    ...real,
    schemaVersion,
    scope,
    jobs: selection.map(({ job, selected }) => ({
      job,
      selected,
      result: selected ? "success" : "skipped",
      installSeconds: null,
    })),
  };
  const gateUrl = runUrl.replace("/attempts/" + attempt, "") + "/job/" + jobId;
  const pr = {
    number,
    user: { login: "maintainer", type: "User" },
    head: { ref: branch, sha: headSha, repo: { full_name: repository } },
    base: { ref: "main", sha: main, repo: { full_name: repository } },
    state: "open",
    draft: false,
    mergeable: true,
    mergeable_state: "clean",
  };
  const run = {
    id: runId,
    run_attempt: attempt,
    check_suite_id: 23,
    path: ".github/workflows/verify.yml",
    event: "pull_request",
    head_sha: headSha,
    head_branch: branch,
    head_repository: { full_name: repository },
    status: "completed",
    conclusion: "success",
  };
  const jobs = record.jobs.map((row, i) => ({
    id: i + 1,
    name: selection[i].name,
    status: "completed",
    conclusion: row.result,
    html_url: "https://github.com/example/jobs/" + (i + 1),
  }));
  jobs.push({
    id: jobId,
    name: "PR verification",
    status: "completed",
    conclusion: "success",
    html_url: gateUrl,
  });
  const required = [
    { name: "PR verification", bucket: "pass", link: gateUrl },
    {
      name: "License review",
      bucket: "pass",
      link: "https://github.com/example/check",
    },
  ];
  const facts = {
    log: null,
    logUnavailable: false,
    artifact: null,
    parents: [{ sha: main }, { sha: headSha }],
    ancestor: main,
  };
  function request(path) {
    if (path === "pulls/" + number) return pr;
    if (path === "git/ref/heads/main") return { object: { sha: main } };
    if (path === "git/commits/" + pr.merge_commit_sha)
      return { parents: [{ sha: main }] };
    if (path === "rules/branches/main")
      return [
        { type: "pull_request" },
        {
          type: "required_status_checks",
          parameters: {
            strict_required_status_checks_policy: true,
            required_status_checks: [
              { context: "PR verification", integration_id: 15368 },
              { context: "License review", integration_id: 43 },
            ],
          },
        },
      ];
    if (path.startsWith("actions/workflows/verify.yml/runs?"))
      return { workflow_runs: [run] };
    if (path.startsWith("check-suites/23/check-runs?"))
      return {
        check_runs: [
          {
            name: "PR verification",
            app: { id: 15368 },
            head_sha: headSha,
            check_suite: { id: 23 },
            details_url: gateUrl,
            status: "completed",
            conclusion: "success",
          },
        ],
      };
    if (path.startsWith("actions/runs/" + runId + "/attempts/"))
      return [{ total_count: jobs.length, jobs }];
    if (path === "git/commits/" + testedSha) return { parents: facts.parents };
    if (path.startsWith("compare/"))
      return {
        baseSha: facts.ancestor,
        behind: facts.ancestor === main ? 0 : 1,
      };
    if (path.startsWith("actions/runs/" + runId + "/artifacts?"))
      return {
        artifacts: facts.artifact
          ? [
              {
                id: 12,
                name: `verification-${runId}-${attempt}`,
                expired: false,
                size_in_bytes: 512,
              },
            ]
          : [],
      };
    throw Error("Unexpected request " + path);
  }
  function invoke(...args) {
    if (args[0] === "run" && args[1] === "view" && args.includes("--job")) {
      if (facts.logUnavailable) throw new Error("Log unavailable");
      return facts.log ?? marker(record);
    }
    if (args[0] === "run" && args[1] === "download" && facts.artifact) {
      assert.equal(args[2], String(runId));
      assert.equal(
        args[args.indexOf("--name") + 1],
        `verification-${runId}-${attempt}`,
      );
      writeFileSync(
        join(args.at(-1), "verification.json"),
        JSON.stringify(facts.artifact),
      );
      return "";
    }
    if (args[0] === "pr" && args[1] === "checks" && args.includes("--required"))
      return JSON.stringify(required);
    throw Error("Unexpected command " + args.join(" "));
  }
  return {
    mergedGate() {
      pr.merged = true;
      pr.state = "closed";
      pr.merge_commit_sha = "d".repeat(40);
      const client = orderedGithub({ request, invoke });
      return client.gate(client.inspect(number));
    },
    verify: (options) =>
      createPrVerification({ request, invoke })(
        { pr, number, headSha, main, behind: 0 },
        options,
      ),
    required,
    jobs,
    facts,
    record,
    run,
  };
}

test("the published PR 10 v1 record is readable by retrospective, engineering and dependency consumers", () => {
  const text = marker(real);
  assert.deepEqual(aggregateLog(text, identity), real);
  const gate = { runId, attempt, url: runUrl };
  for (const requiredScope of [undefined, "full"])
    assert.deepEqual(mergeProof(text, number, headSha, gate, requiredScope), {
      baseSha: main,
      testedSha,
      schemaVersion: 1,
      scope: "full",
      source: "verification.json",
      url: runUrl,
    });
  for (const wrong of [
    { ...identity, headSha: main },
    { ...identity, attempt: attempt + 1 },
  ])
    assert.throws(() => aggregateLog(text, wrong));
  assert.throws(() => aggregateLog(text + "\n" + text, identity));
  assert.throws(
    () => aggregateLog(marker({ ...real, schemaVersion: 2 }), identity),
    /job rows/,
  );
  assert.throws(() =>
    aggregateLog("VERIFICATION_JSON " + "x".repeat(128 * 1024), identity),
  );
});

test("v2 engineering scopes allow exactly the selected jobs and their legitimate skips", () => {
  for (const scope of ["docs", "full"]) {
    const f = fixture(scope);
    const gate = f.verify();
    assert.equal(gate.state, "ready", scope);
    assert.equal(gate.proof.schemaVersion, 2);
    const optional = f.jobs.find((j) => j.conclusion === "skipped");
    if (optional) {
      assert.throws(
        () => f.verify({ requiredScope: "full" }),
        /required selection/,
      );
      optional.conclusion = "success";
      assert.equal(f.verify().state, "stop");
    }
  }
  const f = fixture("full");
  f.jobs.splice(2, 1);
  assert.equal(f.verify().state, "stop");
  f.record.jobs[2].result = "skipped";
  assert.equal(
    aggregateLog(marker(f.record), identity).jobs[2].result,
    "skipped",
  );
  assert.throws(() => f.verify(), /outcome mismatch/);
});

test("the checked-out revision must represent the latest base and the exact head", () => {
  const f = fixture();
  f.facts.parents.reverse();
  assert.equal(f.verify().state, "wait");
  f.record.testedSha = headSha;
  assert.equal(f.verify().state, "ready");
  f.facts.ancestor = "a".repeat(40);
  assert.equal(f.verify().state, "wait");
  f.facts.log = "PR head: " + headSha + "\nScope: docs\n";
  assert.equal(f.verify().state, "stop");
});

test("another required result can hold or block the release with an actionable link", () => {
  const f = fixture();
  f.required[1].bucket = "fail";
  assert.equal(f.verify().state, "stop");
  assert.equal(f.verify().url, f.required[1].link);
  f.required[1].bucket = "pending";
  assert.equal(f.verify().state, "wait");
  f.required.pop();
  assert.equal(f.verify().state, "wait");
  f.run.conclusion = "failure";
  f.jobs[1].conclusion = "failure";
  assert.equal(f.verify().state, "stop");
  assert.equal(f.verify().url, f.jobs[1].html_url);
});

test("historical verification recovers a tested revision only from matching evidence", () => {
  const f = fixture();
  const log = f.mergedGate();
  assert.equal(log.verification, "success");
  assert.equal(log.proof.testedSha, testedSha);

  f.facts.logUnavailable = true;
  f.facts.artifact = f.record;
  const archive = f.mergedGate();
  assert.equal(archive.state, "merged");
  assert.equal(archive.verification, "success");
  assert.equal(archive.gateConclusion, "success");
  assert.equal(archive.proof.source, "verification artifact");
  assert.equal(archive.proof.testedSha, testedSha);
  assert.equal(archive.proof.scope, "docs");

  f.facts.artifact = null;
  const missing = f.mergedGate();
  assert.equal(missing.state, "merged");
  assert.equal(missing.verification, "unavailable");
  assert.equal(missing.gateConclusion, "success");
  assert.equal(missing.proof.testedSha, undefined);

  for (const mismatch of [
    { headSha: main },
    { attempt: attempt + 1 },
    { baseSha: headSha },
    { testedSha: "c".repeat(40) },
  ]) {
    f.facts.artifact = { ...f.record, ...mismatch };
    const invalid = f.mergedGate();
    assert.equal(invalid.state, "merged");
    assert.equal(invalid.verification, "unconfirmed");
    assert.equal(invalid.gateConclusion, "success");
  }
});

test("a historical docs summary is bound to its head and verified against the actual attempt's job rows", () => {
  const f = fixture("docs", 1);
  f.facts.log =
    "PR head: " +
    headSha +
    "\nChecked-out SHA: " +
    testedSha +
    "\nScope: docs\n";
  assert.equal(f.verify().state, "ready");
  f.jobs.at(-1).id += 1;
  assert.equal(f.verify().state, "stop");
  f.facts.log = f.facts.log.replace(headSha, main);
  assert.throws(() => f.verify(), /another head/);
});

test("the CLI keeps structured pending and failed check results while redacting command errors", (t) => {
  let status = 8;
  const stub = t.mock.method(childProcess, "execFileSync", () => {
    const error = new Error("private command arguments");
    error.status = status;
    error.stdout = '[{"name":"Review","bucket":"pending"}]';
    error.stderr = "private response, HTTP 403";
    throw error;
  });
  syncBuiltinESMExports();
  t.after(() => {
    stub.mock.restore();
    syncBuiltinESMExports();
  });
  for (status of [1, 8])
    assert.equal(
      JSON.parse(
        githubCli("pr", "checks", "1", "--required", "--json", "name,bucket"),
      )[0].name,
      "Review",
    );
  assert.throws(
    () => githubCli("api", "mutation", "--field", "body=private"),
    (error) =>
      error.status === 8 &&
      error.httpStatus === 403 &&
      !error.message.includes("private"),
  );
});
