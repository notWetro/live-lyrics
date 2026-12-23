import { create } from "zustand";

/** App-wide dialogs, so menu bar, toolbar and panels can all open them. */
export type SchedulePrompt = { mode: "new" | "rename"; value: string } | null;

interface UiState {
  schedulePrompt: SchedulePrompt;
  confirmDeleteSchedule: boolean;
  churchToolsOpen: boolean;
  quickSearchOpen: boolean;
  stageAlertOpen: boolean;
  aboutOpen: boolean;
  shortcutsOpen: boolean;
  /** Right live-controls panel on the workspace; remembered between sessions. */
  livePanelOpen: boolean;
  toggleLivePanel(): void;
  set(patch: Partial<Omit<UiState, "set" | "toggleLivePanel">>): void;
}

export const useUi = create<UiState>()((set) => ({
  schedulePrompt: null,
  confirmDeleteSchedule: false,
  churchToolsOpen: false,
  quickSearchOpen: false,
  stageAlertOpen: false,
  aboutOpen: false,
  shortcutsOpen: false,
  livePanelOpen: typeof localStorage === "undefined" || localStorage.getItem("ll.livePanelOpen") !== "0",
  toggleLivePanel: () =>
    set((s) => {
      const open = !s.livePanelOpen;
      try { localStorage.setItem("ll.livePanelOpen", open ? "1" : "0"); } catch { /* ignore */ }
      return { livePanelOpen: open };
    }),
  set: (patch) => set(patch),
}));
