import { spawn } from "node:child_process";
import process from "node:process";
import { parseArgs } from "node:util";
import {
  loadLocalFixture,
  storefront,
  storefrontRequire,
} from "./fixture-environment.mjs";

const { values } = parseArgs({
  options: {
    profile: { type: "string" },
    port: { type: "string", default: "3101" },
  },
});
if (values.profile !== "fixture")
  throw new Error("Select --profile=fixture to start the catalog preview");
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Port must be an integer from 1 to 65535");
const env = loadLocalFixture();
const origin = "http://127.0.0.1:" + port;
console.log("Fixture namespace: " + env.FIXTURE_NAMESPACE);
console.log("Preview: " + origin + "/en/preview/catalog");
console.log("Catalog: " + origin + "/api/catalog?lang=en&market=us");
const child = spawn(
  process.execPath,
  [
    storefrontRequire.resolve("next/dist/bin/next"),
    "dev",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ],
  {
    cwd: storefront,
    env,
    stdio: "inherit",
    windowsHide: true,
  },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => child.kill(signal));
child.once("exit", (code) => {
  process.exitCode = code ?? 1;
});
