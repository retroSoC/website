import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";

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
  if (
    /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|package-lock\.json|yarn\.lock|pnpm-workspace\.yaml|tsconfig[^/]*\.json|\.env[^/]*|medusa-config\.ts)$/.test(
      path,
    ) ||
    /(?:^|[/_.-])(?:payments?|checkout|carts?|orders?|refunds?|inventory|stock|auth|sessions?|migrations?|transactions?|env|environment|bindings?|policy|credentials)(?:$|[/_.-])/i.test(
      path,
    ) ||
    [
      "apps/storefront/src/lib/catalog/server.ts",
      "apps/storefront/src/lib/catalog/invalidation.mts",
    ].includes(path)
  )
    return "full";
  if (
    /^apps\/storefront\/(?:src\/|public\/|components\.json$|postcss\.config\.mjs$)/.test(
      path,
    ) ||
    /^content\/.+\.mdx?$/.test(path)
  )
    return "web";
  if (path.startsWith("apps/backend/src/")) return "backend";
  return "full";
}

export function classify(paths) {
  const scopes = new Set(paths.map(pathScope));
  if (
    !scopes.size ||
    scopes.has("full") ||
    (scopes.has("web") && scopes.has("backend"))
  )
    return "full";
  if (scopes.has("web")) return "web";
  if (scopes.has("backend")) return "backend";
  return "docs";
}

export function describeSelection(
  { mergeBase, head, paths },
  scope,
  committed,
) {
  const mode = committed
    ? "committed PR diff"
    : "including local index, working tree and untracked files";
  const lines = [
    `Merge base ${mergeBase}, head ${head} (${mode})`,
    ...paths.map((file) => `  ${pathScope(file)}  ${JSON.stringify(file)}`),
  ];
  if (!paths.length) {
    lines.push("Empty diff selects full verification.");
  } else if (scope === "full") {
    lines.push(
      paths.some((file) => pathScope(file) === "full")
        ? "Full verification includes shared, sensitive and unclassified paths."
        : "Changes span both storefront and backend.",
    );
  }
  return lines.join("\n");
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
  if (!["docs", "web", "backend", "full"].includes(scope))
    throw new Error("Unknown verification scope: " + scope);
  const quality =
    scope === "docs"
      ? ["verify:docs"]
      : ["run doctor --profile=fixture", "verify:fast"];
  if (scope === "full") quality.push("test:workflow");
  return {
    quality,
    web: ["web", "full"].includes(scope) ? ["build:web", "smoke:web"] : [],
    backend: ["backend", "full"].includes(scope)
      ? ["build:backend", "smoke:event"]
      : [],
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { BASE_SHA, HEAD_SHA, GITHUB_OUTPUT } = process.env;
  if (![BASE_SHA, HEAD_SHA].every((sha) => /^[0-9a-f]{40}$/.test(sha ?? "")))
    throw new Error("Expected base and head commit SHAs");
  const changes = changedPaths(process.cwd(), BASE_SHA, HEAD_SHA);
  const scope = classify(changes.paths);
  console.log(describeSelection(changes, scope, true));
  console.log(
    `Selected ${scope} checks for ${changes.paths.length} changed paths.`,
  );
  appendFileSync(GITHUB_OUTPUT, `scope=${scope}\n`);
}
