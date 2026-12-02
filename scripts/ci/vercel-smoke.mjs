import { verifyWeb } from "./web-smoke.mjs";

const deploymentIdPattern = /^dpl_[a-zA-Z0-9]+$/;
const commitPattern = /^[a-f0-9]{40}$/;

function httpsOrigin(value) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !url.hostname.includes(".") ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Expected an HTTPS hostname with no path or credentials.");
  return url.origin;
}

export async function smokeDeployment(
  {
    deploymentId,
    commitSha,
    environment,
    productionOrigin,
    previousProductionDeploymentId,
  },
  { request = fetch, token, teamId, bypassSecret } = {},
) {
  if (
    !deploymentIdPattern.test(deploymentId) ||
    !commitPattern.test(commitSha) ||
    !["preview", "production"].includes(environment)
  )
    throw new Error(
      "Provide --deployment, a full --sha and --environment preview or production.",
    );
  if (
    previousProductionDeploymentId !== undefined &&
    !deploymentIdPattern.test(previousProductionDeploymentId)
  )
    throw new Error(
      "Expected a Vercel deployment ID for --previous-production.",
    );
  if ((environment === "production") !== Boolean(productionOrigin))
    throw new Error("Supply --production-origin for the production check.");
  if (!token)
    throw new Error("Set VERCEL_TOKEN for read-only deployment verification.");

  async function metadata(path, query = {}) {
    const url = new URL(path, "https://api.vercel.com");
    for (const [key, value] of Object.entries(query))
      url.searchParams.set(key, value);
    if (teamId) url.searchParams.set("teamId", teamId);
    const response = await request(url, {
      headers: { authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw new Error("Vercel metadata returned HTTP " + response.status + ".");
    return response.json();
  }

  const evidence = {
    schemaVersion: 1,
    deploymentId,
    commitSha,
    environment,
    previousProductionDeploymentId: previousProductionDeploymentId ?? null,
    origin: null,
    checks: [],
  };
  try {
    const deployment = await metadata("/v13/deployments/" + deploymentId, {
      withGitRepoInfo: "true",
    });
    const target = environment === "production" ? "production" : null;
    if (
      deployment.id !== deploymentId ||
      deployment.readyState !== "READY" ||
      deployment.gitSource?.sha !== commitSha ||
      (deployment.target ?? null) !== target
    )
      throw new Error(
        "Vercel did not confirm a ready deployment for the commit and environment.",
      );

    evidence.origin = httpsOrigin(
      productionOrigin ?? "https://" + deployment.url,
    );
    async function verifyAlias() {
      const alias = await metadata(
        "/v4/aliases/" + new URL(evidence.origin).hostname,
      );
      if (alias.deploymentId !== deploymentId)
        throw new Error(
          "The production alias does not serve the expected deployment.",
        );
    }
    if (productionOrigin) await verifyAlias();
    await verifyWeb(evidence.origin, {
      request,
      checks: evidence.checks,
      productionOrigin: productionOrigin ? evidence.origin : undefined,
      headers:
        !productionOrigin && bypassSecret
          ? { "x-vercel-protection-bypass": bypassSecret }
          : undefined,
    });
    if (productionOrigin) await verifyAlias();
    return {
      ...evidence,
      status: "passed",
      checkedAt: new Date().toISOString(),
    };
  } catch (error) {
    return {
      ...evidence,
      status: "failed",
      checkedAt: new Date().toISOString(),
      error: error.message,
    };
  }
}
