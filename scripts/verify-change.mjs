import { spawnSync } from "node:child_process";
import {
  accessSync,
  appendFileSync,
  constants,
  readFileSync,
  statSync,
} from "node:fs";
import { delimiter, join } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  changedPaths,
  classify,
  commandsFor,
  needsDocsReplay,
  pathScope,
} from "./ci/check-plan.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

function pnpmOnPath() {
  const names =
    process.platform === "win32"
      ? ["pnpm.exe", "pnpm.cmd", "pnpm.bat"]
      : ["pnpm"];
  for (const directory of (process.env.PATH ?? "")
    .split(delimiter)
    .filter(Boolean)) {
    for (const name of names) {
      const file = join(directory.replace(/^"|"$/g, ""), name);
      try {
        accessSync(file, constants.X_OK);
        if (statSync(file).isFile()) return file;
      } catch {
        // Continue through PATH in the same order as the command launcher.
      }
    }
  }
}

function pnpm(binary, command, probe = false) {
  const options = {
    cwd: root,
    env: { ...process.env, pnpm_config_verify_deps_before_run: "error" },
    stdio: probe ? "pipe" : "inherit",
    encoding: "utf8",
    windowsHide: true,
  };
  if (probe) {
    options.env.COREPACK_ENABLE_NETWORK = "0";
    options.env.COREPACK_ENABLE_AUTO_PIN = "0";
    options.env.pnpm_config_offline = "true";
  }
  // cmd.exe is needed only for Windows shims. Commands come from commandsFor,
  // never from PR paths or CLI input. Expand the quoted shim path exactly once.
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(binary)) {
    options.env.RETROSOC_PNPM_BIN = binary;
    return spawnSync(
      process.env.ComSpec ?? "cmd.exe",
      ["/d", "/v:off", "/s", "/c", '""%RETROSOC_PNPM_BIN%" ' + command + '"'],
      { ...options, windowsVerbatimArguments: true },
    );
  }
  return spawnSync(binary, command.split(" "), options);
}

export function nodeDeclarationErrors(nodeVersion, engine, typePins) {
  const major = nodeVersion.split(".")[0];
  const errors = [];
  if (engine !== major + ".x")
    errors.push(
      "Root engines.node must declare " + major + ".x for Node " + nodeVersion,
    );
  for (const [app, types] of Object.entries(typePins)) {
    if (!/^\d+\.\d+\.\d+$/.test(types ?? "") || types.split(".")[0] !== major)
      errors.push(
        app +
          " must pin @types/node to a release on major " +
          major +
          " (found " +
          (types ?? "missing") +
          ")",
      );
  }
  return errors;
}

function inspectToolchain() {
  const expectedNode = readFileSync(join(root, ".node-version"), "utf8").trim();
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const expectedPnpm = manifest.packageManager.slice("pnpm@".length);
  const typePins = {};
  for (const app of ["storefront", "backend"]) {
    const pkg = JSON.parse(
      readFileSync(join(root, "apps", app, "package.json"), "utf8"),
    );
    typePins[app] = pkg.devDependencies?.["@types/node"];
  }
  const declarationErrors = nodeDeclarationErrors(
    expectedNode,
    manifest.engines?.node,
    typePins,
  );
  for (const error of declarationErrors) console.error(error);
  const binary = pnpmOnPath();
  const probe = binary && pnpm(binary, "--version", true);
  const actual = probe?.status === 0 ? probe.stdout.trim() : "unavailable";
  console.log(
    `Node ${process.versions.node} at ${process.execPath} (expected ${expectedNode})`,
  );
  console.log(
    `pnpm ${actual} at ${binary ?? "<missing from PATH>"} (expected ${expectedPnpm})`,
  );
  const mismatches = [];
  if (process.versions.node !== expectedNode)
    mismatches.push("Node " + expectedNode);
  if (actual !== expectedPnpm) mismatches.push("pnpm " + expectedPnpm);
  if (mismatches.length)
    console.error(
      `Activate ${mismatches.join(" and ")} on PATH in this terminal. Re-run node scripts/verify-change.mjs --toolchain before pnpm install --frozen-lockfile.`,
    );
  if (!mismatches.length && !declarationErrors.length) return binary;
}

function main() {
  const { values } = parseArgs({
    options: {
      plan: { type: "boolean" },
      toolchain: { type: "boolean" },
      base: { type: "string" },
      head: { type: "string" },
      scope: { type: "string" },
      job: { type: "string" },
    },
  });
  if (values.toolchain && Object.keys(values).length !== 1)
    throw new Error("--toolchain is a standalone check");
  const binary = inspectToolchain();
  if (values.toolchain) return binary ? 0 : 1;
  let scope = values.scope;
  let docsReplay = false;
  if (values.job !== undefined || scope !== undefined) {
    if (
      !["quality", "web", "backend"].includes(values.job) ||
      !scope ||
      values.base ||
      values.head ||
      values.plan
    )
      throw new Error(
        "A CI job requires --job quality|web|backend and --scope docs|web|backend|full",
      );
  } else {
    const base = values.base ?? "origin/main";
    if (
      values.head !== undefined &&
      (!values.plan ||
        ![values.base, values.head].every((sha) =>
          /^[0-9a-f]{40}$/.test(sha ?? ""),
        ))
    )
      throw new Error(
        "A committed PR plan requires --plan and full --base and --head commit SHAs",
      );
    let changes;
    try {
      changes = changedPaths(root, base, values.head);
    } catch (error) {
      throw new Error(
        "Cannot plan against " +
          base +
          ". Fetch the base or pass --base <available-ref>. " +
          error.message,
      );
    }
    scope = classify(changes.paths);
    docsReplay = needsDocsReplay(changes.paths);
    console.log(
      "Merge base " +
        changes.mergeBase +
        ", head " +
        changes.head +
        (values.head
          ? " (committed PR diff)"
          : " (including local index, working tree and untracked files)"),
    );
    for (const file of changes.paths)
      console.log("  " + pathScope(file) + "  " + JSON.stringify(file));
    if (!changes.paths.length)
      console.log("  Empty diff selects full verification.");
    else if (scope === "full") {
      console.log(
        changes.paths.some((file) => pathScope(file) === "full")
          ? "Full verification includes shared, sensitive and unclassified paths."
          : "Changes span both storefront and backend.",
      );
    }
  }
  const jobs = commandsFor(scope);
  let commands;
  if (values.job) {
    commands = jobs[values.job];
    if (!commands.length)
      throw new Error(values.job + " is outside " + scope + " scope");
  } else {
    // CI builds the two applications in parallel. A local full run builds the
    // workspace once, including the shared contracts, before either smoke test.
    commands =
      scope === "full" && values.head === undefined
        ? [...jobs.quality, "build", "smoke:web", "smoke:event"]
        : Object.values(jobs).flat();
  }
  console.log(
    "Scope " + scope + " — " + commands.map((cmd) => "pnpm " + cmd).join(", "),
  );
  if (!binary) return 1;
  if (values.plan) {
    if (process.env.GITHUB_OUTPUT && values.head)
      appendFileSync(
        process.env.GITHUB_OUTPUT,
        `scope=${scope}\ndocs-replay=${docsReplay}\n`,
      );
    return 0;
  }
  for (const command of commands) {
    console.log("Running pnpm " + command);
    const result = pnpm(binary, command);
    if (result.error) throw result.error;
    if (result.status !== 0) {
      console.error("Failed: pnpm " + command);
      return result.status ?? 1;
    }
  }
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
