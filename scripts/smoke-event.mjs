import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { catalogScopeForEvent } from "../apps/storefront/src/lib/catalog/invalidation.mts";
import { createFixtureReader } from "../apps/storefront/src/lib/catalog/fixtures.mts";
import { openFixture } from "../apps/storefront/src/lib/catalog/policy.mts";
import {
  fixtureNamespace,
  localFixtureEnvironment,
  storefront,
} from "./fixture-environment.mjs";

async function runProducer(lane) {
  const namespace = fixtureNamespace(process.env, storefront, lane);
  const environment = localFixtureEnvironment(
    { ...process.env, FIXTURE_NAMESPACE: namespace },
    storefront,
  );
  const child = fork(fileURLToPath(import.meta.url), ["produce"], {
    env: environment,
    stdio: ["ignore", "inherit", "inherit", "ipc"],
    windowsHide: true,
  });
  let output;
  child.on("message", (event) => {
    output = event;
  });
  const [code] = await once(child, "exit");
  assert.equal(code, 0, "Compiled event producer failed");
  assert.ok(output, "Producer returned no event");
  return output;
}

if (process.argv[2] === "produce") {
  const built = createRequire(
    new URL("../apps/backend/.medusa/server/package.json", import.meta.url),
  );
  const { createProductChangedEvent } = built(
    "./src/catalog/product-changed.js",
  );
  const read = openFixture(process.env, createFixtureReader);
  assert.ok(read);
  const catalog = read({ lang: "en", market: "us" });
  const change = {
    namespace: process.env.FIXTURE_NAMESPACE,
    operationId: "fixture-change-1",
    productId: catalog.items[0].productId,
    market: catalog.market,
    occurredAt: "2026-01-01T00:00:00Z",
  };
  const event = createProductChangedEvent(change);
  assert.deepEqual(createProductChangedEvent(change), event);
  process.send(event);
} else {
  const [a, b] = await Promise.all([
    runProducer("fixture-run-a"),
    runProducer("fixture-run-b"),
  ]);
  assert.notEqual(a.eventId, b.eventId);
  assert.notEqual(a.productId, b.productId);
  for (const event of [a, b]) {
    assert.deepEqual(catalogScopeForEvent(event), {
      lang: "en",
      market: "us",
      productId: event.productId,
    });
    assert.deepEqual(
      catalogScopeForEvent(event),
      catalogScopeForEvent({ ...event }),
    );
    assert.throws(() => catalogScopeForEvent({ ...event, version: 2 }));
    assert.throws(() => catalogScopeForEvent({ ...event, eventId: undefined }));
  }
  console.log(
    "Compiled Medusa events passed frontend validation, replay and process isolation.",
  );
}
