import process from "node:process";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import {
  startReviewAuth,
  reviewAccount,
} from "../tests/fixtures/review-auth.mjs";

if (process.env.VERCEL_ENV || process.env.WEBSITE_ENV === "production")
  throw new Error(
    "Use the design review server on a local loopback interface.",
  );
const { values } = parseArgs({
  options: {
    port: { type: "string", default: "3210" },
    "mail-port": { type: "string", default: "3211" },
  },
});
const port = Number(values.port),
  mailPort = Number(values["mail-port"]);
if (
  ![port, mailPort].every((p) => Number.isInteger(p) && p > 0 && p < 65536) ||
  port === mailPort
)
  throw new Error("Choose two distinct local ports.");
const origin = "http://127.0.0.1:" + port;
const auth = await startReviewAuth(origin, { port: mailPort });
const require = createRequire(import.meta.url);
const server = spawn(
  process.execPath,
  [
    require.resolve("next/dist/bin/next"),
    "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    stdio: "inherit",
    windowsHide: true,
    env: {
      ...process.env,
      WEBSITE_ENV: "development",
      SITE_ORIGIN: "",
      STORE_URL: "",
      STORE_SUPPORT_URL: "",
      AUTH_SITE_ORIGIN: origin,
      SUPABASE_URL: auth.url,
      SUPABASE_PUBLISHABLE_KEY: auth.key,
    },
  },
);
const stop = () => server.kill();
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
console.log(
  "Website: " +
    origin +
    "/en\nMailbox: " +
    auth.url +
    "/mailbox\nLocal review login: " +
    reviewAccount.email +
    " / " +
    reviewAccount.password,
);
try {
  const [code] = await once(server, "exit");
  process.exitCode = code ?? 0;
} finally {
  await auth.close();
}
