import type { RemoteStageFrame } from "@/domain/stageWifi";

export interface DevicePreferences { fontSize: number; chords: boolean }
export function devicePreferences(): DevicePreferences {
  try {
    const p = JSON.parse(localStorage.getItem("ll.remoteStage") ?? "{}");
    return { fontSize: Math.min(96, Math.max(24, Number(p.fontSize) || 48)), chords: p.chords !== false };
  } catch { return { fontSize: 48, chords: true }; }
}
export function saveDevicePreferences(p: DevicePreferences): void {
  try { localStorage.setItem("ll.remoteStage", JSON.stringify(p)); } catch { /* Storage can be disabled on a device. */ }
}
export interface RemoteConnection {
  frame(frame: RemoteStageFrame): void;
  status(status: string): void;
}

/** Read-only WebSocket, automatic bounded retries. Token stays in the URL fragment except /ws. */
export function connectRemoteStage(callbacks: RemoteConnection): () => void {
  const token = decodeURIComponent(location.hash.slice(1));
  if (!token) { callbacks.status("Open the pairing link or scan the QR code from Live Lyrics."); return () => {}; }
  let disposed = false;
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry = 0;
  const connect = () => {
    if (disposed) return;
    callbacks.status(retry ? "Connection lost · Reconnecting…" : "Connecting…");
    const current = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?token=${encodeURIComponent(token)}`);
    socket = current;
    current.onmessage = (event) => {
      try {
        const frame = JSON.parse(String(event.data)) as RemoteStageFrame;
        if (frame.version !== 1 || !frame.stage || !Number.isFinite(frame.sentAt)) return;
        retry = 0;
        callbacks.frame(frame);
        callbacks.status("Connected");
      } catch { /* Ignore incompatible or malformed frames; don't execute content. */ }
    };
    current.onclose = () => {
      if (disposed || socket !== current) return;
      callbacks.status("Connection lost · Reconnecting… If it persists, scan the new pairing code.");
      timer = setTimeout(connect, Math.min(10000, 500 * 2 ** Math.min(retry++, 5)));
    };
    current.onerror = () => current.close();
  };
  const wake = () => {
    if (document.visibilityState === "visible" && socket?.readyState !== WebSocket.OPEN) {
      clearTimeout(timer); const old = socket; socket = null; old?.close(); connect();
    }
  };
  document.addEventListener("visibilitychange", wake);
  connect();
  return () => { disposed = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); socket?.close(); };
}

/** Wake Lock is best effort; local HTTP on tablets usually is not a secure context. */
export async function keepScreenAwake(): Promise<(() => void) | null> {
  if (!window.isSecureContext || !("wakeLock" in navigator)) return null;
  try {
    const lock = await navigator.wakeLock.request("screen");
    return () => { void lock.release(); };
  } catch { return null; }
}
