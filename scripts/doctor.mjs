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

const packages = await json(process.stdin);
check("Workspace package count", 1, packages.length);
const app = packages.find((entry) => resolve(entry.path) === resolve("."));
check("Root application", root.name, app?.name);
process.exitCode = failures ? 1 : 0;
