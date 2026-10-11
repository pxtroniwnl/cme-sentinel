import { cpSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";

function syncDir(source, target) {
  if (!existsSync(source)) {
    return;
  }
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
}

syncDir(".next/static", ".next/standalone/.next/static");
syncDir("public", ".next/standalone/public");

const result = spawnSync(process.execPath, [".next/standalone/server.js"], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);
