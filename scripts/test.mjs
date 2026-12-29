// Starts Vitest from the folder's canonical path. On Windows a terminal can
// sit in "c:\..." while modules resolve to "C:\...", which loads Vitest twice
// and breaks every suite.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";

const root = realpathSync.native(process.cwd()).replace(/^[a-z]:/, (d) => d.toUpperCase());
const { status } = spawnSync(process.execPath, [join(root, "node_modules/vitest/vitest.mjs"), ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
});
process.exit(status ?? 1);
