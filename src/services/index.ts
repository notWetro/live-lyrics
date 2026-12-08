import { createTauriBus, tauriDisplays, tauriFiles, tauriStorage, tauriWindows } from "./tauri";
import type { OutputBus } from "./types";
import { createBroadcastBus, webDisplays, webFiles, webStorage, webWindows } from "./web";

/** True inside the Tauri desktop app (Windows, macOS, Linux). */
export const isTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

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
export function getOutputBus(): OutputBus {
  bus ??= isTauri() ? createTauriBus() : createBroadcastBus();
  return bus;
}

export type * from "./types";
