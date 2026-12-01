import { parse } from "yaml";

const fields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];
const unknown = "unknown";
const pinnedSpec =
  /^(?:npm:(?:@[\w.-]+\/)?[\w.-]+@)?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/;

function groupName(pr) {
  return (
    /^Bumps the ([a-z][a-z0-9_-]*) group\b/i.exec(pr.body ?? "")?.[1] ??
    /\bin the ([a-z][a-z0-9_-]*) group\b/i.exec(pr.title ?? "")?.[1]
  );
}

function matches(name, patterns) {
  return patterns.some((pattern) =>
    new RegExp(
      "^" + pattern.split("*").map(RegExp.escape).join(".*") + "$",
    ).test(name),
  );
}

function firstGroup(groups, member) {
  const type =
    member.field === "devDependencies" ? "development" : "production";
  for (const [name, rule] of Object.entries(groups)) {
    if (
      rule["applies-to"] === "security-updates" ||
      (rule["dependency-type"] && rule["dependency-type"] !== type)
    )
      continue;
    if (
      matches(member.dependency, rule.patterns ?? ["*"]) &&
      !matches(member.dependency, rule["exclude-patterns"] ?? [])
    )
      return name;
  }
}

function npmMembers(item) {
  const before = item.lock.before[1].importers,
    after = item.lock.after[1].importers;
  const result = [];
  for (const [directory, importer] of Object.entries(after)) {
    const path =
      directory === "." ? "package.json" : directory + "/package.json";
    for (const field of fields) {
      for (const [dependency, entry] of Object.entries(importer[field] ?? {})) {
        const from = before[directory]?.[field]?.[dependency]?.specifier;
        if (typeof from !== "string" || typeof entry.specifier !== "string")
          throw new Error("Incomplete importer versions");
        result.push({ path, field, dependency, from, to: entry.specifier });
      }
    }
  }
  return result;
}

function actionsIn(path, source, changes) {
  const manifest = parse(source),
    result = [];
  function add(field, uses) {
    // Includes reusable workflows. Relative self-references have no version.
    const match = /^([\w.-]+\/[\w./-]+)@([\w./+-]+)$/.exec(uses ?? "");
    if (!match) return;
    const [, dependency, from] = match;
    const change = changes.find(
      (c) =>
        c.path === path && c.field === field && c.dependency === dependency,
    );
    result.push({ path, field, dependency, from, to: change?.to ?? from });
  }
  for (const [name, job] of Object.entries(manifest?.jobs ?? {})) {
    add("jobs." + name + ".uses", job.uses);
    job.steps?.forEach((step, n) =>
      add("jobs." + name + ".steps." + n + ".uses", step.uses),
    );
  }
  manifest?.runs?.steps?.forEach((step, n) =>
    add("runs.steps." + n + ".uses", step.uses),
  );
  return result;
}

function actionMembers(config, item, raw, api) {
  const tree = api("git/trees/" + item.baseSha + "?recursive=1");
  if (tree.truncated !== false) throw new Error("Incomplete action inventory");
  const directories = config.directories ?? [config.directory];
  const entries = tree.tree.filter(
    ({ type, path }) =>
      type === "blob" &&
      directories.some((dir) => {
        if (dir === "/")
          return /^(?:action\.ya?ml|\.github\/workflows\/[^/]+\.ya?ml)$/.test(
            path,
          );
        const folder = dir.replace(/^\/|\/$/g, "");
        return (
          path.slice(0, path.lastIndexOf("/")) === folder &&
          /\.ya?ml$/.test(path)
        );
      }),
  );
  return entries.flatMap(({ path }) =>
    actionsIn(path, raw(item.baseSha, path), item.changes),
  );
}

function transition({ dependency, from, to }) {
  return [dependency, from, to].join(" ");
}

// An updater can process several groups and individual updates in one run.
// Only attribute explicit outcomes from the section that produced this delta.
export function updaterReasons(log, group, changes, rebuilt = false) {
  const expected = new Set(changes.map(transition));
  const matches = [];
  let section;
  for (const line of log.split(/\r?\n/)) {
    const event =
      /^(?:[^\t]*\t[^\t]*\t)?(?:\d{4}-\d{2}-\d{2}T[\d:.]+Z )?(?:updater \| )?\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2} INFO <job_(\d+)> (.+)$/.exec(
        line,
      );
    if (!event) continue;
    const [, job, message] = event;
    const start =
      /^Starting update group for '([^']+)'\s*$/.exec(message) ??
      /^Updating the '([^']+)' group\s*$/.exec(message);
    if (start)
      section =
        start[1] === group && rebuilt === message.startsWith("Updating")
          ? { job, updates: new Set(), reasons: new Map() }
          : null;
    if (!section || section.job !== job) continue;
    const finished =
      /^Creating a pull request for '([^']+)'\s*$/.exec(message) ??
      /^Updating pull request for '([^']+)'\s*$/.exec(message);
    if (finished) {
      if (
        finished[1] === group &&
        rebuilt === message.startsWith("Updating") &&
        expected.size &&
        expected.size === section.updates.size &&
        [...expected].every((change) => section.updates.has(change))
      )
        matches.push(section.reasons);
      section = null;
      continue;
    }
    const update = /^Updating ([@\w./-]+) from (\S+) to (\S+)\s*$/.exec(
      message,
    );
    if (update) section.updates.add(update.slice(1).join(" "));
    const ignored = /^All updates for ([@\w./-]+) were ignored\s*$/.exec(
      message,
    );
    if (ignored) section.reasons.set(ignored[1], "all-updates-ignored");
    const failed = /^Handled error whilst updating ([@\w./-]+): /.exec(message);
    if (failed) section.reasons.set(failed[1], "updater-error");
  }
  return matches.length === 1 ? matches[0] : null;
}

function updaterEvent(item, api) {
  const pages = api(
    "issues/" + item.number + "/timeline?per_page=100",
    "--paginate",
    "--slurp",
  );
  const created = Date.parse(item.pr.created_at);
  const pushes = pages
    .flat()
    .filter(
      (event) =>
        event.event === "head_ref_force_pushed" &&
        event.actor?.login === "dependabot[bot]" &&
        event.commit_id === item.headSha,
    )
    .map((event) => Date.parse(event.created_at))
    .filter((time) => time >= created);
  return pushes.length
    ? { time: Math.max(...pushes), rebuilt: true }
    : { time: created, rebuilt: false };
}

function attachReasons(report, item, changes, api, gh, repo, ecosystem) {
  if (report.members.every((m) => m.status === "updated")) return;
  const { time, rebuilt } = updaterEvent(item, api);
  if (!Number.isFinite(time)) return;
  // GitHub can record a bot force push just after the updater completes.
  const grace = rebuilt ? 60_000 : 0;
  const containsEvent = (start, end) =>
    Date.parse(start) <= time && Date.parse(end) + grace >= time;
  const page = api(
    "actions/runs?event=dynamic&head_sha=" + item.baseSha + "&per_page=100",
  );
  if (page.total_count !== page.workflow_runs.length) return;
  const prefix =
    ecosystem === "npm" ? "npm_and_yarn in " : "github_actions in ";
  const runs = page.workflow_runs.filter(
    (run) =>
      run.path === "dynamic/dependabot/dependabot-updates" &&
      run.head_sha === item.baseSha &&
      run.display_title?.startsWith(prefix) &&
      containsEvent(run.created_at, run.updated_at) &&
      Number.isSafeInteger(run.id) &&
      run.id > 0 &&
      Number.isSafeInteger(run.run_attempt) &&
      run.run_attempt > 0,
  );
  const observations = [];
  for (const run of runs) {
    for (let attempt = 1; attempt <= run.run_attempt; attempt++) {
      const detail =
        attempt === run.run_attempt
          ? run
          : api("actions/runs/" + run.id + "/attempts/" + attempt);
      if (
        !containsEvent(
          detail.run_started_at ?? detail.created_at,
          detail.updated_at,
        )
      )
        continue;
      const log = gh(
        "run",
        "view",
        String(run.id),
        "--repo",
        repo,
        "--attempt",
        String(attempt),
        "--log",
      );
      const found = updaterReasons(log, report.name, changes, rebuilt);
      if (!found) continue;
      const url =
        "https://github.com/" +
        repo +
        "/actions/runs/" +
        run.id +
        "/attempts/" +
        attempt;
      observations.push({ reasons: found, url });
    }
  }
  if (rebuilt && observations.length !== 1) return;
  report.updaterSources = observations.map(({ url }) => url);
  for (const member of report.members.filter((m) => m.status === "unchanged")) {
    const reasons = new Set(
      observations.map((o) => o.reasons.get(member.dependency) ?? unknown),
    );
    if (reasons.size === 1) member.reason = [...reasons][0];
  }
}

export function groupObservation(item, { api, gh, repo }) {
  const name = groupName(item.pr);
  if (!name) return null;
  const source = "https://github.com/" + repo + "/blob/";
  const encoded = (path) => path.split("/").map(encodeURIComponent).join("/");
  const raw = (ref, path) =>
    gh(
      "api",
      "--hostname",
      "github.com",
      "-H",
      "Accept: application/vnd.github.raw+json",
      "repos/" + repo + "/contents/" + encoded(path) + "?ref=" + ref,
    );
  const evidence = {
    name,
    coverage: unknown,
    configurationUrl: source + item.baseSha + "/.github/dependabot.yml",
    members: [],
    updaterSources: [],
  };
  try {
    const config = parse(raw(item.baseSha, ".github/dependabot.yml"));
    const ecosystem = item.lock ? "npm" : "github-actions";
    const candidates = config.updates.filter(
      (u) =>
        u["package-ecosystem"] === ecosystem &&
        Object.hasOwn(u.groups ?? {}, name),
    );
    if (candidates.length !== 1) return evidence;
    const rule = candidates[0];
    // The website uses one pnpm workspace and literal Actions directories.
    if (
      (ecosystem === "npm" && rule.directory !== "/") ||
      (rule.directories ?? []).some((d) => d.includes("*"))
    )
      return evidence;
    const inventory = item.lock
      ? npmMembers(item)
      : actionMembers(rule, item, raw, api);
    const members = inventory
      .filter((m) => firstGroup(rule.groups, m) === name)
      .map((m) => ({
        ...m,
        from: !item.lock || pinnedSpec.test(m.from) ? m.from : unknown,
        to: !item.lock || pinnedSpec.test(m.to) ? m.to : unknown,
        status: m.from === m.to ? "unchanged" : "updated",
        source: source + item.headSha + "/" + encoded(m.path),
        reason: unknown,
      }));
    const changes = members.filter((m) => m.status === "updated");
    const direct = item.changes.filter((c) => c.path !== "pnpm-lock.yaml");
    if (
      !changes.length ||
      direct.length !== changes.length ||
      direct.some(
        (c) =>
          !changes.some(
            (m) =>
              m.path === c.path &&
              m.field === c.field &&
              transition(m) === transition(c),
          ),
      )
    )
      return evidence;
    evidence.members = members;
    evidence.coverage = "complete";
    attachReasons(evidence, item, changes, api, gh, repo, ecosystem);
  } catch {
    // Disclosure is supplemental. An unavailable GitHub source leaves the
    // corresponding member inventory or updater explanation unknown.
  }
  return evidence;
}
