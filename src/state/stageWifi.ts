import { create } from "zustand";
import type { QrOverlay } from "@/domain/output";
import { stageJoinUrl, validStagePort } from "@/domain/stageWifi";
import { services, type StageServerStatus } from "@/services";

export type QrTarget = "audience" | "stage";

interface WifiState {
  status: StageServerStatus;
  token: string;
  selectedAddress: string;
  projectQr: Record<QrTarget, boolean>;
  busy: boolean;
  error: string;
  start(port: number): Promise<void>;
  stop(): Promise<void>;
  refresh(): Promise<void>;
  setRemoteControl(enabled: boolean): Promise<void>;
  setSelectedAddress(address: string): void;
  toggleProjectQr(target: QrTarget): void;
  clearProjectQr(): void;
}

const NO_QR: Record<QrTarget, boolean> = { audience: false, stage: false };

export function resolvedStageAddress(state: Pick<WifiState, "status" | "selectedAddress">): string {
  const { addresses } = state.status;
  return addresses.includes(state.selectedAddress) ? state.selectedAddress : (addresses[0] ?? "");
}

export function stageWifiQrPayload(state: Pick<WifiState, "status" | "token" | "selectedAddress">): QrOverlay | null {
  const ip = resolvedStageAddress(state);
  if (!state.status.running || !state.token || !ip) return null;
  return {
    url: stageJoinUrl(ip, state.status.port, state.token),
    label: `http://${ip}:${state.status.port}`,
  };
}

export function activeStageWifiQr(state: Pick<WifiState, "status" | "token" | "selectedAddress" | "projectQr">): Record<QrTarget, QrOverlay | null> {
  const payload = stageWifiQrPayload(state);
  return {
    audience: payload && state.projectQr.audience ? payload : null,
    stage: payload && state.projectQr.stage ? payload : null,
  };
}

export const useStageWifi = create<WifiState>((set, get) => ({
  status: { running: false, port: 0, addresses: [], clients: 0, remoteControl: false },
  token: "",
  selectedAddress: "",
  projectQr: { ...NO_QR },
  busy: false,
  error: "",
  async start(port) {
    if (get().busy) return;
    if (!validStagePort(port)) { set({ error: "Choose a port from 1024 to 65535." }); return; }
    set({ busy: true, error: "" });
    try {
      // Session-only pairing token. Restarting the server invalidates previous links.
      const token = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
      await services.stageWifi.stop();
      const status = await services.stageWifi.start(port, token);
      set({ status, token });
    } catch (err) {
      set({ status: { ...get().status, running: false, clients: 0, remoteControl: false }, projectQr: { ...NO_QR }, error: String(err) });
    } finally { set({ busy: false }); }
  },
  async stop() {
    if (get().busy) return;
    set({ busy: true, error: "" });
    try {
      await services.stageWifi.stop();
      set({ status: { ...get().status, running: false, clients: 0, remoteControl: false }, token: "", projectQr: { ...NO_QR } });
    } catch (err) { set({ error: String(err) }); }
    finally { set({ busy: false }); }
  },
  async refresh() {
    try {
      const status = await services.stageWifi.status();
      set((s) => ({ status, ...(status.running ? {} : { projectQr: { ...NO_QR } }) }));
    } catch (err) { set({ error: String(err) }); }
  },
  async setRemoteControl(enabled) {
    if (!get().status.running) return;
    set({ error: "" });
    try {
      const status = await services.stageWifi.setRemoteControl(enabled);
      set({ status });
    } catch (err) { set({ error: String(err) }); }
  },
  setSelectedAddress(selectedAddress) { set({ selectedAddress }); },
  toggleProjectQr(target) {
    const state = get();
    if (!stageWifiQrPayload(state)) return;
    set({ projectQr: { ...state.projectQr, [target]: !state.projectQr[target] } });
  },
  clearProjectQr() {
    const { projectQr } = get();
    if (projectQr.audience || projectQr.stage) set({ projectQr: { ...NO_QR } });
  },
}));
