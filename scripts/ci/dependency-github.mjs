import { finishMergedTask } from "../finish-merged-task.mjs";
import { inspectDependencyDiff } from "./dependency-intent.mjs";
import { groupObservation } from "./dependency-groups.mjs";

import { githubApi, githubCli, repository } from "./github.mjs";
import { createPrVerification, mergeProof } from "./pr-verification.mjs";
import { recordPrReceipt } from "./pr-receipt.mjs";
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
  request = githubApi,
  invoke = githubCli,
  finishTask = finishMergedTask,
} = {}) {
  let reads = 0;
  const api = (path, ...args) => {
    const method = args.indexOf("--method");
    if (method === -1 || args[method + 1] === "GET") reads++;
    return request(path, ...args);
  };
  const gh = (...args) => {
    if (
      args[0] === "api" ||
      args[0] === "run" ||
      (args[0] === "pr" && args[1] === "checks")
    )
      reads++;
    return invoke(...args);
  };
  const diffs = new Map();
  const verify = createPrVerification({ request: api, invoke: gh });
  let viewer;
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
  function inspect(number, confirmed) {
    const pr = confirmed ?? pull(number);
    if (confirmed) trustedPr(pr, number);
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
    readCount: () => reads,
    confirmMerged(number) {
      const pr = pull(number);
      return pr.merged ? pr : undefined;
    },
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
      return true;
    },
    finish(number) {
      finishTask(String(number), {
        apply: true,
        log: (message) => console.error(message),
      });
    },
    receipt(item, phase, gate) {
      if (phase === "at-head") {
        const current = pull(item.number);
        if (current.merged || current.head.sha !== item.headSha) return null;
      }
      viewer ??= gh(
        "api",
        "--hostname",
        "github.com",
        "user",
        "--jq",
        ".login",
      ).trim();
      const details = gate
        ? [
            ...item.changes.map(
              (change) =>
                `- ${change.path} · ${change.dependency} · ${change.from} → ${change.to}`,
            ),
            "",
            gate.proof?.testedSha
              ? "Checked-out SHA " + gate.proof.testedSha + "."
              : "The workflow summary records the checked-out revision where available.",
            gate.reason + ".",
            "",
            "The merged-task audit verified main and the topic refs. Recovery uses a revert of this squash and a fresh full verification.",
          ]
        : [];
      return recordPrReceipt(
        {
          repo: repository,
          number: item.number,
          mode: "automatic",
          phase,
          headSha: item.headSha,
          mergeSha: item.pr.merged ? item.pr.merge_commit_sha : null,
          runUrl: gate?.url ?? null,
          kind: "dependency",
          details,
        },
        { api, viewer },
      );
    },
  };
}
