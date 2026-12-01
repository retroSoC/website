import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { runOrdered } from "../scripts/ordered-prs.mjs";
import {
  queueStore,
  selectMainForCleanup,
} from "../scripts/ci/ordered-state.mjs";
import { orderedFixture, initialMain } from "./fixtures/ordered-provider.mjs";

const final11 = "fbf385838a79953899200953c63a3eb8e9c05729";
const apply = (fixture, numbers, more = {}) =>
  runOrdered(numbers, { ...fixture, apply: true, ...more });
const operations = (f, t) => f.events.filter((e) => e.op === t);
const hash = (c) => c.repeat(40);

test("#8 through #11 merge only in order on each current main", async () => {
  const f = orderedFixture();
  f.knobs.onUpdate = (p) => {
    if (p.n === 11) p.gate = "failure";
  };
  const read = await runOrdered([11, 8, 10, 9], f);
  assert.deepEqual(read.order, [8, 9, 10, 11]);
  assert.equal(read.status, "read-only");
  assert.deepEqual(f.events, []);
  assert.equal(f.store.read(), null);
  const failed = await apply(f, [11, 8, 10, 9]);
  assert.equal(failed.current, 11);
  assert.equal(failed.status, "repair");
  assert.match(failed.reason, /Source checks/);
  assert.deepEqual(
    operations(f, "merge").map((e) => e.n),
    [8, 9, 10],
  );
  assert.deepEqual(
    operations(f, "sync").map((e) => e.n),
    [9, 10, 11],
  );
  assert.equal(operations(f, "cleanup").length, 0);
  f.repair(11, final11);
  const drift = await apply(f, [8, 9, 10, 11]);
  assert.equal(drift.status, "inspect-head");
  const final = await apply(f, [8, 9, 10, 11], { acceptHead: final11 });
  assert.equal(final.status, "complete");
  assert.deepEqual(
    operations(f, "merge").map((e) => e.base),
    [initialMain, ...final.completed.slice(0, -1).map((c) => c.mergeSha)],
  );
  assert.equal(operations(f, "merge").at(-1).head, final11);
  assert.deepEqual(
    operations(f, "cleanup").map((e) => e.n),
    [8, 9, 10, 11],
  );
  const writes = f.events.length;
  assert.equal((await apply(f, [8, 9, 10, 11])).status, "complete");
  assert.equal(f.events.length, writes);
  assert.equal(f.comments.size, 4);
});

test("a failed head remains queued until its inspected repair is registered", async () => {
  const f = orderedFixture([8, 9]);
  f.prs.get(9).gate = "failure";
  const result = await apply(f, [9, 8], { asGiven: true });
  assert.equal(result.current, 9);
  assert.equal(result.status, "repair");
  assert.ok(result.url);
  assert.match(result.command, /--log-failed/);
  assert.match(result.verifyCommand, /verify-change/);
  assert.equal(operations(f, "merge").length, 0);
  await assert.rejects(apply(f, [8]), /existing queue/i);
  f.repair(9, hash("f"));
  assert.equal(
    (await apply(f, [9, 8], { asGiven: true })).status,
    "inspect-head",
  );
  assert.equal(
    (await apply(f, [9, 8], { asGiven: true, acceptHead: hash("e") })).status,
    "inspect-head",
  );
  assert.equal(
    (await apply(f, [9, 8], { asGiven: true, acceptHead: hash("f") })).status,
    "complete",
  );
  assert.deepEqual(
    operations(f, "merge").map((e) => e.n),
    [9, 8],
  );
});

test("a lost merge reply and a lost receipt reply resume without duplicate writes", async () => {
  const f = orderedFixture([8]);
  let lostMerge = true,
    lostReceipt = true;
  f.knobs.afterMerge = () => {
    if (lostMerge) {
      lostMerge = false;
      throw new Error("Merge reply lost");
    }
  };
  f.knobs.afterReceipt = (_n, phase) => {
    if (phase === "merged" && lostReceipt) {
      lostReceipt = false;
      throw new Error("Receipt reply lost");
    }
  };
  await assert.rejects(apply(f, [8]), /Merge reply lost/);
  assert.equal(f.store.read().next, "merge");
  await assert.rejects(apply(f, [8]), /Receipt reply lost/);
  assert.equal(f.store.read().next, "merged-receipt");
  f.knobs.cleanup = () => {
    throw new Error("Preserve local handoff file");
  };
  await assert.rejects(apply(f, [8]), /Preserve local handoff file/);
  assert.equal(f.store.read().next, "cleanup");
  f.knobs.cleanup = null;
  assert.equal((await apply(f, [8])).status, "complete");
  for (const op of ["create-comment", "edit-comment", "merge", "cleanup"])
    assert.equal(operations(f, op).length, 1, op);
});

test("a base advance or new required result invalidates a previously green observation", async () => {
  for (const move of ["base", "checks"]) {
    const f = orderedFixture([8]);
    let count = 0;
    f.knobs.onVerify = (p) => {
      if (++count !== 2) return;
      if (move === "base") f.advance(hash("d"));
      else p.gate = "failure";
    };
    const result = await apply(f, [8], { timeout: 1 });
    assert.equal(result.status, "timeout");
    assert.equal(operations(f, "merge").length, 0);
  }
});

test("a visible successful merge reaches reconciliation without a fixed wait", async () => {
  const f = orderedFixture([8]);
  const result = await apply(f, [8], {
    sleep() {
      assert.fail("The confirmed merge should not sleep");
    },
  });
  assert.equal(result.status, "complete");
  assert.equal(operations(f, "merge").length, 1);
  assert.equal(operations(f, "edit-comment").length, 1);
});

test("an accepted merge waits for visibility and resumes without resubmitting", async () => {
  const f = orderedFixture([8]);
  const inspect = f.client.inspect;
  const open = inspect(8);
  const waits = [];
  let readsWhileHidden = 0;
  let hidden = true;
  f.client.inspect = (number) => {
    const current = inspect(number);
    if (current.pr.merged && hidden) {
      readsWhileHidden++;
      return open;
    }
    return current;
  };
  const delayed = await apply(f, [8], {
    timeout: 1,
    sleep(ms) {
      waits.push(ms);
      return f.sleep(ms);
    },
  });
  assert.equal(delayed.status, "timeout");
  assert.match(delayed.reason, /accepted the merge/);
  assert.deepEqual(waits, [1000]);
  assert.equal(readsWhileHidden, 2);
  assert.equal(operations(f, "merge").length, 1);
  assert.equal(f.store.read().items[0].mergeSubmitted, true);

  hidden = false;
  f.advance(hash("d"));
  assert.equal((await apply(f, [8])).status, "complete");
  assert.equal(operations(f, "merge").length, 1);
  assert.equal(operations(f, "edit-comment").length, 1);
  assert.equal(operations(f, "cleanup").length, 1);
  assert.equal(f.store.read().items[0].mergeSubmitted, undefined);
});

test("only the reviewed server merge tree from the expected parents is adopted", async () => {
  const f = orderedFixture([8, 9]);
  f.knobs.onUpdate = (_p, commit) => {
    commit.tree.sha = hash("e");
  };
  const result = await apply(f, [8, 9]);
  assert.equal(result.status, "inspect-head");
  assert.equal(result.current, 9);
  assert.deepEqual(
    operations(f, "merge").map((e) => e.n),
    [8],
  );
  assert.match(result.diffUrl, /compare/);
});

test("a dependency item keeps its existing semantic approval boundary", async () => {
  const f = orderedFixture([8, 9, 10]);
  const bot = f.prs.get(9);
  bot.owner = "dependabot[bot]";
  bot.branch = "dependabot/npm_and_yarn/test";
  assert.equal((await apply(f, [8, 9, 10])).status, "dependency-approval");
  assert.deepEqual(
    operations(f, "merge").map((e) => e.n),
    [8],
  );
  const record = {
    schemaVersion: 1,
    repository: "retroSoC/website",
    base: "main",
    pullRequests: [{ number: 9 }],
  };
  await assert.rejects(
    apply(f, [8, 9, 10], {
      dependencyApproval: { ...record, base: "develop" },
    }),
    /original dependency/,
  );
  let delegated = false;
  f.client.dependency = async (item, saved) => {
    assert.equal(item.number, 9);
    assert.deepEqual(saved, record);
    delegated = true;
    bot.merged = true;
    f.advance(bot.merge);
  };
  const result = await apply(f, [8, 9, 10], { dependencyApproval: record });
  assert.equal(result.status, "complete");
  assert.ok(delegated);
  assert.deepEqual(
    operations(f, "merge").map((e) => e.n),
    [8, 10],
  );
  assert.equal(f.comments.has(9), false);
});

test("a draft and an unresolved conflict stay at the front of the authorized queue", async () => {
  for (const mode of ["draft", "conflict"]) {
    const f = orderedFixture([8, 9]);
    f.prs.get(8)[mode] = true;
    const result = await apply(f, [8, 9]);
    assert.equal(result.current, 8);
    assert.equal(result.status, mode === "draft" ? "hold" : "repair");
    assert.equal(operations(f, "merge").length, 0);
  }
});

test("inspecting a docs PR reports readiness without writes", async () => {
  const f = orderedFixture([8]);
  f.prs.get(8).scope = "docs";
  f.store.save = () => assert.fail("Inspection saved a queue checkpoint");
  const read = await runOrdered([8], f);
  assert.equal(read.status, "read-only");
  assert.equal(read.observations[0].gate.state, "ready");
  assert.equal(read.observations[0].gate.proof.scope, "docs");
  assert.deepEqual(f.events, []);
  assert.equal(f.comments.size, 0);
  assert.equal(f.store.read(), null);
});

test("an authorized docs PR merges with its unselected builds skipped", async () => {
  const f = orderedFixture([8]);
  f.prs.get(8).scope = "docs";
  assert.equal((await apply(f, [8])).status, "complete");
  assert.equal(operations(f, "merge").length, 1);
});

test("an external merge with expired evidence never inherits a failed or stale run link", async () => {
  const f = orderedFixture([8]);
  f.prs.get(8).gate = "failure";
  assert.equal((await apply(f, [8])).status, "repair");
  f.prs.get(8).expired = true;
  f.externalMerge(8);
  assert.equal((await apply(f, [8])).status, "complete");
  assert.equal(
    f.comments.get(8).value.runUrl,
    "https://github.com/retroSoC/website/pull/8/checks",
  );
  assert.equal(operations(f, "merge").length, 0);

  const stale = orderedFixture([8]);
  stale.knobs.onVerify = (() => {
    let n = 0;
    return () => {
      if (++n === 2) stale.advance(hash("d"));
    };
  })();
  assert.equal((await apply(stale, [8], { timeout: 1 })).status, "timeout");
  stale.prs.get(8).expired = true;
  stale.externalMerge(8);
  assert.equal((await apply(stale, [8])).status, "complete");
  assert.equal(
    stale.comments.get(8).value.runUrl,
    "https://github.com/retroSoC/website/pull/8/checks",
  );
});

test("a merged receipt links to PR checks when the run used a different base", async () => {
  const f = orderedFixture([8]);
  f.externalMerge(8, hash("d"));
  const report = await runOrdered([8], f);
  assert.equal(report.observations[0].gate.verification, "unconfirmed");
  assert.equal((await apply(f, [8])).status, "complete");
  assert.equal(
    f.comments.get(8).value.runUrl,
    "https://github.com/retroSoC/website/pull/8/checks",
  );
  assert.equal(operations(f, "merge").length, 0);
});

test("linked worktrees share one atomic checkpoint and reads leave it absent", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "q3-"));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  const primary = join(temp, "p"),
    linked = join(temp, "w");
  const git = (cwd, ...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "-c",
        "commit.gpgSign=false",
        ...args,
      ],
      { cwd, stdio: "pipe" },
    );
  git(temp, "init", "--quiet", "-b", "main", primary);
  git(primary, "commit", "-qm", "Base", "--allow-empty");
  git(primary, "worktree", "add", "--quiet", "-b", "dev/test", linked);
  const a = queueStore(primary),
    b = queueStore(linked);
  assert.equal(a.path, b.path);
  assert.equal(a.read(), null);
  assert.equal(existsSync(dirname(a.path)), false);
  a.save({ phase: 1 });
  assert.deepEqual(b.read(), { phase: 1 });
  b.save({ phase: 2 });
  assert.deepEqual(JSON.parse(readFileSync(a.path, "utf8")), { phase: 2 });
  writeFileSync(a.path, "{");
  assert.throws(() => b.read(), /preserve it for inspection/i);
  git(primary, "switch", "-qc", "dev/other");
  const head = git(primary, "rev-parse", "HEAD").toString().trim();
  assert.throws(() => selectMainForCleanup(primary, []), /Preserve local work/);
  const known = [{ branch: "dev/other", heads: [head], mergeSha: head }];
  writeFileSync(join(primary, "handoff.txt"), "Local-only note\n");
  assert.throws(
    () => selectMainForCleanup(primary, known),
    /Preserve local work/,
  );
  assert.equal(
    readFileSync(join(primary, "handoff.txt"), "utf8"),
    "Local-only note\n",
  );
  rmSync(join(primary, "handoff.txt"));
  selectMainForCleanup(primary, known);
  assert.equal(
    git(primary, "branch", "--show-current").toString().trim(),
    "main",
  );
});
