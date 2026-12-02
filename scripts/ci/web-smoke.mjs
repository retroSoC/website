import assert from "node:assert/strict";

export async function verifyWeb(
  origin,
  { request = fetch, headers, checks = [], includeFakeData = false } = {},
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
      ["Hardware documentation", "Choose a chip family", "Find a publication"],
    ],
    ["/en/chips", ["Chip profiles"]],
    ["/en/products", ["Development boards"]],
    ["/en/downloads", ["Software releases", "Technical publications"]],
    ["/en/tools/retro", ["retro CLI"]],
    ["/en/showcase", ["Showcase"]],
    ["/en/support", ["Technical support"]],
    ["/en/about", ["About retroSoC"]],
    ...(includeFakeData
      ? [
          [
            "/en/chips/aster-s1",
            ["Compatible boards", "/en/products/field-kit-a2"],
          ],
          [
            "/en/products/field-kit-a2",
            ["Rev A.2", "/en/docs/field-kit-bringup"],
          ],
          ["/en/docs/field-kit-bringup", ["AS1-CONTROL"]],
          ["/en/showcase/bench-profile-check", ["Field Systems Lab"]],
        ]
      : []),
  ]) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    const html = await response.text();
    for (const marker of markers) assert.ok(html.includes(marker), marker);
    assert.doesNotMatch(
      html,
      /fake data|replacement-required|963b5c7ead70dc68551df8fa4aaafaf12fe36c90/i,
    );
    if (!includeFakeData)
      assert.doesNotMatch(html, /Aster S1|Vesper M2|Field Systems Lab/);
  }

  const search = await get("/api/search?query=AS1-CONTROL");
  assert.equal(search.status, 200);
  const results = await search.json();
  assert.equal(
    results.some((result) =>
      result.url?.startsWith("/en/downloads#aster-s1-manual"),
    ),
    includeFakeData,
  );
  const sitemap = await get("/sitemap.xml");
  assert.equal(sitemap.status, 200);
  assert.doesNotMatch(
    await sitemap.text(),
    /field-kit-a2|aster-s1|\/en\/account/,
  );
  for (const path of [
    "/images/wafer.webp",
    "/favicon.ico",
    ...(includeFakeData ? ["/media/field-kit"] : []),
  ]) {
    const asset = await get(path);
    assert.equal(asset.status, 200, path);
    assert.match(asset.headers.get("content-type") ?? "", /^image\//);
    assert.ok((await asset.arrayBuffer()).byteLength > 0, path);
  }

  for (const path of [
    "/en/chips/missing-profile",
    "/en/products/missing-board",
    "/en/showcase/missing-application",
    ...(!includeFakeData
      ? [
          "/en/products/field-kit-a2",
          "/en/docs/field-kit-bringup",
          "/resources/retro.mjs",
          "/media/field-kit",
        ]
      : []),
    "/en/docs/missing-page",
    "/api/catalog?lang=en&market=us",
    "/en/preview/catalog",
  ])
    assert.equal((await get(path)).status, 404, path);
}
