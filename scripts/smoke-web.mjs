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
import { indexableOrigin } from "../src/lib/site.ts";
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
}

async function smokeLocal() {
  const host = "127.0.0.1";
  const root = fileURLToPath(new URL("../", import.meta.url));
  const require = createRequire(import.meta.url);
  const reservation = createServer();
  reservation.listen(0, host);
  await once(reservation, "listening");
  const { port } = reservation.address();
  await new Promise((done) => reservation.close(done));

  const origin = `http://${host}:${port}`;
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
    { cwd: root, stdio: "inherit", windowsHide: true },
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

    const nextRequire = createRequire(require.resolve("next/package.json"));
    const { loadEnvConfig } = nextRequire("@next/env");
    const { combinedEnv } = loadEnvConfig(root);
    await verifyWeb(origin, {
      productionOrigin: indexableOrigin({
        ...combinedEnv,
        NODE_ENV: "production",
      }),
    });
    console.log(
      "Landing page, indexing, favicon and retired route checks passed.",
    );
  } finally {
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
