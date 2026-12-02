import { Buffer } from "node:buffer";

const sha = /^[a-f0-9]{40}$/;
export const currentVerificationVersion = 2;
const commonJobs = {
  plan: "Select checks",
  quality: "Source checks",
};
// The v1 policy describes published evidence from the previous workspace.
const profiles = new Map([
  [
    1,
    {
      names: {
        ...commonJobs,
        web: "Storefront build and HTTP smoke",
        backend: "Backend build and event smoke",
      },
      scopes: {
        docs: [],
        web: ["web"],
        backend: ["backend"],
        full: ["web", "backend"],
      },
    },
  ],
  [
    currentVerificationVersion,
    {
      names: { ...commonJobs, web: "Website build and HTTP smoke" },
      scopes: { docs: [], full: ["web"] },
    },
  ],
]);
const marker = "VERIFICATION_JSON ";

export function verificationJobs(version, scope) {
  const profile = profiles.get(version);
  if (!profile) return null;
  const builds =
    typeof scope === "string" && Object.hasOwn(profile.scopes, scope)
      ? profile.scopes[scope]
      : null;
  if (scope !== null && !builds) return null;
  return Object.entries(profile.names).map(([job, name]) => ({
    job,
    name,
    selected:
      job === "plan"
        ? true
        : builds && (job === "quality" || builds.includes(job)),
  }));
}

function recordForRun(data, identity) {
  const { repository, pullRequest, headSha, runId, attempt } = identity;
  const jobs = verificationJobs(data?.schemaVersion, data?.scope);
  if (
    !jobs ||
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
    !["success", "failure"].includes(data.result)
  )
    throw new Error(
      "Verification record identity did not match this run and attempt.",
    );
  if (
    !Array.isArray(data.jobs) ||
    data.jobs.length !== jobs.length ||
    new Set(data.jobs.map((row) => row?.job)).size !== jobs.length ||
    !data.jobs.every(
      (row) =>
        jobs.some(({ job }) => job === row?.job) &&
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
      (key === "scope" ? !verificationJobs(1, value) : !sha.test(value)) ||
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
    data.scope === null ||
    (requiredScope && data.scope !== requiredScope)
  )
    throw new Error(
      "Verification evidence did not pass the required selection.",
    );
  const jobs = verificationJobs(data.schemaVersion, data.scope);
  for (const row of data.jobs) {
    const { selected } = jobs.find(({ job }) => job === row.job);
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
