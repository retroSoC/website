import { githubApi, githubCli, repository } from "./github.mjs";
import { createPrVerification, checkProtection } from "./pr-verification.mjs";
import { recordPrReceipt } from "./pr-receipt.mjs";
import {
  githubClient as dependencyClient,
  trustedPr as trustedDependency,
} from "./dependency-github.mjs";
import { integrate as integrateDependencies } from "../dependency-prs.mjs";
import { finishOrderedItem } from "./ordered-state.mjs";

const validSha = (s) => typeof s === "string" && /^[a-f0-9]{40}$/.test(s);
const link = (number) => "https://github.com/" + repository + "/pull/" + number;

function identity(pr, number) {
  if (
    pr.number !== number ||
    pr.base?.repo?.full_name !== repository ||
    pr.head?.repo?.full_name !== repository ||
    pr.base.ref !== "main" ||
    !(pr.merged || pr.state === "open") ||
    !pr.user?.login ||
    !pr.head.ref ||
    pr.head.ref === "main" ||
    !validSha(pr.head.sha) ||
    (pr.merged && !validSha(pr.merge_commit_sha))
  )
    throw new Error(
      "Expected a same-repository PR targeting main: " + link(number),
    );
  if (pr.user.type === "Bot" || pr.head.ref.startsWith("dependabot/")) {
    trustedDependency(pr, number);
    return "dependency";
  }
  if (pr.user.type !== "User")
    throw new Error("Unrecognized engineering PR author for #" + number);
  return "engineering";
}

export function orderedGithub({
  request = githubApi,
  invoke = githubCli,
  primary,
  finish = finishOrderedItem,
  receipt = recordPrReceipt,
} = {}) {
  const verify = createPrVerification({ request, invoke });
  const get = (n) => request("pulls/" + n);
  const mainHead = () => {
    const result = request("git/ref/heads/main").object?.sha;
    if (!validSha(result))
      throw new Error("Cannot read the immutable main SHA.");
    return result;
  };
  let viewer;
  function inspect(number) {
    const pr = get(number);
    const kind = identity(pr, number);
    const main = mainHead();
    const headSha = pr.head.sha;
    const behind = pr.merged
      ? 0
      : request(
          `compare/${main}...${headSha}?per_page=1`,
          "--jq",
          ".behind_by",
        );
    if (!Number.isSafeInteger(behind) || behind < 0)
      throw new Error("Cannot compare the PR head with main.");
    return { number, pr, kind, headSha, main, behind };
  }
  function stillCurrent(item, requireClean = false) {
    const fresh = get(item.number);
    identity(fresh, item.number);
    return (
      !fresh.merged &&
      !fresh.draft &&
      (!requireClean ||
        (fresh.mergeable === true && fresh.mergeable_state === "clean")) &&
      fresh.head.ref === item.pr.head.ref &&
      fresh.user.login === item.pr.user.login &&
      fresh.head.sha === item.headSha &&
      mainHead() === item.main
    );
  }
  const client = {
    inspect,
    gate(item) {
      if (item.pr.merged) {
        let mergedBase = null;
        // A completed PR can be reconciled after its Actions logs have expired.
        try {
          mergedBase = request("git/commits/" + item.pr.merge_commit_sha)
            .parents[0]?.sha;
          const past = verify(
            { ...item, main: mergedBase },
            { historical: true },
          );
          if (
            past.state === "ready" &&
            (!past.proof?.baseSha || past.proof.baseSha === mergedBase)
          )
            return {
              ...past,
              state: "merged",
              verification: "success",
              mergedBase,
              reason: "GitHub confirmed the merge and historical verification",
            };
          if (past.runId)
            return {
              ...past,
              state: "merged",
              verification: "unconfirmed",
              mergedBase,
              reason: "Historical verification was not confirmed",
            };
        } catch {
          /* The merge itself is authoritative. */
        }
        return {
          state: "merged",
          verification: "unavailable",
          mergedBase,
          reason:
            "GitHub confirmed the merge. Historical verification is unavailable.",
          url: link(item.number) + "/checks",
        };
      }
      if (item.pr.draft)
        return {
          state: "hold",
          reason: "Draft PR. Wait for the maintainer to release it.",
          url: link(item.number),
        };
      if (item.kind === "dependency")
        return {
          state: "dependency",
          reason: "Use the saved semantic dependency approval.",
          url: link(item.number),
        };
      if (item.pr.mergeable === false || item.pr.mergeable_state === "dirty")
        return {
          state: "repair",
          reason: "Resolve the merge conflict on this PR's worktree.",
          url: link(item.number),
        };
      if (item.behind)
        return {
          state: "sync",
          reason: "The head is behind the current main.",
          url: link(item.number),
        };
      return verify(item);
    },
    syncTree(item) {
      if (!validSha(item.pr.merge_commit_sha)) return null;
      const merge = request("git/commits/" + item.pr.merge_commit_sha);
      if (
        merge.parents?.length !== 2 ||
        merge.parents[0].sha !== item.main ||
        merge.parents[1].sha !== item.headSha ||
        !validSha(merge.tree?.sha)
      )
        return null;
      return merge.tree.sha;
    },
    update(item) {
      if (!stillCurrent(item)) return;
      checkProtection(request("rules/branches/main"));
      request(
        "pulls/" + item.number + "/update-branch",
        "--method",
        "PUT",
        "-f",
        "expected_head_sha=" + item.headSha,
      );
    },
    matchesSync(item, pending) {
      const change = request("git/commits/" + item.headSha);
      return (
        change.parents?.length === 2 &&
        change.parents[0].sha === pending.from &&
        change.parents[1].sha === pending.base &&
        change.tree?.sha === pending.tree
      );
    },
    merge(item, expectedGate, beforeSend) {
      const live = inspect(item.number);
      if (
        live.pr.merged ||
        live.pr.draft ||
        live.main !== item.main ||
        live.headSha !== item.headSha ||
        live.pr.head.ref !== item.pr.head.ref ||
        live.pr.user.login !== item.pr.user.login
      )
        return;
      const gate = client.gate(live);
      if (
        gate.state !== "ready" ||
        gate.runId !== expectedGate.runId ||
        gate.attempt !== expectedGate.attempt ||
        gate.proof?.testedSha !== expectedGate.proof?.testedSha ||
        !stillCurrent(live, true)
      )
        return;
      beforeSend(gate);
      invoke(
        "pr",
        "merge",
        String(item.number),
        "--repo",
        "github.com/" + repository,
        "--squash",
        "--match-head-commit",
        item.headSha,
      );
    },
    receipt(item, phase, url) {
      if (phase === "at-head") {
        const current = get(item.number);
        identity(current, item.number);
        if (
          current.merged ||
          current.draft ||
          current.head.sha !== item.headSha
        )
          return null;
      }
      viewer ??= invoke(
        "api",
        "--hostname",
        "github.com",
        "user",
        "--jq",
        ".login",
      ).trim();
      return receipt(
        {
          repo: repository,
          number: item.number,
          mode: "automatic",
          phase,
          headSha: item.headSha,
          mergeSha: item.pr.merged ? item.pr.merge_commit_sha : null,
          runUrl: url ?? null,
        },
        { api: request, viewer },
      );
    },
    finish(item, heads, mergedTopics) {
      return finish(item, heads, primary, mergedTopics);
    },
    async dependency(item, saved, timeout, batch) {
      const entry = saved.pullRequests.find((pr) => pr.number === item.number);
      const deps = dependencyClient({
        request,
        invoke,
        finishTask: (number) => {
          const done = inspect(Number(number));
          return finish(done, [entry.headSha, done.headSha], primary, [
            ...batch,
            {
              branch: done.pr.head.ref,
              heads: [entry.headSha, done.headSha],
              mergeSha: done.pr.merge_commit_sha,
            },
          ]);
        },
      });
      return integrateDependencies([item.number], {
        client: deps,
        apply: true,
        approval: { ...saved, pullRequests: [entry] },
        timeout,
      });
    },
  };
  return client;
}
