import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

function run(command, args, cwd) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
}

function status(cwd, args) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  throw new Error(
    result.stderr.trim() || "Git could not check repository state.",
  );
}

export function repositoryName(remote) {
  const match =
    /^(?:https?:\/\/|ssh:\/\/(?:[^/@]+@)?|[^/@\s]+@)([A-Za-z0-9.-]+)(?:\/|:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      remote,
    );
  if (!match)
    throw new Error(
      "Cannot establish the GitHub hostname, owner and repository from origin.",
    );
  return match.slice(1).join("/");
}

function readPullRequest(number, origin, cwd) {
  const fields =
    "state,baseRefName,headRefName,headRefOid,mergeCommit,isCrossRepository,url";
  return JSON.parse(
    run(
      "gh",
      [
        "pr",
        "view",
        number,
        "--repo",
        repositoryName(origin),
        "--json",
        fields,
      ],
      cwd,
    ),
  );
}

export function listWorktrees(cwd) {
  return run("git", ["worktree", "list", "--porcelain", "-z"], cwd)
    .split("\0\0")
    .filter(Boolean)
    .map((record) =>
      Object.fromEntries(
        record.split("\0").map((field) => {
          const space = field.indexOf(" ");
          return space < 0
            ? [field, true]
            : [field.slice(0, space), field.slice(space + 1)];
        }),
      ),
    );
}

export function hiddenIndexPaths(path) {
  // Git status omits tracked files deliberately hidden by these index flags.
  return run("git", ["ls-files", "-v", "-z"], path)
    .split("\0")
    .filter(
      (record) =>
        /^[a-z] /.test(record) ||
        (record.startsWith("S ") && existsSync(join(path, record.slice(2)))),
    )
    .map((record) => record.slice(2));
}

const generatedPaths = new Set([
  "node_modules/",
  "packages/contracts/node_modules/",
  "packages/contracts/dist/",
  "apps/backend/node_modules/",
  "apps/backend/.medusa/",
  "apps/storefront/node_modules/",
  "apps/storefront/.next/",
  "apps/storefront/.source/",
  "apps/storefront/next-env.d.ts",
  "apps/storefront/tsconfig.tsbuildinfo",
]);

export function inspectTaskFiles(path) {
  const args = [
    "--no-optional-locks",
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=normal",
    "--ignore-submodules=none",
    "--ignored=matching",
  ];
  const changes = run("git", args, path).split("\0").filter(Boolean);
  const generated = [];
  const handoff = [];
  for (const entry of changes) {
    if (entry.startsWith("!! ") && generatedPaths.has(entry.slice(3))) {
      generated.push(entry.slice(3));
    } else {
      handoff.push(entry);
    }
  }
  handoff.push(...hiddenIndexPaths(path));
  if (generated.length || handoff.length) {
    const lines = ["Preserve and inspect local material in " + path + "."];
    for (const [label, entries] of [
      ["Handoff material", handoff],
      ["Recognized output paths requiring provenance checks", generated],
    ]) {
      if (entries.length)
        lines.push(
          label +
            " (" +
            entries.length +
            "): " +
            entries
              .slice(0, 12)
              .map((entry) => JSON.stringify(entry))
              .join(", "),
        );
    }
    throw new Error(lines.join("\n"));
  }
  inspectOperation(path);
}

export function inspectOperation(path) {
  const gitDirectory = run(
    "git",
    ["rev-parse", "--absolute-git-dir"],
    path,
  ).trimEnd();
  for (const name of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "BISECT_START",
    "rebase-apply",
    "rebase-merge",
    "sequencer",
  ]) {
    if (existsSync(join(gitDirectory, name)))
      throw new Error("Finish or hand off " + name + " in " + path + ".");
  }
}

export function finishMergedTask(
  number,
  {
    cwd = process.cwd(),
    apply = false,
    fetchPr = readPullRequest,
    log = console.log,
  } = {},
) {
  if (!/^[1-9]\d*$/.test(number))
    throw new Error(
      "Usage: node scripts/finish-merged-task.mjs <pr-number> [--apply]",
    );
  cwd = run("git", ["rev-parse", "--show-toplevel"], cwd).trimEnd();
  const git = (...args) => run("git", args, cwd).trimEnd();
  const ensureMainCheckout = () => {
    if (git("symbolic-ref", "HEAD") !== "refs/heads/main")
      throw new Error("Run from the checkout on main.");
  };
  ensureMainCheckout();
  const origin = git("remote", "get-url", "--all", "origin");
  const target = git("remote", "get-url", "--push", "--all", "origin");
  if (
    origin.includes("\n") ||
    target.includes("\n") ||
    (target !== origin &&
      repositoryName(target).toLowerCase() !==
        repositoryName(origin).toLowerCase())
  ) {
    throw new Error(
      "Origin must have one fetch and one push destination for the same repository.",
    );
  }
  const pr = fetchPr(String(number), origin, cwd);
  const topic = pr.headRefName;
  const head = pr.headRefOid;
  const merge = pr.mergeCommit?.oid;
  if (
    pr.state !== "MERGED" ||
    pr.baseRefName !== "main" ||
    pr.isCrossRepository !== false
  ) {
    throw new Error("Expected a merged, same-repository PR targeting main.");
  }
  if (
    typeof topic !== "string" ||
    !topic ||
    topic.startsWith("-") ||
    ["main", "head"].includes(topic.toLowerCase()) ||
    ![head, merge].every((sha) => /^[0-9a-f]{40}$/.test(sha))
  ) {
    throw new Error("Missing or unsafe PR head, topic or merge commit.");
  }
  const ref = "refs/heads/" + topic;
  git("check-ref-format", ref);
  log(
    "PR #" +
      number +
      " merged into main. Topic " +
      topic +
      ", final head " +
      head +
      ", merge " +
      merge +
      ".",
  );
  function remoteHeads() {
    const lines = git("ls-remote", "--heads", "origin", "refs/heads/main", ref);
    const refs = new Map(
      lines
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const [sha, name] = line.split("\t");
          return [name, sha];
        }),
    );
    const main = refs.get("refs/heads/main");
    const remoteTopic = refs.get(ref);
    if (!/^[0-9a-f]{40}$/.test(main))
      throw new Error("Origin has no verifiable main branch.");
    if (remoteTopic && remoteTopic !== head)
      throw new Error(
        "Remote topic moved to " + remoteTopic + ". Preserve newer work.",
      );
    return { main, remoteTopic };
  }
  function localState() {
    // A ref name may also prefix other branches. Match the full name.
    const rows = git(
      "for-each-ref",
      "--format=%(refname) %(objectname) %(symref)",
      ref,
    ).split("\n");
    const row = rows.find((line) => line.startsWith(ref + " "));
    const [, commit, symbolicTarget] = row?.split(" ") ?? [];
    if (symbolicTarget || (commit && commit !== head))
      throw new Error(
        "Local topic changed. Preserve " + (symbolicTarget || commit) + ".",
      );
    const trees = listWorktrees(cwd);
    for (const tree of trees) {
      if (tree.detached && tree.HEAD === head)
        throw new Error(
          "Identify and hand off the detached worktree at the PR head: " +
            tree.worktree,
        );
    }
    const linked = trees.filter((tree) => tree.branch === ref);
    for (const tree of linked) {
      if (tree.HEAD !== head || "locked" in tree || "prunable" in tree)
        throw new Error(
          "Inspect the changed or unavailable worktree: " + tree.worktree,
        );
      inspectTaskFiles(tree.worktree);
    }
    return { commit, linked };
  }
  const isAncestor = (first, last) =>
    status(cwd, ["merge-base", "--is-ancestor", first, last]);
  const remote = remoteHeads();
  const local = localState();
  log(
    "Local main " +
      git("rev-parse", "HEAD") +
      ", origin/main " +
      remote.main +
      ".",
  );
  log(
    "Remote topic " +
      (remote.remoteTopic ?? "absent") +
      ", local topic " +
      (local.commit ?? "absent") +
      ", linked worktrees " +
      (local.linked.map((tree) => tree.worktree).join(", ") || "none") +
      ".",
  );
  if (git("rev-parse", "HEAD") !== remote.main) inspectOperation(cwd);
  if (apply)
    git(
      "fetch",
      "--no-tags",
      "--no-prune",
      "origin",
      "refs/heads/main:refs/remotes/origin/main",
    );
  const main = apply
    ? git("rev-parse", "refs/remotes/origin/main")
    : remote.main;
  if (
    !apply &&
    !status(cwd, ["rev-parse", "--quiet", "--verify", main + "^{commit}"])
  ) {
    log(
      "Audit complete. Fetch and main ancestry verification are pending an authorized apply.",
    );
    return;
  }
  if (!isAncestor("HEAD", main))
    throw new Error(
      "Local main is ahead of or diverged from origin/main. Preserve local commits.",
    );
  if (!isAncestor(merge, main))
    throw new Error("The PR merge commit is absent from origin/main.");
  if (git("rev-parse", "HEAD") !== main) {
    const touched = new Set(
      git(
        "diff",
        "--no-renames",
        "--name-only",
        "-z",
        "HEAD",
        main,
        "--",
      ).split("\0"),
    );
    const hidden = hiddenIndexPaths(cwd).filter((path) => touched.has(path));
    if (hidden.length)
      throw new Error(
        "Fast-forward would touch a hidden index entry: " +
          JSON.stringify(hidden),
      );
    git("read-tree", "--dry-run", "-u", "-m", "HEAD", main);
  }
  if (!apply) {
    log("Read-only audit complete. Use --apply only for authorized cleanup.");
    return;
  }

  ensureMainCheckout();
  if (git("rev-parse", "HEAD") !== main) {
    inspectOperation(cwd);
    ensureMainCheckout();
    git("merge", "--ff-only", "--no-overwrite-ignore", main);
  }
  if (!isAncestor(merge, "refs/heads/main"))
    throw new Error("The PR merge commit is absent from local main.");
  function recheckWorktrees() {
    const state = localState();
    if (
      state.linked.some(
        (tree) =>
          !local.linked.some((planned) => planned.worktree === tree.worktree),
      )
    ) {
      throw new Error(
        "A new worktree is using the topic. Preserve it for handoff.",
      );
    }
    return state;
  }
  recheckWorktrees();
  if (remoteHeads().remoteTopic) {
    git(
      "push",
      "--no-follow-tags",
      "--force-with-lease=" + ref + ":" + head,
      "origin",
      ":" + ref,
    );
    log("Removed the remote topic at " + head + ".");
  }
  for (const tree of local.linked) {
    // A new file, changed branch or lock can appear after the remote operation.
    if (
      !recheckWorktrees().linked.some(
        (current) => current.worktree === tree.worktree,
      )
    )
      throw new Error("Worktree association changed: " + tree.worktree);
    // The verified checkout can contain long tracked paths on Windows.
    git("-c", "core.longpaths=true", "worktree", "remove", "--", tree.worktree);
    log("Removed the clean worktree " + tree.worktree + ".");
  }
  const remaining = localState();
  if (remaining.linked.length)
    throw new Error("The topic is checked out in another worktree.");
  if (remaining.commit) {
    // update-ref checks the final PR head while holding the ref lock, including after a squash.
    git("update-ref", "--no-deref", "-d", ref, head);
    // Match branch -d's removal of branch-local tracking and description settings.
    const key = topic.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
    if (
      status(cwd, [
        "config",
        "--local",
        "--no-includes",
        "--name-only",
        "--get-regexp",
        "^branch\\." + key + "\\.[^.]+$",
      ])
    ) {
      if (localState().commit)
        throw new Error(
          "Local topic was recreated. Preserve its configuration.",
        );
      git("config", "--local", "--remove-section", "branch." + topic);
    }
    log("Removed the verified local topic at " + head + ".");
  }
  const final = localState();
  if (remoteHeads().remoteTopic || final.commit || final.linked.length)
    throw new Error(
      "Topic state changed during cleanup. Inspect before retrying.",
    );
  log(
    "Verified the merge in main. Remote topic, local topic and linked task worktrees are absent.",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const { values, positionals } = parseArgs({
      options: {
        apply: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: true,
    });
    if (values.help) {
      console.log(
        "Usage: node scripts/finish-merged-task.mjs <pr-number> [--apply]\nThe default is a read-only audit. --apply performs authorized merged-task cleanup.",
      );
    } else if (positionals.length !== 1) {
      throw new Error(
        "Usage: node scripts/finish-merged-task.mjs <pr-number> [--apply]",
      );
    } else {
      finishMergedTask(positionals[0], { apply: values.apply });
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
