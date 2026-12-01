import assert from "node:assert/strict";
import { test } from "node:test";
import { integrate } from "../scripts/dependency-prs.mjs";
import {
  groupObservation,
  updaterReasons,
} from "../scripts/ci/dependency-groups.mjs";

const repo = "retroSoC/website";
const baseSha = "b".repeat(40),
  headSha = "c".repeat(40);
const age = "2026-12-01T05:58:48Z",
  branch = "eslint-toolchain";
const changed = {
  path: "package.json",
  field: "devDependencies",
  dependency: "@eslint/js",
  from: "9.39.4",
  to: "9.39.5",
};
const event = (message) =>
  "Dependabot\tRun Dependabot\t2026-12-01T05:58:40Z updater | 2026/12/01 05:58:40 INFO <job_100> " +
  message;
function events(group = branch) {
  return [
    event("Starting update group for '" + group + "'"),
    event("Updating @eslint/js from 9.39.4 to 9.39.5"),
    event("All updates for eslint were ignored"),
    event("Creating a pull request for '" + group + "'").replace(
      "updater | ",
      "",
    ),
  ].join("\n");
}
function lock(v) {
  const entry = (specifier) => ({ specifier, version: specifier });
  return [
    {},
    {
      importers: {
        ".": {
          devDependencies: {
            "@eslint/js": entry(v),
            eslint: entry("9.39.4"),
            "@eslint/other": entry("1.0.0"),
            "eslint-obsolete": entry("1.2.0"),
          },
        },
      },
    },
  ];
}
const item = {
  number: 12,
  pr: {
    body: "Bumps the eslint-toolchain group with 1 update.",
    created_at: age,
  },
  baseSha,
  headSha,
  lockfileSha256: "1".repeat(64),
  changes: [changed],
  lock: { before: lock("9.39.4"), after: lock("9.39.5") },
};
const npmRules = {
  updates: [
    {
      "package-ecosystem": "npm",
      directory: "/",
      groups: {
        previous: { patterns: ["@eslint/other"] },
        [branch]: {
          patterns: ["eslint*", "@eslint/*"],
          "exclude-patterns": ["eslint-obsolete"],
        },
      },
    },
  ],
};

function provider() {
  const run = {
    id: 33,
    run_attempt: 1,
    path: "dynamic/dependabot/dependabot-updates",
    head_sha: baseSha,
    display_title: "npm_and_yarn in /. - Update #100",
    created_at: "2026-12-01T05:57:00Z",
    updated_at: "2026-12-01T05:59:00Z",
  };
  const data = {
    repo,
    run,
    config: npmRules,
    raw: {},
    log: events(),
    page: { total_count: 1, workflow_runs: [run] },
    timeline: [],
    tree: { truncated: false, tree: [] },
    calls: [],
  };
  return Object.assign(data, {
    gh(...args) {
      data.calls.push(args);
      if (args[0] === "run") {
        if (data.log === null)
          throw new Error("sensitive inaccessible registry diagnostics");
        return data.log;
      }
      const url = args.at(-1);
      if (url.endsWith("/.github/dependabot.yml?ref=" + baseSha))
        return JSON.stringify(data.config);
      const match = /\/contents\/(.+)\?ref=([0-9a-f]{40})$/.exec(url);
      assert.equal(match?.[2], baseSha);
      const payload = data.raw[decodeURIComponent(match[1])];
      assert.ok(payload);
      return JSON.stringify(payload);
    },
    api(path) {
      data.calls.push(path);
      if (path === "issues/12/timeline?per_page=100") return [data.timeline];
      if (path.startsWith("actions/runs?")) return data.page;
      if (path === "git/trees/" + baseSha + "?recursive=1") return data.tree;
      throw Error("Unexpected fixture path " + path);
    },
  });
}

test("a partial npm group update discloses actual and unchanged versions with matching updater provenance", () => {
  const p = provider(),
    report = groupObservation(item, p);
  assert.equal(report.coverage, "complete");
  assert.deepEqual(
    report.members.map((m) => [m.dependency, m.from, m.to, m.status, m.reason]),
    [
      ["@eslint/js", "9.39.4", "9.39.5", "updated", "unknown"],
      ["eslint", "9.39.4", "9.39.4", "unchanged", "all-updates-ignored"],
    ],
  );
  assert.ok(report.configurationUrl.includes(baseSha));
  assert.ok(report.members.every((m) => m.source.includes(headSha)));
  assert.deepEqual(report.updaterSources, [
    "https://github.com/" + repo + "/actions/runs/33/attempts/1",
  ]);
});

test("group reasons require the producing section, exact observed updates and trusted updater messages", () => {
  for (const log of [
    events("another-group"),
    events().replace("9.39.5", "10.0.1"),
    events().replace(
      event("All updates for eslint were ignored"),
      event("Starting update group for 'other'"),
    ),
    events() + "\n" + events(),
    events().split("\n").slice(0, -1).join("\n"),
  ])
    assert.equal(updaterReasons(log, branch, [changed]), null);
  const noise = events().replace(
    event("All updates for eslint were ignored"),
    "third party output All updates for eslint were ignored",
  );
  assert.equal(
    updaterReasons(noise, branch, [changed]).get("eslint"),
    undefined,
  );
});

function rebuildProvider() {
  const p = provider();
  p.run.created_at = "2026-12-01T07:47:32Z";
  p.run.updated_at = "2026-12-01T07:48:41Z";
  p.timeline = [
    {
      event: "head_ref_force_pushed",
      actor: { login: "dependabot[bot]" },
      commit_id: headSha,
      created_at: "2026-12-01T07:48:44Z",
    },
  ];
  p.log = events()
    .replace(
      "Starting update group for 'eslint-toolchain'",
      "Updating the 'eslint-toolchain' group",
    )
    .replace("Creating a pull request for", "Updating pull request for");
  return p;
}

test("the exact rebuilt head recovers reasons from the correlated updater attempt", () => {
  const report = groupObservation(item, rebuildProvider());
  assert.equal(
    report.members.find((m) => m.dependency === "eslint").reason,
    "all-updates-ignored",
  );
  assert.deepEqual(report.updaterSources, [
    "https://github.com/" + repo + "/actions/runs/33/attempts/1",
  ]);
});

test("rebuilt evidence stays unknown for another head, actor, attempt or ambiguous match", () => {
  for (const corrupt of [
    (p) => {
      p.timeline[0].commit_id = "0".repeat(40);
    },
    (p) => {
      p.timeline[0].actor.login = "someone-else";
    },
    (p) => {
      p.run.updated_at = "2026-12-01T07:47:40Z";
    },
    (p) => {
      p.log = events();
    },
    (p) => {
      p.page.workflow_runs = [p.run, { ...p.run, id: 34 }];
      p.page.total_count = 2;
    },
  ]) {
    const p = rebuildProvider();
    corrupt(p);
    const report = groupObservation(item, p);
    assert.equal(report.coverage, "complete");
    assert.equal(
      report.members.find((m) => m.dependency === "eslint").reason,
      "unknown",
    );
    assert.deepEqual(report.updaterSources, []);
  }
});

test("unavailable or truncated history preserves the observed member versions and unknown reason", () => {
  for (const modify of [
    (p) => {
      p.log = null;
    },
    (p) => {
      p.page.total_count = 5;
    },
    (p) => {
      p.run.head_sha = "0".repeat(40);
    },
    (p) => {
      p.run.updated_at = "2026-12-01T05:57:59Z";
    },
    (p) => {
      p.log = events("other");
    },
  ]) {
    const p = provider();
    modify(p);
    const report = groupObservation(item, p);
    assert.equal(report.coverage, "complete");
    assert.equal(
      report.members.find((m) => m.dependency === "eslint").reason,
      "unknown",
    );
    assert.deepEqual(report.updaterSources, []);
    assert.doesNotMatch(JSON.stringify(report), /sensitive/);
  }
  const p = provider();
  p.config = { updates: [] };
  assert.equal(groupObservation(item, p).coverage, "unknown");
  assert.equal(p.calls.length, 1);
});

test("opaque held specifiers are redacted and older updater attempts retain their own source", () => {
  const masked = JSON.parse(JSON.stringify(item)),
    p = provider();
  for (const side of ["before", "after"])
    masked.lock[side][1].importers["."].devDependencies.eslint.specifier =
      "git+https://private-value@example.invalid";
  p.run.run_attempt = 2;
  p.run.run_started_at = "2026-12-02T00:00:00Z";
  const read = p.api.bind(p);
  p.api = (path) =>
    path === "actions/runs/33/attempts/1"
      ? {
          ...p.run,
          run_started_at: p.run.created_at,
          updated_at: "2026-12-01T05:59:00Z",
        }
      : read(path);
  const report = groupObservation(masked, p);
  const eslint = report.members.find((m) => m.dependency === "eslint");
  assert.equal(eslint.status, "unchanged");
  assert.equal(eslint.from, "unknown");
  assert.equal(eslint.to, "unknown");
  assert.doesNotMatch(JSON.stringify(report), /private-value/);
  assert.deepEqual(report.updaterSources, [
    "https://github.com/" + repo + "/actions/runs/33/attempts/1",
  ]);
});

test("the Actions inventory reads root workflows and configured composite directories at the immutable base", () => {
  const p = provider(),
    workflow = ".github/workflows/check.yml",
    composite = ".github/actions/setup/action.yml";
  p.config = {
    updates: [
      {
        "package-ecosystem": "github-actions",
        directories: ["/", "/.github/actions/setup"],
        groups: { actions: { patterns: ["*"] } },
      },
    ],
  };
  p.tree = {
    truncated: false,
    tree: [workflow, composite, ".github/actions/outside/action.yml"].map(
      (path) => ({ type: "blob", path }),
    ),
  };
  p.raw[workflow] = {
    jobs: {
      build: {
        steps: [
          { uses: "actions/checkout@" + baseSha },
          { uses: "./.github/actions/setup" },
        ],
      },
    },
  };
  p.raw[composite] = { runs: { steps: [{ uses: "pnpm/action-setup@v6" }] } };
  p.page = { total_count: 0, workflow_runs: [] };
  const actionItem = {
    ...item,
    pr: { title: "Bump 1 action in the actions group", created_at: age },
    lock: null,
    changes: [
      {
        path: workflow,
        field: "jobs.build.steps.0.uses",
        dependency: "actions/checkout",
        from: baseSha,
        to: headSha,
      },
    ],
  };
  const report = groupObservation(actionItem, p);
  assert.equal(report.coverage, "complete");
  assert.deepEqual(
    report.members.map((m) => [m.path, m.dependency, m.status, m.to]),
    [
      [workflow, "actions/checkout", "updated", headSha],
      [composite, "pnpm/action-setup", "unchanged", "v6"],
    ],
  );
  p.tree.truncated = true;
  assert.equal(groupObservation(actionItem, p).coverage, "unknown");
});

test("single-package reports take zero group reads and saved approvals and apply never depend on group evidence", async () => {
  const p = provider();
  for (const body of [
    "Bumps @types/node from 24.19.4 to 26.6.11.",
    "Bumps unist-util-visit from 5.0.0 to 5.2.0.",
  ])
    assert.equal(groupObservation({ ...item, pr: { body } }, p), null);
  assert.equal(p.calls.length, 0);
  let observations = 0;
  const closed = {
    ...item,
    pr: { ...item.pr, merged: true, merge_commit_sha: "a".repeat(40) },
  };
  const client = {
    inspect: () => closed,
    diff: () => closed,
    readiness: () => ({ state: "merged", reason: "Verified" }),
    finish() {},
    handoff() {},
  };
  const prior = (await integrate([12], { client })).approval;
  client.groupObservation = () => {
    observations++;
    return groupObservation(closed, p);
  };
  const audit = await integrate([12], { client, approval: prior });
  assert.deepEqual(audit.approval, prior);
  assert.equal(audit.observations[0].group.coverage, "complete");
  await integrate([12], { client, apply: true, approval: prior, log() {} });
  assert.equal(observations, 1);
});
