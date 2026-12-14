import { spawnSync } from "node:child_process";

// Reuse the npm CLI that started this script, even when npm has no cmd shim.
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run this check with npm run typecheck");

const check = spawnSync(process.execPath, [npm, "run", "typecheck", "--workspaces"], {
  stdio: "inherit",
});
if (check.error) throw check.error;
process.exitCode = check.status ?? 1;
