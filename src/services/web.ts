import { openDB, type IDBPDatabase } from "idb";
import type { OutputKind } from "@/domain/types";
import type {
  BusMessage,
  DisplayService,
  FileService, PrintService,
  OutputBus,
  StorageService,
  WindowService, SongFolderService,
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
  async openStagePreview() { window.open("/remote/stage", "_blank", "noopener"); },
  native: false,
  async openOutput(kind) {
    const existing = windows[kind];
    if (existing && !existing.closed) {
      existing.focus();
      return;
    }
    const w = window.open(`/output/${kind}`, `live-lyrics-${kind}`, "popup,width=960,height=540");
    if (!w) throw new Error("Output window was blocked by the browser. Allow popups to open it.");
    windows[kind] = w;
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

function pickFiles(accept: string[], multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = multiple;
    input.accept = accept.join(",");
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

function pickFile(accept: string[]): Promise<File | null> {
  return pickFiles(accept, false).then((files) => files[0] ?? null);
}

export const webFiles: FileService = {
  async pickTextFile(accept) {
    const file = await pickFile(accept);
    return file ? { name: file.name, text: await file.text() } : null;
  },
  async pickBinaryFile(accept) {
    const file = await pickFile(accept);
    return file ? { name: file.name, data: await file.arrayBuffer() } : null;
  },
  async pickBinaryFiles(accept) {
    const files = await pickFiles(accept, true);
    return Promise.all(files.map(async (file) => ({ name: file.name, data: await file.arrayBuffer() })));
  },
  async saveTextFile(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  onFileDrop() {
    return () => {};
  },
};

interface SongFileHandle {
  kind: "file"; name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(text: string): Promise<void>; close(): Promise<void> }>;
}
interface SongDirectoryHandle {
  name: string;
  isSameEntry(other: SongDirectoryHandle): Promise<boolean>;
  queryPermission(options: { mode: "readwrite" }): Promise<string>;
  values(): AsyncIterable<SongFileHandle | { kind: "directory"; name: string }>;
  getFileHandle(name: string, options?: { create: boolean }): Promise<SongFileHandle>;
  removeEntry(name: string): Promise<void>;
}
async function songDirectory(id: string): Promise<SongDirectoryHandle> {
  const handle = await (await db()).get("kv", id) as SongDirectoryHandle | undefined;
  if (!handle || await handle.queryPermission({ mode: "readwrite" }) !== "granted") {
    throw new Error("Reconnect your song folder to grant access.");
  }
  return handle;
}
export const webSongFolder: SongFolderService = {
  async connect() {
    const picker = (window as unknown as { showDirectoryPicker?: (options: { mode: "readwrite" }) => Promise<SongDirectoryHandle> }).showDirectoryPicker;
    if (!picker) throw new Error("Folder access needs the desktop app or Chrome/Edge.");
    try {
      const handle = await picker.call(window, { mode: "readwrite" });
      const database = await db();
      const knownIds = ((await database.get("kv", "live-lyrics-folder-ids")) as string[] | undefined) ?? [];
      const legacyId = (await database.get("kv", "live-lyrics-last-folder")) as string | undefined;
      const candidateIds = [...new Set([...knownIds, ...(legacyId ? [legacyId] : [])])];
      let id: string | null = null;
      for (const candidateId of candidateIds) {
        const existing = (await database.get("kv", candidateId)) as SongDirectoryHandle | undefined;
        if (existing && (await handle.isSameEntry(existing))) {
          id = candidateId;
          break;
        }
      }
      id ??= `live-lyrics-folder-${crypto.randomUUID()}`;
      await database.put("kv", handle, id);
      await database.put("kv", id, "live-lyrics-last-folder");
      await database.put("kv", [...new Set([...candidateIds, id])], "live-lyrics-folder-ids");
      return { id, label: handle.name };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return null;
      throw error;
    }
  },
  async list(id) {
    const names: string[] = [];
    for await (const f of (await songDirectory(id)).values()) if (f.kind === "file" && f.name.toLowerCase().endsWith(".ll")) names.push(f.name);
    return names;
  },
  async read(id, name) {
    const file = await (await (await songDirectory(id)).getFileHandle(name)).getFile();
    return { name, text: await file.text(), modifiedAt: file.lastModified };
  },
  async write(id, name, text) {
    const writer = await (await (await songDirectory(id)).getFileHandle(name, { create: true })).createWritable();
    await writer.write(text);
    await writer.close();
  },
  async remove(id, name) { await (await songDirectory(id)).removeEntry(name); },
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

export const webStageWifi: import("./types").StageWifiService = {
  native: false,
  async start() { throw new Error("The Stage Wi-Fi server needs the installed desktop app."); },
  async stop() {},
  async status() { return { running: false, port: 0, addresses: [], clients: 0, remoteControl: false }; },
  async setRemoteControl() { return { running: false, port: 0, addresses: [], clients: 0, remoteControl: false }; },
  async publish() {},
  onRemoteCommand() { return () => {}; },
};

function normalizeWebBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) throw new Error("ChurchTools URL is empty.");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!withScheme.toLowerCase().startsWith("https://")) {
    throw new Error("ChurchTools URL must use https://");
  }
  return withScheme;
}

export const webChurchTools: import("./types").ChurchToolsService = {
  native: false,
  async getJson<T>(baseUrl: string, token: string, path: string): Promise<T> {
    const base = normalizeWebBase(baseUrl);
    if (!path.startsWith("/api/")) throw new Error("ChurchTools path must start with /api/");
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, {
        headers: {
          Authorization: `Login ${token.trim()}`,
          Accept: "application/json",
        },
      });
    } catch {
      throw new Error("Browser blocked the ChurchTools request (CORS). Please use the installed Live Lyrics desktop app.");
    }
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error(`ChurchTools authentication failed (HTTP ${res.status}). Please check your Login Token and permissions.`);
      }
      throw new Error(`ChurchTools returned HTTP ${res.status}.`);
    }
    return (await res.json()) as T;
  },
  async downloadFile(baseUrl: string, token: string, fileUrl: string): Promise<ArrayBuffer> {
    const base = normalizeWebBase(baseUrl);
    const resolved = new URL(fileUrl.trim(), `${base}/`);
    const baseOrigin = new URL(base).origin;
    const headers: Record<string, string> = {};
    if (resolved.origin === baseOrigin) headers["Authorization"] = `Login ${token.trim()}`;
    let res: Response;
    try {
      res = await fetch(resolved.toString(), { headers });
    } catch {
      throw new Error("Browser blocked downloading the file from ChurchTools (CORS). Please use the installed desktop app.");
    }
    if (!res.ok) throw new Error(`File download failed (HTTP ${res.status}).`);
    return res.arrayBuffer();
  },
};

export const webOffice: import("./types").OfficeService = {
  native: false,
  async detectConverter() { return null; },
  async convertPptxToPdf() { throw new Error("Native Office export requires the desktop app."); },
};
