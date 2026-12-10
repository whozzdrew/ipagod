import { defineConfig } from "vite";
import path from "path";

export default defineConfig({
  root: path.resolve(__dirname, "spa"),
  base: "./",
  build: {
    outDir: path.resolve(__dirname, "dist-spa"),
    emptyOutDir: true,
    assetsInlineLimit: 100000,
  },
  esbuild: {
    jsx: "automatic",
  },
});
