import { execFileSync } from "node:child_process";

export function pathsFromDiff(output) {
  if (output === "") return [];
  const fields = output.split("\0");
  if (fields.pop() !== "") throw new Error("Incomplete NUL-delimited Git diff");
  const paths = [];
  for (let i = 0; i < fields.length;) {
    const status = fields[i++];
    if (!/^(?:[ADMTUXB]|[RC]\d{1,3})$/.test(status))
      throw new Error("Unknown Git change status");
    const width = /^[RC]/.test(status) ? 2 : 1;
    for (let n = 0; n < width; n++) {
      if (!fields[i]) throw new Error("Missing path in Git diff");
      paths.push(fields[i++]);
    }
  }
  return paths;
}

export function pathScope(path) {
  if (
    /^(?:README\.md|AGENTS\.md|docs\/.+\.md|\.github\/(?:PULL_REQUEST_TEMPLATE(?:\.md|\/.+\.md)|ISSUE_TEMPLATE\/.+\.(?:md|ya?ml)))$/.test(
      path,
    )
  )
    return "docs";
  return "full";
}

export function classify(paths) {
  return paths.length && paths.every((path) => pathScope(path) === "docs")
    ? "docs"
    : "full";
}

export function changedPaths(cwd, baseRef, headRef) {
  function git(...args) {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
  }
  const resolveCommit = (ref) =>
    git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").trim();
  const head = resolveCommit(headRef ?? "HEAD");
  const base = resolveCommit(baseRef);
  const mergeBase = git("merge-base", base, head).trim();
  const diff = (...args) =>
    pathsFromDiff(
      git("diff", "--name-status", "-z", "--find-renames", ...args, "--"),
    );
  const paths = new Set(diff(mergeBase, head));
  if (headRef === undefined) {
    // A staged change can be reversed in the working tree. Inspect each layer.
    for (const path of [
      ...diff("--cached", head),
      ...diff(),
      ...git("ls-files", "--others", "--exclude-standard", "-z")
        .split("\0")
        .filter(Boolean),
    ])
      paths.add(path);
  }
  return { mergeBase, head, paths: [...paths].sort() };
}

export function commandsFor(scope) {
  if (scope !== "docs" && scope !== "full")
    throw new Error("Unknown verification scope: " + scope);
  return {
    quality:
      scope === "docs"
        ? ["verify:docs"]
        : ["run doctor", "verify:fast", "test:workflow"],
    web: scope === "full" ? ["build", "smoke:web"] : [],
  };
}

const docsReplayInputs = new Set([
  ".agents/skills/verify-website-change/SKILL.md",
  ".github/actions/setup-workspace/action.yml",
  ".github/workflows/verify.yml",
  ".node-version",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "scripts/ci/check-plan.mjs",
  "scripts/ci/skill-replays.mjs",
  "scripts/markdown-links.mjs",
  "scripts/verify-change.mjs",
  "tests/replays/docs-only.test.mjs",
  "tests/skills/replays.json",
]);

export function needsDocsReplay(paths) {
  return paths.some((path) => docsReplayInputs.has(path));
}
