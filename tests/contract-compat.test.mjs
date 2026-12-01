import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createFixtureReader } from "../apps/storefront/src/lib/catalog/fixtures.mts";
import { catalogScopeForEvent } from "../apps/storefront/src/lib/catalog/invalidation.mts";
import { catalogV1 } from "../packages/contracts/dist/index.js";
import payloads from "./compat/v1/payloads.json" with { type: "json" };
import * as accepted from "./compat/v1/validators.mjs";

const { createProductChangedEvent } = createRequire(import.meta.url)(
  "../apps/backend/src/catalog/product-changed.ts",
);

// payloads.json contains the fixture reader and backend producer outputs from
// the revision recorded in validators.mjs. Additional fields may be introduced
// as long as both generations can still read their own view of the wire data.
for (const market of ["us", "sg"]) {
  test("current readers consume accepted v1 payloads for " + market, () => {
    const { catalog, event } = payloads[market];
    const decoded = catalogV1.parse(catalog);
    assert.deepEqual(accepted.catalogV1.parse(decoded), catalog);
    assert.deepEqual(catalogScopeForEvent(event), {
      lang: "en",
      market,
      productId: event.productId,
    });
  });

  test(
    "accepted v1 readers consume current producer output for " + market,
    () => {
      const read = createFixtureReader("current-writer");
      const wireCatalog = read({ lang: "en", market });
      const catalog = accepted.catalogV1.parse(wireCatalog);
      assert.equal(catalog.market, market);
      const productId = catalog.items[0].productId;
      const wireEvent = createProductChangedEvent({
        namespace: "current-writer",
        operationId: "catalog-update",
        productId,
        market,
        occurredAt: "2026-11-30T00:00:00Z",
      });
      const event = accepted.productChangedV1.parse(wireEvent);
      assert.equal(event.market, market);
      assert.equal(event.productId, productId);
    },
  );
}
