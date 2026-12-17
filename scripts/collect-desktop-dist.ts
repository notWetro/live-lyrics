// Copies the static SPA build into dist-desktop/ for Tauri. The build writes it to dist/client
// or .output/public depending on the environment, so check both.
import { cpSync, existsSync, rmSync } from "node:fs";

const candidates = ["dist/client", ".output/public"];
const src = candidates.find((dir) => existsSync(`${dir}/index.html`));
if (!src) {
  console.error(`No index.html found in ${candidates.join(" or ")}. Did the build run with TAURI_ENV_PLATFORM set?`);
  process.exit(1);
}
rmSync("dist-desktop", { recursive: true, force: true });
cpSync(src, "dist-desktop", { recursive: true });
if (!existsSync("dist/stage-client/index.html")) throw new Error("Stage client build missing. Run bun run stage:build first.");
cpSync("dist/stage-client", "dist-desktop/stage-client", { recursive: true });
console.log(`Copied ${src} -> dist-desktop`);
