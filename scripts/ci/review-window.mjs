import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import process from "node:process";
import { parseArgs } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  aggregateLog,
  attemptAtCutoff,
  attemptMetrics,
  classifyAttempts,
  compareMerges,
  deduplicateIssues,
  handoff,
  pullForRun,
  reviewTotals,
  reviewWindowSize,
  updaterIssues,
  windowPulls,
} from "./review-data.mjs";
import { verificationJobs } from "./verification-record.mjs";

function gh(args) {
  try {
    return execFileSync("gh", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 32 * 1024 * 1024,
      env: {
        ...process.env,
        GH_HOST: "github.com",
        GH_PROMPT_DISABLED: "true",
      },
      windowsHide: true,
    });
  } catch (error) {
    const http = /HTTP (\d{3})/.exec(error.stderr ?? "")?.[1];
    throw new Error(
      "GitHub read failed (" +
        (http ? "HTTP " + http : error.code || "exit " + error.status) +
        ")",
    );
  }
}

function api(path) {
  return JSON.parse(gh(["api", "--method", "GET", path]));
}

function pages(path, field) {
  const docs = JSON.parse(
    gh([
      "api",
      "--method",
      "GET",
      "--paginate",
      "--slurp",
      path + (path.includes("?") ? "&" : "?") + "per_page=100",
    ]),
  );
  if (!field) return docs.flat();
  const rows = [
    ...new Map(
      docs.flatMap((page) => page[field]).map((row) => [row.id, row]),
    ).values(),
  ];
  if (docs[0]?.total_count > rows.length)
    throw new Error("GitHub returned an incomplete result for " + path);
  return rows;
}

function optional(get, warnings, url) {
  try {
    return get();
  } catch (error) {
    warnings.push({ url, reason: error.message.split("\n")[0].slice(0, 400) });
    return null;
  }
}

function attempts(run, endpoint, cutoff, warnings) {
  const records = [];
  for (let number = 1; number <= run.run_attempt; number++) {
    const url = run.html_url + "/attempts/" + number;
    const detail =
      number === run.run_attempt
        ? run
        : optional(() => api(endpoint + "/attempts/" + number), warnings, url);
    const record = attemptAtCutoff(run, number, detail, cutoff);
    if (record) records.push(record);
  }
  return records;
}

function readPrRun(repo, pr, run, cutoff, warnings) {
  const endpoint = "repos/" + repo + "/actions/runs/" + run.id;
  const artifacts =
    optional(
      () => pages(endpoint + "/artifacts", "artifacts"),
      warnings,
      run.html_url,
    ) ?? [];
  return attempts(run, endpoint, cutoff, warnings).map(
    ({ number, url, startedAt, cutoffMembership, conclusion }) => {
      const jobs = optional(
        () => pages(endpoint + "/attempts/" + number + "/jobs", "jobs"),
        warnings,
        url,
      );
      const aggregate = jobs?.find((job) => job.name === "PR verification");
      const artifactName = "verification-" + run.id + "-" + number;
      const artifact = artifacts.find(
        (entry) =>
          entry.name === artifactName &&
          !entry.expired &&
          entry.size_in_bytes <= 256 * 1024,
      );
      const identity = {
        repository: repo,
        pullRequest: pr.number,
        headSha: run.head_sha,
        runId: run.id,
        attempt: number,
      };
      let evidence = null;
      if (aggregate?.completed_at && aggregate.completed_at <= cutoff) {
        evidence = optional(
          () => {
            const log = gh([
              "api",
              "--method",
              "GET",
              "--allow-escape-sequences",
              "repos/" + repo + "/actions/jobs/" + aggregate.id + "/logs",
            ]);
            return aggregateLog(log, identity);
          },
          warnings,
          aggregate.html_url,
        );
      }
      const metrics = attemptMetrics(jobs, startedAt, cutoff);
      if (evidence?.jobs && Array.isArray(metrics.jobs)) {
        const profile = verificationJobs(
          evidence.schemaVersion,
          evidence.scope,
        );
        for (const { job, name } of profile) {
          const metric = metrics.jobs.find((entry) => entry.name === name);
          const row = evidence.jobs.find((entry) => entry.job === job);
          if (metric) metric.installSeconds = row.installSeconds ?? "unknown";
        }
      }
      return {
        id: run.id,
        attempt: number,
        headSha: run.head_sha,
        baseSha: evidence?.baseSha ?? "unknown",
        testedSha: evidence?.testedSha ?? "unknown",
        scope: evidence?.scope ?? "unknown",
        verificationSchemaVersion: evidence?.schemaVersion ?? null,
        startedAt,
        createdAt: run.created_at,
        cutoffMembership,
        conclusion,
        url,
        evidenceSource: evidence ? aggregate.html_url : "unknown",
        artifactUrl: artifact
          ? run.html_url + "/artifacts/" + artifact.id
          : null,
        ...metrics,
      };
    },
  );
}

export function readMergedWindow(repo, after, cutoff, read = api) {
  const pageSize = 100;
  const candidates = [];
  for (let page = 1; ; page++) {
    const rows = read(
      "repos/" +
        repo +
        "/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=" +
        pageSize +
        "&page=" +
        page,
    );
    candidates.push(...rows.filter((pr) => pr.merged_at));
    const sample = windowPulls(
      candidates,
      after,
      cutoff,
      after ? reviewWindowSize : reviewWindowSize + 1,
    );
    // The preceding merge gives rolling and fixed windows the same updater bounds.
    const anchor =
      after ?? (sample.length > reviewWindowSize ? sample.shift() : null);
    // A PR can be edited after merge. Its updated time is an upper bound on
    // its merge time. Read through ties at the boundary.
    if (
      rows.length < pageSize ||
      (anchor &&
        Date.parse(rows.at(-1).updated_at) < Date.parse(anchor.merged_at))
    )
      return { anchor, sample };
  }
}

function createdRange(start, end) {
  return encodeURIComponent(start + ".." + end);
}

export function readReview(repo, afterNumber = 5, throughNumber) {
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repo) ||
    repo.split("/").some((name) => name === "." || name === "..")
  )
    throw new Error("Expected a GitHub owner/repository");
  const pull = (number) => {
    if (!/^[1-9]\d*$/.test(String(number)))
      throw new Error("Expected a positive PR number");
    const pr = api("repos/" + repo + "/pulls/" + number);
    if (!pr.merged_at || pr.base.ref !== "main")
      throw new Error("Window endpoints must have merged into main");
    return pr;
  };
  const after = afterNumber === null ? null : pull(afterNumber);
  const through = throughNumber ? pull(throughNumber) : null;
  let cutoff =
    through?.merged_at ?? new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const upper = through ?? {
    merged_at: cutoff,
    number: Number.MAX_SAFE_INTEGER,
  };
  if (after && compareMerges(upper, after) <= 0)
    throw new Error("The cutoff must follow the anchor merge");
  const { anchor, sample } = readMergedWindow(repo, after, upper);
  if (sample.length === reviewWindowSize) cutoff = sample.at(-1).merged_at;
  const earliest = sample.map((pr) => pr.created_at).sort()[0];
  const warnings = [];
  const data = new Map();
  for (const pr of sample) {
    const timeline = optional(
      () => pages("repos/" + repo + "/issues/" + pr.number + "/timeline"),
      warnings,
      pr.html_url,
    );
    const manual = handoff(pr, timeline);
    const forcePushes = new Set(
      (timeline ?? [])
        .filter(
          (entry) =>
            entry.event === "head_ref_force_pushed" &&
            entry.actor?.login === "dependabot[bot]",
        )
        .map((entry) => entry.commit_id),
    );
    data.set(pr.number, {
      pr,
      manual,
      forcePushes,
      timelineAvailable: timeline !== null,
      uncertainAssociation: false,
      runs: [],
    });
  }
  if (sample.length) {
    const source =
      "repos/" +
      repo +
      "/actions/workflows/verify.yml/runs?event=pull_request&created=" +
      createdRange(earliest, cutoff);
    for (const run of pages(source, "workflow_runs")) {
      const match = data.get(pullForRun(run, sample));
      if (match)
        match.runs.push(
          ...readPrRun(repo, match.pr, run, match.pr.merged_at, warnings),
        );
      else {
        for (const candidate of data.values()) {
          const p = candidate.pr;
          if (
            p.head.ref !== run.head_branch ||
            p.created_at > run.created_at ||
            run.created_at > p.merged_at
          )
            continue;
          candidate.uncertainAssociation = true;
          warnings.push({
            url: run.html_url,
            reason: "Run could not be associated with a unique sample PR",
          });
        }
      }
    }
  }
  const pulls = [...data.values()].map(
    ({
      pr,
      manual,
      forcePushes,
      timelineAvailable,
      uncertainAssociation,
      runs,
    }) => {
      classifyAttempts(runs, manual.drills, forcePushes);
      return {
        number: pr.number,
        url: pr.html_url,
        mergedAt: pr.merged_at,
        headSha: pr.head.sha,
        ...manual,
        timelineAvailable,
        uncertainAssociation,
        runs,
      };
    },
  );
  const updaterRuns = [];
  const updaterStart = anchor?.merged_at ?? earliest;
  const updaterCandidates = updaterStart
    ? pages(
        "repos/" +
          repo +
          "/actions/runs?event=dynamic&created=" +
          createdRange(updaterStart, cutoff),
        "workflow_runs",
      )
    : [];
  for (const run of updaterCandidates.filter(
    (entry) => entry.path === "dynamic/dependabot/dependabot-updates",
  )) {
    const endpoint = "repos/" + repo + "/actions/runs/" + run.id;
    for (const attempt of attempts(run, endpoint, cutoff, warnings)) {
      let issues = attempt.conclusion === "success" ? [] : "unknown";
      if (
        attempt.conclusion === "failure" &&
        attempt.cutoffMembership === "included"
      ) {
        const log = optional(
          () =>
            gh([
              "run",
              "view",
              String(run.id),
              "--repo",
              repo,
              "--attempt",
              String(attempt.number),
              "--log-failed",
            ]),
          warnings,
          attempt.url,
        );
        issues = log ? updaterIssues(log) : [];
        if (!issues.length) issues = "unknown";
      }
      updaterRuns.push({
        id: run.id,
        attempt: attempt.number,
        baseSha: run.head_sha,
        conclusion: attempt.conclusion,
        cutoffMembership: attempt.cutoffMembership,
        url: attempt.url,
        issues,
      });
    }
  }
  return {
    schemaVersion: 1,
    generatorSha: execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
      cwd: fileURLToPath(new URL("../../", import.meta.url)),
      encoding: "utf8",
      windowsHide: true,
    }).trim(),
    repository: repo,
    afterPr: anchor?.number ?? null,
    afterUrl: anchor?.html_url ?? null,
    throughPr: through?.number ?? null,
    firstPr: sample[0]?.number ?? null,
    lastPr: sample.at(-1)?.number ?? null,
    cutoff,
    ...reviewTotals(pulls),
    pulls,
    updaterRuns,
    blockedCandidates: deduplicateIssues(updaterRuns),
    warnings,
  };
}

export function formatReview(report) {
  const {
    mergedPullRequests,
    successfulHeadShas,
    rebuilds,
    newHeadsAfterFailure,
    sameHeadRepeats,
    gateDrills,
  } = report;
  const first = report.pulls[0];
  const last = report.pulls.at(-1);
  const lines = [
    "# Engineering workflow review",
    "",
    `${mergedPullRequests}/${reviewWindowSize} merged PRs · ${successfulHeadShas} distinct successful heads · ${rebuilds} Dependabot rebuilds · ${sameHeadRepeats} same-head repeats · ${gateDrills} gate drills.`,
    `New heads after failed verification: ${newHeadsAfterFailure ?? "unknown"}.`,
    ...(report.generatorSha
      ? [
          `Snapshot schema ${report.schemaVersion} · generator \`${report.generatorSha}\`.`,
        ]
      : []),
    "",
    first
      ? `Sample [#${first.number}](${first.url}) to [#${last.number}](${last.url}).`
      : "No merged PRs in the window.",
    report.afterPr
      ? `After [#${report.afterPr}](${report.afterUrl}), through ${report.cutoff}.`
      : `Through ${report.cutoff}.`,
    "",
    "| PR | Ready (UTC) | Maintainer wait (s) | Queue head to merge (s) | Merge to receipt (s) | Clarifications | Verification attempts |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const pr of report.pulls) {
    const links = pr.runs
      .map(
        (r) =>
          `[${r.id}/${r.attempt}](${r.url}) ${r.scope} ${r.conclusion} (${r.kind})`,
      )
      .join(", ");
    lines.push(
      `| [#${pr.number}](${pr.url}) | ${pr.readyAt} | ${pr.maintainerWaitSeconds} | ${pr.queueToMergeSeconds} | ${pr.mergeReceiptSeconds ?? "unknown"} | ${pr.clarifications} | ${links || "unknown"} |`,
    );
  }
  lines.push(
    "",
    "| Scope | Attempts | Measured feedback | Median first feedback (s) | Median summed runner seconds (n) | Median summed install seconds (n) |",
    "| --- | --- | --- | --- | --- | --- |",
  );
  const timingRows = Object.entries(report.byScope).flatMap(([scope, row]) =>
    row.byVerificationSchema
      ? Object.entries(row.byVerificationSchema).map(([version, metrics]) => [
          `${scope} (v${version})`,
          metrics,
        ])
      : [[scope, row]],
  );
  for (const [scope, row] of timingRows)
    lines.push(
      `| ${scope} | ${row.attempts} | ${row.measuredFeedback} | ${row.medianFirstFeedbackSeconds} | ${row.runnerSeconds.medianSeconds} (${row.runnerSeconds.measured}) | ${row.frozenInstallRunnerSeconds.medianSeconds} (${row.frozenInstallRunnerSeconds.measured}) |`,
    );
  lines.push(
    "",
    "| Scope | Job | Median runner seconds (measured / attempts) | Median frozen install seconds (measured / attempts) |",
    "| --- | --- | --- | --- |",
  );
  for (const [scope, row] of timingRows) {
    const seconds = (metric) =>
      metric
        ? `${metric.medianSeconds} (${metric.measured} / ${row.attempts})`
        : "—";
    for (const job of row.jobs ?? [])
      lines.push(
        `| ${scope} | ${job.name} | ${seconds(job.runnerSeconds)} | ${seconds(job.frozenInstallRunnerSeconds)} |`,
      );
  }
  const formatSamples = (samples, showMedian) => {
    for (const [label, row] of Object.entries(samples)) {
      const median =
        showMedian && Number.isFinite(row.medianSeconds)
          ? ` Median ${row.medianSeconds} s.`
          : "";
      lines.push(
        "",
        `${label} — ${row.measured} measured, ${row.notApplicable} not applicable, ${row.unknown} unknown.${median}`,
      );
    }
  };
  const handoffKinds = Object.entries(report.handoffSamplesByKind ?? {});
  formatSamples(report.handoffSamples, handoffKinds.length < 2);
  if (handoffKinds.length > 1) {
    for (const [kind, samples] of handoffKinds) {
      lines.push(
        "",
        `### ${kind === "dependency" ? "Dependency" : "Engineering"} PR handoffs`,
      );
      formatSamples(samples, true);
    }
  }
  for (const pr of report.pulls) {
    const reasons = [pr.missingHandoffReason, pr.missingQueueReason].filter(
      Boolean,
    );
    if (reasons.length)
      lines.push(
        "",
        "[#" +
          pr.number +
          "](" +
          pr.handoffEvidenceUrl +
          ") — " +
          reasons.join(", "),
      );
  }
  lines.push("", "## Updater failures", "");
  for (const issue of report.blockedCandidates) {
    const links = issue.sources
      .map((url, i) => `[Run ${i + 1}](${url})`)
      .join(", ");
    lines.push(
      `- ${issue.dependency} ${issue.from} → ${issue.to} at ${issue.baseSha.slice(0, 7)} (${issue.error}). ${links}`,
    );
  }
  for (const u of report.updaterRuns.filter((u) => u.issues === "unknown"))
    lines.push(`- [${u.conclusion} updater attempt](${u.url})`);
  if (
    report.updaterRuns.length &&
    report.updaterRuns.every((u) => u.conclusion === "success")
  )
    lines.push("All observed updater attempts succeeded.");
  if (!report.updaterRuns.length) lines.push("Observed updater attempts: 0.");
  if (
    report.coverage.attempts === "partial" ||
    report.coverage.rebuilds === "partial"
  )
    lines.push(
      "",
      "Counts show confirmed observations. Attempt coverage: " +
        report.coverage.attempts +
        ". Rebuild coverage: " +
        report.coverage.rebuilds +
        ".",
    );
  if (report.warnings.length) {
    lines.push("", "## Missing evidence", "");
    for (const warning of report.warnings)
      lines.push(`- ${warning.reason} [Source](${warning.url})`);
  }
  return lines.join("\n");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const { values } = parseArgs({
      options: {
        repo: { type: "string", default: "retroSoC/website" },
        latest: { type: "boolean" },
        "after-pr": { type: "string" },
        "through-pr": { type: "string" },
        "summary-file": { type: "string" },
        json: { type: "boolean" },
      },
    });
    if (values.latest && values["after-pr"] !== undefined)
      throw new Error("--latest and --after-pr select different windows");
    const review = readReview(
      values.repo,
      values.latest ? null : values["after-pr"],
      values["through-pr"],
    );
    if (values["summary-file"])
      writeFileSync(values["summary-file"], formatReview(review) + "\n");
    console.log(
      values.json ? JSON.stringify(review, null, 2) : formatReview(review),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
