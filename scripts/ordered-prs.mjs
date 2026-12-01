import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { checkOrigin, repository } from "./ci/github.mjs";
import { orderedGithub } from "./ci/ordered-github.mjs";
import { primaryCheckout, queueStore } from "./ci/ordered-state.mjs";
import { withWriter } from "./ci/writer-lock.mjs";

const sha = (s) => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const repairCommand =
  "node scripts/verify-change.mjs --plan --base origin/main";

function queueOrder(numbers, asGiven) {
  if (
    !numbers.length ||
    !numbers.every(positive) ||
    new Set(numbers).size !== numbers.length
  )
    throw new Error("Name one or more distinct positive PR numbers.");
  return asGiven ? [...numbers] : [...numbers].sort((a, b) => a - b);
}

function validateCheckpoint(state) {
  if (!state) return;
  if (
    state.schemaVersion !== 1 ||
    state.repository !== repository ||
    state.base !== "main" ||
    !Array.isArray(state.items) ||
    !Array.isArray(state.order) ||
    !isDeepStrictEqual(
      queueOrder(state.order, true),
      state.items.map((i) => i.number),
    ) ||
    !state.items.every(
      (i) =>
        typeof i.branch === "string" &&
        typeof i.author === "string" &&
        ["engineering", "dependency"].includes(i.kind) &&
        Array.isArray(i.heads) &&
        i.heads.length &&
        i.heads.every(sha) &&
        (!i.proof ||
          (sha(i.proof.base) &&
            i.proof.head === i.heads.at(-1) &&
            sha(i.proof.testedSha) &&
            positive(i.proof.runId) &&
            positive(i.proof.attempt) &&
            i.proof.url ===
              "https://github.com/" +
                repository +
                "/actions/runs/" +
                i.proof.runId +
                "/attempts/" +
                i.proof.attempt)) &&
        (i.mergeSubmitted === undefined ||
          (i.mergeSubmitted === true && i.proof)) &&
        (!i.mergeSha || sha(i.mergeSha)) &&
        (!i.cleaned || sha(i.mergeSha)) &&
        (!i.sync ||
          ([i.sync.from, i.sync.base, i.sync.tree].every(sha) &&
            Number.isFinite(i.sync.requestedAt))),
    ) ||
    (state.current !== null && !state.order.includes(state.current)) ||
    (state.next === "complete" &&
      (state.current !== null || !state.items.every((i) => i.cleaned)))
  )
    throw new Error(
      "The local queue checkpoint is invalid. Preserve it for inspection.",
    );
}

function initialItem(item) {
  return {
    number: item.number,
    kind: item.kind,
    branch: item.pr.head.ref,
    author: item.pr.user.login,
    heads: [item.headSha],
  };
}

function checkDependencyApproval(saved, state) {
  if (!saved) return;
  const numbers = state.items
    .filter((i) => i.kind === "dependency")
    .map((i) => i.number);
  if (
    !numbers.length ||
    saved.schemaVersion !== 1 ||
    saved.repository !== repository ||
    saved.base !== "main" ||
    !Array.isArray(saved.pullRequests) ||
    !isDeepStrictEqual(
      saved.pullRequests.map((p) => p.number),
      numbers,
    )
  )
    throw new Error(
      "The original dependency approval must cover exactly the dependency PRs in queue order.",
    );
  const digest = createHash("sha256")
    .update(JSON.stringify(saved))
    .digest("hex");
  if (
    state.dependencyApprovalDigest &&
    digest !== state.dependencyApprovalDigest
  )
    throw new Error("Resume with the original dependency approval.");
  state.dependencyApprovalDigest = digest;
}

function verifyItem(item, row) {
  if (
    item.number !== row.number ||
    item.kind !== row.kind ||
    item.pr.user.login !== row.author ||
    item.pr.head.ref !== row.branch ||
    (row.mergeSha &&
      (!item.pr.merged || item.pr.merge_commit_sha !== row.mergeSha))
  )
    throw new Error(
      "PR #" +
        row.number +
        " has changed identity. Preserve the queue for maintainer review.",
    );
}

export async function runOrdered(
  numbers,
  {
    client,
    store,
    apply = false,
    asGiven = false,
    acceptHead,
    dependencyApproval,
    timeout = 600,
    now = Date.now,
    sleep = delay,
  },
) {
  const order = queueOrder(numbers, asGiven);
  if (!positive(timeout))
    throw new Error("--timeout must be a positive number of seconds.");
  const saved = store.read();
  validateCheckpoint(saved);
  const sameOrder = isDeepStrictEqual(saved?.order, order);
  if (apply && saved && !sameOrder && saved.next !== "complete")
    throw new Error(
      "An existing queue is active at " +
        store.path +
        ". Resume its order: " +
        saved.order.join(" "),
    );
  const prior = sameOrder ? saved : null;
  if (
    acceptHead &&
    (!apply ||
      !sha(acceptHead) ||
      !prior?.current ||
      prior.items.find((row) => row.number === prior.current)?.kind !==
        "engineering")
  )
    throw new Error(
      "--accept-head requires a current paused repair and its inspected full head SHA.",
    );
  const acceptFor = acceptHead ? prior.current : null;
  let confirmation = acceptHead;
  const inspected = !apply || !prior ? order.map((n) => client.inspect(n)) : [];
  const state = prior ?? {
    schemaVersion: 1,
    repository,
    base: "main",
    order,
    items: inspected.map(initialItem),
    current: null,
    next: "start",
  };
  inspected.forEach((item, i) => verifyItem(item, state.items[i]));
  checkDependencyApproval(dependencyApproval, state);
  const report = (status, details = {}) => ({
    repository,
    base: "main",
    order,
    status,
    current: state.current,
    completed: state.items
      .filter((i) => i.mergeSha)
      .map((i) => ({ number: i.number, mergeSha: i.mergeSha })),
    ...details,
  });

  if (!apply) {
    const front = inspected.find((i) => !i.pr.merged)?.number ?? null;
    return report("read-only", {
      current: prior?.current ?? front,
      checkpoint: saved
        ? { order: saved.order, current: saved.current, next: saved.next }
        : null,
      observations: inspected.map((item, i) => {
        const row = state.items[i];
        const changed =
          prior &&
          item.kind === "engineering" &&
          item.headSha !== row.heads.at(-1);
        const gate =
          changed && !(row.sync && client.matchesSync(item, row.sync))
            ? {
                state: "inspect-head",
                reason:
                  "Review the new head against the registered task before resuming.",
              }
            : client.gate(item);
        return {
          number: item.number,
          kind: item.kind,
          branch: item.pr.head.ref,
          baseSha: item.main,
          headSha: item.headSha,
          merged: item.pr.merged,
          mergeSha: item.pr.merged ? item.pr.merge_commit_sha : null,
          queued: !item.pr.merged && front !== item.number,
          registeredHead: prior ? row.heads.at(-1) : null,
          gate,
        };
      }),
    });
  }

  let lastSaved = prior ? JSON.stringify(saved) : "";
  function save(next, row, item) {
    state.current = row?.number ?? null;
    state.next = next;
    if (item) {
      row.observedBase = item.main;
      row.observedHead = item.headSha;
    }
    const snapshot = JSON.stringify(state);
    if (snapshot !== lastSaved) {
      store.save(state);
      lastSaved = snapshot;
    }
  }
  function pause(status, row, item, reason, details = {}) {
    save(status, row, item);
    return report(status, {
      reason,
      branch: item.pr.head.ref,
      headSha: item.headSha,
      baseSha: item.main,
      ...details,
    });
  }
  if (!prior) save("start", state.items[0], inspected[0]);
  const deadline = now() + timeout * 1000;
  const wait = () => sleep(Math.min(10000, Math.max(0, deadline - now())));
  for (const row of state.items) {
    let observedMerge;
    for (;;) {
      const item = observedMerge ?? client.inspect(row.number);
      observedMerge = undefined;
      verifyItem(item, row);
      const original = row.heads.at(-1);
      if (row.kind === "dependency") {
        if (row.cleaned && item.pr.merged) break;
        if (!dependencyApproval)
          return pause(
            "dependency-approval",
            row,
            item,
            "Supply the dependency skill's existing saved semantic approval for this batch.",
            {
              command:
                "node scripts/dependency-prs.mjs " +
                state.items
                  .filter((i) => i.kind === "dependency")
                  .map((i) => i.number)
                  .join(" "),
            },
          );
        save("dependency", row, item);
        if (!item.pr.merged && now() >= deadline)
          return pause(
            "timeout",
            row,
            item,
            "Resume the same batch to recheck GitHub.",
          );
        await client.dependency(
          item,
          dependencyApproval,
          Math.max(1, Math.ceil((deadline - now()) / 1000)),
          state.items,
        );
        const done = client.inspect(row.number);
        verifyItem(done, row);
        if (!done.pr.merged)
          throw new Error(
            "Dependency integration returned before GitHub confirmed its merge.",
          );
        row.mergeSha = done.pr.merge_commit_sha;
        row.cleaned = true;
        save("advance", row, done);
        break;
      }

      let reviewedRepair = false;
      if (confirmation && row.number === acceptFor) {
        if (confirmation !== item.headSha)
          return pause(
            "inspect-head",
            row,
            item,
            "The requested repair head is no longer current.",
            { previousHead: original },
          );
        reviewedRepair = true;
        confirmation = null;
      }
      if (item.headSha !== original) {
        const synchronized = row.sync && client.matchesSync(item, row.sync);
        if (!synchronized && !reviewedRepair)
          return pause(
            "inspect-head",
            row,
            item,
            "Inspect this change against the task card before registering its head.",
            {
              previousHead: original,
              diffUrl:
                "https://github.com/" +
                repository +
                "/compare/" +
                original +
                "..." +
                item.headSha,
              command:
                "Resume the same ordered batch with --apply --accept-head " +
                item.headSha,
            },
          );
        row.heads.push(item.headSha);
        delete row.sync;
        delete row.proof;
        delete row.mergeSubmitted;
        save("inspect", row, item);
      }
      if (item.pr.merged) {
        if (!row.mergeSha) {
          save("merged-receipt", row, item);
          const past = client.gate(item);
          const savedProof = row.proof;
          const sameVerifiedSource =
            savedProof &&
            savedProof.head === item.headSha &&
            savedProof.base === past.mergedBase;
          let evidence =
            "https://github.com/" +
            repository +
            "/pull/" +
            item.number +
            "/checks";
          if (past.verification === "success") evidence = past.url;
          else if (past.verification === "unavailable" && sameVerifiedSource)
            evidence = savedProof.url;
          client.receipt(item, "merged", evidence);
          row.mergeSha = item.pr.merge_commit_sha;
          delete row.mergeSubmitted;
          save("advance", row, item);
        }
        break;
      }
      if (!row.admitted) {
        if (item.pr.draft)
          return pause("hold", row, item, "This PR is a draft.");
        save("admit", row, item);
        if (!client.receipt(item, "at-head")) {
          if (now() >= deadline)
            return pause(
              "timeout",
              row,
              item,
              "The PR changed before queue admission.",
            );
          await wait();
          continue;
        }
        row.admitted = true;
        save("inspect", row, item);
      }
      if (row.mergeSubmitted) {
        if (now() >= deadline)
          return pause(
            "timeout",
            row,
            item,
            "GitHub accepted the merge. Resume the same batch to confirm it.",
          );
        save("confirm-merge", row, item);
        await wait();
        continue;
      }
      if (now() >= deadline)
        return pause(
          "timeout",
          row,
          item,
          "Resume the same batch to recheck GitHub.",
        );
      const gate = client.gate(item);
      delete row.proof;
      if (["stop", "repair", "hold"].includes(gate.state))
        return pause(
          gate.state === "hold" ? "hold" : "repair",
          row,
          item,
          gate.reason,
          {
            url: gate.url,
            command: gate.runId
              ? "gh run view " +
                gate.runId +
                " --repo " +
                repository +
                " --attempt " +
                gate.attempt +
                " --log-failed"
              : repairCommand,
            verifyCommand: "node scripts/verify-change.mjs --base origin/main",
          },
        );
      if (gate.state === "sync") {
        if (
          !row.sync ||
          row.sync.from !== original ||
          row.sync.base !== item.main ||
          now() - row.sync.requestedAt >= 60000
        ) {
          const tree = client.syncTree(item);
          if (tree) {
            row.sync = {
              from: original,
              base: item.main,
              tree,
              requestedAt: now(),
            };
            save("update-branch", row, item);
            client.update(item);
          } else save("wait-for-mergeability", row, item);
        }
      } else if (gate.state === "ready") {
        save("check-for-merge", row, item);
        const submitted = client.merge(item, gate, (fresh) => {
          row.proof = {
            base: item.main,
            head: item.headSha,
            runId: fresh.runId,
            attempt: fresh.attempt,
            testedSha: fresh.proof.testedSha,
            url: fresh.url,
          };
          save("merge", row, item);
        });
        if (submitted) {
          row.mergeSubmitted = true;
          save("confirm-merge", row, item);
          const observed = client.inspect(row.number);
          if (observed.pr.merged) {
            observedMerge = observed;
            continue;
          }
        }
      } else if (gate.state === "wait") save("wait", row, item);
      else throw new Error("Unsupported GitHub gate state: " + gate.state);
      await wait();
    }
  }
  for (const row of state.items) {
    if (row.cleaned) continue;
    const item = client.inspect(row.number);
    verifyItem(item, row);
    if (
      !item.pr.merged ||
      item.pr.merge_commit_sha !== row.mergeSha ||
      item.headSha !== row.heads.at(-1)
    )
      throw new Error(
        "The recorded merge no longer matches GitHub for #" + row.number,
      );
    save("cleanup", row, item);
    client.finish(item, row.heads, state.items);
    row.cleaned = true;
    save("cleanup", row, item);
  }
  save("complete", null);
  return report("complete");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        apply: { type: "boolean" },
        "as-given": { type: "boolean" },
        "accept-head": { type: "string" },
        "dependency-approval": { type: "string" },
        timeout: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
    if (values.help)
      console.log(
        "node scripts/ordered-prs.mjs <pr...> [--apply] [--as-given] [--accept-head <SHA>] [--dependency-approval <file>] [--timeout <seconds>]",
      );
    else {
      if (positionals.some((p) => !/^[1-9]\d*$/.test(p)))
        throw new Error("Expected positive PR numbers.");
      checkOrigin(Boolean(values.apply), { primary: false });
      const store = queueStore(process.cwd());
      const primary = primaryCheckout(process.cwd());
      const approval = values["dependency-approval"]
        ? JSON.parse(
            readFileSync(values["dependency-approval"], "utf8").replace(
              /^\uFEFF/,
              "",
            ),
          ).approval
        : null;
      if (values["dependency-approval"] && !approval)
        throw new Error(
          "Expected the original dependency report with an approval object.",
        );
      const execute = () =>
        runOrdered(positionals.map(Number), {
          client: orderedGithub({ primary }),
          store,
          apply: values.apply,
          asGiven: values["as-given"],
          acceptHead: values["accept-head"],
          dependencyApproval: approval,
          timeout: values.timeout === undefined ? 600 : Number(values.timeout),
        });
      if (values.apply) process.chdir(primary);
      const result = await (values.apply ? withWriter(execute) : execute());
      console.log(JSON.stringify(result, null, 2));
      if (values.apply && result.status !== "complete") process.exitCode = 2;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
