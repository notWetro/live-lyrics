/**
 * Tauri 2 implementations — NOT IMPLEMENTED YET.
 * Each method documents the native command it needs. See docs/TAURI.md.
 */
import type { DisplayService, FileService, StorageService, WindowService } from "./types";

const todo = (what: string): never => {
  throw new Error(`Tauri implementation missing: ${what} (see docs/TAURI.md)`);
};

export const tauriStorage: StorageService = {
  backend: "SQLite (Tauri)",
  // TODO: tauri-plugin-sql -> SELECT value FROM kv WHERE key = ?
  get: async () => todo("storage.get"),
  set: async () => todo("storage.set"),
  remove: async () => todo("storage.remove"),
};

export const tauriDisplays: DisplayService = {
  native: true,
  // TODO: availableMonitors() from @tauri-apps/api/window
  listDisplays: async () => todo("displays.listDisplays"),
};

export const tauriWindows: WindowService = {
  native: true,
  // TODO: new WebviewWindow(`output-${kind}`, { url: `/output/${kind}`, x, y of monitor, fullscreen, decorations: false })
  openOutput: async () => todo("windows.openOutput"),
  closeOutput: async () => todo("windows.closeOutput"),
};

export const tauriFiles: FileService = {
  // TODO: @tauri-apps/plugin-dialog open() + @tauri-apps/plugin-fs readTextFile()
  pickTextFile: async () => todo("files.pickTextFile"),
  // TODO: plugin-dialog save() + plugin-fs writeTextFile()
  saveTextFile: async () => todo("files.saveTextFile"),
};
