import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteStaticCopy } from "vite-plugin-static-copy";

const cesium = "node_modules/cesium/Build/Cesium";

export default defineConfig({
  base: "/",
  define: { CESIUM_BASE_URL: JSON.stringify("/cesium") },
  worker: { format: "es" },
  server: { proxy: { "/api": "http://localhost:3000" } },
  plugins: [
    react(),
    viteStaticCopy({
      targets: ["Workers", "ThirdParty", "Assets", "Widgets"].map((d) => ({
        src: `${cesium}/${d}`,
        dest: "cesium",
        rename: { stripBase: 4 },
      })),
    }),
  ],
});
