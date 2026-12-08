import { create } from "zustand";

/** App-wide dialogs, so menu bar, toolbar and panels can all open them. */
export type SchedulePrompt = { mode: "new" | "rename"; value: string } | null;

interface UiState {
  schedulePrompt: SchedulePrompt;
  confirmDeleteSchedule: boolean;
  aboutOpen: boolean;
  shortcutsOpen: boolean;
  set(patch: Partial<Omit<UiState, "set">>): void;
}

export const useUi = create<UiState>()((set) => ({
  schedulePrompt: null,
  confirmDeleteSchedule: false,
  aboutOpen: false,
  shortcutsOpen: false,
  set: (patch) => set(patch),
}));
