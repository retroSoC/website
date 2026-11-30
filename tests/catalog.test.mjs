import assert from "node:assert/strict";
import { test } from "node:test";
import { URLSearchParams } from "node:url";
import {
  catalogV1,
  productChangedV1,
} from "../packages/contracts/dist/index.js";
import {
  createFixtureReader,
  parseCatalogSearch,
} from "../apps/storefront/src/lib/catalog/fixtures.mts";
import { catalogScopeForEvent } from "../apps/storefront/src/lib/catalog/invalidation.mts";
import {
  fixturePolicy,
  openFixture,
} from "../apps/storefront/src/lib/catalog/policy.mts";
import { localFixtureEnvironment } from "../scripts/fixture-environment.mjs";

test("catalog readers produce valid v1 data in both markets", () => {
  const read = createFixtureReader("unit-a");
  const us = read({ lang: "en", market: "us" });
  const sg = read({ lang: "en", market: "sg" });
  assert.equal(us.version, 1);
  assert.deepEqual(
    us.items.map((item) => item.sku),
    sg.items.map((item) => item.sku),
  );
  assert.equal(us.items[0].productId, sg.items[0].productId);
  assert.deepEqual(us.items[0].price, { currency: "USD", amount: "49.00" });
  assert.deepEqual(sg.items[0].price, { currency: "SGD", amount: "69.00" });
  assert.deepEqual(
    sg.items.map((item) => item.available),
    [true, false],
  );
  assert.deepEqual(read({ lang: "en", market: "us" }), us);
  assert.equal(catalogV1.safeParse({ ...us, version: 2 }).success, false);
  assert.equal(catalogV1.safeParse({ ...us, lang: undefined }).success, false);
  assert.equal(catalogV1.safeParse({ ...us, market: "sg" }).success, false);
  assert.equal(
    catalogV1.safeParse({
      ...us,
      items: [{ ...us.items[0], price: { currency: "USD", amount: 4900 } }],
    }).success,
    false,
  );
});

test("catalog queries accept exactly one supported language and market", () => {
  const parse = (query) => parseCatalogSearch(new URLSearchParams(query));
  assert.deepEqual(parse("market=sg&lang=en"), { lang: "en", market: "sg" });
  for (const input of [
    "",
    "market=us",
    "lang=en",
    "lang=de&market=us",
    "lang=en&market=uk",
    "lang=en&lang=en",
    "market=us&market=sg",
    "lang=en&market=us&market=sg",
    "lang=en&market=us&extra=x",
  ]) {
    assert.equal(parse(input), null, input);
  }
});

test("the catalog event produces a stable scope and validates its wire fields", () => {
  const value = {
    type: "catalog.product.changed",
    version: 1,
    eventId: "e-1",
    productId: "p-1",
    market: "sg",
    occurredAt: "2026-01-01T00:00:00Z",
  };
  assert.deepEqual(catalogScopeForEvent(value), {
    lang: "en",
    market: "sg",
    productId: "p-1",
  });
  assert.deepEqual(
    catalogScopeForEvent({ ...value, optionalNote: "future addition" }),
    catalogScopeForEvent(value),
  );
  for (const key of Object.keys(value))
    assert.equal(
      productChangedV1.safeParse({ ...value, [key]: undefined }).success,
      false,
      key,
    );
  assert.throws(() => catalogScopeForEvent({ ...value, version: 2 }));
  assert.throws(() => catalogScopeForEvent({ ...value, occurredAt: "now" }));
});

test("disabled and unsafe environments cannot initialize clients or leak credential values", () => {
  const local = {
    CATALOG_MODE: "fixture",
    APP_ENV: "development",
    FIXTURE_NAMESPACE: "test",
  };
  let calls = 0;
  const initialize = (ns) => {
    calls++;
    return ns;
  };
  const forbidden = {
    DATABASE_URL: "secret-sentinel",
    DATABASE_URL_UNPOOLED: "secret-sentinel",
    PGPASSWORD: "secret-sentinel",
    REDIS_HOST: "secret-sentinel",
    COOKIE_SECRET: "secret-sentinel",
    REDIS_URL: "secret-sentinel",
    STRIPE_SECRET_KEY: "secret-sentinel",
    SUPABASE_SERVICE_ROLE_KEY: "secret-sentinel",
    AWS_SECRET_ACCESS_KEY: "secret-sentinel",
  };
  for (const bad of [
    { CATALOG_MODE: undefined },
    { APP_ENV: undefined },
    { APP_ENV: "staging" },
    { APP_ENV: "production" },
    { VERCEL: "1" },
    { VERCEL_ENV: "production" },
    { APP_ENV: "preview" },
    { APP_ENV: "preview", VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "staging" },
    { FIXTURE_NAMESPACE: "invalid namespace" },
    ...Object.entries(forbidden).map(([key, value]) => ({ [key]: value })),
  ]) {
    const env = { ...local, ...bad };
    assert.equal(openFixture(env, initialize), null);
    assert.doesNotMatch(JSON.stringify(fixturePolicy(env)), /secret-sentinel/);
  }
  assert.equal(calls, 0);
  assert.equal(openFixture(local, initialize), "test");
  assert.equal(
    openFixture(
      { ...local, APP_ENV: "preview", VERCEL_ENV: "preview" },
      initialize,
    ),
    "test",
  );
  assert.equal(calls, 2);
  assert.throws(
    () => localFixtureEnvironment({ DATABASE_URL: "secret-sentinel" }, "."),
    (err) =>
      err.message.includes("DATABASE_URL") &&
      !err.message.includes("secret-sentinel"),
  );
});

test("worktree and CI identities determine repeatable independent namespaces", () => {
  const first = localFixtureEnvironment({}, ".");
  assert.equal(
    first.FIXTURE_NAMESPACE,
    localFixtureEnvironment({}, ".").FIXTURE_NAMESPACE,
  );
  assert.notEqual(
    first.FIXTURE_NAMESPACE,
    localFixtureEnvironment({}, "apps/storefront").FIXTURE_NAMESPACE,
  );
  assert.notEqual(
    localFixtureEnvironment({ GITHUB_RUN_ID: "1" }, ".").FIXTURE_NAMESPACE,
    localFixtureEnvironment({ GITHUB_RUN_ID: "2" }, ".").FIXTURE_NAMESPACE,
  );
  assert.throws(() => localFixtureEnvironment({ APP_ENV: "production" }, "."));
  assert.throws(() => localFixtureEnvironment({ VERCEL_ENV: "preview" }, "."));
});
