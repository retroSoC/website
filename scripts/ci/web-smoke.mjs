import assert from "node:assert/strict";

export async function verifyWeb(
  origin,
  { request = fetch, headers, checks = [] } = {},
) {
  async function get(path) {
    const response = await request(origin + path, {
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    checks.push({ path, status: response.status });
    return response;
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
}
