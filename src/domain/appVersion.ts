import tauriConfig from "../../src-tauri/tauri.conf.json";

/** Single source of truth for the application version (read directly from src-tauri/tauri.conf.json). */
export const APP_VERSION: string = typeof tauriConfig.version === "string" && tauriConfig.version.trim()
  ? tauriConfig.version.trim()
  : "0.0.0";
