import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const receiptMarker = "<!-- retrosoc-engineering-handoff:v1 -->";
export const legacyDependencyHeading = "### Dependency merge handoff";
const sha = /^[a-f0-9]{40}$/;
const timeFields = ["queueHeadAt", "manualReadyAt"];

function serverTime(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

function sourceLink(repo, number, link) {
  if (link == null) return null;
  const prefix = "https://github.com/" + repo + "/";
  if (typeof link !== "string" || !link.startsWith(prefix))
    throw new Error("Unexpected receipt source");
  const path = link.slice(prefix.length);
  if (
    path !== "pull/" + number + "/checks" &&
    !/^actions\/runs\/\d+(?:\/attempts\/\d+|\/job\/\d+)?$/.test(path)
  )
    throw new Error("Unexpected receipt source");
  return link;
}

export function readLegacyDependencyReceipt(comment, number) {
  const lines = (comment?.body ?? "").split(/\r?\n/);
  if (lines[0] !== legacyDependencyHeading) return null;
  const markers = lines.filter((line) =>
    line.startsWith("<!-- retrosoc-dependency-batch:"),
  );
  const identity = lines.filter((line) => line.startsWith("PR head "));
  const match =
    /^PR head ([a-f0-9]{40})\. Squash commit ([a-f0-9]{40})\.$/.exec(
      identity[0],
    );
  if (
    identity.length !== 1 ||
    !match ||
    markers.length !== 1 ||
    markers[0] !==
      `<!-- retrosoc-dependency-batch:v1:${number}:${match[2]} -->` ||
    !serverTime(comment.created_at)
  )
    throw new Error("Invalid legacy dependency handoff");
  return { kind: "dependency", headSha: match[1], mergeSha: match[2] };
}

function render(data, details) {
  const fields = [
    receiptMarker,
    "<!-- " + JSON.stringify(data) + " -->",
    "",
    data.kind === "dependency"
      ? "### Dependency PR handoff"
      : "### Engineering PR handoff",
    "",
    "PR #" + data.number + " · head `" + data.headSha + "`",
  ];
  if (data.queueHeadAt)
    fields.push("", "The PR reached the front of the authorized local queue.");
  if (data.manualReadyAt)
    fields.push("", "Maintainer review was explicitly requested.");
  if (data.mergeSha) fields.push("", "Merged as `" + data.mergeSha + "`.");
  if (data.runUrl)
    fields.push("", "[Verification evidence](" + data.runUrl + ")");
  if (details.length) fields.push("", ...details);
  return fields.join("\n") + "\n";
}

// The creation timestamp is immutable. An edit that adds a second event uses
// GitHub's update timestamp, which we pin before subsequent receipt edits.
export function readRecordedReceipt(comment, repo, number) {
  const [marker, line] = (comment?.body ?? "").split(/\r?\n/, 2);
  if (marker !== receiptMarker) return null;
  if (
    !line?.startsWith("<!-- {") ||
    !line.endsWith(" -->") ||
    line.length > 4096
  )
    throw new Error("Malformed engineering handoff");
  const data = JSON.parse(line.slice(5, -4));
  if (
    data.schemaVersion !== 1 ||
    (data.kind !== undefined && data.kind !== "dependency") ||
    data.repo !== repo ||
    data.number !== number ||
    !sha.test(data.headSha) ||
    (data.mergeSha !== null && !sha.test(data.mergeSha))
  )
    throw new Error("Engineering handoff identity mismatch");
  sourceLink(repo, number, data.runUrl);
  for (const key of timeFields) {
    if (data[key] === null) continue;
    if (data[key] === "created_at" || data[key] === "updated_at")
      data[key] = comment[data[key]];
    if (
      !serverTime(data[key]) ||
      !serverTime(comment.created_at) ||
      !serverTime(comment.updated_at) ||
      Date.parse(data[key]) < Date.parse(comment.created_at) ||
      Date.parse(data[key]) > Date.parse(comment.updated_at)
    )
      throw new Error("Invalid server timestamp in engineering handoff");
  }
  return data;
}

function save(api, endpoint, method, body) {
  const dir = mkdtempSync(join(tmpdir(), "website-receipt-"));
  try {
    const file = join(dir, "body.json");
    writeFileSync(file, JSON.stringify({ body }), {
      mode: 0o600,
    });
    return api(endpoint, "--method", method, "--input", file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function recordPrReceipt(
  {
    repo,
    number,
    mode,
    phase,
    headSha,
    mergeSha = null,
    runUrl = null,
    kind,
    details = [],
  },
  { api, viewer },
) {
  if (
    !viewer ||
    !Number.isSafeInteger(number) ||
    number <= 0 ||
    !sha.test(headSha) ||
    (kind !== undefined && kind !== "dependency") ||
    (mode === "manual"
      ? phase !== "ready"
      : mode !== "automatic" || !["at-head", "merged"].includes(phase)) ||
    (phase === "merged" ? !sha.test(mergeSha) : mergeSha !== null)
  )
    throw new Error("Invalid engineering handoff event");
  sourceLink(repo, number, runUrl);
  const path = "issues/" + number + "/comments";
  const pages = api(path + "?per_page=100", "--paginate", "--slurp");
  const authored = pages.flat().filter((c) => c.user?.login === viewer);
  const owned = authored.filter(
    (c) => c.body?.split(/\r?\n/, 1)[0] === receiptMarker,
  );
  if (owned.length > 1)
    throw new Error(
      "Multiple engineering handoff receipts need reconciliation",
    );
  let comment = owned[0];
  const prior = readRecordedReceipt(comment, repo, number);
  const dependency = kind === "dependency";
  if (dependency && !prior && phase === "merged") {
    const legacy = authored
      .map((c) => readLegacyDependencyReceipt(c, number))
      .filter(Boolean);
    if (legacy.length) {
      if (
        legacy.length !== 1 ||
        legacy[0].headSha !== headSha ||
        legacy[0].mergeSha !== mergeSha
      )
        throw new Error("Legacy dependency handoff needs reconciliation");
      return legacy[0];
    }
  }
  if (
    prior?.mergeSha &&
    (phase !== "merged" ||
      prior.mergeSha !== mergeSha ||
      prior.headSha !== headSha)
  )
    throw new Error("The engineering handoff is already closed");
  if (dependency && prior?.mergeSha) {
    return { ...prior, id: comment.id, url: comment.html_url };
  }
  const data = prior
    ? { ...prior, headSha }
    : {
        schemaVersion: 1,
        repo,
        number,
        headSha,
        queueHeadAt: null,
        manualReadyAt: null,
        mergeSha: null,
        runUrl: null,
      };
  if (dependency) data.kind = kind;
  if (prior && prior.headSha !== headSha) data.runUrl = null;
  if (phase === "merged") data.mergeSha = mergeSha;
  const key =
    phase === "ready"
      ? "manualReadyAt"
      : phase === "at-head"
        ? "queueHeadAt"
        : null;
  if (key && !data[key]) data[key] = comment ? "updated_at" : "created_at";
  if (runUrl) data.runUrl = runUrl;
  if (
    prior &&
    JSON.stringify(prior) === JSON.stringify(data) &&
    !comment.body.split(/\r?\n/, 2)[1].includes('"updated_at"')
  )
    return { ...data, id: comment.id, url: comment.html_url };
  if (comment && !Number.isSafeInteger(comment.id))
    throw new Error("Invalid receipt ID");
  comment = save(
    api,
    comment ? "issues/comments/" + comment.id : path,
    comment ? "PATCH" : "POST",
    render(data, details),
  );
  const observed = readRecordedReceipt(comment, repo, number);
  if (
    !observed ||
    !Number.isSafeInteger(comment.id) ||
    comment.user?.login !== viewer
  )
    throw new Error("Unconfirmed GitHub handoff");
  if (key && data[key] === "updated_at") {
    const body = render(observed, details);
    const pinned = save(api, "issues/comments/" + comment.id, "PATCH", body);
    if (pinned.id !== comment.id || pinned.body !== body)
      throw new Error("Unconfirmed GitHub event time");
  }
  return { ...observed, id: comment.id, url: comment.html_url };
}
