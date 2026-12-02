import { createHash } from "node:crypto";
import { isDeepStrictEqual as equal } from "node:util";
import { parse, parseAllDocuments } from "yaml";

// Each dependency edit must also match an importer in the pinned lockfiles.
const manifest = /^(?:[\w-]+\/)*package\.json$/;
const actionFile =
  /^\.github\/(?:workflows\/[^/]+\.ya?ml|actions\/[^/]+\/action\.ya?ml)$/;
const sections = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];
const version =
  /^(npm:(?:@[\w.-]+\/)?[\w.-]+@)?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/;
const shaRef = /^([\w.-]+\/[\w./-]+)@([a-f0-9]{40})$/;
const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function reject(detail) {
  throw new Error("Dependency scope needs maintainer review: " + detail);
}

function manifestChanges(path, oldText, newText) {
  const before = JSON.parse(oldText);
  const after = JSON.parse(newText);
  const changes = [];
  for (const field of sections) {
    for (const [dependency, from] of Object.entries(before[field] ?? {})) {
      const to = after[field]?.[dependency];
      if (from === to) continue;
      const oldSpec = version.exec(from);
      const newSpec = version.exec(to);
      if (!oldSpec || !newSpec || oldSpec[1] !== newSpec[1])
        reject(
          `${path} ${dependency} needs an exact update of the same package`,
        );
      changes.push({ path, field, dependency, from, to });
      before[field][dependency] = to;
    }
  }
  if (!equal(before, after) || !changes.length) reject(path);
  return changes;
}

function actionChanges(path, oldText, newText) {
  const changes = [];
  function walk(before, after, keys) {
    if (equal(before, after)) return;
    const field = keys.join(".");
    if (
      /^(?:jobs\.[^.]+(?:\.steps\.\d+)?|runs\.steps\.\d+)\.uses$/.test(field)
    ) {
      const a = shaRef.exec(before);
      const b = shaRef.exec(after);
      if (!a || !b || a[1] !== b[1]) reject(path + " " + field);
      changes.push({ path, field, dependency: a[1], from: a[2], to: b[2] });
      return;
    }
    if (
      Array.isArray(before) !== Array.isArray(after) ||
      (!record(before) && !Array.isArray(before)) ||
      (!record(after) && !Array.isArray(after)) ||
      !equal(Object.keys(before).sort(), Object.keys(after).sort())
    )
      reject(path + " " + field);
    for (const key of Object.keys(before).sort())
      walk(before[key], after[key], [...keys, key]);
  }
  walk(parse(oldText), parse(newText), []);
  if (!changes.length) reject(path);
  return changes;
}

function lockDocuments(text) {
  const docs = parseAllDocuments(text);
  if (docs.length !== 2 || docs.some((doc) => doc.errors.length))
    reject("unexpected pnpm lockfile format");
  return docs.map((doc) => doc.toJS());
}

const bare = (value) => value.split("(")[0];
function keyFor(lock, name, value) {
  return Object.hasOwn(lock.snapshots, value) ? value : name + "@" + value;
}

function checkLock(beforeText, afterText, changes) {
  const additional = [];
  const [boot, before] = lockDocuments(beforeText);
  const [nextBoot, after] = lockDocuments(afterText);
  if (!equal(boot, nextBoot)) reject("pnpm boot dependencies changed");
  const roots = [[], []];
  const normalizedImporters = [before, after].map((lock, side) => {
    const importers = JSON.parse(JSON.stringify(lock.importers));
    for (const [directory, importer] of Object.entries(importers)) {
      const path =
        directory === "." ? "package.json" : directory + "/package.json";
      for (const field of sections) {
        for (const [name, entry] of Object.entries(importer[field] ?? {})) {
          const change = changes.find(
            (item) =>
              item.path === path &&
              item.field === field &&
              item.dependency === name,
          );
          if (!change) {
            entry.version = bare(entry.version);
            continue;
          }
          const spec = side ? change.to : change.from;
          const parsed = version.exec(spec);
          const packageName = parsed[1] ? parsed[1].slice(4, -1) : name;
          const snapshot = keyFor(lock, name, entry.version);
          if (
            entry.specifier !== spec ||
            bare(snapshot) !== packageName + "@" + parsed[2] ||
            !Object.hasOwn(lock.snapshots, snapshot)
          )
            reject(path + " resolution for " + name);
          roots[side].push(snapshot);
          entry.version = entry.specifier = "<approved>";
        }
      }
    }
    if (roots[side].length !== changes.length)
      reject("manifests and lock importers disagree");
    return importers;
  });
  const { packages: oldPackages, snapshots: oldSnapshots } = before;
  const { packages: newPackages, snapshots: newSnapshots } = after;
  const meta = (lock) =>
    Object.fromEntries(
      Object.entries(lock).filter(
        ([key]) => !["packages", "snapshots", "importers"].includes(key),
      ),
    );
  if (
    !equal(meta(before), meta(after)) ||
    !equal(normalizedImporters[0], normalizedImporters[1])
  )
    reject("unapproved pnpm metadata or importer");

  // Additions/removals have to be reachable from an approved old or new root.
  // Peer-context churn outside that subgraph may change suffixes, not package identities.
  const allowed = new Set();
  for (const [side, lock] of [before, after].entries()) {
    const seen = new Set();
    const pending = [...roots[side]];
    while (pending.length) {
      const id = pending.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      const snap = lock.snapshots[id];
      if (!snap) continue;
      allowed.add(bare(id));
      for (const [name, ref] of Object.entries({
        ...snap.dependencies,
        ...snap.optionalDependencies,
      }))
        pending.push(keyFor(lock, name, ref));
    }
  }
  for (const id of new Set([
    ...Object.keys(oldPackages),
    ...Object.keys(newPackages),
  ])) {
    if (equal(oldPackages[id], newPackages[id])) continue;
    if ((oldPackages[id] && newPackages[id]) || !allowed.has(id))
      reject("unapproved package record " + id);
  }
  function externalSnapshots(lock, snapshots) {
    const result = new Map();
    for (const [key, snapshot] of Object.entries(snapshots)) {
      const id = bare(key);
      if (allowed.has(id)) continue;
      const normalized = JSON.parse(JSON.stringify(snapshot));
      for (const group of ["dependencies", "optionalDependencies"]) {
        for (const [name, ref] of Object.entries(normalized[group] ?? {})) {
          const target = bare(keyFor(lock, name, ref));
          normalized[group][name] = allowed.has(target) ? "<approved>" : target;
        }
      }
      if (!result.has(id)) result.set(id, new Set());
      result
        .get(id)
        .add(
          JSON.stringify(normalized, (_key, value) =>
            record(value)
              ? Object.fromEntries(
                  Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
                )
              : value,
          ),
        );
    }
    return result;
  }
  const oldExternal = externalSnapshots(before, oldSnapshots);
  const newExternal = externalSnapshots(after, newSnapshots);
  for (const [id, previous] of oldExternal) {
    const next = newExternal.get(id);
    if (equal(previous, next)) continue;
    if (previous.size !== 1 || next?.size !== 1)
      reject("ambiguous unrelated peer contexts for " + id);
    const a = JSON.parse([...previous][0]),
      b = JSON.parse([...next][0]);
    for (const field of ["dependencies", "optionalDependencies"]) {
      for (const [dependency, from] of Object.entries(a[field] ?? {})) {
        const to = b[field]?.[dependency];
        if (from === to) continue;
        if (
          !Object.hasOwn(oldPackages, from) ||
          !Object.hasOwn(newPackages, to)
        )
          reject(
            "unrecognized lockfile-only change to " + id + " " + dependency,
          );
        additional.push({
          path: "pnpm-lock.yaml",
          field: "snapshots." + id + "." + field,
          dependency,
          from,
          to,
        });
        a[field][dependency] = to;
      }
    }
    if (!equal(a, b)) reject("unapproved lockfile-only change to " + id);
  }
  return { before: [boot, before], after: [nextBoot, after], additional };
}

// Opaque pnpm peer suffixes can be regenerated when a different update lands.
// Collapse equivalent contexts only when their actual edges resolve identically.
// Preserve the full peer key wherever any graph has distinguishable variants,
// including through another dependency with multiple variants.
function semanticLocks(locks) {
  const ambiguous = new Set();
  function identity(lock, name, ref) {
    const key = keyFor(lock, name, ref);
    if (!Object.hasOwn(lock.snapshots, key)) return ref;
    return ambiguous.has(bare(key)) ? key : bare(key);
  }
  function shape(lock, snap) {
    const row = { ...snap };
    for (const field of ["dependencies", "optionalDependencies"])
      if (snap[field]) {
        row[field] = Object.fromEntries(
          Object.entries(snap[field]).map(([name, ref]) => [
            name,
            identity(lock, name, ref),
          ]),
        );
      }
    return row;
  }
  let count;
  do {
    count = ambiguous.size;
    for (const [, lock] of locks) {
      const seen = new Map();
      for (const [key, snap] of Object.entries(lock.snapshots)) {
        const id = bare(key);
        if (ambiguous.has(id)) continue;
        const value = shape(lock, snap);
        if (seen.has(id) && !equal(seen.get(id), value)) ambiguous.add(id);
        else seen.set(id, value);
      }
    }
  } while (ambiguous.size !== count);
  return locks.map(([boot, lock]) => {
    const importers = JSON.parse(JSON.stringify(lock.importers));
    for (const importer of Object.values(importers))
      for (const group of sections)
        for (const [name, entry] of Object.entries(importer[group] ?? {}))
          entry.version = identity(lock, name, entry.version);
    const snapshots = Object.fromEntries(
      Object.entries(lock.snapshots).map(([key, snap]) => [
        ambiguous.has(bare(key)) ? key : bare(key),
        shape(lock, snap),
      ]),
    );
    return { boot, workspace: { ...lock, importers, snapshots } };
  });
}

// Accept the approved lock edit on a newer base only when all intervening
// independent edits survive. Divergent edits to the same value need review.
export function matchesRebase(original, rebuilt) {
  function matches(old, approved, base, head) {
    if (equal(old, approved)) return equal(base, head);
    if (equal(old, base) || equal(approved, base)) return equal(approved, head);
    if (![old, approved, base, head].every(record)) return false;
    return [
      ...new Set([
        ...Object.keys(old),
        ...Object.keys(approved),
        ...Object.keys(base),
        ...Object.keys(head),
      ]),
    ].every((k) => matches(old[k], approved[k], base[k], head[k]));
  }
  if (!original || !rebuilt) return original === rebuilt;
  if (
    original.before.every((doc, i) =>
      matches(doc, original.after[i], rebuilt.before[i], rebuilt.after[i]),
    )
  )
    return true;
  return matches(
    ...semanticLocks([
      original.before,
      original.after,
      rebuilt.before,
      rebuilt.after,
    ]),
  );
}

export function inspectDependencyDiff(files, readBefore, readAfter) {
  if (!files.length || files.length >= 300)
    reject("empty or truncated comparison");
  const changes = [];
  let hasLock = false;
  for (const { filename, status } of [...files].sort((a, b) =>
    a.filename.localeCompare(b.filename),
  )) {
    if (status !== "modified") reject(filename);
    if (filename === "pnpm-lock.yaml") hasLock = true;
    else if (manifest.test(filename))
      changes.push(
        ...manifestChanges(filename, readBefore(filename), readAfter(filename)),
      );
    else if (actionFile.test(filename))
      changes.push(
        ...actionChanges(filename, readBefore(filename), readAfter(filename)),
      );
    else reject(filename);
  }
  if (!changes.length)
    reject("a dependency update requires a manifest or pinned action change");
  const npmChanges = changes.filter((change) => manifest.test(change.path));
  if (hasLock !== Boolean(npmChanges.length))
    reject("npm updates require the matching lockfile");
  let lock = null,
    lockfileSha256 = null;
  if (hasLock) {
    const after = readAfter("pnpm-lock.yaml");
    lock = checkLock(readBefore("pnpm-lock.yaml"), after, npmChanges);
    changes.push(...lock.additional);
    lockfileSha256 = createHash("sha256").update(after).digest("hex");
  }
  changes.sort(
    (a, b) =>
      a.path.localeCompare(b.path) ||
      a.field.localeCompare(b.field) ||
      a.dependency.localeCompare(b.dependency),
  );
  return { changes, lock, lockfileSha256 };
}
