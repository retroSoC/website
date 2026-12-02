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
  productionOrigin: "https://example.test",
};

function fixture(
  target,
  { actualCommit = target.commitSha, moved = false, badRoute } = {},
) {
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
    assert.equal(
      url.origin,
      target.productionOrigin ?? "https://deployment.vercel.app",
    );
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
      case "/en":
        return new Response('RISC-V silicon. href="/en/docs"');
      case "/en/docs":
        return new Response(
          "Hardware documentation Choose a chip family Find a publication",
        );
      case "/en/chips":
        return new Response("Chip profiles");
      case "/en/products":
        return new Response("Development boards");
      case "/en/downloads":
        return new Response("Software releases Technical publications");
      case "/en/tools/retro":
        return new Response("retro CLI");
      case "/en/showcase":
        return new Response("Showcase");
      case "/en/support":
        return new Response("Technical support");
      case "/en/about":
        return new Response("About retroSoC");
      case "/en/chips/aster-s1":
        return new Response("Compatible boards /en/products/field-kit-a2");
      case "/en/products/field-kit-a2":
        return target.productionOrigin
          ? new Response(null, { status: 404 })
          : new Response("Rev A.2 /en/docs/field-kit-bringup");
      case "/en/docs/field-kit-bringup":
        return target.productionOrigin
          ? new Response(null, { status: 404 })
          : new Response("AS1-CONTROL");
      case "/en/showcase/bench-profile-check":
        return new Response("Field Systems Lab");
      case "/api/search":
        return Response.json(
          target.productionOrigin
            ? []
            : [{ url: "/en/downloads#aster-s1-manual" }],
        );
      case "/sitemap.xml":
        return new Response("<urlset/>");
      case "/media/field-kit":
        if (target.productionOrigin) return new Response(null, { status: 404 });
        return new Response("board", {
          headers: { "content-type": "image/webp" },
        });
      case "/images/wafer.webp":
      case "/favicon.ico":
        return new Response("image", {
          headers: { "content-type": "image/webp" },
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
      (check) =>
        check.path === "/en/docs/field-kit-bringup" && check.status === 200,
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
