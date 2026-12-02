import { verificationJobs } from "./verification-record.mjs";
import {
  legacyDependencyHeading,
  readLegacyDependencyReceipt,
  readRecordedReceipt,
  receiptMarker,
} from "./pr-receipt.mjs";
// Pure reductions used by the read-only workflow review.
export { aggregateLog } from "./verification-record.mjs";

const UNKNOWN = "unknown";
const NA = "not-applicable";
const failedVerification = new Set([
  "failure",
  "timed_out",
  "action_required",
  "startup_failure",
]);

export const reviewWindowSize = 10;

export function compareMerges(left, right) {
  return (
    Date.parse(left.merged_at) - Date.parse(right.merged_at) ||
    left.number - right.number
  );
}

function mergeBoundary(value) {
  return typeof value === "string"
    ? { merged_at: value, number: Number.MAX_SAFE_INTEGER }
    : value;
}

export function windowPulls(pulls, after, through, limit = reviewWindowSize) {
  const distinct = new Map(pulls.map((pr) => [pr.number, pr]));
  const lower = mergeBoundary(after);
  const upper = mergeBoundary(through);
  const ordered = [...distinct.values()]
    .filter(
      (pr) =>
        pr.merged_at &&
        (!lower || compareMerges(pr, lower) > 0) &&
        compareMerges(pr, upper) <= 0,
    )
    .sort(compareMerges);
  return after ? ordered.slice(0, limit) : ordered.slice(-limit);
}

export function pullForRun(run, pulls) {
  const linked = (run.pull_requests || []).map((pr) => pr.number);
  const matches = pulls.filter((pr) => {
    if (run.created_at < pr.created_at || run.created_at > pr.merged_at)
      return false;
    if (linked.length) return linked.includes(pr.number);
    // GitHub often drops pull_requests on completed runs after a branch is removed.
    return (
      Boolean(pr.head.repo?.full_name) &&
      run.head_repository?.full_name === pr.head.repo.full_name &&
      run.head_branch === pr.head.ref
    );
  });
  return matches.length === 1 ? matches[0].number : null;
}

export function attemptAtCutoff(run, number, detail, cutoff) {
  const startedAt = number === 1 ? run.created_at : detail?.run_started_at;
  if (startedAt && startedAt > cutoff) return null;
  const cutoffMembership =
    startedAt || run.updated_at <= cutoff ? "included" : "unknown";
  const conclusion =
    detail?.updated_at > cutoff
      ? "pending-at-cutoff"
      : (detail?.conclusion ?? UNKNOWN);
  return {
    number,
    url: run.html_url + "/attempts/" + number,
    startedAt: startedAt || null,
    cutoffMembership,
    conclusion,
  };
}

function elapsed(from, to) {
  const seconds = (Date.parse(to) - Date.parse(from)) / 1000;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : UNKNOWN;
}

function field(body, name) {
  const pattern = new RegExp(
    "^[ \\t]*(?:[-*][ \\t]+)?" + name + "[ \\t]*:[ \\t]*(.*?)[ \\t]*\\r?$",
    "gim",
  );
  const matches = [...body.matchAll(pattern)];
  return matches.length === 1
    ? matches[0][1].replace(/^`(.*)`$/, "$1").trim()
    : "";
}

function utcTime(raw, first, last) {
  const parts =
    /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z?$/.exec(raw);
  if (!parts) return null;
  const iso =
    parts[1] + "T" + parts[2] + "." + (parts[3] || "").padEnd(3, "0") + "Z";
  const time = Date.parse(iso);
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString() !== iso ||
    time < Date.parse(first) ||
    time > Date.parse(last)
  )
    return null;
  return iso;
}

export function handoff(pr, timeline) {
  const body = pr.body || "";
  const bodyReady = utcTime(
    field(body, "Ready[- ]for[- ]maintainer \\(UTC\\)"),
    pr.created_at,
    pr.merged_at,
  );
  const events = timeline ?? [];
  const merger =
    events.find((e) => e.event === "merged")?.actor?.login ??
    pr.merged_by?.login;
  const dependency = pr.user?.login === "dependabot[bot]";
  const headings = [receiptMarker];
  if (dependency) headings.push(legacyDependencyHeading);
  const comments = events.filter((event) => {
    const trusted =
      (merger && event.user?.login === merger) ||
      ["OWNER", "MEMBER", "COLLABORATOR"].includes(event.author_association);
    return (
      event.event === "commented" &&
      trusted &&
      headings.includes(event.body?.split(/\r?\n/, 1)[0])
    );
  });
  let receipt = null;
  let receiptTime = null;
  let missingReceipt = null;
  if (comments.length === 1) {
    try {
      const comment = comments[0];
      const legacy = readLegacyDependencyReceipt(comment, pr.number);
      receipt =
        legacy ??
        readRecordedReceipt(comment, pr.base?.repo?.full_name, pr.number);
      if (
        (receipt?.kind === "dependency" && !dependency) ||
        (receipt?.mergeSha &&
          (receipt.mergeSha !== pr.merge_commit_sha ||
            receipt.headSha !== pr.head?.sha))
      )
        throw new Error("Handoff does not match the confirmed merge");
      receiptTime = legacy ? comment.created_at : comment.updated_at;
    } catch {
      receipt = null;
      missingReceipt = "invalid-receipt";
    }
  } else if (comments.length > 1) missingReceipt = "ambiguous-receipt";
  const observedTime = (value) =>
    utcTime(value ?? "", pr.created_at, pr.merged_at);
  const queueAt = observedTime(receipt?.queueHeadAt);
  const manual = observedTime(receipt?.manualReadyAt);
  const lastDraft = events
    .filter((e) => e.event === "convert_to_draft")
    .map((e) => e.created_at)
    .sort()
    .at(-1);
  const realReview = events.some(
    (e) =>
      e.event === "review_requested" ||
      (e.event === "reviewed" &&
        ["APPROVED", "CHANGES_REQUESTED"].includes(e.state?.toUpperCase())),
  );
  const transition =
    (!queueAt || realReview || manual) &&
    events
      .filter(
        (e) =>
          e.event === "ready_for_review" &&
          (!lastDraft || e.created_at >= lastDraft),
      )
      .map((e) => observedTime(e.created_at))
      .filter(Boolean)
      .sort()[0];
  const ready = [manual, transition].filter(Boolean).sort()[0] ?? bodyReady;
  const automatic = queueAt || (receipt?.mergeSha && !manual);
  const decisions = [];
  if (ready) {
    const stated = utcTime(
      field(body, "Maintainer decision \\(UTC\\)"),
      ready,
      pr.merged_at,
    );
    if (stated) decisions.push(stated);
    if (timeline) {
      for (const event of timeline) {
        if (
          merger &&
          event.event === "reviewed" &&
          event.user?.login === merger &&
          ["APPROVED", "CHANGES_REQUESTED"].includes(event.state?.toUpperCase())
        ) {
          const reviewed = utcTime(event.submitted_at, ready, pr.merged_at);
          if (reviewed) decisions.push(reviewed);
        }
      }
      decisions.push(new Date(pr.merged_at).toISOString());
    }
  }
  const rawCount = field(body, "Handoff clarifications");
  const count = /^(0|[1-9]\d*)$/.test(rawCount) ? Number(rawCount) : NaN;
  const drillLine = field(body, "Gate drill attempts");
  return {
    handoffKind: dependency ? "dependency" : "engineering",
    readyAt: ready ?? UNKNOWN,
    maintainerWaitSeconds: ready
      ? elapsed(ready, decisions.sort()[0])
      : automatic
        ? NA
        : UNKNOWN,
    queueHeadAt: queueAt ?? UNKNOWN,
    queueToMergeSeconds: queueAt
      ? elapsed(queueAt, pr.merged_at)
      : manual && !receipt?.mergeSha
        ? NA
        : UNKNOWN,
    mergeReceiptSeconds: receipt?.mergeSha
      ? elapsed(pr.merged_at, receiptTime)
      : manual
        ? NA
        : UNKNOWN,
    readySource:
      manual && ready === manual
        ? "receipt"
        : transition && ready === transition
          ? "ready_for_review"
          : bodyReady
            ? "PR body"
            : UNKNOWN,
    handoffEvidenceUrl: receipt
      ? pr.html_url + "#issuecomment-" + comments[0].id
      : pr.html_url,
    missingHandoffReason:
      missingReceipt ??
      (!ready && !automatic
        ? timeline == null
          ? "timeline-unavailable"
          : "no-valid-handoff"
        : null),
    missingQueueReason:
      queueAt || (manual && !receipt?.mergeSha)
        ? null
        : (missingReceipt ??
          (timeline == null
            ? "timeline-unavailable"
            : "queue-start-unobserved")),
    clarifications: Number.isSafeInteger(count) ? count : UNKNOWN,
    drills: [...drillLine.matchAll(/\b(\d+)\/(\d+)\b/g)].map(
      (match) => match[0],
    ),
  };
}

export function updaterIssues(log) {
  const candidates = new Map();
  const issues = new Map();
  for (const line of log.split(/\r?\n/)) {
    const update = /\bUpdating ([@\w./-]+) from (\S+) to (\S+)/.exec(line);
    if (
      update &&
      update
        .slice(2)
        .every((version) => /^[0-9][0-9a-zA-Z.+_-]{0,100}$/.test(version))
    )
      candidates.set(update[1], { from: update[2], to: update[3] });
    const failure = /Handled error whilst updating ([@\w./-]+): ([a-z_]+)/.exec(
      line,
    );
    if (!failure) continue;
    const dependency = failure[1];
    const issue = {
      dependency,
      ...(candidates.get(dependency) ?? { from: UNKNOWN, to: UNKNOWN }),
      error: failure[2],
    };
    issues.set(JSON.stringify(issue), issue);
  }
  return [...issues.values()];
}

export function attemptMetrics(
  jobs,
  startedAt,
  cutoff = "9999-12-31T23:59:59Z",
) {
  if (!jobs) return { firstFeedbackSeconds: UNKNOWN, jobs: UNKNOWN };
  const completed = jobs.filter(
    (job) => job.completed_at && job.completed_at <= cutoff,
  );
  const actionable = completed
    .filter(
      (job) =>
        failedVerification.has(job.conclusion) ||
        (job.name === "PR verification" && job.conclusion === "success"),
    )
    .map((job) => job.completed_at)
    .filter(Boolean)
    .sort();
  const records = jobs
    .filter((job) => !job.started_at || job.started_at <= cutoff)
    .map((job) => {
      const setup = job.steps?.find(
        (step) => step.name === "Run ./.github/actions/setup-workspace",
      );
      const finished = job.completed_at && job.completed_at <= cutoff;
      return {
        name: job.name,
        result: finished ? (job.conclusion ?? UNKNOWN) : "pending-at-cutoff",
        url: job.html_url,
        seconds: finished ? elapsed(job.started_at, job.completed_at) : UNKNOWN,
        setupSeconds:
          setup?.completed_at <= cutoff
            ? elapsed(setup.started_at, setup.completed_at)
            : UNKNOWN,
        installSeconds: UNKNOWN,
      };
    });
  return {
    firstFeedbackSeconds: elapsed(startedAt, actionable[0]),
    jobs: records,
  };
}

export function classifyAttempts(attempts, drillKeys, forcePushes) {
  const seen = new Set();
  for (const run of attempts.sort(
    (a, b) =>
      (a.startedAt || a.createdAt).localeCompare(b.startedAt || b.createdAt) ||
      a.id - b.id ||
      a.attempt - b.attempt,
  )) {
    if (run.cutoffMembership === "unknown") {
      run.kind = "unknown-cutoff";
      continue;
    }
    if (drillKeys.includes(run.id + "/" + run.attempt)) run.kind = "gate-drill";
    else if (seen.has(run.headSha)) run.kind = "same-head-repeat";
    else if (forcePushes.has(run.headSha)) run.kind = "dependabot-rebuild";
    else run.kind = seen.size ? "new-head" : "initial";
    seen.add(run.headSha);
  }
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (!sorted.length) return UNKNOWN;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function secondsSum(jobs, names, field) {
  if (!names.length || !Array.isArray(jobs)) return UNKNOWN;
  const samples = names.map((name) =>
    jobs.filter((job) => job.name === name && job.result !== "skipped"),
  );
  if (
    samples.some(
      (rows) => rows.length !== 1 || !Number.isFinite(rows[0][field]),
    )
  )
    return UNKNOWN;
  return samples.reduce((sum, [job]) => sum + job[field], 0);
}

function sampleCounts(values) {
  const measured = values.filter(Number.isFinite);
  const notApplicable = values.filter((value) => value === NA).length;
  return {
    measured: measured.length,
    notApplicable,
    unknown: values.length - measured.length - notApplicable,
    medianSeconds: median(measured),
  };
}

function handoffSamples(pulls) {
  return {
    manualWait: sampleCounts(pulls.map((pr) => pr.maintainerWaitSeconds)),
    queueToMerge: sampleCounts(pulls.map((pr) => pr.queueToMergeSeconds)),
    mergeReceipt: sampleCounts(pulls.map((pr) => pr.mergeReceiptSeconds)),
  };
}

function jobTimings(samples, runnerNames, installNames) {
  return runnerNames.map((name) => {
    const runnerSamples = samples.map(({ run, runners }) =>
      runners.includes(name) ? secondsSum(run.jobs, [name], "seconds") : NA,
    );
    return {
      name,
      runnerSeconds: sampleCounts(runnerSamples),
      frozenInstallRunnerSeconds: installNames.includes(name)
        ? sampleCounts(
            samples.map(({ run, installs }) =>
              installs.includes(name)
                ? secondsSum(run.jobs, [name], "installSeconds")
                : NA,
            ),
          )
        : null,
    };
  });
}

function scopeTimings(scope, byVersion) {
  const profiles = Array.from(byVersion, ([version, runs]) => {
    const selected = (verificationJobs(version, scope) ?? []).filter(
      (row) => row.selected,
    );
    const runners = selected.length
      ? [...selected.map((row) => row.name), "PR verification"]
      : [];
    const installs = selected
      .filter((row) => row.job !== "plan")
      .map((row) => row.name);
    return { runs, runners, installs };
  });
  const samples = profiles.flatMap(({ runs, runners, installs }) =>
    runs
      .filter((run) => run.kind !== "gate-drill")
      .map((run) => ({ run, runners, installs })),
  );
  const feedback = samples
    .map(({ run }) => run.firstFeedbackSeconds)
    .filter(Number.isFinite);
  const runnerNames = [...new Set(profiles.flatMap(({ runners }) => runners))];
  const installNames = [
    ...new Set(profiles.flatMap(({ installs }) => installs)),
  ];
  return {
    attempts: samples.length,
    measuredFeedback: feedback.length,
    medianFirstFeedbackSeconds: median(feedback),
    runnerSeconds: sampleCounts(
      samples.map(({ run, runners }) =>
        secondsSum(run.jobs, runners, "seconds"),
      ),
    ),
    frozenInstallRunnerSeconds: sampleCounts(
      samples.map(({ run, installs }) =>
        secondsSum(run.jobs, installs, "installSeconds"),
      ),
    ),
    jobs: jobTimings(samples, runnerNames, installNames),
  };
}

export function reviewTotals(pulls) {
  const all = pulls.flatMap((pr) => pr.runs);
  const attempts = all.filter((run) => run.cutoffMembership !== "unknown");
  const partial =
    all.length !== attempts.length ||
    pulls.some((pr) => pr.uncertainAssociation);
  const coverage = {
    attempts: partial ? "partial" : "complete",
    rebuilds:
      partial || pulls.some((p) => p.timelineAvailable === false)
        ? "partial"
        : "complete",
  };
  const byScope = {};
  for (const [scope, runs] of Map.groupBy(attempts, (run) => run.scope)) {
    const byVersion = Map.groupBy(
      runs,
      (run) => run.verificationSchemaVersion ?? 1,
    );
    const totals = scopeTimings(scope, byVersion);
    if (byVersion.size > 1)
      totals.byVerificationSchema = Object.fromEntries(
        Array.from(byVersion, (entry) => [
          entry[0],
          scopeTimings(scope, [entry]),
        ]),
      );
    byScope[scope] = totals;
  }
  return {
    coverage,
    handoffSamples: handoffSamples(pulls),
    handoffSamplesByKind: Object.fromEntries(
      Array.from(
        Map.groupBy(pulls, (pr) => pr.handoffKind ?? "engineering"),
        ([kind, rows]) => [kind, handoffSamples(rows)],
      ),
    ),
    uncertainAttempts: all.length - attempts.length,
    mergedPullRequests: pulls.length,
    successfulHeadShas: new Set(
      attempts
        .filter(
          (run) => run.conclusion === "success" && run.kind !== "gate-drill",
        )
        .map((run) => run.headSha),
    ).size,
    attempts: attempts.length,
    rebuilds: attempts.filter((run) => run.kind === "dependabot-rebuild")
      .length,
    newHeadsAfterFailure: pulls.reduce(
      (count, { runs }) =>
        count +
        runs.filter(
          (run, i) =>
            run.kind === "new-head" &&
            run.headSha !== runs[i - 1]?.headSha &&
            runs[i - 1]?.kind !== "gate-drill" &&
            runs[i - 1]?.cutoffMembership === "included" &&
            failedVerification.has(runs[i - 1]?.conclusion),
        ).length,
      0,
    ),
    sameHeadRepeats: attempts.filter((run) => run.kind === "same-head-repeat")
      .length,
    gateDrills: attempts.filter((run) => run.kind === "gate-drill").length,
    byScope,
  };
}

export function deduplicateIssues(updaterRuns) {
  const groups = new Map();
  for (const run of updaterRuns) {
    if (!Array.isArray(run.issues)) continue;
    for (const issue of run.issues) {
      const versionSource =
        issue.to === UNKNOWN || issue.from === UNKNOWN ? run.url : null;
      const key = JSON.stringify([
        run.baseSha,
        issue.dependency,
        issue.from,
        issue.to,
        issue.error,
        versionSource,
      ]);
      if (!groups.has(key))
        groups.set(key, { baseSha: run.baseSha, ...issue, sources: [] });
      const sources = groups.get(key).sources;
      if (!sources.includes(run.url)) sources.push(run.url);
    }
  }
  return [...groups.values()];
}
