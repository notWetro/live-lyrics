import type { OutputFrame } from "@/domain/output";
import type { PreloadDeckHint } from "@/domain/presentations";
import type { OutputKind } from "@/domain/types";

/** Local persistence. Web: IndexedDB. Tauri: SQLite via tauri-plugin-sql (see docs/TAURI.md). */
export interface StorageService {
  readonly backend: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface DisplayInfo {
  id: string;
  label: string;
  width: number;
  height: number;
  primary: boolean;
}

/** Monitor detection. Real multi-monitor detection requires Tauri. */
export interface DisplayService {
  readonly native: boolean;
  listDisplays(): Promise<DisplayInfo[]>;
}

export interface OpenOutputOptions {
  displayId: string;
  fullscreen: boolean;
}

/** Output window management. */
export interface WindowService {
  readonly native: boolean;
  openStagePreview(): Promise<void>;
  openOutput(kind: OutputKind, options: OpenOutputOptions): Promise<void>;
  closeOutput(kind: OutputKind): Promise<void>;
  /** Toggle full screen for the control window. */
  toggleFullscreen(): Promise<void>;
  /** Quit the app (desktop only). */
  quit(): Promise<void>;
}

export interface PickedFile {
  name: string;
  text: string;
}

export interface PickedBinaryFile {
  name: string;
  data: ArrayBuffer;
}

export interface DroppedFile {
  name: string;
  readBinary(): Promise<ArrayBuffer>;
  readText(): Promise<string>;
}

export interface FileService {
  pickTextFile(accept: string[]): Promise<PickedFile | null>;
  pickBinaryFile(accept: string[]): Promise<PickedBinaryFile | null>;
  pickBinaryFiles(accept: string[]): Promise<PickedBinaryFile[]>;
  saveTextFile(suggestedName: string, text: string): Promise<void>;
  /** Native OS file drop subscription (Tauri); no-op in browser where DOM drag/drop is used. */
  onFileDrop?(handlers: { onHover(active: boolean): void; onDrop(files: DroppedFile[]): void }): () => void;
}

export interface FolderFile { name: string; text: string; modifiedAt: number }
export interface SongFolderService {
  connect(): Promise<{ id: string; label: string } | null>;
  list(id: string): Promise<string[]>;
  read(id: string, name: string): Promise<FolderFile>;
  write(id: string, name: string, text: string): Promise<void>;
  remove(id: string, name: string): Promise<void>;
}

/** Printing of the current page's print sheet (also "Save as PDF" in the system dialog). */
export interface PrintService {
  print(): Promise<void>;
}

export type BusMessage =
  | { type: "frame"; frame: OutputFrame }
  | { type: "preload"; decks: PreloadDeckHint[] }
  | { type: "hello"; kind: OutputKind }
  | { type: "closed"; kind: OutputKind };

/** Carries frames from the control window to output windows. */
export interface OutputBus {
  post(message: BusMessage): void;
  subscribe(handler: (message: BusMessage) => void): () => void;
}

/** Native LAN stage server (read-only by default, optional Next/Prev clicker); unavailable in browser preview. */
export interface StageServerStatus {
  running: boolean;
  port: number;
  addresses: string[];
  clients: number;
  remoteControl: boolean;
}
export interface StageWifiService {
  readonly native: boolean;
  start(port: number, token: string): Promise<StageServerStatus>;
  stop(): Promise<void>;
  status(): Promise<StageServerStatus>;
  setRemoteControl(enabled: boolean): Promise<StageServerStatus>;
  publish(frame: import("@/domain/stageWifi").RemoteStageFrame): Promise<void>;
  onRemoteCommand(handler: (command: import("@/domain/stageWifi").RemoteSlideCommand) => void): () => void;
}

/** Optional ChurchTools REST API client; Tauri uses native Rust HTTP (no CORS), web falls back to fetch. */
export interface ChurchToolsService {
  readonly native: boolean;
  getJson<T>(baseUrl: string, token: string, path: string): Promise<T>;
  downloadFile(baseUrl: string, token: string, fileUrl: string): Promise<ArrayBuffer>;
}

export type OfficeConverterKind = "powerpoint" | "libreoffice";

/** Optional native PowerPoint / LibreOffice PPTX-to-PDF exporter (desktop only). */
export interface OfficeService {
  readonly native: boolean;
  detectConverter(): Promise<OfficeConverterKind | null>;
  convertPptxToPdf(data: ArrayBuffer): Promise<ArrayBuffer>;
}
