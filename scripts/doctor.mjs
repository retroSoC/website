import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { json } from "node:stream/consumers";
import { parseArgs } from "node:util";
import { loadLocalFixture } from "./fixture-environment.mjs";

const root = JSON.parse(readFileSync("package.json", "utf8"));
const expectedNode = readFileSync(".node-version", "utf8").trim();
const expectedPnpm = root.packageManager.split("@")[1];
const actualPnpm = /^pnpm\/([^ ]+)/.exec(
  process.env.npm_config_user_agent ?? "",
)?.[1];
let failures = 0;

function check(label, expected, actual) {
  if (expected === actual) {
    console.log(label + ": " + actual);
  } else {
    console.error(
      label + ": expected " + expected + ", found " + (actual ?? "missing"),
    );
    failures++;
  }
}

check("Node", expectedNode, process.versions.node);
check("pnpm", expectedPnpm, actualPnpm);
check("Root lockfile present", true, existsSync("pnpm-lock.yaml"));

// Read pnpm's actual workspace membership, including its path filters.
const packages = await json(process.stdin);
for (const [parent, app] of [
  ["apps", "storefront"],
  ["apps", "backend"],
  ["packages", "contracts"],
]) {
  const directory = resolve(parent, app);
  const member = packages.find((entry) => resolve(entry.path) === directory);
  check("Workspace member " + app, "@retrosoc/" + app, member?.name);
  check(
    app + " uses the root lockfile",
    true,
    !existsSync(resolve(directory, "pnpm-lock.yaml")),
  );
}
const { values } = parseArgs({ options: { profile: { type: "string" } } });
if (values.profile !== undefined) {
  if (values.profile !== "fixture")
    throw new Error("Supported doctor profile: fixture");
  const fixture = loadLocalFixture();
  console.log("Fixture namespace: " + fixture.FIXTURE_NAMESPACE);
}
process.exitCode = failures ? 1 : 0;
