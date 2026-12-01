import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  hiddenIndexPaths,
  inspectOperation,
  inspectTaskFiles,
  listWorktrees,
  finishMergedTask,
} from "../finish-merged-task.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  }).trimEnd();
}

// Git's common directory is stable when a task worktree is moved or removed.
export function queueStore(cwd) {
  const common = realpathSync(
    git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"),
  );
  const path = join(common, "retrosoc", "ordered-prs.json");
  return {
    path,
    read() {
      try {
        return JSON.parse(readFileSync(path, "utf8"));
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw new Error(
          "Cannot read the existing queue checkpoint at " +
            path +
            ". Preserve it for inspection.",
          { cause: error },
        );
      }
    },
    save(state) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      const temp = path + "." + randomUUID() + ".tmp";
      try {
        writeFileSync(temp, JSON.stringify(state, null, 2) + "\n", {
          flag: "wx",
          mode: 0o600,
        });
        renameSync(temp, path);
      } finally {
        rmSync(temp, { force: true });
      }
    },
  };
}

export function primaryCheckout(cwd) {
  const primary = listWorktrees(cwd)[0]?.worktree;
  if (!primary) throw new Error("Cannot identify the primary checkout.");
  return realpathSync(primary);
}

export function selectMainForCleanup(primary, mergedTopics) {
  const ref = git(primary, "symbolic-ref", "HEAD");
  if (ref === "refs/heads/main") return;
  const local = git(primary, "rev-parse", "HEAD");
  const known = mergedTopics.some(
    (row) =>
      row.mergeSha &&
      "refs/heads/" + row.branch === ref &&
      row.heads.includes(local),
  );
  if (
    !known ||
    git(
      primary,
      "--no-optional-locks",
      "status",
      "--porcelain",
      "--untracked-files=normal",
      "--ignore-submodules=none",
    ) ||
    hiddenIndexPaths(primary).length
  )
    throw new Error(
      "Preserve local work, switch the primary checkout to main, then resume this batch.",
    );
  inspectOperation(primary);
  if (
    git(primary, "symbolic-ref", "HEAD") !== ref ||
    git(primary, "rev-parse", "HEAD") !== local
  )
    throw new Error("The primary checkout changed during cleanup.");
  git(primary, "switch", "--no-overwrite-ignore", "main");
}

export function finishOrderedItem(
  item,
  registeredHeads,
  primary,
  mergedTopics,
) {
  selectMainForCleanup(primary, mergedTopics);
  advanceRegisteredTopic(item, registeredHeads, primary);
  return finishMergedTask(String(item.number), {
    apply: true,
    cwd: primary,
    log: (message) => console.error(message),
  });
}

// GitHub may have synced the topic while its local branch stayed at a known head.
// A checked-out branch needs its index and working tree updated by Git as well.
export function advanceRegisteredTopic(item, registeredHeads, primary) {
  const ref = "refs/heads/" + item.pr.head.ref;
  git(primary, "check-ref-format", ref);
  const rows = git(
    primary,
    "for-each-ref",
    "--format=%(refname) %(objectname) %(symref)",
    ref,
  ).split("\n");
  const row = rows.find((line) => line.startsWith(ref + " "));
  const [, local, symbolic] = row?.split(" ") ?? [];
  if (
    local &&
    local !== item.headSha &&
    !symbolic &&
    registeredHeads.includes(local)
  ) {
    git(
      primary,
      "fetch",
      "--no-prune",
      "--no-tags",
      "origin",
      "refs/pull/" + item.number + "/head",
    );
    if (git(primary, "rev-parse", "FETCH_HEAD") !== item.headSha)
      throw new Error("The PR head changed during cleanup.");
    git(primary, "merge-base", "--is-ancestor", local, item.headSha);
    const linked = listWorktrees(primary).filter((tree) => tree.branch === ref);
    if (!linked.length)
      git(primary, "update-ref", "--no-deref", ref, item.headSha, local);
    else {
      const [tree] = linked;
      if (
        linked.length !== 1 ||
        tree.HEAD !== local ||
        "locked" in tree ||
        "prunable" in tree
      )
        throw new Error("Inspect the occupied topic before cleanup.");
      inspectTaskFiles(tree.worktree);
      if (
        git(tree.worktree, "symbolic-ref", "HEAD") !== ref ||
        git(tree.worktree, "rev-parse", "HEAD") !== local
      )
        throw new Error("The task checkout changed before fast-forward.");
      git(
        tree.worktree,
        "merge",
        "--ff-only",
        "--no-overwrite-ignore",
        item.headSha,
      );
    }
  }
}
