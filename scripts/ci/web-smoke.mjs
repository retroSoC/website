import assert from "node:assert/strict";

export async function verifyWeb(
  origin,
  { request = fetch, headers, checks = [], productionOrigin } = {},
) {
  async function get(path, status) {
    const response = await request(origin + path, {
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    checks.push({ path, status: response.status });
    assert.equal(response.status, status, path);
    return response;
  }

  const entry = await get("/", 307);
  assert.equal(
    new URL(entry.headers.get("location"), origin).href,
    origin + "/en",
  );

  const home = await get("/en", 200);
  const html = await home.text();
  assert.match(html, /<title>retroSoC<\/title>/);
  assert.match(html, /<h1\b[^>]*>retroSoC<\/h1>/);

  const robots = await (await get("/robots.txt", 200)).text();
  const sitemap = await (await get("/sitemap.xml", 200)).text();
  assert.match(sitemap, /<urlset\b/);
  const urls = Array.from(
    sitemap.matchAll(/<loc>([^<]+)<\/loc>/g),
    (match) => match[1],
  );
  assert.deepEqual(urls, productionOrigin ? [productionOrigin + "/en"] : []);
  const robotsHeader = home.headers.get("x-robots-tag") ?? "";
  if (productionOrigin) {
    assert.doesNotMatch(robotsHeader, /noindex/i);
    assert.ok(
      html.includes('rel="canonical" href="' + productionOrigin + '/en"'),
    );
    assert.match(html, /name="robots" content="index, follow"/);
    assert.match(robots, /^Allow: \/\s*$/m);
    assert.ok(robots.includes("Sitemap: " + productionOrigin + "/sitemap.xml"));
  } else {
    assert.match(robotsHeader, /noindex/i);
    assert.match(html, /name="robots" content="noindex, nofollow"/);
    assert.doesNotMatch(html, /rel="canonical"/);
    assert.match(robots, /^Disallow: \/\s*$/m);
  }

  const icon = await get("/favicon.ico", 200);
  assert.match(icon.headers.get("content-type") ?? "", /^image\//);
  assert.ok((await icon.arrayBuffer()).byteLength > 0);

  for (const path of [
    "/en/chips",
    "/en/chips/aster-s1",
    "/en/products",
    "/en/products/field-kit-a2",
    "/en/docs",
    "/en/docs/field-kit-bringup",
    "/en/downloads",
    "/en/tools/retro",
    "/en/showcase",
    "/en/showcase/bench-profile-check",
    "/en/support",
    "/en/about",
    "/en/signup",
    "/en/login",
    "/en/forgot-password",
    "/en/update-password",
    "/en/account",
    "/auth/callback",
    "/api/search",
    "/resources/retro.mjs",
    "/media/field-kit",
    "/images/wafer.webp",
    "/api/catalog",
    "/en/preview/catalog",
    "/fr",
  ]) {
    await get(path, 404);
  }
}
