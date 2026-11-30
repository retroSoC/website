import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { json } from "node:stream/consumers";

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
for (const app of ["storefront", "backend"]) {
  const directory = resolve("apps", app);
  const member = packages.find((entry) => resolve(entry.path) === directory);
  check("Workspace member " + app, "@retrosoc/" + app, member?.name);
  check(
    app + " uses the root lockfile",
    true,
    !existsSync(resolve(directory, "pnpm-lock.yaml")),
  );
}
process.exitCode = failures ? 1 : 0;
