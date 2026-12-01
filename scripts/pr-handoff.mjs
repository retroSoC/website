import process from "node:process";
import { parseArgs } from "node:util";
import { checkOrigin, githubApi, githubCli, repository } from "./ci/github.mjs";
import { recordPrReceipt } from "./ci/pr-receipt.mjs";
import { withWriter } from "./ci/writer-lock.mjs";

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { apply: { type: "boolean" } },
  });
  if (positionals.length !== 1 || !/^[1-9]\d*$/.test(positionals[0]))
    throw new Error("Usage: node scripts/pr-handoff.mjs <pr> [--apply]");
  const number = Number(positionals[0]);
  checkOrigin(false);
  const handoff = () => {
    const pr = githubApi("pulls/" + number);
    if (
      pr.number !== number ||
      pr.state !== "open" ||
      pr.draft ||
      pr.base?.repo?.full_name !== repository ||
      pr.base.ref !== "main" ||
      pr.head?.repo?.full_name !== repository
    )
      throw new Error(
        "Expected an open, ready-for-review website PR targeting main",
      );
    const event = {
      repo: repository,
      number,
      mode: "manual",
      phase: "ready",
      headSha: pr.head.sha,
    };
    if (!values.apply) return { ...event, action: "preview" };
    const viewer = githubCli(
      "api",
      "--hostname",
      "github.com",
      "user",
      "--jq",
      ".login",
    ).trim();
    return recordPrReceipt(event, { api: githubApi, viewer });
  };
  console.log(
    JSON.stringify(
      values.apply ? await withWriter(handoff) : handoff(),
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
