import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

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

  const entry = await get("/");
  assert.ok(
    [307, 308].includes(entry.status),
    "Expected the language redirect",
  );
  assert.equal(
    new URL(entry.headers.get("location"), origin).href,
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
    for (const marker of markers) assert.ok(html.includes(marker), marker);
  }

  for (const path of ["/images/wafer.webp", "/favicon.ico"]) {
    const asset = await get(path);
    assert.equal(asset.status, 200, path);
    assert.match(asset.headers.get("content-type") ?? "", /^image\//);
    assert.ok((await asset.arrayBuffer()).byteLength > 0, path);
  }

  for (const path of [
    "/en/docs/missing-page",
    "/api/catalog?lang=en&market=us",
    "/en/preview/catalog",
  ])
    assert.equal((await get(path)).status, 404, path);

  console.log("Website home, documentation, assets and 404 checks passed.");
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
