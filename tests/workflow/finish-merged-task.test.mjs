import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { finishMergedTask } from "../../scripts/finish-merged-task.mjs";

function git(cwd, ...args) {
  return execFileSync(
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
    {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  ).trimEnd();
}

// Every ref, worktree, commit and push in these scenarios belongs to a temporary local repository.
function mergedPr(t, { squash = false } = {}) {
  const temp = realpathSync(tmpdir());
  const root = mkdtempSync(join(temp, "rw-"));
  t.after(() => {
    const directory = realpathSync(root);
    assert.equal(dirname(directory), temp);
    assert.ok(basename(directory).startsWith("rw-"));
    rmSync(directory, { recursive: true, force: true, maxRetries: 4 });
  });
  const cwd = join(root, "w");
  const origin = join(root, "origin.git");
  const tree = join(root, "t w");
  const publisher = join(root, "i");
  const topic = "dev/task";
  mkdirSync(cwd);
  git(root, "init", "--bare", "--initial-branch=main", origin);
  git(cwd, "init", "--initial-branch=main");
  git(cwd, "remote", "add", "origin", origin);
  writeFileSync(join(cwd, ".gitignore"), "*.private\nnode_modules/\n");
  git(cwd, "add", ".gitignore");
  git(cwd, "commit", "-m", "Base");
  const base = git(cwd, "rev-parse", "HEAD");
  git(cwd, "worktree", "add", "-b", topic, tree);
  git(cwd, "config", "branch." + topic + ".remote", "origin");
  writeFileSync(join(tree, "tracked.txt"), "topic\n");
  git(tree, "add", "tracked.txt");
  git(tree, "commit", "-m", "Topic");
  const head = git(tree, "rev-parse", "HEAD");
  git(cwd, "push", "origin", "main", topic);
  git(cwd, "worktree", "add", "--detach", publisher, base);
  if (squash) {
    git(publisher, "merge", "--squash", topic);
    git(publisher, "commit", "-m", "Squash PR");
  } else {
    git(publisher, "merge", "--no-ff", "-m", "Merge PR", topic);
  }
  const merge = git(publisher, "rev-parse", "HEAD");
  git(publisher, "push", "origin", "HEAD:main");
  git(cwd, "worktree", "remove", publisher);
  const pr = {
    state: "MERGED",
    baseRefName: "main",
    headRefName: topic,
    headRefOid: head,
    mergeCommit: { oid: merge },
    isCrossRepository: false,
  };
  const logs = [];
  const finish = (apply = false, options = {}) =>
    finishMergedTask("7", {
      cwd,
      fetchPr: () => pr,
      apply,
      log: (line) => logs.push(line),
      ...options,
    });
  const remoteHead = () =>
    git(cwd, "ls-remote", "--heads", "origin", "refs/heads/" + topic).split(
      "\t",
    )[0];
  return {
    cwd,
    origin,
    tree,
    topic,
    base,
    head,
    merge,
    pr,
    logs,
    finish,
    remoteHead,
  };
}

for (const squash of [false, true]) {
  test(
    "audits, completes and repeats a " +
      (squash ? "squashed" : "merged") +
      " PR",
    (t) => {
      const task = mergedPr(t, { squash });
      const mainNote = join(task.cwd, "another-task.txt");
      writeFileSync(mainNote, "independent work\n");
      task.finish();
      assert.equal(git(task.cwd, "rev-parse", "main"), task.base);
      assert.equal(task.remoteHead(), task.head);
      assert.ok(existsSync(task.tree));
      task.finish(true);
      assert.equal(git(task.cwd, "rev-parse", "main"), task.merge);
      assert.ok(existsSync(mainNote));
      assert.equal(task.remoteHead(), "");
      assert.equal(git(task.cwd, "branch", "--list", task.topic), "");
      assert.doesNotMatch(
        git(task.cwd, "config", "--local", "--list"),
        /branch\.dev\/task\./,
      );
      assert.equal(existsSync(task.tree), false);
      assert.doesNotMatch(git(task.cwd, "worktree", "list"), /t w/);
      task.finish(true);
      assert.match(task.logs.at(-1), /are absent/);
    },
  );
}

test("a moved remote branch preserves the local branch and checkout", (t) => {
  const task = mergedPr(t);
  git(
    task.origin,
    "update-ref",
    "refs/heads/" + task.topic,
    task.merge,
    task.head,
  );
  assert.throws(() => task.finish(true), /Remote topic moved/);
  assert.equal(task.remoteHead(), task.merge);
  assert.equal(git(task.cwd, "rev-parse", task.topic), task.head);
  assert.ok(existsSync(task.tree));
});

test("untracked and ignored worktree material blocks the first deletion", (t) => {
  const task = mergedPr(t);
  const collision = join(task.cwd, "tracked.txt");
  writeFileSync(collision, "main's local copy\n");
  assert.throws(() => task.finish(true));
  assert.equal(readFileSync(collision, "utf8"), "main's local copy\n");
  assert.equal(task.remoteHead(), task.head);
  rmSync(collision);
  const generated = join(task.tree, "node_modules");
  mkdirSync(generated);
  const localPatch = join(generated, "private-handoff.txt");
  writeFileSync(localPatch, "unpublished work\n");
  writeFileSync(join(task.tree, "own.private"), "private note\n");
  for (const apply of [false, true]) {
    assert.throws(
      () => task.finish(apply),
      (error) =>
        /Handoff material \(1\).*own\.private/.test(error.message) &&
        /output paths requiring provenance checks \(1\).*node_modules/.test(
          error.message,
        ) &&
        !error.message.includes("unpublished work"),
    );
    assert.equal(readFileSync(localPatch, "utf8"), "unpublished work\n");
    assert.equal(task.remoteHead(), task.head);
  }
  rmSync(join(task.tree, "own.private"));
  assert.throws(() => task.finish(true), /output paths requiring provenance/);
  assert.ok(existsSync(localPatch));
  rmSync(localPatch);
  rmdirSync(generated);
  for (const file of ["handoff.txt", "credentials.private"]) {
    writeFileSync(join(task.tree, file), "private fixture\n");
    assert.throws(
      () => task.finish(true),
      (error) =>
        error.message.includes(file) &&
        !error.message.includes("private fixture"),
    );
    assert.ok(existsSync(join(task.tree, file)));
    assert.equal(task.remoteHead(), task.head);
    assert.equal(git(task.cwd, "rev-parse", "main"), task.base);
    rmSync(join(task.tree, file));
  }
  git(task.tree, "update-index", "--assume-unchanged", "tracked.txt");
  writeFileSync(join(task.tree, "tracked.txt"), "local-only edit\n");
  assert.equal(git(task.tree, "status", "--short"), "");
  assert.throws(() => task.finish(true), /tracked\.txt/);
  assert.equal(task.remoteHead(), task.head);
});

test("refuses an unrelated PR, push destination, divergent main or local topic", (t) => {
  const task = mergedPr(t);
  for (const changes of [
    { state: "CLOSED" },
    { isCrossRepository: true },
    { baseRefName: "release" },
    { headRefName: "main" },
  ]) {
    assert.throws(() =>
      task.finish(true, { fetchPr: () => ({ ...task.pr, ...changes }) }),
    );
  }
  git(
    task.cwd,
    "remote",
    "set-url",
    "--push",
    "origin",
    "https://github.com/elsewhere/website.git",
  );
  assert.throws(() => task.finish(true), /origin|destination/i);
  git(task.cwd, "config", "--unset", "remote.origin.pushurl");
  git(task.cwd, "commit", "--allow-empty", "-m", "Local main work");
  const extra = git(task.cwd, "rev-parse", "HEAD");
  assert.throws(() => task.finish(true), /ahead of or diverged/);
  assert.equal(git(task.cwd, "rev-parse", "main"), extra);
  git(task.tree, "commit", "--allow-empty", "-m", "New local topic work");
  assert.throws(() => task.finish(true), /Local topic changed/);
  assert.equal(task.remoteHead(), task.head);
  assert.ok(existsSync(task.tree));
});

test("a new local commit after the remote deletion survives and can be handed off", (t) => {
  const task = mergedPr(t);
  assert.throws(
    () =>
      task.finish(true, {
        log(line) {
          if (line.startsWith("Removed the remote topic"))
            git(task.tree, "commit", "--allow-empty", "-m", "Concurrent work");
        },
      }),
    /Local topic changed/,
  );
  assert.equal(task.remoteHead(), "");
  assert.notEqual(git(task.cwd, "rev-parse", task.topic), task.head);
  assert.ok(existsSync(task.tree));
});
