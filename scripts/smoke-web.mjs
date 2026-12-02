import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { smokeDeployment } from "./ci/vercel-smoke.mjs";
import { startReviewAuth } from "../tests/fixtures/review-auth.mjs";
import { verifyAccountJourney } from "../tests/fixtures/account-journey.mjs";
import { authConfig } from "../src/lib/auth/config.ts";
import { verifyWeb } from "./ci/web-smoke.mjs";

const { values } = parseArgs({
  options: {
    deployment: { type: "string" },
    sha: { type: "string" },
    environment: { type: "string" },
    "production-origin": { type: "string" },
    "previous-production": { type: "string" },
    record: { type: "string" },
  },
});

if (Object.keys(values).length) {
  const evidence = await smokeDeployment(
    {
      deploymentId: values.deployment,
      commitSha: values.sha,
      environment: values.environment,
      productionOrigin: values["production-origin"],
      previousProductionDeploymentId: values["previous-production"],
    },
    {
      token: process.env.VERCEL_TOKEN,
      teamId: process.env.VERCEL_TEAM_ID,
      bypassSecret: process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
    },
  );
  const json = JSON.stringify(evidence, null, 2);
  if (values.record) writeFileSync(values.record, json + "\n", { flag: "wx" });
  console.log(json);
  process.exitCode = evidence.status === "passed" ? 0 : 1;
} else {
  await smokeLocal();
  await smokeLocal(true);
}

async function smokeLocal(accounts = false) {
  const host = "127.0.0.1";
  const root = fileURLToPath(new URL("../", import.meta.url));
  const require = createRequire(import.meta.url);
  const reservation = createServer();
  reservation.listen(0, host);
  await once(reservation, "listening");
  const { port } = reservation.address();
  await new Promise((done) => reservation.close(done));

  const origin = `http://${host}:${port}`;
  const provider = accounts ? await startReviewAuth(origin) : undefined;
  const env = { ...process.env };
  if (provider) {
    delete env.VERCEL_ENV;
    Object.assign(env, {
      WEBSITE_ENV: "test",
      AUTH_SITE_ORIGIN: origin,
      SUPABASE_URL: provider.url,
      SUPABASE_PUBLISHABLE_KEY: provider.key,
    });
  }
  const server = spawn(
    process.execPath,
    [
      require.resolve("next/dist/bin/next"),
      "start",
      "-H",
      host,
      "-p",
      String(port),
    ],
    { cwd: root, stdio: "inherit", windowsHide: true, env },
  );
  const exited = once(server, "exit");
  const get = (path) =>
    fetch(origin + path, {
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });

  try {
    const deadline = Date.now() + 30000;
    while (true) {
      assert.equal(
        server.exitCode,
        null,
        "Production server exited during startup",
      );
      assert.equal(server.signalCode, null);
      try {
        await get("/");
        break;
      } catch (error) {
        if (Date.now() >= deadline) throw error;
        await delay(200);
      }
    }

    if (provider) {
      await verifyAccountJourney(origin, provider);
      console.log(
        "Account registration, mail, recovery, refresh, two-session isolation and provider failure checks passed against the local fixture.",
      );
      return;
    }
    if (!authConfig({ ...env, NODE_ENV: "production" })) {
      const account = await get("/en/account");
      assert.equal(account.status, 404);
      assert.match(account.headers.get("cache-control") ?? "", /no-store/);
      const home = await get("/en");
      assert.doesNotMatch(await home.text(), /href="\/en\/account"/);
    }
    const stage = process.env.VERCEL_ENV ?? process.env.WEBSITE_ENV;
    await verifyWeb(origin, {
      includeFakeData: ["development", "preview", "test"].includes(stage),
    });
    console.log(
      "Website catalogue, documentation, search, assets, sitemap and 404 checks passed.",
    );
  } finally {
    if (provider) await provider.close();
    if (server.exitCode === null && server.signalCode === null) {
      server.kill();
      const timeout = setTimeout(() => server.kill("SIGKILL"), 5000);
      timeout.unref();
      try {
        await exited;
      } finally {
        clearTimeout(timeout);
      }
    }
  }
}
