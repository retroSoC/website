import { Buffer } from "node:buffer";
import { commandsFor } from "./check-plan.mjs";

const sha = /^[a-f0-9]{40}$/;
const scopes = ["docs", "web", "backend", "full"];
export const jobNames = {
  plan: "Select checks",
  quality: "Source checks",
  web: "Storefront build and HTTP smoke",
  backend: "Backend build and event smoke",
};
const jobKeys = Object.keys(jobNames);
const marker = "VERIFICATION_JSON ";

function recordForRun(data, identity) {
  const { repository, pullRequest, headSha, runId, attempt } = identity;
  if (
    data?.schemaVersion !== 1 ||
    ![pullRequest, runId, attempt].every(
      (v) => Number.isSafeInteger(v) && v > 0,
    ) ||
    !Object.entries(identity).every(([key, value]) => data[key] === value) ||
    data.runUrl !==
      "https://github.com/" +
        repository +
        "/actions/runs/" +
        runId +
        "/attempts/" +
        attempt ||
    ![headSha, data.baseSha, data.testedSha].every(
      (v) => typeof v === "string" && sha.test(v),
    ) ||
    !(data.scope === null || scopes.includes(data.scope)) ||
    !["success", "failure"].includes(data.result)
  )
    throw new Error(
      "Verification record identity did not match this run and attempt.",
    );
  if (
    !Array.isArray(data.jobs) ||
    data.jobs.length !== jobKeys.length ||
    new Set(data.jobs.map((row) => row?.job)).size !== jobKeys.length ||
    !data.jobs.every(
      (row) =>
        jobKeys.includes(row?.job) &&
        [true, false, null].includes(row.selected) &&
        ["success", "failure", "cancelled", "skipped", "missing"].includes(
          row.result,
        ) &&
        (row.installSeconds === null ||
          (Number.isSafeInteger(row.installSeconds) &&
            row.installSeconds >= 0)),
    )
  )
    throw new Error("Verification record has invalid or missing job rows.");
  return data;
}

// GitHub's job log API returns timestamped lines. gh run view can additionally
// prefix the job and step names. Parse the emitted record, never arbitrary prose.
export function parseVerificationLog(log, identity) {
  let record;
  const legacy = { baseSha: null, headSha: null, testedSha: null, scope: null };
  const names = {
    "PR head": "headSha",
    "Base SHA": "baseSha",
    "Checked-out SHA": "testedSha",
    Scope: "scope",
  };
  for (const raw of log.split(/\r?\n/)) {
    const line = raw.replace(
      /^(?:[^\t]*\t[^\t]*\t)?(?:\d{4}-\d{2}-\d{2}T[\d:.]+Z[ \t]+)?/,
      "",
    );
    if (line.startsWith(marker)) {
      if (record !== undefined || Buffer.byteLength(line) > 128 * 1024)
        throw new Error("Ambiguous or oversized verification record.");
      try {
        record = JSON.parse(line.slice(marker.length));
      } catch {
        throw new Error("Malformed verification record.");
      }
    }
    const field = /^(PR head|Base SHA|Checked-out SHA|Scope): (\S+)\s*$/.exec(
      line,
    );
    if (!field) continue;
    const key = names[field[1]],
      value = field[2];
    if (value === "unknown" || value === "unavailable") continue;
    if (
      (key === "scope" ? !scopes.includes(value) : !sha.test(value)) ||
      (legacy[key] !== null && legacy[key] !== value)
    )
      throw new Error("Invalid or conflicting historical verification fields.");
    legacy[key] = value;
  }
  if (record !== undefined) return recordForRun(record, identity);
  if (legacy.headSha && legacy.headSha !== identity.headSha)
    throw new Error("Historical aggregate reports another head.");
  return legacy;
}

// The retrospective keeps failed or cancelled job rows for diagnosis.
export function aggregateLog(log, identity) {
  const data = parseVerificationLog(log, identity);
  if (data.schemaVersion) return data;
  const { baseSha, testedSha, scope } = data;
  return { baseSha, testedSha, scope };
}

// Only selected, successful jobs and explicitly unselected skips grant a
// successful proof. A full-only caller supplies requiredScope.
export function successProof(record, identity, requiredScope) {
  const data = recordForRun(record, identity);
  if (
    data.result !== "success" ||
    !scopes.includes(data.scope) ||
    (requiredScope && data.scope !== requiredScope)
  )
    throw new Error(
      "Verification evidence did not pass the required selection.",
    );
  const jobs = commandsFor(data.scope);
  for (const row of data.jobs) {
    const selected = row.job === "plan" || jobs[row.job].length > 0;
    if (
      selected !== row.selected ||
      row.result !== (selected ? "success" : "skipped")
    )
      throw new Error(
        "Verification selection or outcome mismatch for " + row.job,
      );
  }
  return { baseSha: data.baseSha, testedSha: data.testedSha };
}
