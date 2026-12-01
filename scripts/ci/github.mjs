import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import process from "node:process";
import { repositoryName } from "../finish-merged-task.mjs";

export const repository = "retroSoC/website";
const repo = "github.com/" + repository;

function command(name, args) {
  try {
    return execFileSync(name, args, {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 24 * 1024 * 1024,
      timeout: 60000,
      env: {
        ...process.env,
        GH_PROMPT_DISABLED: "1",
        GIT_TERMINAL_PROMPT: "0",
      },
    });
  } catch (error) {
    // gh can exit nonzero for a valid JSON list of failing or pending checks.
    if (
      name === "gh" &&
      args[0] === "pr" &&
      args[1] === "checks" &&
      args.includes("--json") &&
      [1, 8].includes(error.status) &&
      error.stdout?.trim().startsWith("[")
    )
      return error.stdout;
    const http = /\bHTTP (\d{3})\b/.exec(error.stderr ?? "")?.[1];
    const detail = http ? "HTTP " + http : error.code || "exit " + error.status;
    const failure = new Error(
      name + " " + args[0] + " failed (" + detail + ")",
    );
    failure.status = error.status;
    if (http) failure.httpStatus = Number(http);
    throw failure;
  }
}
export const githubCli = (...args) => command("gh", args);
const git = (...args) => command("git", args).trimEnd();
const endpoint = (path) => `repos/${repository}/${path}`;
export function githubApi(path, ...args) {
  const output = githubCli(
    "api",
    "--hostname",
    "github.com",
    endpoint(path),
    ...args,
  ).trim();
  return output ? JSON.parse(output) : null;
}

export function checkOrigin(apply, { primary = true } = {}) {
  const match = (value) =>
    repositoryName(value).toLowerCase() === repo.toLowerCase();
  if (!match(git("remote", "get-url", "--all", "origin")))
    throw new Error("Expected the retroSoC/website origin.");
  if (!apply) return;
  if (!match(git("remote", "get-url", "--push", "--all", "origin")))
    throw new Error("The push and fetch origins must match.");
  if (
    primary &&
    (git("symbolic-ref", "HEAD") !== "refs/heads/main" ||
      realpathSync(git("rev-parse", "--absolute-git-dir")) !==
        realpathSync(
          git("rev-parse", "--path-format=absolute", "--git-common-dir"),
        ))
  )
    throw new Error(
      "Apply from the primary checkout on main with the same push origin.",
    );
}
