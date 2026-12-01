import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { finishMergedTask } from "../finish-merged-task.mjs";
import { inspectDependencyDiff } from "./dependency-intent.mjs";
import { groupObservation } from "./dependency-groups.mjs";

import { githubApi, githubCli, repository } from "./github.mjs";
import { createPrVerification, mergeProof } from "./pr-verification.mjs";
import { successProof } from "./verification-record.mjs";
export { checkOrigin, repository } from "./github.mjs";
export { checkProtection, trustedGate } from "./pr-verification.mjs";

const repo = "github.com/" + repository;
const sha = /^[a-f0-9]{40}$/;
const endpoint = (path) => `repos/${repository}/${path}`;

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

function scratch(fn) {
  const dir = mkdtempSync(join(tmpdir(), "retrosoc-pr-evidence-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { force: true, recursive: true, maxRetries: 3 });
  }
}

// Keep the dependency API and its full-scope requirement for existing callers.
export function selectEvidence(data, number, head, gate) {
  return successProof(
    data,
    {
      repository,
      pullRequest: number,
      headSha: head,
      runId: gate.runId,
      attempt: gate.attempt,
      runUrl: gate.url,
    },
    "full",
  );
}

export function logEvidence(log, number, head, gate) {
  return mergeProof(log, number, head, gate, "full");
}

export function githubClient({
  request: api = githubApi,
  invoke: gh = githubCli,
  finishTask = finishMergedTask,
} = {}) {
  const diffs = new Map();
  const verify = createPrVerification({ request: api, invoke: gh });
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
    if (
      !item.pr.merged &&
      (item.behind !== 0 || item.pr.mergeable_state === "dirty")
    )
      return {
        state: "wait",
        reason: "Waiting for Dependabot to rebuild on the current main",
      };
    return verify(item, { requiredScope: "full", historical: item.pr.merged });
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
    groupObservation(item) {
      return groupObservation(item, { api, gh, repo: repository });
    },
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
      const gate = verification({ ...item, pr: current });
      if (gate.state === "stop")
        throw new Error(gate.reason + (gate.url ? " " + gate.url : ""));
      if (gate.state !== "ready") return;
      const latest = pull(item.number);
      if (
        latest.merged ||
        latest.head.sha !== item.headSha ||
        latest.mergeable !== true ||
        latest.mergeable_state !== "clean" ||
        api("git/ref/heads/main").object.sha !== item.main
      )
        return;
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
