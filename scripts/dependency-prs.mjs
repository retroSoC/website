import { readFileSync } from "node:fs";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual as equal, parseArgs } from "node:util";
import {
  checkOrigin,
  githubClient,
  repository,
} from "./ci/dependency-github.mjs";
import { withWriter } from "./ci/writer-lock.mjs";
import { matchesRebase } from "./ci/dependency-intent.mjs";

function receipt(item) {
  const { number, baseSha, headSha, changes, lockfileSha256 } = item;
  return { number, baseSha, headSha, changes, lockfileSha256 };
}

function validateApproval(approval, numbers, client) {
  if (
    approval?.schemaVersion !== 1 ||
    approval.repository !== repository ||
    approval.base !== "main" ||
    !Array.isArray(approval.pullRequests) ||
    !equal(
      approval.pullRequests.map((p) => p.number),
      numbers,
    )
  )
    throw new Error(
      "The saved approval must name this repository, main and exactly these PRs in this order.",
    );
  return approval.pullRequests.map((entry) => {
    const original = {
      number: entry.number,
      ...client.diff(entry.baseSha, entry.headSha),
    };
    if (!equal(receipt(original), entry))
      throw new Error(
        "Saved approval differs from the reviewed immutable diff for #" +
          entry.number,
      );
    return original;
  });
}

function checkIntent(original, current) {
  const direct = (item) =>
    item.changes.filter((change) => change.path !== "pnpm-lock.yaml");
  const extra = current.changes.filter(
    (change) => change.path === "pnpm-lock.yaml",
  );
  if (
    !equal(direct(original), direct(current)) ||
    extra.some(
      (change) => !original.changes.some((approved) => equal(change, approved)),
    ) ||
    ((original.headSha !== current.headSha ||
      original.baseSha !== current.baseSha) &&
      !matchesRebase(original.lock, current.lock))
  )
    throw new Error(
      `#${current.number} changed beyond its approved dependency or lock delta. Return it to the maintainer.`,
    );
}

export async function integrate(
  numbers,
  {
    client,
    approval,
    apply = false,
    timeout = 600,
    now = Date.now,
    sleep = delay,
    log = (line) => console.error(line),
    confirmImmediately = false,
  },
) {
  if (
    !numbers.length ||
    new Set(numbers).size !== numbers.length ||
    numbers.some((n) => !Number.isSafeInteger(n) || n < 1)
  )
    throw new Error("Name one or more distinct positive PR numbers.");
  if (!Number.isSafeInteger(timeout) || timeout <= 0)
    throw new Error("--timeout must be a positive number of seconds.");
  if (apply && !approval)
    throw new Error(
      "--apply requires the saved report covered by this batch authorization.",
    );
  const originals = approval
    ? validateApproval(approval, numbers, client)
    : null;
  const items = numbers.map((n, i) => {
    const item = client.inspect(n);
    if (originals) checkIntent(originals[i], item);
    return item;
  });
  if (!apply) {
    return {
      approval: approval ?? {
        schemaVersion: 1,
        repository,
        base: "main",
        pullRequests: items.map(receipt),
      },
      observations: items.map((item) => ({
        number: item.number,
        merged: item.pr.merged,
        diffUrl: `https://github.com/${repository}/compare/${item.baseSha}...${item.headSha}`,
        group: client.groupObservation?.(item) ?? null,
        ...client.readiness(item),
      })),
    };
  }
  const deadline = now() + timeout * 1000;
  const completed = [];
  for (const [i, number] of numbers.entries()) {
    let previous = "";
    let admitted = false;
    let submitted = false;
    let confirmed;
    const processingStarted = now();
    const startingReads = client.readCount?.();
    for (;;) {
      if (now() >= deadline)
        throw new Error(
          `Timed out at #${number}. Resume with the same approval. Completed: ${completed.map((c) => c.number).join(", ") || "none"}.`,
        );
      const current = client.inspect(number, confirmed);
      checkIntent(originals[i], current);
      if (!admitted && !current.pr.merged) {
        admitted = Boolean(client.receipt(current, "at-head"));
        if (!admitted) {
          await sleep(Math.min(10000, Math.max(0, deadline - now())));
          continue;
        }
      }
      const gate = client.readiness(current);
      const status = `#${number} ${current.headSha} · ${gate.reason}`;
      if (status !== previous) log(status);
      previous = status;
      if (gate.state === "stop")
        throw new Error(status + (gate.url ? " " + gate.url : ""));
      if (gate.state === "merged" && current.pr.merged) {
        const confirmation =
          submitted && startingReads !== undefined
            ? {
                strategy: confirmImmediately ? "immediate" : "poll",
                processingToConfirmedMs: now() - processingStarted,
                githubReadCommands: client.readCount() - startingReads,
              }
            : null;
        client.finish(number);
        client.receipt(current, "merged", gate);
        completed.push({
          number,
          headSha: current.headSha,
          mergeSha: current.pr.merge_commit_sha,
          run: gate.url,
          confirmation,
        });
        break;
      }
      if (gate.state === "ready" && !submitted) {
        submitted = Boolean(client.merge(current));
        if (submitted && confirmImmediately) {
          try {
            confirmed = client.confirmMerged(number);
          } catch {
            log(
              `#${number} initial merge confirmation was unavailable. Waiting to recheck.`,
            );
          }
          if (confirmed) continue;
        }
      }
      await sleep(Math.min(10000, Math.max(0, deadline - now())));
    }
  }
  return { repository, base: "main", completed };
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
        approval: { type: "string" },
        timeout: { type: "string" },
        "confirm-merge-immediately": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
    if (values.help) {
      console.log(
        "node scripts/dependency-prs.mjs <pr...> [--approval <saved-report.json>] [--apply] [--timeout <seconds>] [--confirm-merge-immediately]\nThe default prints a read-only JSON report. Apply requires current maintainer authorization.",
      );
    } else {
      if (positionals.some((n) => !/^[1-9]\d*$/.test(n)))
        throw new Error("Expected positive PR numbers.");
      checkOrigin(values.apply);
      const saved = values.approval
        ? JSON.parse(
            readFileSync(values.approval, "utf8").replace(/^\uFEFF/, ""),
          )
        : undefined;
      if (values.approval && !saved?.approval)
        throw new Error(
          "Expected the original JSON report with its approval object.",
        );
      const execute = () =>
        integrate(positionals.map(Number), {
          client: githubClient(),
          approval: saved?.approval,
          apply: values.apply,
          timeout: values.timeout === undefined ? 600 : Number(values.timeout),
          confirmImmediately: values["confirm-merge-immediately"],
        });
      console.log(
        JSON.stringify(
          await (values.apply ? withWriter(execute) : execute()),
          null,
          2,
        ),
      );
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
