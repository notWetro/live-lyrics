import { createTauriBus, tauriChurchTools, tauriDisplays, tauriFiles, tauriOffice, tauriPrint, tauriStorage, tauriWindows, tauriSongFolder, tauriStageWifi } from "./tauri";
import type { OutputBus } from "./types";
import { createBroadcastBus, webChurchTools, webDisplays, webFiles, webOffice, webPrint, webStorage, webWindows, webSongFolder, webStageWifi } from "./web";

/** True inside the Tauri desktop app (Windows, macOS, Linux). */
export const isTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const services = {
  get office() { return isTauri() ? tauriOffice : webOffice; },
  get churchTools() { return isTauri() ? tauriChurchTools : webChurchTools; },
  get stageWifi() { return isTauri() ? tauriStageWifi : webStageWifi; },
  get songFolder() { return isTauri() ? tauriSongFolder : webSongFolder; },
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
  get print() {
    return isTauri() ? tauriPrint : webPrint;
  },
};

let bus: OutputBus | null = null;
export function getOutputBus(): OutputBus {
  bus ??= isTauri() ? createTauriBus() : createBroadcastBus();
  return bus;
}

export type * from "./types";
