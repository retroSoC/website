import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { homedir } from "node:os";
import process from "node:process";
import { repository } from "./github.mjs";

// One writer per user/machine, across worktrees. The OS releases the socket on
// interrupted runs. GitHub holds the durable PR, merge and handoff state.
export async function withWriter(fn) {
  const key = createHash("sha256")
    .update(repository + homedir())
    .digest("hex")
    .slice(0, 20);
  const socket =
    process.platform === "win32"
      ? "\\\\.\\pipe\\retrosoc-deps-" + key
      : "\0retrosoc-deps-" + key;
  const server = createServer((peer) => peer.end());
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(socket, ok);
  });
  try {
    return await fn();
  } finally {
    await new Promise((ok) => server.close(ok));
  }
}
