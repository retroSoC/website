import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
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
  try {
    const lockfileSha256 = digest();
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
    if (digest() !== lockfileSha256)
      return unknown("The lockfile changed during the registry query.");
    return {
      lockfileSha256,
      ...classifyAudit(run.error ? null : run.status, run.stdout),
    };
  } catch {
    return unknown("The project lockfile could not be read.");
  }
}

function render(result) {
  const lines = [
    "## Dependency advisories",
    "",
    `Registry result **${result.status}**.`,
  ];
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
  const result = auditLockfile();
  console.log(JSON.stringify(result));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, render(result));
  process.exitCode = { clear: 0, findings: 1, unknown: 2 }[result.status];
}
