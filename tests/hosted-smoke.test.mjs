import assert from "node:assert/strict";
import { test } from "node:test";
import { smokeDeployment } from "../scripts/ci/vercel-smoke.mjs";

const { Response } = globalThis;
const preview = {
  deploymentId: "dpl_preview",
  commitSha: "a".repeat(40),
  environment: "preview",
  previousProductionDeploymentId: "dpl_last",
};
const production = {
  ...preview,
  deploymentId: "dpl_last",
  environment: "production",
  productionOrigin: "https://example.test/",
};

function fixture(
  target,
  { actualCommit = target.commitSha, moved = false, badRoute } = {},
) {
  const origin = target.productionOrigin
    ? new URL(target.productionOrigin).origin
    : undefined;
  const calls = [];
  let aliasReads = 0;
  const request = async (input, options) => {
    const url = new URL(input);
    calls.push({ url, headers: options.headers });
    if (url.hostname === "api.vercel.com") {
      assert.equal(options.headers.authorization, "Bearer test-token");
      assert.equal(options.headers["x-vercel-protection-bypass"], undefined);
      assert.equal(url.searchParams.get("teamId"), "team_fixture");
      if (url.pathname.startsWith("/v4/aliases/")) {
        assert.equal(url.pathname, "/v4/aliases/example.test");
        aliasReads++;
        return Response.json({
          deploymentId:
            moved && aliasReads > 1 ? "dpl_new" : target.deploymentId,
        });
      }
      assert.equal(url.searchParams.get("withGitRepoInfo"), "true");
      assert.equal(url.pathname, "/v13/deployments/" + target.deploymentId);
      return Response.json({
        id: target.deploymentId,
        target: target.environment === "production" ? "production" : null,
        url: "deployment.vercel.app",
        readyState: "READY",
        gitSource: { sha: actualCommit },
      });
    }
    assert.equal(options.redirect, "manual");
    assert.equal(url.origin, origin ?? "https://deployment.vercel.app");
    assert.equal(options.headers?.authorization, undefined);
    assert.equal(
      options.headers?.["x-vercel-protection-bypass"],
      target.productionOrigin ? undefined : "test-bypass",
    );
    if (url.pathname === badRoute) return new Response(null, { status: 503 });
    switch (url.pathname) {
      case "/":
        return new Response(null, {
          status: 307,
          headers: { location: "/en" },
        });
      case "/en": {
        const canonical = origin
          ? `<link rel="canonical" href="${origin}/en">`
          : "";
        const robots = origin ? "index, follow" : "noindex, nofollow";
        return new Response(
          `<title>retroSoC</title>${canonical}<meta name="robots" content="${robots}"><main><h1>retroSoC</h1></main>`,
          { headers: origin ? {} : { "x-robots-tag": "noindex, nofollow" } },
        );
      }
      case "/robots.txt":
        return new Response(
          origin
            ? `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml`
            : "User-agent: *\nDisallow: /",
        );
      case "/sitemap.xml":
        return new Response(
          origin
            ? `<urlset><url><loc>${origin}/en</loc></url></urlset>`
            : "<urlset/>",
        );
      case "/favicon.ico":
        return new Response("icon", {
          headers: { "content-type": "image/x-icon" },
        });
      default:
        return new Response(null, { status: 404 });
    }
  };
  return {
    calls,
    smoke: () =>
      smokeDeployment(target, {
        request,
        token: "test-token",
        teamId: "team_fixture",
        bypassSecret: "test-bypass",
      }),
  };
}

test("hosted preview smoke binds the probe origin, SHA and previous production deployment", async () => {
  const f = fixture(preview);
  const report = await f.smoke();
  assert.equal(report.status, "passed", report.error);
  assert.equal(report.commitSha, preview.commitSha);
  assert.equal(report.origin, "https://deployment.vercel.app");
  assert.equal(report.previousProductionDeploymentId, "dpl_last");
  assert.ok(
    report.checks.some(
      (check) => check.path === "/en/docs" && check.status === 404,
    ),
  );
  assert.doesNotMatch(JSON.stringify(report), /test-token|test-bypass/);
});

test("stale deployment metadata prevents probing and failures retain the observed status", async () => {
  const f = fixture(preview, { actualCommit: "b".repeat(40) });
  const wrongSha = await f.smoke();
  assert.equal(wrongSha.status, "failed");
  assert.equal(f.calls.length, 1);
  assert.deepEqual(wrongSha.checks, []);
  const failedRoute = await fixture(preview, { badRoute: "/en/docs" }).smoke();
  assert.equal(failedRoute.status, "failed");
  assert.deepEqual(failedRoute.checks.at(-1), {
    path: "/en/docs",
    status: 503,
  });
});

test("production smoke verifies the live alias before and after rollback probes", async () => {
  const f = fixture(production);
  assert.equal((await f.smoke()).status, "passed");
  assert.equal(f.calls[1].url.pathname, "/v4/aliases/example.test");
  assert.equal(f.calls.at(-1).url.pathname, "/v4/aliases/example.test");
  const moved = await fixture(production, { moved: true }).smoke();
  assert.equal(moved.status, "failed");
  assert.match(moved.error, /production alias/);
});
