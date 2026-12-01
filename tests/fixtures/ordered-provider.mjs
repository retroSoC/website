import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { URLSearchParams } from "node:url";
import { orderedGithub } from "../../scripts/ci/ordered-github.mjs";
import { repository } from "../../scripts/ci/github.mjs";
import { verificationEvidence } from "../../scripts/ci/verification.mjs";

const digest = (v) => createHash("sha1").update(v).digest("hex");
export const initialMain = "15016b3173ff77cfcf4d3bad418f82250f6040ef";
// Published heads/squashes, with deterministic sync, check and failure transitions.
// The real GitHub adapter and shared verification reader consume only this fixture.
const source = [
  [
    8,
    "c13afef629dba3c71810cf07b94a0d63571e2caa",
    null,
    "1788d0339fb339cb6b26eb1f9cce510adb7d0ef4",
  ],
  [
    9,
    "193ad06bcf36369c5bd9d98a517d5cd4eacc443f",
    "0bec81cbdcf9284773e990912e45c1d60854b3e1",
    "66751c4e1ac01783f047e54754e06413d04c6f88",
  ],
  [
    10,
    "2b6f2114c6d0de4bb494e7dfb8415eb7524171d0",
    "304d12d8bce2746ab1ba639a1985666a330c02a6",
    "fea5448720c935a6103eb11d79a03fc4dcbd3630",
  ],
  [
    11,
    "c8c3232e1220c16ae934364fd40e94af183c6f09",
    "554efc17da752335d5c540040cc7994c391a5b5a",
    "3f6ce63e4cb9952ab60ab533778c81911069a3b6",
  ],
];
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
const names = [
  "Select checks",
  "Source checks",
  "Storefront build and HTTP smoke",
  "Backend build and event smoke",
  "PR verification",
];
export function orderedFixture(numbers = [8, 9, 10, 11]) {
  const reads = [],
    events = [],
    commits = new Map(),
    comments = new Map(),
    prs = new Map();
  const clones = (value) => JSON.parse(JSON.stringify(value));
  let main = initialMain,
    clock = 0,
    local = null,
    nextId = 1000;
  const knobs = {
    onUpdate: null,
    onVerify: null,
    afterMerge: null,
    afterReceipt: null,
    cleanup: null,
  };
  for (const n of numbers) {
    const row = source.find(([number]) => number === n) ?? [
      n,
      digest("head " + n),
      null,
      digest("merge " + n),
    ];
    prs.set(n, {
      n,
      head: row[1],
      sync: row[2],
      merge: row[3],
      base: main,
      merged: false,
      gate: "ready",
      branch: "dev/task-" + n,
      owner: "maintainer",
      draft: false,
      conflict: false,
      scope: "full",
    });
  }
  function candidate(base, head) {
    const test = digest(base + head);
    commits.set(test, {
      parents: [{ sha: base }, { sha: head }],
      tree: { sha: digest("tree" + base + head) },
    });
    return test;
  }
  const pr = (n) => {
    const p = prs.get(n);
    return {
      number: n,
      state: p.merged ? "closed" : "open",
      merged: p.merged,
      draft: p.draft,
      mergeable: !p.conflict,
      mergeable_state: p.conflict
        ? "dirty"
        : p.base === main
          ? "clean"
          : "behind",
      merge_commit_sha: p.merged ? p.merge : candidate(main, p.head),
      base: { ref: "main", repo: { full_name: repository } },
      head: { ref: p.branch, sha: p.head, repo: { full_name: repository } },
      user: {
        login: p.owner,
        type: p.owner === "dependabot[bot]" ? "Bot" : "User",
      },
    };
  };
  const runId = (p) => Number.parseInt(p.head.slice(0, 8), 16) + 1;
  const runUrl = (p) =>
    "https://github.com/" + repository + "/actions/runs/" + runId(p);
  function jobs(p) {
    let results = [
      "success",
      p.gate === "failure" ? "failure" : "success",
      ["web", "full"].includes(p.scope) ? "success" : "skipped",
      ["backend", "full"].includes(p.scope) ? "success" : "skipped",
      p.gate === "failure" ? "failure" : "success",
    ];
    return names.map((name, i) => ({
      name,
      status: "completed",
      conclusion: results[i],
      id: runId(p) * 10 + i,
      html_url: runUrl(p) + "/job/" + (runId(p) * 10 + i),
      completed_at: "2026-12-01T00:01:00Z",
    }));
  }
  function itemForId(id) {
    const p = [...prs.values()].find((x) => runId(x) === Number(id));
    if (!p) throw Error("Unexpected frozen run " + id);
    return p;
  }
  const request = (path, ...opts) => {
    if (!opts.includes("PUT")) reads.push({ api: path });
    if (path === "git/ref/heads/main") return { object: { sha: main } };
    if (path === "rules/branches/main") return rules;
    if (path.startsWith("git/commits/"))
      return clones(commits.get(path.slice(12)));
    if (path.startsWith("compare/")) {
      const [, a, b] = path.match(/^compare\/([a-f0-9]+)\.\.\.([a-f0-9]+)/);
      const item = [...prs.values()].find((p) => p.head === b);
      return item.base === a ? 0 : 1;
    }
    if (/^pulls\/\d+$/.test(path)) return pr(Number(path.split("/")[1]));
    const n = Number(path.split("/")[1]);
    if (path === "pulls/" + n + "/update-branch") {
      const p = prs.get(n);
      assert.deepEqual(opts, [
        "--method",
        "PUT",
        "-f",
        "expected_head_sha=" + p.head,
      ]);
      const head = p.sync ?? digest(main + " sync " + p.head);
      const expected = commits.get(pr(n).merge_commit_sha).tree;
      commits.set(head, {
        parents: [{ sha: p.head }, { sha: main }],
        tree: expected,
      });
      events.push({ op: "sync", n, from: p.head, head, base: main });
      p.head = head;
      p.base = main;
      knobs.onUpdate?.(p, commits.get(head));
      return { message: "Scheduled" };
    }
    if (path.startsWith("actions/workflows/verify.yml/runs?")) {
      const head = new URLSearchParams(path.split("?")[1]).get("head_sha");
      const p = [...prs.values()].find((x) => x.head === head);
      knobs.onVerify?.(p);
      if (p.expired) return { workflow_runs: [] };
      return {
        workflow_runs: [
          {
            id: runId(p),
            run_attempt: 1,
            check_suite_id: runId(p),
            head_sha: head,
            head_branch: p.branch,
            head_repository: { full_name: repository },
            pull_requests: [{ number: p.n }],
            path: ".github/workflows/verify.yml",
            event: "pull_request",
            status: p.gate === "pending" ? "in_progress" : "completed",
            conclusion: p.gate === "failure" ? "failure" : "success",
          },
        ],
      };
    }
    if (path.startsWith("check-suites/")) {
      const p = itemForId(path.split("/")[1]);
      return {
        check_runs: [
          {
            name: "PR verification",
            status: "completed",
            conclusion: "success",
            app: { id: 15368 },
            check_suite: { id: runId(p) },
            head_sha: p.head,
            details_url: jobs(p)[4].html_url,
          },
        ],
      };
    }
    if (path.includes("/artifacts?")) return { artifacts: [] };
    if (path.includes("/attempts/") && path.includes("/jobs?"))
      return [{ jobs: jobs(itemForId(path.split("/")[2])) }];
    throw new Error("Unregistered frozen API request " + path);
  };
  const invoke = (...args) => {
    if (args[0] !== "pr" || args[1] !== "merge") reads.push({ gh: args });
    if (args[0] === "api" && args.includes("user")) return "maintainer\n";
    if (args[0] === "run" && args[1] === "view") {
      const p = itemForId(args[2]);
      const statuses = jobs(p).map((j) => j.conclusion);
      const record = verificationEvidence(
        {
          GITHUB_REPOSITORY: repository,
          PR_NUMBER: String(p.n),
          HEAD_SHA: p.head,
          BASE_SHA: p.base,
          GITHUB_RUN_ID: String(runId(p)),
          GITHUB_RUN_ATTEMPT: "1",
          SCOPE: p.scope,
          PLAN_RESULT: statuses[0],
          QUALITY_RESULT: statuses[1],
          WEB_RESULT: statuses[2],
          BACKEND_RESULT: statuses[3],
          VERIFICATION_FILE: "verification.json",
        },
        candidate(p.base, p.head),
      );
      return "2026-12-01T00:01:00Z VERIFICATION_JSON " + JSON.stringify(record);
    }
    if (args[0] === "pr" && args[1] === "checks")
      return JSON.stringify([{ name: "PR verification", bucket: "pass" }]);
    assert.deepEqual(args.slice(0, 2), ["pr", "merge"]);
    const n = Number(args[2]),
      p = prs.get(n);
    assert.ok(args.includes("--squash"));
    assert.equal(args.at(-2), "--match-head-commit");
    assert.equal(args.at(-1), p.head);
    assert.equal(p.gate, "ready");
    assert.equal(p.base, main);
    assert.equal(p.merged, false);
    events.push({ op: "merge", n, head: p.head, base: main });
    commits.set(p.merge, {
      parents: [{ sha: main }],
      tree: { sha: digest("tree" + main + p.head) },
    });
    main = p.merge;
    p.merged = true;
    knobs.afterMerge?.(p);
    return "";
  };
  const receipt = ({ number, phase, headSha, mergeSha, runUrl }) => {
    const current = comments.get(number);
    const observation = {
      phase,
      headSha,
      mergeSha: mergeSha ?? null,
      runUrl: runUrl ?? null,
    };
    if (
      !current ||
      JSON.stringify(current.value) !== JSON.stringify(observation)
    ) {
      const id = current?.id ?? nextId++;
      comments.set(number, { id, value: observation });
      events.push({
        op: current ? "edit-comment" : "create-comment",
        n: number,
        id,
      });
      knobs.afterReceipt?.(number, phase);
    }
    return comments.get(number);
  };
  const finish = (item) => {
    knobs.cleanup?.(item);
    events.push({ op: "cleanup", n: item.number });
  };
  const client = orderedGithub({ request, invoke, receipt, finish });
  const store = {
    path: "fixture/git-common-dir/queue.json",
    read: () => local && clones(local),
    save: (value) => {
      local = clones(value);
    },
  };
  return {
    client,
    store,
    events,
    reads,
    knobs,
    prs,
    commits,
    comments,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    externalMerge(n, base = main) {
      const p = prs.get(n);
      commits.set(p.merge, {
        parents: [{ sha: base }],
        tree: { sha: digest("tree" + base + p.head) },
      });
      p.merged = true;
      main = p.merge;
    },
    advance: (newMain) => {
      main = newMain;
    },
    repair: (n, head) => {
      const p = prs.get(n);
      p.head = head;
      p.base = main;
      p.gate = "ready";
      p.conflict = false;
    },
  };
}
