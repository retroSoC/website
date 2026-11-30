import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import {
  fixtureNamespace,
  storefront,
  storefrontRequire,
} from "./fixture-environment.mjs";

const host = "127.0.0.1";
const api = "/api/catalog?lang=en&market=";
const preview = "/en/preview/catalog";

async function withStorefront(settings, verify) {
  const reservation = createServer();
  reservation.listen(0, host);
  await once(reservation, "listening");
  const { port } = reservation.address();
  await new Promise((done) => reservation.close(done));
  const origin = `http://${host}:${port}`;
  const server = spawn(
    process.execPath,
    [
      storefrontRequire.resolve("next/dist/bin/next"),
      "start",
      "-H",
      host,
      "-p",
      String(port),
    ],
    {
      cwd: storefront,
      env: { ...process.env, ...settings },
      stdio: "inherit",
      windowsHide: true,
    },
  );
  const exited = once(server, "exit");
  const get = (path, headers) =>
    fetch(origin + path, {
      headers,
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
    return await verify(get, origin);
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

async function hidden(get) {
  for (const path of [api + "us", preview])
    assert.equal((await get(path)).status, 404, path);
}

await withStorefront(
  { CATALOG_MODE: "off", APP_ENV: "production" },
  async (get, origin) => {
    const root = await get("/");
    assert.ok([307, 308].includes(root.status));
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
      const res = await get(path);
      assert.equal(res.status, 200, path);
      const html = await res.text();
      for (const marker of markers) assert.ok(html.includes(marker), marker);
    }
    assert.equal((await get("/en/docs/missing-page")).status, 404);
    await hidden(get);
  },
);

const local = {
  CATALOG_MODE: "fixture",
  APP_ENV: "development",
  FIXTURE_NAMESPACE: fixtureNamespace(process.env, storefront, "http-a"),
};
await withStorefront(
  { ...local, DATABASE_URL: "forbidden-test-sentinel" },
  hidden,
);
await withStorefront(
  { ...local, APP_ENV: "production", VERCEL_ENV: "production" },
  hidden,
);
await withStorefront(local, async (a) =>
  withStorefront(
    {
      ...local,
      APP_ENV: "preview",
      VERCEL_ENV: "preview",
      FIXTURE_NAMESPACE: fixtureNamespace(process.env, storefront, "http-b"),
    },
    async (b) => {
      async function catalog(get, market, cookie) {
        const res = await get(api + market, { cookie });
        assert.equal(res.status, 200);
        assert.match(res.headers.get("cache-control") ?? "", /no-store/);
        assert.equal(res.headers.has("set-cookie"), false);
        const dto = await res.json();
        assert.equal(dto.version, 1);
        assert.equal(dto.lang, "en");
        assert.equal(dto.market, market);
        return dto.items[0];
      }
      const [us, sg, other] = await Promise.all([
        catalog(a, "us", "session=one"),
        catalog(a, "sg", "session=two"),
        catalog(b, "sg", "session=one"),
      ]);
      assert.equal(us.sku, sg.sku);
      assert.equal(us.productId, sg.productId);
      assert.deepEqual(us.price, { currency: "USD", amount: "49.00" });
      assert.deepEqual(sg.price, { currency: "SGD", amount: "69.00" });
      assert.notEqual(other.productId, us.productId);
      assert.deepEqual(us, await catalog(a, "us", "session=two"));
      for (const query of [
        "",
        "?lang=en",
        "?market=us",
        "?lang=de&market=us",
        "?lang=en&market=uk",
        "?lang=en&market=us&market=sg",
        "?lang=en&market=us&extra=x",
      ]) {
        const res = await a("/api/catalog" + query);
        assert.equal(res.status, 400, query);
        assert.deepEqual(await res.json(), { error: "invalid_catalog_query" });
      }
      for (const market of ["us", "sg", "sg"]) {
        const res = await a(preview + "?market=" + market);
        assert.equal(res.status, 200);
        assert.match(res.headers.get("cache-control") ?? "", /no-store/);
        const html = await res.text();
        for (const marker of [
          "Fixture catalog",
          "noindex",
          "FIX-BOARD-01",
          market === "us" ? "USD 49.00" : "SGD 69.00",
        ])
          assert.ok(html.includes(marker), marker);
      }
    },
  ),
);
console.log(
  "Homepage, documentation, disabled and isolated fixture catalog HTTP checks passed.",
);
