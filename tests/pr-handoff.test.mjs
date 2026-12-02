import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  recordPrReceipt,
  readRecordedReceipt,
  receiptMarker,
} from "../scripts/ci/pr-receipt.mjs";
import { handoff, reviewTotals } from "../scripts/ci/review-data.mjs";

const repo = "retroSoC/website",
  number = 23,
  viewer = "maintainer",
  headSha = "a".repeat(40),
  mergeSha = "b".repeat(40);
const timestamp = (s) => "2026-12-01T12:00:" + String(s).padStart(2, "0") + "Z";
const pr = {
  number,
  base: { repo: { full_name: repo } },
  user: { login: "agent" },
  html_url: "https://github.com/" + repo + "/pull/" + number,
  head: { sha: headSha },
  merge_commit_sha: mergeSha,
  created_at: timestamp(0),
  merged_at: timestamp(50),
  body: "",
};
function provider() {
  const comments = [];
  const writes = [];
  let loseReply = false;
  function api(path, ...args) {
    if (!args.includes("--method"))
      return [globalThis.structuredClone(comments)];
    const method = args[args.indexOf("--method") + 1];
    const { body } = JSON.parse(
      readFileSync(args[args.indexOf("--input") + 1], "utf8"),
    );
    writes.push(method);
    let c = comments[0];
    if (method === "POST") {
      assert.equal(path, "issues/23/comments");
      c = {
        id: 42,
        event: "commented",
        user: { login: viewer },
        author_association: "OWNER",
        html_url: pr.html_url + "#issuecomment-42",
        created_at: timestamp(10),
      };
      comments.push(c);
    } else {
      assert.equal(method, "PATCH");
      assert.equal(path, "issues/comments/42");
    }
    c.body = body;
    c.updated_at = timestamp(9 + writes.length);
    if (loseReply) {
      loseReply = false;
      throw Error("lost reply");
    }
    return globalThis.structuredClone(c);
  }
  function record(mode, phase, extra = {}) {
    return recordPrReceipt(
      { repo, number, mode, phase, headSha, ...extra },
      { api, viewer },
    );
  }
  return {
    comments,
    writes,
    record,
    lose: () => {
      loseReply = true;
    },
  };
}

test("a lost queue receipt reply resumes from the same server-created comment", () => {
  const p = provider();
  p.lose();
  assert.throws(() => p.record("automatic", "at-head"), /lost reply/);
  assert.equal(p.record("automatic", "at-head").queueHeadAt, timestamp(10));
  p.record("automatic", "merged", { mergeSha });
  p.record("automatic", "merged", { mergeSha });
  assert.deepEqual(p.writes, ["POST", "PATCH"]);
  const outcome = handoff(pr, p.comments);
  assert.equal(outcome.queueToMergeSeconds, 40);
  assert.equal(outcome.maintainerWaitSeconds, "not-applicable");
  assert.equal(outcome.clarifications, "unknown");
  assert.equal(outcome.mergeReceiptSeconds, "unknown");
  const received = handoff(pr, [
    { ...p.comments[0], updated_at: timestamp(57) },
  ]);
  assert.equal(received.mergeReceiptSeconds, 7);
});

test("manual handoff after admission freezes its own server time across later edits", () => {
  const p = provider();
  p.record("automatic", "at-head");
  p.lose();
  assert.throws(() => p.record("manual", "ready"), /lost reply/);
  const manual = p.record("manual", "ready");
  assert.equal(manual.manualReadyAt, timestamp(11));
  p.record("automatic", "merged", { mergeSha });
  const row = handoff(pr, [
    ...p.comments,
    { event: "merged", actor: { login: viewer } },
    {
      event: "reviewed",
      state: "APPROVED",
      submitted_at: timestamp(25),
      user: { login: viewer },
    },
  ]);
  assert.equal(row.queueToMergeSeconds, 40);
  assert.equal(row.maintainerWaitSeconds, 14);
  assert.equal(row.readySource, "receipt");
  assert.equal(p.comments.length, 1);
});

test("ready transitions, invalid legacy fields and late recovery keep distinct evidence", () => {
  const legacy = {
    ...pr,
    body: "Ready for maintainer (UTC): 2026-12-01T11:59:57Z",
  };
  assert.equal(handoff(legacy, []).maintainerWaitSeconds, "unknown");
  const ready = { event: "ready_for_review", created_at: timestamp(20) };
  assert.equal(handoff(legacy, [ready]).maintainerWaitSeconds, 30);
  const p = provider();
  p.record("automatic", "merged", { mergeSha });
  const late = handoff(pr, p.comments);
  assert.equal(late.queueToMergeSeconds, "unknown");
  assert.equal(late.missingQueueReason, "queue-start-unobserved");
  assert.equal(late.maintainerWaitSeconds, "not-applicable");
  const corrupt = { ...p.comments[0], body: receiptMarker + "\nnot JSON" };
  assert.throws(() => readRecordedReceipt(corrupt, repo, number));
  assert.equal(handoff(pr, [corrupt]).missingHandoffReason, "invalid-receipt");
  const foreign = {
    ...p.comments[0],
    author_association: "NONE",
    user: { login: "stranger" },
  };
  assert.equal(handoff(pr, [foreign]).maintainerWaitSeconds, "unknown");
});

test("historical dependency handoffs use the trusted comment creation time", () => {
  const dependency = {
    ...pr,
    user: { login: "dependabot[bot]" },
    merged_by: { login: viewer },
  };
  const comment = {
    id: 24,
    event: "commented",
    user: { login: viewer },
    created_at: timestamp(54),
    updated_at: timestamp(58),
    body: [
      "### Dependency merge handoff",
      "",
      `PR head ${headSha}. Squash commit ${mergeSha}.`,
      "",
      `<!-- retrosoc-dependency-batch:v1:${number}:${mergeSha} -->`,
    ].join("\r\n"),
  };
  const legacy = handoff(dependency, [comment]);
  assert.equal(legacy.handoffKind, "dependency");
  assert.equal(legacy.mergeReceiptSeconds, 4);
  assert.equal(legacy.queueToMergeSeconds, "unknown");
  assert.equal(legacy.missingQueueReason, "queue-start-unobserved");
  assert.equal(legacy.handoffEvidenceUrl, pr.html_url + "#issuecomment-24");
  for (const mismatch of [
    comment.body.replace(headSha, "c".repeat(40)),
    comment.body.replaceAll(mergeSha, "c".repeat(40)),
    comment.body.replace(`v1:${number}:`, "v1:19:"),
  ]) {
    const rejected = handoff(dependency, [{ ...comment, body: mismatch }]);
    assert.equal(rejected.missingHandoffReason, "invalid-receipt");
    assert.equal(rejected.mergeReceiptSeconds, "unknown");
  }
  const foreign = { ...comment, user: { login: "stranger" } };
  assert.equal(handoff(dependency, [foreign]).mergeReceiptSeconds, "unknown");
  assert.equal(handoff(pr, [comment]).mergeReceiptSeconds, "unknown");
  assert.equal(
    handoff(dependency, [comment, comment]).missingHandoffReason,
    "ambiguous-receipt",
  );
});

test("structured dependency handoffs use the recorded admission and completion times", () => {
  const p = provider();
  p.record("automatic", "at-head");
  p.record("automatic", "merged", { mergeSha });
  const comment = {
    ...p.comments[0],
    updated_at: timestamp(57),
    body: p.comments[0].body.replace(
      '"schemaVersion":1',
      '"schemaVersion":1,"kind":"dependency"',
    ),
  };
  const row = handoff({ ...pr, user: { login: "dependabot[bot]" } }, [comment]);
  assert.equal(row.queueToMergeSeconds, 40);
  assert.equal(row.mergeReceiptSeconds, 7);
  assert.equal(handoff(pr, [comment]).missingHandoffReason, "invalid-receipt");
  const totals = reviewTotals([
    { ...row, runs: [] },
    { handoffKind: "engineering", mergeReceiptSeconds: 17, runs: [] },
  ]);
  assert.equal(totals.handoffSamples.mergeReceipt.measured, 2);
  assert.equal(
    totals.handoffSamplesByKind.dependency.mergeReceipt.medianSeconds,
    7,
  );
  assert.equal(
    totals.handoffSamplesByKind.engineering.mergeReceipt.medianSeconds,
    17,
  );
});

test("per-scope runner and install samples exclude partial measurements", () => {
  const jobs = [
    { name: "Select checks", result: "success", seconds: 3 },
    { name: "PR verification", result: "success", seconds: 2 },
    {
      name: "Source checks",
      result: "success",
      seconds: 12,
      installSeconds: 5,
    },
    { name: "Website build and HTTP smoke", result: "skipped", seconds: 0 },
  ];
  const run = {
    scope: "docs",
    verificationSchemaVersion: 2,
    kind: "initial",
    conclusion: "success",
    firstFeedbackSeconds: 16,
    headSha,
  };
  const report = reviewTotals([
    {
      runs: [
        { ...run, jobs },
        { ...run, jobs: "unknown" },
      ],
      maintainerWaitSeconds: "not-applicable",
      queueToMergeSeconds: 40,
    },
  ]);
  assert.deepEqual(report.byScope.docs.runnerSeconds, {
    measured: 1,
    notApplicable: 0,
    unknown: 1,
    medianSeconds: 17,
  });
  assert.equal(report.byScope.docs.frozenInstallRunnerSeconds.medianSeconds, 5);
  assert.equal(report.handoffSamples.manualWait.notApplicable, 1);
});
