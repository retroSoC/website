import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { fixturePolicy } from "../apps/storefront/src/lib/catalog/policy.mts";

export const storefront = fileURLToPath(
  new URL("../apps/storefront/", import.meta.url),
);
export const storefrontRequire = createRequire(
  new URL("../apps/storefront/package.json", import.meta.url),
);

export function fixtureNamespace(env, checkout, lane = "") {
  const identity = [
    realpathSync(checkout),
    env.GITHUB_RUN_ID,
    env.GITHUB_RUN_ATTEMPT,
    env.GITHUB_JOB,
    env.VERCEL_DEPLOYMENT_ID,
    env.VERCEL_URL,
    lane,
  ].join("\0");
  return (
    "fx-" + createHash("sha256").update(identity).digest("hex").slice(0, 16)
  );
}

export function localFixtureEnvironment(env, checkout) {
  const hosted = env.VERCEL || env.VERCEL_ENV || env.VERCEL_TARGET_ENV;
  const prepared = {
    ...env,
    APP_ENV: env.APP_ENV ?? (hosted ? undefined : "development"),
    CATALOG_MODE: env.CATALOG_MODE ?? "fixture",
    FIXTURE_NAMESPACE: env.FIXTURE_NAMESPACE ?? fixtureNamespace(env, checkout),
  };
  const policy = fixturePolicy(prepared);
  if (policy.state !== "ready") {
    const keys = policy.state === "blocked" ? policy.keys : ["CATALOG_MODE"];
    throw new Error("Fixture startup refused. Check: " + keys.join(", "));
  }
  return prepared;
}

export function loadLocalFixture() {
  // Load the same development environment files as the Next CLI before preflight.
  storefrontRequire("@next/env").loadEnvConfig(storefront, true);
  return localFixtureEnvironment(process.env, storefront);
}
