import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { finishMergedTask, repositoryName } from "../finish-merged-task.mjs";
import { inspectDependencyDiff } from "./dependency-intent.mjs";

export const repository = "retroSoC/website";
const appId = 15368;
const gateName = "PR verification";
const repo = "github.com/" + repository;
const sha = /^[a-f0-9]{40}$/;
const runUrl = (id) => `https://github.com/${repository}/actions/runs/${id}`;

function command(name, args) {
  return execFileSync(name, args, {
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 24 * 1024 * 1024,
    timeout: 60000,
    env: { ...process.env, GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" },
  });
}
const githubCli = (...args) => command("gh", args);
const git = (...args) => command("git", args).trimEnd();
const endpoint = (path) => `repos/${repository}/${path}`;
const githubApi = (path, ...args) =>
  JSON.parse(
    githubCli("api", "--hostname", "github.com", endpoint(path), ...args),
  );

export function checkOrigin(apply) {
  const match = (value) =>
    repositoryName(value).toLowerCase() === repo.toLowerCase();
  if (!match(git("remote", "get-url", "--all", "origin")))
    throw new Error("Expected the retroSoC/website origin.");
  if (
    apply &&
    (!match(git("remote", "get-url", "--push", "--all", "origin")) ||
      git("symbolic-ref", "HEAD") !== "refs/heads/main" ||
      realpathSync(git("rev-parse", "--absolute-git-dir")) !==
        realpathSync(
          git("rev-parse", "--path-format=absolute", "--git-common-dir"),
        ))
  )
    throw new Error(
      "Apply from the primary checkout on main with the same push origin.",
    );
}

export function trustedPr(pr, number) {
  if (
    pr.number !== number ||
    pr.base?.repo?.full_name !== repository ||
    pr.head?.repo?.full_name !== repository ||
    pr.base.ref !== "main" ||
    pr.user?.login !== "dependabot[bot]" ||
    pr.user?.type !== "Bot" ||
    !pr.head.ref.startsWith("dependabot/") ||
    pr.draft ||
    (!pr.merged && pr.state !== "open") ||
    !sha.test(pr.head.sha) ||
    (pr.merged && !sha.test(pr.merge_commit_sha))
  )
    throw new Error(
      `#${number} is outside the same-repository, main-targeted Dependabot batch.`,
    );
}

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

function scratch(fn) {
  const dir = mkdtempSync(join(tmpdir(), "retrosoc-pr-evidence-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { force: true, recursive: true, maxRetries: 3 });
  }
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
    state: "ready",
    reason: "Current required workflow passed",
  };
}

export function selectEvidence(data, number, head, gate) {
  if (
    data?.schemaVersion !== 1 ||
    data.repository !== repository ||
    data.pullRequest !== number ||
    data.headSha !== head ||
    data.runId !== gate.runId ||
    data.attempt !== gate.attempt ||
    data.runUrl !== gate.url ||
    data.scope !== "full" ||
    data.result !== "success" ||
    !Array.isArray(data.jobs) ||
    data.jobs.length !== 4 ||
    !["plan", "quality", "web", "backend"].every(
      (name) =>
        data.jobs.filter(
          (job) =>
            job.job === name &&
            job.result === "success" &&
            job.selected === true,
        ).length === 1,
    ) ||
    !sha.test(data.baseSha) ||
    !sha.test(data.testedSha)
  )
    throw new Error(
      "Verification artifact does not identify this full PR run.",
    );
  return { baseSha: data.baseSha, testedSha: data.testedSha };
}

export function logEvidence(log, number, head, gate) {
  const proof = { source: "workflow summary", url: gate.url };
  const marked = [
    ...log.matchAll(
      /^(?:[^\r\n]*\t)?(?:\S+Z )?VERIFICATION_JSON (\{.*\})\r?$/gm,
    ),
  ];
  if (marked.length) {
    if (marked.length !== 1 || marked[0][1].length > 128 * 1024)
      throw new Error("Unexpected aggregate JSON record size or count.");
    return {
      ...selectEvidence(JSON.parse(marked[0][1]), number, head, gate),
      source: "verification.json",
      url: gate.url,
    };
  }
  const loggedHead = log.match(/PR head: ([0-9a-f]{40})/i)?.[1];
  const tested = log.match(/Checked-out SHA: ([0-9a-f]{40})/i)?.[1];
  const scope = log.match(/Scope: (\w+)/)?.[1];
  if ((loggedHead && loggedHead !== head) || (scope && scope !== "full"))
    throw new Error(
      "Historical aggregate reports a different PR head or scope.",
    );
  if (loggedHead === head && tested) proof.testedSha = tested;
  return proof;
}

function evidence(number, head, gate, api, gh) {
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
    return { source: "job log unavailable", url: gate.url };
  }
  const proof = logEvidence(log, number, head, gate);
  if (proof.source === "verification.json") {
    // Link the archive. All metadata comes from the bounded record printed by the same job.
    const name = `verification-${gate.runId}-${gate.attempt}`;
    let artifacts;
    try {
      ({ artifacts } = api(
        `actions/runs/${gate.runId}/artifacts?name=${name}`,
      ));
    } catch {
      return proof;
    }
    const artifact = artifacts.find((a) => a.name === name && !a.expired);
    if (artifact) proof.url = runUrl(gate.runId) + "/artifacts/" + artifact.id;
  }
  return proof;
}

export function githubClient({
  request: api = githubApi,
  invoke: gh = githubCli,
  finishTask = finishMergedTask,
} = {}) {
  const diffs = new Map();
  const reports = new Map();
  function diff(base, head) {
    if (!sha.test(base) || !sha.test(head))
      throw new Error("Expected immutable base and head SHAs.");
    const key = base + ":" + head;
    if (diffs.has(key)) return diffs.get(key);
    const comparison = api(
      `compare/${base}...${head}?per_page=1`,
      "--jq",
      "{baseSha:.merge_base_commit.sha, behind:.behind_by, files:[.files[]|{filename,status}]}",
    );
    const contents = (ref) => (file) =>
      gh(
        "api",
        "--hostname",
        "github.com",
        "-H",
        "Accept: application/vnd.github.raw+json",
        endpoint(
          `contents/${file.split("/").map(encodeURIComponent).join("/")}?ref=${ref}`,
        ),
      );
    const result = {
      baseSha: comparison.baseSha,
      headSha: head,
      behind: comparison.behind,
      ...inspectDependencyDiff(
        comparison.files,
        contents(comparison.baseSha),
        contents(head),
      ),
    };
    diffs.set(key, result);
    return result;
  }
  const pull = (number) => {
    const pr = api("pulls/" + number);
    trustedPr(pr, number);
    return pr;
  };
  function inspect(number) {
    const pr = pull(number);
    const base = pr.merged
      ? api("git/commits/" + pr.merge_commit_sha).parents[0].sha
      : api("git/ref/heads/main").object.sha;
    return { number, pr, main: base, ...diff(base, pr.head.sha) };
  }
  function verification(item) {
    const { pr, number, headSha, behind, main } = item;
    if (!pr.merged && (behind !== 0 || pr.mergeable_state === "dirty"))
      return {
        state: "wait",
        reason: "Waiting for Dependabot to rebuild on the current main",
      };
    if (!pr.merged) checkProtection(api("rules/branches/main"));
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
    if (gate.state !== "ready") return gate;
    const key = gate.runId + ":" + gate.attempt;
    if (!reports.has(key))
      reports.set(key, evidence(number, headSha, gate, api, gh));
    const proof = reports.get(key);
    if (!pr.merged && proof.baseSha && proof.baseSha !== main)
      return {
        ...gate,
        state: "wait",
        reason: "The evidence was produced on an older base",
      };
    if (!pr.merged && (!pr.mergeable || pr.mergeable_state !== "clean"))
      return {
        ...gate,
        state: "wait",
        reason: "GitHub merge state " + pr.mergeable_state,
      };
    return { ...gate, proof };
  }
  function readiness(item) {
    if (!item.pr.merged) return verification(item);
    const link =
      "https://github.com/" + repository + "/pull/" + item.number + "/checks";
    try {
      const past = verification(item);
      return {
        ...past,
        state: "merged",
        verification: past.state === "ready" ? "success" : "unconfirmed",
        url: past.url ?? link,
        reason:
          past.state === "ready"
            ? "Historical required workflow passed"
            : "Already merged. Historical verification is unconfirmed: " +
              past.reason,
      };
    } catch (error) {
      return {
        state: "merged",
        verification: "unconfirmed",
        url: link,
        reason:
          "Already merged. Historical verification is unconfirmed: " +
          error.message,
      };
    }
  }
  return {
    diff,
    inspect,
    readiness,
    merge(item) {
      const current = pull(item.number);
      if (current.merged) return;
      if (
        current.head.sha !== item.headSha ||
        api("git/ref/heads/main").object.sha !== item.main ||
        current.mergeable !== true ||
        current.mergeable_state !== "clean"
      )
        return;
      checkProtection(api("rules/branches/main"));
      gh(
        "pr",
        "merge",
        String(item.number),
        "--repo",
        repo,
        "--squash",
        "--match-head-commit",
        item.headSha,
      );
    },
    finish(number) {
      finishTask(String(number), {
        apply: true,
        log: (message) => console.error(message),
      });
    },
    handoff(item, gate) {
      const marker = `<!-- retrosoc-dependency-batch:v1:${item.number}:${item.pr.merge_commit_sha} -->`;
      const viewer = gh(
        "api",
        "--hostname",
        "github.com",
        "user",
        "--jq",
        ".login",
      ).trim();
      const pages = api(
        "issues/" + item.number + "/comments?per_page=100",
        "--paginate",
        "--slurp",
      );
      if (
        pages
          .flat()
          .some((c) => c.user?.login === viewer && c.body?.includes(marker))
      )
        return;
      const body = [
        "### Dependency merge handoff",
        "",
        ...item.changes.map(
          (c) => `- ${c.path} · ${c.dependency} · ${c.from} → ${c.to}`,
        ),
        "",
        `PR head ${item.headSha}. Squash commit ${item.pr.merge_commit_sha}.`,
        gate.proof?.testedSha
          ? "Checked-out SHA " + gate.proof.testedSha + "."
          : "The workflow summary records the checked-out revision where available.",
        gate.url
          ? `[GitHub Actions run](${gate.url}) · ${gate.reason}.`
          : gate.reason,
        "",
        "Full dependency verification runs fixture doctor, fast checks, Git workflow tests, both production builds and the HTTP and compiled-event smoke checks. See the linked jobs for their actual outcomes. Hosted deployment has separate evidence.",
        "",
        "The merged-task audit verified main and the topic refs. Recovery uses a revert of this squash with its dependency files and a fresh full verification.",
        "",
        marker,
        "",
      ].join("\n");
      scratch((dir) => {
        const file = join(dir, "handoff.md");
        writeFileSync(file, body);
        gh(
          "pr",
          "comment",
          String(item.number),
          "--repo",
          repo,
          "--body-file",
          file,
        );
      });
    },
  };
}
