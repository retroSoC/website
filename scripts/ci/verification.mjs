import process from "node:process";
import { pathToFileURL } from "node:url";

export function verifyResults(scope, results) {
  if (
    results.plan !== "success" ||
    !["docs", "web", "backend", "full"].includes(scope)
  )
    throw new Error("Missing or invalid change plan");
  const selection = {
    quality: true,
    web: ["full", "web"].includes(scope),
    backend: ["full", "backend"].includes(scope),
  };
  return Object.entries(selection).map(([job, selected]) => {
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
  for (const line of verifyResults(SCOPE, {
    plan: PLAN_RESULT,
    quality: QUALITY_RESULT,
    web: WEB_RESULT,
    backend: BACKEND_RESULT,
  }))
    console.log(line);
}
