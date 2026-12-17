import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// A separate client: no control UI, local library, Tauri API or platform analytics.
export default defineConfig({
  root: "src/stage-client",
  base: "/stage-client/",
  plugins: [react()],
  resolve: { alias: { "@": resolve("src") } },
  build: { outDir: "../../dist/stage-client", emptyOutDir: true },
});
