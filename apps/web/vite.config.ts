import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const here = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

// En dev el servidor raiz sirve `index.html` (la app). La landing tiene que
// quedar en `/` tambien en dev para que dev y prod coincidan.
function landingAtRoot(): Plugin {
  return {
    name: "landing-at-root",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === "/") req.url = "/landing.html";
        next();
      });
    },
  };
}

// CesiumJS se sirve desde node_modules en dev; en build se copia a
// `public/cesium` (ver script `build` en package.json).
export default defineConfig({
  plugins: [landingAtRoot()],
  server: {
    fs: {
      allow: ["..", "."],
    },
  },
  build: {
    sourcemap: true,
    chunkSizeWarningLimit: 6000,
    rollupOptions: {
      input: {
        index: here("index.html"),
        landing: here("landing.html"),
      },
    },
  },
});