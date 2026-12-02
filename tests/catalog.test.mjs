import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { designCatalog } from "../src/lib/design-data.ts";
import {
  validateCatalog,
  selectCatalog,
  digest,
  byId,
} from "../src/lib/catalog.ts";
import { sitePolicy, storeDestination } from "../src/lib/site.ts";
import { authConfig, safeReturnPath } from "../src/lib/auth/config.ts";

test("design review uses only documented fake data and omits every entry in production", () => {
  validateCatalog(designCatalog);
  for (const records of Object.values(designCatalog))
    for (const row of records) {
      assert.equal(row.editorial.provenance, "fake data");
      assert.ok(row.editorial.owner && row.editorial.replaceWith);
    }
  assert.equal(
    Object.values(selectCatalog(designCatalog, false)).flat().length,
    0,
  );
  assert.equal(
    sitePolicy({ VERCEL_ENV: "production", WEBSITE_ENV: "development" })
      .includeFakeData,
    false,
  );
  assert.equal(sitePolicy({ VERCEL_ENV: "preview" }).includeFakeData, true);
  assert.equal(
    sitePolicy({ WEBSITE_ENV: "development" }).includeFakeData,
    true,
  );
});
test("invalid identifiers, hidden relationships, URLs and revision mismatches fail validation", () => {
  const edits = [
    (c) => (c.chips[1].slug = c.chips[0].slug),
    (c) => (c.files[1].id = c.chips[0].id),
    (c) => (c.boards[0].guideId = c.boards[1].guideId),
    (c) => (c.publications[0].assetId = "absent"),
    (c) =>
      (c.boards[0].editorial = {
        provenance: "approved",
        owner: "editor",
        source: "https://sources.example/board",
        revision: "v1",
      }),
    (c) =>
      (c.chips[0].editorial = {
        provenance: "approved",
        owner: "editor",
        source: "http://sources.example/",
        revision: "v1",
      }),
  ];
  for (const edit of edits) {
    const c = globalThis.structuredClone(designCatalog);
    edit(c);
    assert.throws(() => validateCatalog(c));
  }
});
test("downloaded CLI, manifests and displayed results agree", () => {
  const directory = mkdtempSync(join(tmpdir(), "retro-web-cli-"));
  try {
    for (const file of designCatalog.files) {
      writeFileSync(join(directory, file.filename), file.body);
      assert.equal(
        digest(file),
        createHash("sha256").update(file.body).digest("hex"),
      );
    }
    for (const b of designCatalog.boards) {
      const manifest = byId(designCatalog.files, b.profileAsset);
      const execution = spawnSync(
        process.execPath,
        ["retro.mjs", "inspect", manifest.filename],
        { cwd: directory, encoding: "utf8" },
      );
      assert.equal(execution.status, 0);
      assert.equal(
        execution.stdout.trim(),
        [
          b.title,
          b.revision,
          byId(designCatalog.chips, b.chipId).configuration,
        ].join(" / "),
      );
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
test("only configured store destinations and publishable Auth settings are enabled", () => {
  const shop = "https://shop.field-lab.example";
  for (const url of [
    undefined,
    "http://shop.field-lab.example/item",
    "https://different.example/item",
    "https://user@shop.field-lab.example/item",
    shop + "/item?token=private",
  ])
    assert.equal(storeDestination(shop, url), undefined);
  assert.equal(
    storeDestination(shop, shop + "/item?product=field"),
    shop + "/item?product=field",
  );
  const env = {
    WEBSITE_ENV: "development",
    AUTH_SITE_ORIGIN: "http://127.0.0.1:3210",
    SUPABASE_URL: "http://127.0.0.1:3211",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local",
  };
  assert.ok(authConfig(env));
  assert.equal(authConfig({ ...env, VERCEL_ENV: "production" }), undefined);
  assert.equal(
    authConfig({ ...env, SUPABASE_PUBLISHABLE_KEY: "sb_secret_unusable" }),
    undefined,
  );
  assert.equal(authConfig({}), undefined);
  const hosted = {
    VERCEL_ENV: "preview",
    AUTH_SITE_ORIGIN: "https://review.example",
    SUPABASE_URL: "https://test-project.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  assert.equal(
    authConfig({ ...hosted, SUPABASE_PROJECT_ENV: "production" }),
    undefined,
  );
  assert.ok(authConfig({ ...hosted, SUPABASE_PROJECT_ENV: "test" }));
  assert.equal(safeReturnPath("/en/update-password"), "/en/update-password");
  assert.equal(safeReturnPath("https://another.example/"), "/en/account");
});
