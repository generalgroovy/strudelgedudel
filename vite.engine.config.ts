import { defineConfig } from "vite";
import { resolve } from "node:path";
// The bundled NeoCyclist URL is unused: this app selects the local scheduler (sync:false).
export default defineConfig({
  publicDir: false,
  define: { "import.meta.url": '"about:blank"' },
  build: {
    outDir: "public",
    emptyOutDir: false,
    lib: {
      entry: resolve(import.meta.dirname, "src/engine.ts"),
      name: "AtlasEngine",
      formats: ["iife"],
      fileName: () => "engine.js",
    },
    minify: true,
  },
});
