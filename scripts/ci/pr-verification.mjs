import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { githubApi, githubCli, repository } from "./github.mjs";
import { commandsFor } from "./check-plan.mjs";
import {
  jobNames,
  parseVerificationLog,
  successProof,
} from "./verification-record.mjs";

const appId = 15368;
const gateName = "PR verification";
const repo = "github.com/" + repository;
const sha = /^[a-f0-9]{40}$/;
const runUrl = (id) => `https://github.com/${repository}/actions/runs/${id}`;
export function checkProtection(rules) {
  const strict = rules.some(
    ({ type, parameters }) =>
      type === "required_status_checks" &&
      parameters.strict_required_status_checks_policy === true &&
      parameters.required_status_checks.some(
        (c) => c.context === gateName && c.integration_id === appId,
      ),
  );
  if (!strict || !rules.some((rule) => rule.type === "pull_request"))
    throw new Error(
      "main must require a current PR verification from GitHub Actions.",
    );
}

export function trustedGate({ run, checks, number, head, branch }) {
  if (!run) return { state: "wait", reason: "Waiting for the PR workflow" };
  if (
    ![run.id, run.run_attempt, run.check_suite_id].every(
      (v) => Number.isSafeInteger(v) && v > 0,
    ) ||
    run.path !== ".github/workflows/verify.yml" ||
    run.event !== "pull_request" ||
    run.head_sha !== head ||
    run.head_branch !== branch ||
    run.head_repository?.full_name !== repository ||
    (run.pull_requests?.length &&
      !run.pull_requests.some((pr) => pr.number === number))
  )
    return { state: "stop", reason: "Unexpected workflow identity" };
  const url = runUrl(run.id);
  const meta = {
    runId: run.id,
    attempt: run.run_attempt,
    url: url + "/attempts/" + run.run_attempt,
  };
  if (run.status !== "completed")
    return { ...meta, state: "wait", reason: "PR workflow in progress" };
  if (run.conclusion !== "success")
    return { ...meta, state: "stop", reason: "PR workflow " + run.conclusion };
  const gates = checks.filter(
    (check) =>
      check.name === gateName &&
      check.app?.id === appId &&
      check.head_sha === head &&
      check.check_suite?.id === run.check_suite_id &&
      check.details_url?.startsWith(url + "/job/"),
  );
  if (
    gates.length !== 1 ||
    gates[0].status !== "completed" ||
    gates[0].conclusion !== "success"
  )
    return {
      ...meta,
      state: "stop",
      reason: "Missing successful aggregate from the expected Actions suite",
    };
  const jobId = Number(gates[0].details_url.split("/job/")[1]);
  if (!Number.isSafeInteger(jobId) || jobId < 1)
    return { ...meta, state: "stop", reason: "Invalid aggregate job URL" };
  return {
    ...meta,
    jobId,
    gateConclusion: "success",
    state: "ready",
    reason: "Current required workflow passed",
  };
}

function proofIdentity(number, head, gate) {
  return {
    repository,
    pullRequest: number,
    headSha: head,
    runId: gate.runId,
    attempt: gate.attempt,
    runUrl: gate.url,
  };
}

export function mergeProof(log, number, head, gate, requiredScope) {
  const identity = proofIdentity(number, head, gate);
  const data = parseVerificationLog(log, identity);
  if (data.schemaVersion === 1)
    return {
      ...successProof(data, identity, requiredScope),
      scope: data.scope,
      source: "verification.json",
      url: gate.url,
    };
  if (requiredScope && data.scope && data.scope !== requiredScope)
    throw new Error("Historical aggregate reports a different scope.");
  const proof = { source: "workflow summary", url: gate.url };
  if (data.headSha === head) {
    if (data.scope) proof.scope = data.scope;
    if (data.baseSha) proof.baseSha = data.baseSha;
    if (data.testedSha) proof.testedSha = data.testedSha;
  }
  return proof;
}

function downloadRecord(gate, name, gh) {
  const dir = mkdtempSync(
    join(realpathSync(tmpdir()), "retrosoc-verification-"),
  );
  try {
    try {
      gh(
        "run",
        "download",
        String(gate.runId),
        "--repo",
        repo,
        "--name",
        name,
        "--dir",
        dir,
      );
    } catch {
      return null;
    }
    const file = join(dir, "verification.json");
    const stats = lstatSync(file);
    if (!stats.isFile() || stats.size > 128 * 1024)
      throw new Error("Invalid verification artifact payload.");
    return JSON.parse(readFileSync(file, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

function readProof(number, head, gate, requiredScope, api, gh, historical) {
  let log;
  try {
    log = gh(
      "run",
      "view",
      String(gate.runId),
      "--repo",
      repo,
      "--job",
      String(gate.jobId),
      "--log",
    );
  } catch {
    // Job logs and artifacts can have different availability.
  }
  const proof =
    log === undefined
      ? { source: "job log unavailable", url: gate.url }
      : mergeProof(log, number, head, gate, requiredScope);
  const fallback = historical && (!proof.testedSha || !proof.scope);
  if (!fallback && proof.source !== "verification.json") return proof;

  const name = `verification-${gate.runId}-${gate.attempt}`;
  let matches;
  try {
    const { artifacts } = api(
      `actions/runs/${gate.runId}/artifacts?name=${name}`,
    );
    matches = artifacts.filter((a) => a.name === name && !a.expired);
  } catch {
    return proof;
  }
  if (
    matches.length !== 1 ||
    !Number.isSafeInteger(matches[0].id) ||
    matches[0].id < 1
  )
    return proof;
  const artifact = matches[0];
  const url = runUrl(gate.runId) + "/artifacts/" + artifact.id;
  if (!fallback) return { ...proof, url };
  if (
    !Number.isSafeInteger(artifact.size_in_bytes) ||
    artifact.size_in_bytes <= 0 ||
    artifact.size_in_bytes > 256 * 1024
  )
    return proof;
  const record = downloadRecord(gate, name, gh);
  if (record === null) return proof;
  return {
    ...successProof(record, proofIdentity(number, head, gate), requiredScope),
    scope: record.scope,
    source: "verification artifact",
    url,
  };
}

function attemptJobs(api, gate) {
  const pages = api(
    `actions/runs/${gate.runId}/attempts/${gate.attempt}/jobs?per_page=100`,
    "--paginate",
    "--slurp",
  );
  const jobs = pages.flatMap((page) => page.jobs);
  if (pages[0]?.total_count > jobs.length)
    throw new Error("Incomplete Actions job list.");
  return jobs;
}

function requiredStatus(rules, rows, gate) {
  const expected = new Set(
    rules
      .filter((rule) => rule.type === "required_status_checks")
      .flatMap((rule) =>
        rule.parameters.required_status_checks.map((check) => check.context),
      ),
  );
  const failure = rows.find((row) => !["pass", "pending"].includes(row.bucket));
  if (failure)
    return {
      ...gate,
      state: "stop",
      reason: `Required check ${failure.name}: ${failure.bucket}`,
      url: failure.link || gate.url,
    };
  const missing = [...expected].find(
    (name) => !rows.some((row) => row.name === name),
  );
  if (missing)
    return {
      ...gate,
      state: "wait",
      reason: "Required check has no current result: " + missing,
    };
  const pending = rows.find((row) => row.bucket === "pending");
  if (pending)
    return {
      ...gate,
      state: "wait",
      reason: "Waiting for required check: " + pending.name,
      url: pending.link || gate.url,
    };
}

function selectedJobError(jobs, scope, gate) {
  const selection = commandsFor(scope);
  for (const [key, name] of Object.entries(jobNames)) {
    const expected =
      key === "plan" || selection[key].length ? "success" : "skipped";
    const matches = jobs.filter((job) => job.name === name);
    if (
      matches.length !== 1 ||
      matches[0].status !== "completed" ||
      matches[0].conclusion !== expected
    )
      return {
        ...gate,
        state: "stop",
        reason: `${name} must be ${expected} for ${scope}`,
        url: matches[0]?.html_url || gate.url,
      };
  }
  const aggregates = jobs.filter((job) => job.name === gateName);
  if (
    aggregates.length !== 1 ||
    aggregates[0].id !== gate.jobId ||
    aggregates[0].conclusion !== "success" ||
    aggregates[0].status !== "completed"
  )
    return {
      ...gate,
      state: "stop",
      reason: "The aggregate does not belong to the selected run attempt.",
    };
}

function testedOnBase(api, main, head, tested) {
  if (tested === head) {
    const comparison = api(
      `compare/${main}...${head}?per_page=1`,
      "--jq",
      "{baseSha:.merge_base_commit.sha, behind:.behind_by}",
    );
    return comparison.baseSha === main && comparison.behind === 0;
  }
  const { parents } = api("git/commits/" + tested);
  return (
    parents?.length === 2 && parents[0].sha === main && parents[1].sha === head
  );
}

// All calls are reads. Cache only an observed proof for one immutable run attempt.
export function createPrVerification({
  request: api = githubApi,
  invoke: gh = githubCli,
} = {}) {
  const reports = new Map();
  return function verify(
    { pr, number, headSha, main, behind },
    { requiredScope, historical = false } = {},
  ) {
    if (
      pr.number !== number ||
      pr.base?.repo?.full_name !== repository ||
      pr.base.ref !== "main" ||
      pr.head?.repo?.full_name !== repository ||
      pr.head.sha !== headSha ||
      ![headSha, main].every((v) => sha.test(v)) ||
      historical !== Boolean(pr.merged) ||
      (!historical && (pr.state !== "open" || pr.draft))
    )
      return {
        state: "stop",
        reason: "Unexpected pull request or commit identity.",
      };
    if (!historical && behind !== 0)
      return { state: "wait", reason: "The PR is not current with main." };

    let rules;
    if (!historical) {
      rules = api("rules/branches/main");
      checkProtection(rules);
    }
    const { workflow_runs } = api(
      `actions/workflows/verify.yml/runs?event=pull_request&head_sha=${headSha}&per_page=100`,
    );
    const run = workflow_runs
      .filter(
        (r) =>
          r.head_branch === pr.head.ref &&
          (!r.pull_requests?.length ||
            r.pull_requests.some((p) => p.number === number)),
      )
      .sort((a, b) => b.id - a.id)[0];
    const checks =
      run?.status === "completed" && run.conclusion === "success"
        ? api(
            `check-suites/${run.check_suite_id}/check-runs?check_name=PR%20verification&filter=latest&per_page=100`,
          ).check_runs
        : [];
    const gate = trustedGate({
      run,
      checks,
      number,
      head: headSha,
      branch: pr.head.ref,
    });
    if (gate.state !== "ready") {
      if (
        !historical &&
        gate.runId &&
        run.status === "completed" &&
        run.conclusion !== "success"
      ) {
        const failed = attemptJobs(api, gate)
          .filter((j) =>
            [
              "failure",
              "timed_out",
              "action_required",
              "startup_failure",
            ].includes(j.conclusion),
          )
          .sort((a, b) =>
            String(a.completed_at).localeCompare(String(b.completed_at)),
          )[0];
        if (failed)
          return {
            ...gate,
            reason: `${failed.name}: ${failed.conclusion}`,
            url: failed.html_url || gate.url,
          };
      }
      return gate;
    }

    const key = [
      number,
      headSha,
      gate.runId,
      gate.attempt,
      gate.jobId,
      requiredScope ?? "",
    ].join("/");
    let proof;
    try {
      proof =
        reports.get(key) ??
        readProof(number, headSha, gate, requiredScope, api, gh, historical);
      if (!proof.testedSha || !proof.scope)
        return {
          ...gate,
          state: "stop",
          reason: "The aggregate lacks its tested revision or scope.",
          proof,
        };
      reports.set(key, proof);
      if (
        (proof.baseSha && proof.baseSha !== main) ||
        !testedOnBase(api, main, headSha, proof.testedSha)
      )
        return {
          ...gate,
          state: "wait",
          reason: historical
            ? "The tested checkout does not match the merged base and PR head."
            : "The tested checkout does not include the current main and PR head.",
          proof,
        };
      const jobError = selectedJobError(
        attemptJobs(api, gate),
        proof.scope,
        gate,
      );
      if (jobError) return jobError;
    } catch (error) {
      if (!historical) throw error;
      return {
        ...gate,
        state: "stop",
        reason: "Historical verification evidence could not be validated.",
      };
    }
    if (historical) return { ...gate, proof };
    const rows = JSON.parse(
      gh(
        "pr",
        "checks",
        String(number),
        "--repo",
        repo,
        "--required",
        "--json",
        "name,bucket,link",
      ),
    );
    const other = requiredStatus(rules, rows, gate);
    if (other) return other;
    if (pr.mergeable !== true || pr.mergeable_state !== "clean")
      return {
        ...gate,
        state: "wait",
        reason: "GitHub merge state " + pr.mergeable_state,
      };
    return { ...gate, proof };
  };
}
