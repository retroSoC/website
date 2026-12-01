import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";

const require = createRequire(import.meta.url);
const manifest = require.resolve("@medusajs/cli/package.json");
const { bin } = JSON.parse(readFileSync(manifest, "utf8"));
const executable = join(dirname(manifest), bin.medusa);
const config = mkdtempSync(join(realpathSync(tmpdir()), "retrosoc-medusa-"));

try {
  const build = spawnSync(
    process.execPath,
    [executable, "build", ...process.argv.slice(2)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        XDG_CONFIG_HOME: config,
        MEDUSA_DISABLE_TELEMETRY: process.env.MEDUSA_DISABLE_TELEMETRY ?? "1",
      },
      stdio: "inherit",
    },
  );
  if (build.error) throw build.error;
  process.exitCode = build.status ?? 1;
} finally {
  rmSync(config, { recursive: true, force: true, maxRetries: 3 });
}
