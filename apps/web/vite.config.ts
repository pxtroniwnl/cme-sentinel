import { defineConfig } from "vite";

// CesiumJS se sirve desde node_modules en dev; en build se copia a
// `public/cesium` (ver script `build` en package.json).
export default defineConfig({
  server: {
    fs: {
      allow: ["..", "."],
    },
  },
  build: {
    sourcemap: true,
    chunkSizeWarningLimit: 6000,
  },
});