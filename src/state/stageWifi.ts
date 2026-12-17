import { create } from "zustand";
import { services, type StageServerStatus } from "@/services";
import { validStagePort } from "@/domain/stageWifi";

interface WifiState {
  status: StageServerStatus;
  token: string;
  busy: boolean;
  error: string;
  start(port: number): Promise<void>;
  stop(): Promise<void>;
  refresh(): Promise<void>;
}

export const useStageWifi = create<WifiState>((set, get) => ({
  status: { running: false, port: 0, addresses: [], clients: 0 }, token: "", busy: false, error: "",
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
      set({ status: { ...get().status, running: false, clients: 0 }, error: String(err) });
    } finally { set({ busy: false }); }
  },
  async stop() {
    if (get().busy) return;
    set({ busy: true, error: "" });
    try {
      await services.stageWifi.stop();
      set({ status: { ...get().status, running: false, clients: 0 }, token: "" });
    } catch (err) { set({ error: String(err) }); }
    finally { set({ busy: false }); }
  },
  async refresh() {
    try { set({ status: await services.stageWifi.status() }); }
    catch (err) { set({ error: String(err) }); }
  },
}));
