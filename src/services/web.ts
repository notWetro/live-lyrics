import { openDB, type IDBPDatabase } from "idb";
import type { OutputKind } from "@/domain/types";
import type {
  BusMessage,
  DisplayService,
  FileService, PrintService,
  OutputBus,
  StorageService,
  WindowService,
} from "./types";

let dbPromise: Promise<IDBPDatabase> | null = null;
function db() {
  dbPromise ??= openDB("live-lyrics", 1, {
    upgrade(d) {
      d.createObjectStore("kv");
    },
  });
  return dbPromise;
}

export const webStorage: StorageService = {
  backend: "IndexedDB (browser)",
  async get(key) {
    const v: unknown = await (await db()).get("kv", key);
    return typeof v === "string" ? v : null;
  },
  async set(key, value) {
    await (await db()).put("kv", value, key);
  },
  async remove(key) {
    await (await db()).delete("kv", key);
  },
};

/** The browser only exposes the screen the window is on. */
export const webDisplays: DisplayService = {
  native: false,
  async listDisplays() {
    return [
      {
        id: "browser-screen",
        label: "Current screen (browser)",
        width: window.screen.width,
        height: window.screen.height,
        primary: true,
      },
    ];
  },
};

const windows: Partial<Record<OutputKind, Window>> = {};
export const webWindows: WindowService = {
  native: false,
  async openOutput(kind) {
    const existing = windows[kind];
    if (existing && !existing.closed) {
      existing.focus();
      return;
    }
    const w = window.open(`/output/${kind}`, `live-lyrics-${kind}`, "popup,width=960,height=540");
    if (w) windows[kind] = w;
  },
  async closeOutput(kind) {
    windows[kind]?.close();
    delete windows[kind];
  },
  async toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  },
  async quit() {
    window.close();
  },
};

export const webPrint: PrintService = {
  async print() {
    window.print();
  },
};

export const webFiles: FileService = {
  pickTextFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = accept.join(",");
      input.onchange = async () => {
        const file = input.files?.[0];
        resolve(file ? { name: file.name, text: await file.text() } : null);
      };
      input.click();
    });
  },
  async saveTextFile(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

export function createBroadcastBus(): OutputBus {
  const channel = new BroadcastChannel("live-lyrics-output");
  return {
    post: (m: BusMessage) => channel.postMessage(m),
    subscribe(handler) {
      const fn = (e: MessageEvent<BusMessage>) => handler(e.data);
      channel.addEventListener("message", fn);
      return () => channel.removeEventListener("message", fn);
    },
  };
}
