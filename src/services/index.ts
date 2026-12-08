import { tauriDisplays, tauriFiles, tauriStorage, tauriWindows } from "./tauri";
import type { OutputBus } from "./types";
import { createBroadcastBus, webDisplays, webFiles, webStorage, webWindows } from "./web";

/** True inside a Tauri webview. Until docs/TAURI.md is done, keep web services there too. */
export const isTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && import.meta.env["VITE_USE_TAURI_SERVICES"] === "1";

export const services = {
  get storage() {
    return isTauri() ? tauriStorage : webStorage;
  },
  get displays() {
    return isTauri() ? tauriDisplays : webDisplays;
  },
  get windows() {
    return isTauri() ? tauriWindows : webWindows;
  },
  get files() {
    return isTauri() ? tauriFiles : webFiles;
  },
};

let bus: OutputBus | null = null;
/** Tauri can keep BroadcastChannel (same origin webviews) or switch to emit/listen events. */
export function getOutputBus(): OutputBus {
  bus ??= createBroadcastBus();
  return bus;
}

export type * from "./types";
