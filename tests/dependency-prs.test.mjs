import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { integrate } from "../scripts/dependency-prs.mjs";
import {
  inspectDependencyDiff,
  matchesRebase,
} from "../scripts/ci/dependency-intent.mjs";
import {
  checkProtection,
  githubClient,
  logEvidence,
  repository,
  trustedGate,
  trustedPr,
} from "../scripts/ci/dependency-github.mjs";
import { verificationJobs } from "../scripts/ci/verification-record.mjs";

const s = (n) => n.toString(16).padStart(40, "0");
const clone = (v) => JSON.parse(JSON.stringify(v));
const rules = [
  { type: "pull_request" },
  {
    type: "required_status_checks",
    parameters: {
      strict_required_status_checks_policy: true,
      required_status_checks: [
        { context: "PR verification", integration_id: 15368 },
      ],
    },
  },
];

function tree(version, extra = "1.0.0", independently = "old") {
  const boot = { lockfileVersion: "9.0", pnpm: "12.25.1" };
  const ws = {
    lockfileVersion: "9.0",
    settings: {},
    importers: {
      ".": {
        devDependencies: {
          alpha: { specifier: version, version },
          other: { specifier: "1.0.0", version: "1.0.0" },
        },
      },
    },
    packages: {},
    snapshots: {},
  };
  for (const [name, v] of [
    ["alpha", version],
    ["other", "1.0.0"],
    ["peer", "1.0.0"],
    ["peer", "2.0.0"],
    ["fixture-" + independently, "1.0.0"],
  ]) {
    const id = name + "@" + v;
    ws.packages[id] = { resolution: { integrity: "test-" + id } };
    ws.snapshots[id] = {};
  }
  ws.snapshots["other@1.0.0"] = { optionalDependencies: { peer: extra } };
  return {
    "package.json": JSON.stringify({
      name: "project",
      devDependencies: { alpha: version, other: "1.0.0" },
    }),
    "pnpm-lock.yaml":
      "---\n" + JSON.stringify(boot) + "\n---\n" + JSON.stringify(ws) + "\n",
  };
}

function intent(a, b) {
  const files = Object.keys(b)
    .filter((f) => a[f] !== b[f])
    .map((filename) => ({ filename, status: "modified" }));
  return inspectDependencyDiff(
    files,
    (f) => a[f],
    (f) => b[f],
  );
}

test("explicitly review unrelated lock-only resolutions alongside the manifest bump", () => {
  const before = tree("1.0.0");
  const after = tree("2.0.0", "2.0.0");
  const delta = intent(before, after);
  assert.deepEqual(
    delta.changes.map((d) => [d.dependency, d.from, d.to]),
    [
      ["alpha", "1.0.0", "2.0.0"],
      ["peer", "peer@1.0.0", "peer@2.0.0"],
    ],
  );
  assert.throws(
    () => intent(before, tree("1.0.0", "2.0.0")),
    /requires a manifest/,
  );
  assert.throws(
    () =>
      intent(before, {
        ...after,
        "package.json": after["package.json"].replace(
          '"project"',
          '"unexpected"',
        ),
      }),
    /scope/,
  );
  assert.throws(
    () =>
      intent(before, {
        ...after,
        "pnpm-lock.yaml": after["pnpm-lock.yaml"].replace(
          "test-other@1.0.0",
          "different-integrity",
        ),
      }),
    /package record/,
  );
  assert.throws(
    () => intent(before, { ...after, "workflow.sh": "other code" }),
    /scope/,
  );
});

test("rebase proof preserves unrelated base additions and rejects a changed transitive graph", () => {
  const initial = intent(tree("1.0.0"), tree("2.0.0"));
  const rebuilt = intent(
    tree("1.0.0", "1.0.0", "new"),
    tree("2.0.0", "1.0.0", "new"),
  );
  assert.equal(matchesRebase(initial.lock, rebuilt.lock), true);
  const expanded = intent(
    tree("1.0.0", "1.0.0", "new"),
    tree("2.0.0", "2.0.0", "new"),
  );
  assert.equal(matchesRebase(initial.lock, expanded.lock), false);
});

test("only a full-SHA reference update to the same GitHub Action is eligible", () => {
  const file = ".github/workflows/check.yml";
  const before = {
    [file]:
      "jobs:\n  verify:\n    steps:\n      - uses: actions/checkout@" +
      s(1) +
      "\n",
  };
  const after = {
    [file]: before[file].replace(s(1), s(2)) + "        # release update\n",
  };
  assert.deepEqual(
    intent(before, after).changes.map((c) => c.dependency),
    ["actions/checkout"],
  );
  assert.throws(
    () =>
      intent(before, {
        [file]: after[file].replace("actions/checkout", "some/other"),
      }),
    /scope/,
  );
  assert.throws(
    () =>
      intent(before, {
        [file]: after[file] + "      - run: node new-script.mjs\n",
      }),
    /scope/,
  );
  assert.throws(
    () => intent(before, { [file]: after[file].replace(s(2), "v2") }),
    /scope/,
  );
});

// Every provider mutation below changes an in-memory fixture. The actual
// adapter still executes its identity, scope, strict gate and resume checks.
function provider() {
  const base = s(1),
    old = s(2),
    fresh = s(3),
    mainAfter = s(4),
    merge = s(5);
  let main = base,
    head = old,
    merged = false,
    mode = "v2",
    clean = true,
    hiddenFile = false,
    failAfterComment = false;
  const blobs = {
    [base]: tree("1.0.0"),
    [old]: tree("2.0.0"),
    [mainAfter]: tree("1.0.0", "1.0.0", "new"),
    [fresh]: tree("2.0.0", "1.0.0", "new"),
  };
  const parent = new Map([
    [old, base],
    [fresh, mainAfter],
  ]);
  const writes = [],
    comments = [];
  let holdMergeVisibility = false;
  const runId = 76,
    jobId = 61,
    attempt = 2;
  const url = "https://github.com/" + repository + "/actions/runs/" + runId;
  const pr = () => ({
    number: 6,
    state: merged ? "closed" : "open",
    merged,
    draft: false,
    merge_commit_sha: merged ? merge : s(6),
    head: {
      ref: "dependabot/npm_and_yarn/alpha-2",
      sha: head,
      repo: { full_name: repository },
    },
    base: { ref: "main", sha: main, repo: { full_name: repository } },
    user: { login: "dependabot[bot]", type: "Bot" },
    mergeable: clean,
    mergeable_state: clean ? "clean" : "blocked",
  });
  const run = () => ({
    id: runId,
    run_attempt: attempt,
    path: ".github/workflows/verify.yml",
    event: "pull_request",
    head_sha: head,
    head_branch: pr().head.ref,
    check_suite_id: 42,
    head_repository: { full_name: repository },
    pull_requests: [],
    status: "completed",
    conclusion: "success",
  });
  const checks = () => [
    {
      name: "PR verification",
      head_sha: head,
      check_suite: { id: 42 },
      app: { id: 15368 },
      details_url: url + "/job/" + jobId,
      status: "completed",
      conclusion: "success",
    },
  ];
  const schema = () => (["historical", "v1"].includes(mode) ? 1 : 2);
  const proof = () => ({
    schemaVersion: schema(),
    repository,
    pullRequest: 6,
    baseSha: parent.get(head),
    headSha: head,
    testedSha: s(6),
    scope: "full",
    runId,
    attempt,
    runUrl: url + "/attempts/" + attempt,
    result: "success",
    jobs: verificationJobs(schema(), "full").map(({ job, selected }) => ({
      job,
      result: "success",
      selected,
      reason: "required",
      installSeconds: null,
    })),
  });
  function request(path, ...args) {
    if (path === "pulls/6") return pr();
    if (path === "git/ref/heads/main") return { object: { sha: main } };
    if (path === "git/commits/" + s(6))
      return { parents: [{ sha: parent.get(head) }, { sha: head }] };
    if (path === "git/commits/" + merge)
      return { parents: [{ sha: parent.get(head) }] };
    if (path.startsWith("compare/")) {
      const [, requestedBase, requestedHead] = path.match(
        /^compare\/([a-f0-9]+)\.\.\.([a-f0-9]+)/,
      );
      const baseSha = parent.get(requestedHead);
      return {
        baseSha,
        behind: requestedBase === baseSha ? 0 : 1,
        files: Object.keys(blobs[requestedHead])
          .filter((f) => blobs[baseSha][f] !== blobs[requestedHead][f])
          .map((filename) => ({ filename, status: "modified" })),
      };
    }
    if (path === "rules/branches/main") {
      if (mode === "old-rules")
        throw Error("Historical protection unavailable");
      return clone(rules);
    }
    if (path.startsWith("actions/workflows/verify.yml/runs?"))
      return { workflow_runs: mode === "no-run" ? [] : [run()] };
    if (path.startsWith("check-suites/42/check-runs?"))
      return { check_runs: checks() };
    if (path === "actions/runs/76/attempts/2/jobs?per_page=100")
      return [
        {
          jobs: [
            ...verificationJobs(schema(), "full").map(({ name }) => name),
            "PR verification",
          ].map((name, i) => ({
            id: name === "PR verification" ? jobId : 10 + i,
            name,
            status: "completed",
            conclusion: "success",
          })),
        },
      ];
    if (path.startsWith("actions/runs/76/artifacts?"))
      return {
        artifacts:
          mode === "v1"
            ? [{ id: 32, name: "verification-76-2", expired: false }]
            : [],
      };
    if (path.startsWith("issues/6/comments?")) return [clone(comments)];
    if (path === "issues/6/comments" || path === "issues/comments/42") {
      const method = args[args.indexOf("--method") + 1];
      const { body } = JSON.parse(
        readFileSync(args[args.indexOf("--input") + 1], "utf8"),
      );
      let comment = comments[0];
      if (method === "POST") {
        assert.equal(comments.length, 0);
        comment = {
          id: 42,
          user: { login: "reviewer" },
          created_at: "2026-12-01T00:00:00Z",
        };
        comments.push(comment);
      } else {
        assert.equal(method, "PATCH");
        assert.equal(comment.id, 42);
      }
      comment.body = body;
      comment.updated_at = merged ? "2026-12-01T00:00:10Z" : comment.created_at;
      writes.push([merged ? "handoff" : "admit", head]);
      if (failAfterComment) {
        failAfterComment = false;
        throw Error("Reply lost");
      }
      return clone(comment);
    }
    throw Error("Unexpected fixture request " + path);
  }
  function invoke(...args) {
    const last = args.at(-1);
    if (args[0] === "pr" && args[1] === "checks")
      return JSON.stringify([
        {
          name: "PR verification",
          bucket: "pass",
          link: checks()[0].details_url,
        },
      ]);
    if (args[0] === "api" && last.includes("/contents/")) {
      const [, path, sha] = last.match(/\/contents\/([^?]+)\?ref=(.+)$/);
      return blobs[sha][path.split("/").map(decodeURIComponent).join("/")];
    }
    if (args[0] === "run" && args[1] === "view" && last === "--log") {
      if (mode === "unavailable") throw Error("Logs expired");
      if (mode !== "historical")
        return (
          "PR verification\tVerify\t2026-12-01T00:00:00Z VERIFICATION_JSON " +
          JSON.stringify(proof()) +
          "\n"
        );
      return (
        "PR head: " + head + "\nChecked-out SHA: " + s(6) + "\nScope: full\n"
      );
    }
    if (args[0] === "api" && last === ".login") return "reviewer\n";
    if (args[0] === "pr" && args[1] === "merge") {
      assert.equal(args.at(-2), "--match-head-commit");
      assert.equal(last, head);
      assert.equal(main, parent.get(head));
      writes.push(["merge", head]);
      if (!holdMergeVisibility) {
        merged = true;
        main = merge;
      }
      return "";
    }
    throw Error("Unexpected fixture invocation " + args.join(" "));
  }
  const client = githubClient({
    request,
    invoke,
    finishTask(number, { apply }) {
      assert.equal(number, "6");
      assert.equal(apply, true);
      if (hiddenFile) throw Error("Preserve untracked handoff");
      writes.push(["cleanup", head]);
    },
  });
  return {
    client,
    pr,
    run,
    checks,
    proof,
    blobs,
    writes,
    comments,
    old,
    fresh,
    merge,
    mainAfter,
    advance() {
      main = mainAfter;
    },
    rebuild() {
      head = fresh;
    },
    pending() {
      clean = false;
    },
    ready() {
      clean = true;
    },
    setMerged() {
      merged = true;
      main = merge;
    },
    holdMerge() {
      holdMergeVisibility = true;
    },
    setMode(m) {
      mode = m;
    },
    material(b) {
      hiddenFile = b;
    },
    interruptComment() {
      failAfterComment = true;
    },
  };
}

test("only the same-repository bot and strict App-scoped required check are trusted", () => {
  const f = provider(),
    pr = f.pr();
  assert.doesNotThrow(() => trustedPr(pr, 6));
  for (const other of [
    { ...pr, head: { ...pr.head, repo: { full_name: "fork/website" } } },
    { ...pr, user: { login: "another[bot]", type: "Bot" } },
    { ...pr, base: { ...pr.base, ref: "other" } },
    { ...pr, draft: true },
  ])
    assert.throws(() => trustedPr(other, 6));
  assert.doesNotThrow(() => checkProtection(rules));
  const relaxed = clone(rules);
  relaxed[1].parameters.strict_required_status_checks_policy = false;
  assert.throws(() => checkProtection(relaxed));
  const args = {
    run: f.run(),
    checks: f.checks(),
    number: 6,
    head: f.old,
    branch: pr.head.ref,
  };
  assert.equal(trustedGate(args).state, "ready");
  assert.equal(
    trustedGate({ ...args, checks: [{ ...f.checks()[0], app: { id: 1 } }] })
      .state,
    "stop",
  );
  assert.equal(
    trustedGate({ ...args, run: { ...f.run(), head_sha: s(99) } }).state,
    "stop",
  );
  assert.equal(
    trustedGate({ ...args, run: { ...f.run(), path: "other.yml" } }).state,
    "stop",
  );
  assert.equal(
    trustedGate({ ...args, run: { ...f.run(), conclusion: "failure" } }).state,
    "stop",
  );
});

test("structured and historical aggregate records are tied to the exact attempt", () => {
  for (const mode of ["historical", "v1", "v2", "expired", "unavailable"]) {
    const f = provider();
    f.setMode(mode);
    const state = f.client.readiness(f.client.inspect(6));
    assert.equal(state.state, mode === "unavailable" ? "stop" : "ready");
    assert.equal(
      state.proof.testedSha,
      mode === "unavailable" ? undefined : s(6),
    );
    assert.equal(
      state.proof.url,
      mode === "v1"
        ? "https://github.com/retroSoC/website/actions/runs/76/artifacts/32"
        : state.url,
    );
    for (const modified of [
      { headSha: s(99) },
      { runUrl: state.url.replace("/attempts/2", "") },
      { result: "failure" },
      { jobs: [] },
    ])
      assert.throws(() =>
        logEvidence(
          "VERIFICATION_JSON " + JSON.stringify({ ...f.proof(), ...modified }),
          6,
          f.old,
          state,
        ),
      );
  }
});

test("read-only batch cannot merge and apply cannot widen or regenerate an approval", async () => {
  const f = provider();
  const { approval, observations } = await integrate([6], { client: f.client });
  assert.equal(observations[0].state, "ready");
  assert.deepEqual(f.writes, []);
  await assert.rejects(
    integrate([6], { client: f.client, apply: true }),
    /requires the saved/,
  );
  await assert.rejects(
    integrate([7], { client: f.client, apply: true, approval }),
    /exactly these PRs/,
  );
  const altered = clone(approval);
  altered.pullRequests[0].changes[0].to = "3.0.0";
  await assert.rejects(
    integrate([6], { client: f.client, apply: true, approval: altered }),
    /immutable diff/,
  );
  f.advance();
  f.rebuild();
  f.blobs[f.fresh] = tree("2.0.0", "2.0.0", "new");
  await assert.rejects(
    integrate([6], { client: f.client, apply: true, approval }),
    /beyond its approved/,
  );
  assert.deepEqual(f.writes, []);
});

test("waits across the stale green run and merges only an equivalent current head", async () => {
  const f = provider();
  const { approval } = await integrate([6], { client: f.client });
  f.advance();
  let ticks = 0;
  const result = await integrate([6], {
    client: f.client,
    apply: true,
    approval,
    log() {},
    sleep: async () => {
      ticks++;
      if (ticks === 1) {
        assert.deepEqual(f.writes, [["admit", f.old]]);
        f.rebuild();
      }
    },
  });
  assert.deepEqual(
    result.completed.map((r) => r.headSha),
    [f.fresh],
  );
  assert.deepEqual(f.writes, [
    ["admit", f.old],
    ["merge", f.fresh],
    ["cleanup", f.fresh],
    ["handoff", f.fresh],
  ]);
  assert.equal(f.comments.length, 1);
  assert.match(f.comments[0].body, new RegExp(f.fresh));
  assert.match(f.comments[0].body, /"kind":"dependency"/);
});

test("timeouts, preserved local material and a lost handoff reply resume with the same receipt", async () => {
  const f = provider();
  const { approval } = await integrate([6], { client: f.client });
  let clock = 0;
  const options = {
    client: f.client,
    apply: true,
    approval,
    log() {},
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
  };
  f.pending();
  f.interruptComment();
  await assert.rejects(integrate([6], options), /Reply lost/);
  await assert.rejects(integrate([6], { ...options, timeout: 1 }), /Timed out/);
  assert.deepEqual(f.writes, [["admit", f.old]]);
  f.ready();
  f.material(true);
  await assert.rejects(integrate([6], options), /Preserve untracked/);
  assert.deepEqual(f.writes, [
    ["admit", f.old],
    ["merge", f.old],
  ]);
  f.material(false);
  f.interruptComment();
  await assert.rejects(integrate([6], options), /Reply lost/);
  await integrate([6], options);
  assert.equal(f.comments.length, 1);
  assert.equal(f.writes.filter(([type]) => type === "merge").length, 1);
  assert.equal(f.writes.filter(([type]) => type === "admit").length, 1);
  assert.equal(f.writes.filter(([type]) => type === "handoff").length, 1);
});

test("an earlier merge advances main and forces a fresh review of the remaining batch", async () => {
  const first = provider(),
    second = provider(),
    order = [];
  const host = (n) => (n === 7 ? first : second);
  const client = {
    diff: (base, head) => first.client.diff(base, head),
    inspect: (n) => ({ ...host(n).client.inspect(6), number: n }),
    readiness: (row) =>
      host(row.number).client.readiness({ ...row, number: 6 }),
    merge(row) {
      order.push([row.number, row.headSha]);
      host(row.number).client.merge({ ...row, number: 6 });
      if (row.number === 7) second.advance();
    },
    finish: (n) => host(n).client.finish(6),
    receipt: (row, phase, gate) =>
      host(row.number).client.receipt({ ...row, number: 6 }, phase, gate),
  };
  const { approval } = await integrate([7, 6], { client });
  let sawWait = false;
  const result = await integrate([7, 6], {
    client,
    approval,
    apply: true,
    log(message) {
      if (message.includes("Waiting for Dependabot")) sawWait = true;
    },
    sleep: async () => {
      if (sawWait) second.rebuild();
    },
  });
  assert.equal(sawWait, true);
  assert.deepEqual(order, [
    [7, first.old],
    [6, second.fresh],
  ]);
  assert.deepEqual(
    result.completed.map((row) => row.number),
    [7, 6],
  );
});

test("an independently landed approved lock peer is absorbed by a valid rebuild", async () => {
  const f = provider();
  f.blobs[f.old] = tree("2.0.0", "2.0.0");
  const { approval } = await integrate([6], { client: f.client });
  assert.ok(
    approval.pullRequests[0].changes.some((c) => c.path === "pnpm-lock.yaml"),
  );
  f.blobs[f.mainAfter] = tree("1.0.0", "2.0.0", "new");
  f.blobs[f.fresh] = tree("2.0.0", "2.0.0", "new");
  f.advance();
  f.rebuild();
  const resumed = await integrate([6], { client: f.client, approval });
  assert.deepEqual(resumed.approval, approval);
  assert.equal(resumed.observations[0].state, "ready");
});

test("a resumed merged PR can finish when its historical checks are gone", async () => {
  const f = provider();
  const { approval } = await integrate([6], { client: f.client });
  f.setMerged();
  f.setMode("no-run");
  const observed = await integrate([6], { client: f.client, approval });
  assert.equal(observed.observations[0].state, "merged");
  assert.equal(observed.observations[0].verification, "unconfirmed");
  await integrate([6], { client: f.client, approval, apply: true, log() {} });
  assert.deepEqual(f.writes, [
    ["cleanup", f.old],
    ["handoff", f.old],
  ]);
  assert.match(f.comments[0].body, /unconfirmed/);
  f.setMode("old-rules");
  await integrate([6], { client: f.client, approval, apply: true, log() {} });
  assert.equal(f.comments.length, 1);
});

test("an existing legacy dependency receipt survives a repeated merge handoff", async () => {
  const f = provider();
  const { approval } = await integrate([6], { client: f.client });
  f.setMerged();
  const legacy = {
    user: { login: "reviewer" },
    created_at: "2026-12-01T00:00:10Z",
    body: [
      "### Dependency merge handoff",
      `PR head ${f.old}. Squash commit ${f.merge}.`,
      `<!-- retrosoc-dependency-batch:v1:6:${f.merge} -->`,
    ].join("\n"),
  };
  f.comments.push(clone(legacy));
  const options = { client: f.client, approval, apply: true, log() {} };
  await integrate([6], options);
  assert.deepEqual(f.comments, [legacy]);
  f.comments[0].body = legacy.body.replace(f.old, s(99));
  await assert.rejects(integrate([6], options), /needs reconciliation/);
  assert.deepEqual(f.writes, [
    ["cleanup", f.old],
    ["cleanup", f.old],
  ]);
});

test("the merge confirmation trial skips the fixed wait for a visible merge", async () => {
  const readCounts = [];
  for (const confirmImmediately of [false, true]) {
    const f = provider();
    const { approval } = await integrate([6], { client: f.client });
    let clock = 0;
    const result = await integrate([6], {
      client: f.client,
      approval,
      apply: true,
      confirmImmediately,
      log() {},
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });
    const measurement = result.completed[0].confirmation;
    assert.equal(
      measurement.strategy,
      confirmImmediately ? "immediate" : "poll",
    );
    assert.equal(
      measurement.processingToConfirmedMs,
      confirmImmediately ? 0 : 10000,
    );
    assert.ok(measurement.githubReadCommands > 0);
    readCounts.push(measurement.githubReadCommands);
    assert.equal(f.writes.filter(([op]) => op === "merge").length, 1);
  }
  assert.equal(readCounts[1], readCounts[0]);
});

test("delayed merge visibility enters the previous polling loop and resumes after a timeout", async () => {
  const f = provider();
  const { approval } = await integrate([6], { client: f.client });
  f.holdMerge();
  let clock = 0;
  const options = {
    client: f.client,
    approval,
    apply: true,
    confirmImmediately: true,
    log() {},
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
  };
  await assert.rejects(
    integrate([6], { ...options, timeout: 12 }),
    /Timed out/,
  );
  assert.equal(clock, 12000);
  assert.equal(f.writes.filter(([op]) => op === "merge").length, 1);
  f.setMerged();
  const result = await integrate([6], options);
  assert.equal(result.completed[0].mergeSha, f.merge);
  assert.equal(result.completed[0].confirmation, null);
  assert.equal(f.writes.filter(([op]) => op === "merge").length, 1);
});
