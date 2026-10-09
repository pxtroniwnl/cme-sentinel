import { existsSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve(process.argv[2] ?? "dist");
const required = ["index.html", "landing.html", "cesium"];
const missing = required.filter((entry) => !existsSync(resolve(dist, entry)));

if (missing.length > 0) {
  console.error(`build incompleto, falta: ${missing.join(", ")}`);
  process.exit(1);
}

console.log(`build ok: ${required.join(", ")}`);