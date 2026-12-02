import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { changedPaths } from "./ci/check-plan.mjs";

const folded = (path) =>
  process.platform === "win32" ? path.toLowerCase() : path;
const bare = (path) => folded(path).replace(/\/$/, "");
const covers = (scope, path) =>
  bare(scope) === bare(path) ||
  (scope.endsWith("/") && folded(path).startsWith(folded(scope)));

function scopePath(value) {
  const path = /^\x60([^\x60]+)\x60$/.exec(value)?.[1];
  if (
    !path ||
    /[\\:*?]/.test(path) ||
    path
      .replace(/\/$/, "")
      .split("/")
      .some((part) => !part || part === "." || part === "..")
  )
    throw new Error(
      "List each repository-relative file or directory in backticks.",
    );
  return path;
}

export function parseTaskCard(markdown) {
  const lines = markdown.replace(/^\uFEFF/, "").split(/\r?\n/);
  function field(name) {
    const label = "- " + name + ":";
    const matches = lines.flatMap((line, index) =>
      line.startsWith(label) ? [index] : [],
    );
    if (matches.length > 1) throw new Error("Duplicate field " + name + ".");
    if (matches.length === 0) return { value: "", entries: [] };
    const index = matches[0];
    const value = lines[index].slice(label.length).trim();
    const entries = [];
    for (const line of lines.slice(index + 1)) {
      const bullet = /^ {2,4}- (.+)$/.exec(line);
      if (!bullet) break;
      entries.push(bullet[1].trim());
    }
    return { value, entries };
  }
  function entries(name) {
    const list = field(name);
    if (list.value)
      throw new Error("Review the free-form " + name + " field manually.");
    return list.entries;
  }
  const branch = /^\x60([^\s\x60]+)\x60\.?$/.exec(field("Branch").value)?.[1];
  const baseSha = /^\x60[^\s\x60@]+@([a-f0-9]{40})\x60\.?$/.exec(
    field("Base branch and full SHA").value,
  )?.[1];
  if (!branch || !baseSha)
    throw new Error("Give the branch and base branch@SHA in backticks.");
  const allowed = entries("Allowed write paths").map(scopePath);
  if (!allowed.length) throw new Error("List the allowed write paths.");
  const writers = entries("Shared files and their sole writer").map((row) => {
    const match = /^(\x60[^\x60]+\x60) -> \x60([^\s\x60]+)\x60$/.exec(row);
    if (!match)
      throw new Error("Use a path and a writer branch separated by ->.");
    return { path: scopePath(match[1]), branch: match[2] };
  });
  const dependencies = entries("Depends on").map((row) => {
    const value = /^\x60([^\s\x60]+)\x60$/.exec(row)?.[1];
    if (!value) throw new Error("List each dependency branch in backticks.");
    return value;
  });
  return { branch, baseSha, allowed, writers, dependencies };
}

export function compareTaskScopes(tasks) {
  const reviewed = tasks.map((task) => ({
    ...task,
    outsideScope: task.paths.filter(
      (path) => !task.allowed.some((scope) => covers(scope, path)),
    ),
    ownershipViolations: task.paths.flatMap((path) =>
      task.writers
        .filter(
          (rule) => rule.branch !== task.branch && covers(rule.path, path),
        )
        .map((rule) => ({ path, writer: rule.branch })),
    ),
  }));
  const overlaps = [];
  for (const [index, first] of reviewed.entries()) {
    const firstPaths = new Set([...first.allowed, ...first.paths]);
    for (const second of reviewed.slice(index + 1)) {
      const paths = new Set();
      for (const left of firstPaths) {
        for (const right of new Set([...second.allowed, ...second.paths])) {
          if (covers(left, right)) paths.add(right);
          else if (covers(right, left)) paths.add(left);
        }
      }
      for (const path of [...paths].sort()) {
        const branches = [first.branch, second.branch];
        const writers = [first, second].map((task) =>
          task.writers
            .filter((rule) => covers(rule.path, path))
            .map((rule) => rule.branch),
        );
        const declared = [...new Set(writers.flat())];
        const writer = declared.length === 1 ? declared[0] : null;
        const waiting = writer === first.branch ? second : first;
        const owner = writer === first.branch ? first : second;
        const ordered =
          branches.includes(writer) &&
          writers.every((entries) => entries.includes(writer)) &&
          waiting.dependencies.includes(writer) &&
          !owner.dependencies.includes(waiting.branch) &&
          !waiting.paths.some((changed) => covers(path, changed));
        overlaps.push({
          branches,
          path,
          writer,
          declaredWriters: declared,
          order: ordered ? [writer, waiting.branch] : null,
          status: ordered ? "ordered" : "conflict",
        });
      }
    }
  }
  return { tasks: reviewed, overlaps };
}

function activeWorktrees(cwd) {
  return execFileSync("git", ["worktree", "list", "--porcelain", "-z"], {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  })
    .split("\0\0")
    .flatMap((entry) => {
      const lines = entry.split("\0");
      const branch = lines.find((line) =>
        line.startsWith("branch refs/heads/"),
      );
      return branch
        ? [
            {
              path: lines[0].slice("worktree ".length),
              head: lines[1].slice("HEAD ".length),
              branch: branch.slice("branch refs/heads/".length),
            },
          ]
        : [];
    });
}

export function inspectTaskScopes(files, cwd) {
  const worktrees = activeWorktrees(cwd);
  const tasks = [];
  const manualReview = [];
  const registered = new Set();
  for (const source of files) {
    let branch;
    try {
      const card = parseTaskCard(readFileSync(source, "utf8"));
      branch = card.branch;
      if (registered.has(branch))
        throw new Error("Branch has multiple task cards.");
      registered.add(branch);
      const worktree = worktrees.find((item) => item.branch === branch);
      const diff = worktree
        ? changedPaths(worktree.path, card.baseSha)
        : { paths: [] };
      if (worktree && worktree.head !== diff.head)
        throw new Error("The worktree head changed while reading its diff.");
      tasks.push({
        source,
        ...card,
        worktree: worktree?.path ?? null,
        head: diff.head ?? null,
        paths: diff.paths,
      });
    } catch (error) {
      manualReview.push({
        source,
        branch: branch ?? null,
        reason: error.message,
      });
    }
  }
  for (const worktree of worktrees) {
    if (worktree.branch !== "main" && !registered.has(worktree.branch))
      manualReview.push({
        branch: worktree.branch,
        worktree: worktree.path,
        reason: "No structured task card for the worktree.",
      });
  }
  return { ...compareTaskScopes(tasks), manualReview };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const { positionals } = parseArgs({ allowPositionals: true });
    if (!positionals.length)
      throw new Error("Usage: node scripts/task-scope.mjs <task-card.md>...");
    process.env.GIT_OPTIONAL_LOCKS = "0";
    const result = inspectTaskScopes(positionals, process.cwd());
    console.log(JSON.stringify(result, null, 2));
    if (
      result.tasks.some(
        (task) => task.outsideScope.length || task.ownershipViolations.length,
      ) ||
      result.overlaps.some((row) => row.status === "conflict")
    )
      process.exitCode = 1;
    else if (result.manualReview.length) process.exitCode = 2;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
