import assert from "node:assert/strict";
import { test } from "node:test";
import { indexableOrigin } from "../src/lib/site.ts";

test("only a production build with a bare HTTPS origin is indexable", () => {
  const env = { NODE_ENV: "production", SITE_ORIGIN: "https://site.example/" };
  assert.equal(indexableOrigin(env), "https://site.example");
  assert.equal(indexableOrigin({ ...env, WEBSITE_ENV: "preview" }), undefined);
  assert.equal(
    indexableOrigin({
      ...env,
      VERCEL_ENV: "preview",
      WEBSITE_ENV: "production",
    }),
    undefined,
  );
  for (const origin of [
    undefined,
    "invalid",
    "http://site.example",
    "https://user@site.example",
    "https://site.example/path",
    "https://site.example/?q=en",
    "https://site.example/#en",
  ]) {
    assert.equal(indexableOrigin({ ...env, SITE_ORIGIN: origin }), undefined);
  }
});
