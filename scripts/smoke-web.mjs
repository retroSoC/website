import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";

const app = resolve("apps/storefront");
const require = createRequire(join(app, "package.json"));
const host = "127.0.0.1";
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
  {
    cwd: app,
    stdio: "inherit",
    windowsHide: true,
  },
);
const exited = once(server, "exit");
try {
  const deadline = Date.now() + 30000;
  while (true) {
    assert.equal(
      server.exitCode,
      null,
      "Production server exited before it became ready",
    );
    try {
      await fetch(origin, {
        redirect: "manual",
        signal: AbortSignal.timeout(1500),
      });
      break;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(200);
    }
  }
  const get = (path) =>
    fetch(origin + path, {
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
  const root = await get("/");
  assert.ok([307, 308].includes(root.status), "Root must redirect");
  assert.equal(
    new URL(root.headers.get("location"), origin).href,
    origin + "/en",
  );
  for (const [path, markers] of [
    ["/en", ["RISC-V silicon.", 'href="/en/docs"']],
    [
      "/en/docs",
      [
        "Hardware documentation",
        "Choose a chip family",
        "publications/README.md",
      ],
    ],
  ]) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    const html = await response.text();
    for (const marker of markers)
      assert.ok(html.includes(marker), path + " missing " + marker);
  }
  assert.equal((await get("/en/docs/missing-page")).status, 404);
  console.log(
    "Production routes passed: /, /en, /en/docs and the documentation 404.",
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
