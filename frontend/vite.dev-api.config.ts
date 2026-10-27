import { defineConfig, mergeConfig } from "vite";
import { execFile } from "node:child_process";
import base from "./vite.config";

const py = `
import sys, json
sys.path.insert(0, "../api")
name, query = sys.argv[1], sys.argv[2]
mod = __import__(name)
if name == "cme":
    status, headers, body = mod.respond(query, mod.fetch, mod.utcnow)
else:
    status, headers, body = mod.respond(mod.fetch, mod.utcnow)
sys.stdout.write(json.dumps({"status": status, "body": body.decode()}))
`;

export default mergeConfig(base, defineConfig({
  server: { proxy: {} },
  plugins: [{
    name: "dev-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/api\/(cme|spaceweather)(?:\?(.*))?$/.exec(req.url ?? "");
        if (!m) return next();
        execFile("python3", ["-c", py, m[1], m[2] ?? ""], { timeout: 60000, maxBuffer: 1 << 26 }, (err, out) => {
          if (err) { res.statusCode = 502; res.end(String(err)); return; }
          const r = JSON.parse(out);
          res.statusCode = r.status;
          res.setHeader("Content-Type", "application/json");
          res.end(r.body);
        });
      });
    },
  }],
}));
