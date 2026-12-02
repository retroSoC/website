import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { githubApi, repository } from "./github.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const workflow = ".github/workflows/dependency-advisories.yml";
const digestPattern = /^[a-f0-9]{64}$/i;
const shaPattern = /^[a-f0-9]{40}$/;
const severities = ["info", "low", "moderate", "high", "critical"];

function unknown(reason) {
  return { status: "unknown", reason };
}

function advisory(row) {
  if (
    !severities.includes(row?.severity) ||
    typeof row.module_name !== "string" ||
    !/^(?:@[\w.-]+\/)?[\w.-]+$/.test(row.module_name)
  )
    return;

  let source;
  let id;
  if (
    typeof row.github_advisory_id === "string" &&
    /^GHSA-(?:[a-z0-9]{4}-){2}[a-z0-9]{4}$/.test(row.github_advisory_id)
  ) {
    id = row.github_advisory_id;
    source = "https://github.com/advisories/" + id;
  } else if (Number.isSafeInteger(row.id) && row.id > 0) {
    id = String(row.id);
    source = "https://www.npmjs.com/advisories/" + id;
  } else {
    return;
  }
  return { package: row.module_name, severity: row.severity, id, source };
}

export function classifyAudit(exitCode, stdout) {
  if (![0, 1].includes(exitCode))
    return unknown("The pnpm audit process did not complete normally.");
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    return unknown("pnpm did not return a JSON audit report.");
  }
  const counts = report?.metadata?.vulnerabilities;
  if (
    report?.error ||
    !report?.advisories ||
    typeof report.advisories !== "object" ||
    Array.isArray(report.advisories) ||
    !Number.isSafeInteger(report.metadata?.totalDependencies) ||
    report.metadata.totalDependencies < 0 ||
    Object.keys(counts ?? {}).length !== severities.length ||
    !severities.every(
      (level) => Number.isSafeInteger(counts?.[level]) && counts[level] >= 0,
    )
  )
    return unknown("pnpm did not return complete advisory data.");

  const advisories = Object.values(report.advisories).map(advisory);
  if (advisories.includes(undefined))
    return unknown("An advisory record is incomplete.");
  const reportedLevels = new Set(advisories.map((entry) => entry.severity));
  if (
    severities.some(
      (level) => reportedLevels.has(level) !== Boolean(counts[level]),
    )
  )
    return unknown("The advisory records disagree with the severity summary.");

  if (advisories.length > 0) return { status: "findings", advisories };
  if (exitCode !== 0) return unknown("The registry query returned an error.");
  return { status: "clear", advisories: [] };
}

function auditLockfile() {
  const lockPath = join(root, "pnpm-lock.yaml");
  const digest = () =>
    createHash("sha256").update(readFileSync(lockPath)).digest("hex");
  const commit = () => {
    const git = spawnSync("git", ["rev-parse", "--verify", "HEAD"], {
      cwd: root,
      encoding: "utf8",
      timeout: 5000,
      windowsHide: true,
    });
    return git.status === 0 ? git.stdout.trim() : null;
  };
  const commitSha = commit();
  let lockfileSha256;
  try {
    lockfileSha256 = digest();
  } catch {
    return { commitSha, ...unknown("The project lockfile could not be read.") };
  }
  const input = { commitSha, lockfileSha256 };
  if (
    !shaPattern.test(commitSha) ||
    (process.env.GITHUB_ACTIONS === "true" &&
      commitSha !== process.env.GITHUB_SHA)
  )
    return {
      ...input,
      ...unknown("The checked-out commit could not be confirmed."),
    };
  if (process.env.DEPENDENCY_AUDIT_TOOLCHAIN === "unavailable")
    return {
      ...input,
      ...unknown("The pinned toolchain could not be prepared."),
    };
  try {
    const options = {
      cwd: root,
      encoding: "utf8",
      timeout: 180_000,
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, pnpm_config_verify_deps_before_run: "error" },
    };
    // cmd.exe resolves both the native executable and the pnpm .cmd shim.
    const run =
      process.platform === "win32"
        ? spawnSync("pnpm audit --json", { ...options, shell: true })
        : spawnSync("pnpm", ["audit", "--json"], options);
    if (digest() !== lockfileSha256 || commit() !== commitSha)
      return {
        ...input,
        ...unknown("The checkout changed during the registry query."),
      };
    return {
      ...input,
      ...classifyAudit(run.error ? null : run.status, run.stdout),
    };
  } catch {
    return {
      ...input,
      ...unknown("The project lockfile could not be verified."),
    };
  }
}

const artifactName = (digest) => "dependency-advisories-" + digest;

export function findAudit(input, request = githubApi) {
  if (typeof input !== "string" || !digestPattern.test(input))
    throw new Error("Expected a full lockfile SHA-256.");
  const digest = input.toLowerCase();
  const result = { lockfileSha256: digest };
  const name = artifactName(digest);
  try {
    const pages = request(
      "actions/artifacts?name=" + name + "&per_page=100",
      "--method",
      "GET",
      "--paginate",
      "--slurp",
    );
    const candidates = pages
      .flatMap((page) => page.artifacts)
      .filter(
        (entry) =>
          entry?.name === name &&
          entry.expired === false &&
          Number.isSafeInteger(entry.id) &&
          Number.isSafeInteger(entry.workflow_run?.id) &&
          entry.workflow_run.head_branch === "main",
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
    for (const entry of candidates) {
      const run = request(
        "actions/runs/" + entry.workflow_run.id,
        "--method",
        "GET",
      );
      if (
        run.path !== workflow ||
        run.head_branch !== "main" ||
        run.head_sha !== entry.workflow_run.head_sha ||
        !shaPattern.test(run.head_sha) ||
        run.status !== "completed"
      )
        continue;
      const url =
        "https://github.com/" +
        repository +
        "/actions/runs/" +
        entry.workflow_run.id;
      return {
        ...result,
        status: "found",
        commitSha: run.head_sha,
        runUrl: url,
        artifactUrl: url + "/artifacts/" + entry.id,
      };
    }
    return { ...result, status: "missing" };
  } catch {
    return {
      ...result,
      ...unknown("GitHub could not confirm the audit evidence."),
    };
  }
}

function render(result) {
  const lines = [
    "## Dependency advisories",
    "",
    `Registry result **${result.status}**.`,
    "",
    `Audit time: ${result.checkedAt}`,
  ];
  if (result.commitSha) lines.push("", `Commit: ${result.commitSha}`);
  if (result.lockfileSha256)
    lines.push("", `Lockfile SHA-256: ${result.lockfileSha256}`);
  if (result.reason) lines.push("", result.reason);
  for (const entry of result.advisories ?? [])
    lines.push(
      "",
      `- \`${entry.package}\` (${entry.severity}). [${entry.id}](${entry.source})`,
    );
  return lines.join("\n") + "\n";
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const { values } = parseArgs({ options: { find: { type: "string" } } });
    if (values.find !== undefined) {
      const result = findAudit(values.find);
      console.log(JSON.stringify(result));
      process.exitCode = result.status === "found" ? 0 : 2;
    } else {
      const result = {
        schemaVersion: 1,
        ...auditLockfile(),
        checkedAt: new Date().toISOString(),
      };
      const json = JSON.stringify(result);
      console.log(json);
      if (process.env.GITHUB_STEP_SUMMARY)
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, render(result));
      if (process.env.DEPENDENCY_AUDIT_FILE) {
        writeFileSync(process.env.DEPENDENCY_AUDIT_FILE, json + "\n");
        if (result.lockfileSha256 && process.env.GITHUB_OUTPUT)
          appendFileSync(
            process.env.GITHUB_OUTPUT,
            "artifact=" + artifactName(result.lockfileSha256) + "\n",
          );
      }
      process.exitCode = { clear: 0, findings: 1, unknown: 2 }[result.status];
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
