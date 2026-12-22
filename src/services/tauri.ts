/**
 * Tauri 2 implementations of the native services (Windows, macOS, Linux).
 * Rust side: src-tauri/ (plugins sql, dialog, fs). Permissions: src-tauri/capabilities/default.json.
 */
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { PhysicalPosition, PhysicalSize } from "@tauri-apps/api/dpi";
import { availableMonitors, getCurrentWindow, type Monitor } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readDir, readFile, readTextFile, writeTextFile, stat, remove } from "@tauri-apps/plugin-fs";
import Database from "@tauri-apps/plugin-sql";
import type { BusMessage, DisplayInfo, DisplayService, DroppedFile, FileService, OutputBus, PrintService, StorageService, WindowService, SongFolderService } from "./types";

let dbPromise: Promise<Database> | null = null;
function db() {
  dbPromise ??= (async () => {
    const d = await Database.load("sqlite:livelyrics.db");
    await d.execute("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    return d;
  })();
  return dbPromise;
}

export const tauriStorage: StorageService = {
  backend: "SQLite (on this computer)",
  async get(key) {
    const rows = await (await db()).select<{ value: string }[]>("SELECT value FROM kv WHERE key = $1", [key]);
    return rows[0]?.value ?? null;
  },
  async set(key, value) {
    await (await db()).execute(
      "INSERT INTO kv (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [key, value],
    );
  },
  async remove(key) {
    await (await db()).execute("DELETE FROM kv WHERE key = $1", [key]);
  },
};

const monitorId = (m: Monitor) => `${m.name ?? "display"}@${m.position.x},${m.position.y}`;

export const tauriDisplays: DisplayService = {
  native: true,
  async listDisplays(): Promise<DisplayInfo[]> {
    const monitors = await availableMonitors();
    return monitors.map((m, i) => ({
      id: monitorId(m),
      label: m.name ? `Monitor ${i + 1} (${m.name})` : `Monitor ${i + 1}`,
      width: m.size.width,
      height: m.size.height,
      primary: m.position.x === 0 && m.position.y === 0,
    }));
  },
};

const outputLabel = (kind: string) => `output-${kind}`;
const isMac = () => navigator.userAgent.includes("Mac");

export const tauriWindows: WindowService = {
  async openStagePreview() {
    const existing = await WebviewWindow.getByLabel("stage-preview");
    if (existing) { await existing.setFocus(); return; }
    new WebviewWindow("stage-preview", { url: "/remote/stage", title: "Stage tablet preview", width: 820, height: 1000 });
  },
  native: true,
  async openOutput(kind, { displayId, fullscreen }) {
    const monitors = await availableMonitors();
    // Default: a monitor other than the one the control window is on.
    const target = monitors.find((m) => monitorId(m) === displayId) ?? monitors.find((m) => m.position.x !== 0 || m.position.y !== 0) ?? monitors[0];
    const scale = target?.scaleFactor ?? 1;
    const pos = target?.position ?? { x: 0, y: 0 };
    const size = target?.size ?? { width: 1920, height: 1080 };
    // On macOS, simple fullscreen covers the full monitor (including menu bar and dock) without creating a separate Space.
    const mac = isMac();
    const setWindowFullscreen = (w: WebviewWindow, on: boolean) => (mac ? w.setSimpleFullscreen(on) : w.setFullscreen(on));
    const existing = await WebviewWindow.getByLabel(outputLabel(kind));
    if (existing) {
      await setWindowFullscreen(existing, false);
      await existing.setPosition(new PhysicalPosition(pos.x, pos.y));
      if (fullscreen) {
        await existing.setSize(new PhysicalSize(size.width, size.height));
        await setWindowFullscreen(existing, true);
      } else {
        await existing.setSize(new PhysicalSize(Math.round(960 * scale), Math.round(540 * scale)));
      }
      return;
    }
    const win = new WebviewWindow(outputLabel(kind), {
      url: `/output/${kind}`,
      title: `Live Lyrics – ${kind === "audience" ? "Audience" : kind === "stage" ? "Stage" : "Livestream"}`,
      transparent: kind === "livestream",
      ...(kind === "livestream" ? { backgroundColor: "#00000000", shadow: false } : {}),
      x: pos.x / scale,
      y: pos.y / scale,
      width: fullscreen ? size.width / scale : 960,
      height: fullscreen ? size.height / scale : 540,
      decorations: !fullscreen,
      focus: false,
    });
    await new Promise<void>((resolve, reject) => {
      void win.once("tauri://created", () => resolve());
      void win.once("tauri://error", (e) => reject(new Error(String(e.payload))));
    });
    // Physical units: logical coordinates are wrong across monitors with different scaling (Windows).
    await win.setPosition(new PhysicalPosition(pos.x, pos.y));
    if (fullscreen) {
      await win.setSize(new PhysicalSize(size.width, size.height));
      await setWindowFullscreen(win, true);
    }
  },
  async closeOutput(kind) {
    const win = await WebviewWindow.getByLabel(outputLabel(kind));
    if (!win) return;
    if (isMac()) await win.setSimpleFullscreen(false).catch(() => {});
    await win.close();
  },
  async toggleFullscreen() {
    const w = getCurrentWindow();
    const next = !(await w.isFullscreen());
    if (isMac() && w.label.startsWith("output-")) await w.setSimpleFullscreen(next);
    else await w.setFullscreen(next);
  },
  async quit() {
    await getCurrentWindow().close();
  },
};

/** Native print dialog of the webview (src-tauri/src/lib.rs `print_page`); offers PDF export too. */
export const tauriPrint: PrintService = {
  async print() {
    await invoke("print_page");
  },
};

export const tauriFiles: FileService = {
  async pickTextFile(accept) {
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Supported files", extensions: accept.map((a) => a.replace(/^\./, "")) }],
    });
    if (typeof path !== "string") return null;
    return { name: path.split(/[\\/]/).pop() ?? path, text: await readTextFile(path) };
  },
  async pickBinaryFile(accept) {
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Supported files", extensions: accept.map((a) => a.replace(/^\./, "")) }],
    });
    if (typeof path !== "string") return null;
    const bytes = await readFile(path);
    return {
      name: path.split(/[\\/]/).pop() ?? path,
      data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    };
  },
  async pickBinaryFiles(accept) {
    const picked = await open({
      multiple: true,
      directory: false,
      filters: [{ name: "Supported files", extensions: accept.map((a) => a.replace(/^\./, "")) }],
    });
    const paths = Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : [];
    const out = [];
    for (const path of paths) {
      const bytes = await readFile(path);
      out.push({
        name: path.split(/[\\/]/).pop() ?? path,
        data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      });
    }
    return out;
  },
  async saveTextFile(suggestedName, text) {
    const path = await save({ defaultPath: suggestedName, filters: [{ name: "Live Lyrics", extensions: [suggestedName.endsWith(".ll") ? "ll" : "json"] }] });
    if (path) await writeTextFile(path, text);
  },
  onFileDrop(handlers) {
    let disposed = false;
    const unlistenPromise = getCurrentWebview().onDragDropEvent((event) => {
      if (disposed) return;
      const p = event.payload;
      if (p.type === "enter" || p.type === "over") {
        handlers.onHover(true);
      } else if (p.type === "leave") {
        handlers.onHover(false);
      } else if (p.type === "drop") {
        handlers.onHover(false);
        const files: DroppedFile[] = p.paths.map((path) => ({
          name: path.split(/[\\/]/).pop() ?? path,
          async readBinary() {
            const bytes = await readFile(path);
            return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
          },
          readText: () => readTextFile(path),
        }));
        if (files.length > 0) handlers.onDrop(files);
      }
    });
    return () => {
      disposed = true;
      void unlistenPromise.then((u) => u()).catch(() => {});
    };
  },
};

function songPath(id: string, name: string) {
  if (!name.toLowerCase().endsWith(".ll") || /[/\\]/.test(name) || name === "..") throw new Error("Invalid song filename");
  return `${id.replace(/[/\\]$/, "")}/${name}`;
}
export const tauriSongFolder: SongFolderService = {
  async connect() {
    const id = await open({ directory: true, multiple: false, recursive: true, title: "Connect song folder" });
    return typeof id === "string" ? { id, label: id } : null;
  },
  async list(id) { return (await readDir(id)).filter((f) => f.isFile && f.name.toLowerCase().endsWith(".ll")).map((f) => f.name); },
  async read(id, name) {
    const path = songPath(id, name);
    const info = await stat(path);
    return { name, text: await readTextFile(path), modifiedAt: info.mtime?.getTime() ?? 0 };
  },
  async write(id, name, text) { await writeTextFile(songPath(id, name), text); },
  async remove(id, name) { await remove(songPath(id, name)); },
};

/** Tauri events reach every window; separate webviews may not share BroadcastChannel on macOS. */
export function createTauriBus(): OutputBus {
  return {
    post: (m: BusMessage) => void emit("live-lyrics-bus", m),
    subscribe(handler) {
      const off = listen<BusMessage>("live-lyrics-bus", (e) => handler(e.payload));
      return () => void off.then((u) => u());
    },
  };
}

export const tauriStageWifi: import("./types").StageWifiService = {
  native: true,
  start: (port, token) => invoke("start_stage_server", { port, token }),
  stop: () => invoke("stop_stage_server"),
  status: () => invoke("stage_server_status"),
  setRemoteControl: (enabled) => invoke("set_stage_remote_control", { enabled }),
  publish: (frame) => invoke("broadcast_stage_frame", { frame: JSON.stringify(frame) }),
  onRemoteCommand(handler) {
    const off = listen<string>("stage-wifi-command", (e) => {
      if (e.payload === "next" || e.payload === "prev") handler(e.payload);
    });
    return () => void off.then((u) => u());
  },
};

export const tauriChurchTools: import("./types").ChurchToolsService = {
  native: true,
  async getJson<T>(baseUrl: string, token: string, path: string): Promise<T> {
    const raw = await invoke<string>("churchtools_request", { baseUrl, token, path });
    return JSON.parse(raw) as T;
  },
  async downloadFile(baseUrl: string, token: string, fileUrl: string): Promise<ArrayBuffer> {
    const bytes = await invoke<number[]>("churchtools_download", { baseUrl, token, fileUrl });
    return new Uint8Array(bytes).buffer;
  },
};

export const tauriOffice: import("./types").OfficeService = {
  native: true,
  async detectConverter() {
    const res = await invoke<string | null>("detect_office_converter");
    return res === "powerpoint" || res === "libreoffice" ? res : null;
  },
  async convertPptxToPdf(data: ArrayBuffer): Promise<ArrayBuffer> {
    const bytes = await invoke<number[]>("convert_pptx_to_pdf", { data: Array.from(new Uint8Array(data)) });
    return new Uint8Array(bytes).buffer;
  },
};
