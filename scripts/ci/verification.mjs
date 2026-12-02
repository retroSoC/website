import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { commandsFor } from "./check-plan.mjs";
import {
  currentVerificationVersion,
  verificationJobs,
} from "./verification-record.mjs";

function jobEvidence(scope, results, installSeconds = {}) {
  const jobs = verificationJobs(currentVerificationVersion, scope);
  const selection = jobs && scope !== null ? commandsFor(scope) : null;
  const rows = jobs ?? verificationJobs(currentVerificationVersion, null);
  return rows.map(({ job, selected }) => {
    const commands = selection?.[job];
    const result = results[job] || "missing";
    let reason = "Always required";
    if (job !== "plan") {
      if (!selection) reason = "Plan unavailable";
      else if (!selected) reason = "Outside " + scope + " scope";
      else reason = commands.map((command) => "pnpm " + command).join(", ");
    }
    const seconds = installSeconds[job];
    return {
      job,
      selected,
      result,
      reason,
      installSeconds: /^\d+$/.test(seconds ?? "") ? Number(seconds) : null,
    };
  });
}

function checkJobs(scope, jobs) {
  if (jobs[0].result !== "success" || jobs.some((job) => job.selected === null))
    throw new Error("Missing or invalid change plan");
  return jobs.slice(1).map(({ job, selected, result }) => {
    const expected = selected ? "success" : "skipped";
    if (result !== expected)
      throw new Error(
        job +
          ": expected " +
          expected +
          " for " +
          scope +
          " scope, got " +
          result,
      );
    return selected
      ? job + ": passed"
      : job + ": skipped (" + scope + " scope)";
  });
}

export function verifyResults(scope, results) {
  return checkJobs(scope, jobEvidence(scope, results));
}

function positive(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function verificationEvidence(env, testedSha) {
  const scope = verificationJobs(currentVerificationVersion, env.SCOPE)
    ? env.SCOPE
    : null;
  const jobs = jobEvidence(
    scope,
    {
      plan: env.PLAN_RESULT,
      quality: env.QUALITY_RESULT,
      web: env.WEB_RESULT,
    },
    {
      quality: env.QUALITY_INSTALL_SECONDS,
      web: env.WEB_INSTALL_SECONDS,
    },
  );
  const repository = env.GITHUB_REPOSITORY ?? null;
  const runId = positive(env.GITHUB_RUN_ID);
  const attempt = positive(env.GITHUB_RUN_ATTEMPT);
  const pullRequest = positive(env.PR_NUMBER);
  const origin = env.GITHUB_SERVER_URL || "https://github.com";
  const runUrl =
    repository && runId && attempt
      ? `${origin}/${repository}/actions/runs/${runId}/attempts/${attempt}`
      : null;
  let error = null;
  try {
    checkJobs(scope, jobs);
    if (
      env.VERIFICATION_FILE &&
      (!repository ||
        !pullRequest ||
        !runUrl ||
        ![env.BASE_SHA, env.HEAD_SHA, testedSha].every((sha) =>
          /^[a-f\d]{40}$/.test(sha ?? ""),
        ))
    )
      throw new Error("Missing workflow evidence identity");
  } catch (failure) {
    error = failure.message;
  }
  return {
    schemaVersion: currentVerificationVersion,
    repository,
    pullRequest,
    baseSha: env.BASE_SHA || null,
    headSha: env.HEAD_SHA || null,
    testedSha,
    scope,
    runId,
    attempt,
    runUrl,
    pullRequestUrl:
      repository && pullRequest
        ? `${origin}/${repository}/pull/${pullRequest}`
        : null,
    result: error ? "failure" : "success",
    error,
    jobs,
  };
}

export function markdownSummary(evidence) {
  const {
    repository,
    pullRequest,
    baseSha,
    headSha,
    testedSha,
    scope,
    runId,
    attempt,
    runUrl,
    jobs,
    error,
  } = evidence;
  const lines = [
    "## PR verification",
    "",
    `Repository: ${repository ?? "unknown"} · PR: ${pullRequest ?? "unknown"}`,
    "",
    `Base SHA: ${baseSha ?? "unknown"}`,
    "",
    `PR head: ${headSha ?? "unknown"}`,
    "",
    `Checked-out SHA: ${testedSha}`,
    "",
    `Scope: ${scope ?? "unavailable"}`,
    "",
  ];
  if (runUrl) lines.push(`[Run ${runId}, attempt ${attempt}](${runUrl})`, "");
  lines.push(
    "| Job | Result | Selection | Frozen install (s) |",
    "| --- | --- | --- | --- |",
  );
  for (const row of jobs)
    lines.push(
      `| ${row.job} | ${row.result} | ${row.reason} | ${row.installSeconds ?? "—"} |`,
    );
  if (error) lines.push("", `Failed verification: ${error}`);
  return lines.join("\n") + "\n";
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const tested = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const evidence = verificationEvidence(process.env, tested);
  if (process.env.VERIFICATION_FILE)
    writeFileSync(
      process.env.VERIFICATION_FILE,
      JSON.stringify(evidence, null, 2) + "\n",
    );
  if (process.env.VERIFICATION_FILE)
    console.log("VERIFICATION_JSON " + JSON.stringify(evidence));
  const summary = markdownSummary(evidence);
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  process.exitCode = evidence.result === "success" ? 0 : 1;
}
