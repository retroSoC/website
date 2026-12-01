// Pure reductions used by the read-only workflow review.
const sha = /^[a-f\d]{40}$/;
const jobNames = ["plan", "quality", "web", "backend"];

// The aggregate prints the same record that it uploads. Read the bounded log
// record so the local review never extracts a PR-supplied archive.
export function aggregateLog(log, identity) {
  const records = log
    .split(/\r?\n/)
    .filter((line) => /(?:^|\s)VERIFICATION_JSON \{/.test(line));
  if (!records.length)
    return {
      baseSha:
        /(?:^|\s)Base SHA: ([a-f\d]{40})[ \t]*\r?$/m.exec(log)?.[1] ?? null,
      testedSha:
        /(?:^|\s)Checked-out SHA: ([a-f\d]{40})[ \t]*\r?$/m.exec(log)?.[1] ??
        null,
      scope:
        /(?:^|\s)Scope: (full|web|backend|docs)[ \t]*\r?$/m.exec(log)?.[1] ??
        null,
    };
  if (records.length !== 1 || records[0].length > 128 * 1024)
    throw new Error("Ambiguous or oversized verification record");
  let data;
  try {
    data = JSON.parse(
      records[0].slice(
        records[0].indexOf("VERIFICATION_JSON ") + "VERIFICATION_JSON ".length,
      ),
    );
  } catch {
    throw new Error("Malformed verification record");
  }
  const matches = Object.entries(identity).every(
    ([field, value]) => data[field] === value,
  );
  const validJobs =
    Array.isArray(data.jobs) &&
    data.jobs.length === jobNames.length &&
    new Set(data.jobs.map((row) => row?.job)).size === jobNames.length &&
    data.jobs.every(
      (row) =>
        jobNames.includes(row?.job) &&
        ["success", "failure", "cancelled", "skipped", "missing"].includes(
          row.result,
        ) &&
        (row.installSeconds === null ||
          (Number.isSafeInteger(row.installSeconds) &&
            row.installSeconds >= 0)),
    );
  if (
    !matches ||
    data.schemaVersion !== 1 ||
    !sha.test(data.baseSha) ||
    !sha.test(data.testedSha) ||
    ![null, "docs", "web", "backend", "full"].includes(data.scope) ||
    !validJobs
  )
    throw new Error("Verification identity or job rows did not match");
  return data;
}

const UNKNOWN = "unknown";

export function windowPulls(pulls, after, through) {
  const distinct = new Map(pulls.map((pr) => [pr.number, pr]));
  return [...distinct.values()]
    .filter((pr) => pr.merged_at > after && pr.merged_at <= through)
    .sort(
      (a, b) => a.merged_at.localeCompare(b.merged_at) || a.number - b.number,
    )
    .slice(0, 10);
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
  const ready = utcTime(
    field(body, "Ready[- ]for[- ]maintainer \\(UTC\\)"),
    pr.created_at,
    pr.merged_at,
  );
  const decisions = [];
  if (ready) {
    const stated = utcTime(
      field(body, "Maintainer decision \\(UTC\\)"),
      ready,
      pr.merged_at,
    );
    if (stated) decisions.push(stated);
    if (timeline) {
      const merger = timeline.find((event) => event.event === "merged")?.actor
        ?.login;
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
    readyAt: ready ?? UNKNOWN,
    maintainerWaitSeconds: elapsed(ready, decisions.sort()[0]),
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
        ["failure", "timed_out", "action_required", "startup_failure"].includes(
          job.conclusion,
        ) ||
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
  for (const scope of new Set(attempts.map((run) => run.scope))) {
    const measured = attempts.filter(
      (run) => run.scope === scope && run.kind !== "gate-drill",
    );
    const feedback = measured
      .map((run) => run.firstFeedbackSeconds)
      .filter(Number.isFinite);
    byScope[scope] = {
      attempts: measured.length,
      measuredFeedback: feedback.length,
      medianFirstFeedbackSeconds: median(feedback),
    };
  }
  return {
    coverage,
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
