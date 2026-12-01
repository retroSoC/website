import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { commandsFor } from "./check-plan.mjs";

export function verifyResults(scope, results) {
  if (
    results.plan !== "success" ||
    !["docs", "web", "backend", "full"].includes(scope)
  )
    throw new Error("Missing or invalid change plan");
  return Object.entries(commandsFor(scope)).map(([job, commands]) => {
    const selected = commands.length > 0;
    const expected = selected ? "success" : "skipped";
    if (results[job] !== expected)
      throw new Error(
        `${job}: expected ${expected} for ${scope} scope, got ${results[job] ?? "missing"}`,
      );
    return selected
      ? job + ": passed"
      : job + ": skipped (" + scope + " scope)";
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { SCOPE, PLAN_RESULT, QUALITY_RESULT, WEB_RESULT, BACKEND_RESULT } =
    process.env;
  const results = {
    plan: PLAN_RESULT,
    quality: QUALITY_RESULT,
    web: WEB_RESULT,
    backend: BACKEND_RESULT,
  };
  const validScope = ["docs", "web", "backend", "full"].includes(SCOPE);
  const selection = validScope && commandsFor(SCOPE);
  const tested = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const report = [
    "## PR verification",
    "",
    "PR head: " + (process.env.HEAD_SHA ?? "unknown"),
    "",
    "Checked-out SHA: " + tested,
    "",
    "Scope: " + (validScope ? SCOPE : "unavailable"),
    "",
    "| Job | Result | Selection |",
    "| --- | --- | --- |",
  ];
  for (const [job, result] of Object.entries(results)) {
    let reason = "Always required";
    if (job !== "plan") {
      if (!selection) reason = "Plan unavailable";
      else
        reason = selection[job].length
          ? selection[job].map((command) => "pnpm " + command).join(", ")
          : "Outside " + SCOPE + " scope";
    }
    report.push(
      "| " + job + " | " + (result || "missing") + " | " + reason + " |",
    );
  }
  try {
    verifyResults(SCOPE, results);
  } catch (error) {
    report.push("", "Failed verification: " + error.message);
    process.exitCode = 1;
  }
  const summary = report.join("\n") + "\n";
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}
