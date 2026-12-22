import { create } from "zustand";
import type { OutputState } from "@/domain/output";
import type { OutputKind } from "@/domain/types";

interface LiveState {
  /** Entry currently shown in the center panel. */
  selectedEntryId: string | null;
  selectedSlideIndex: number;
  /** What is on air. */
  liveEntryId: string | null;
  liveSlideIndex: number;
  /** Clear removes the slide from every output (background stays). */
  cleared: boolean;
  outputs: Record<OutputKind, OutputState>;
  /** Stage-only alert banner message shown at the bottom of the stage display & tablets. */
  stageAlert: string;

  selectEntry(id: string | null): void;
  selectSlide(index: number): void;
  goLive(entryId: string, slideIndex: number): void;
  /** Advances the live slide within the same entry without stealing selection if another entry is previewed. */
  advanceLiveSlide(entryId: string, slideIndex: number): void;
  clear(): void;
  toggleBlack(kind: OutputKind): void;
  setEnabled(kind: OutputKind, enabled: boolean): void;
  setStageAlert(text: string): void;
  clearStageAlert(): void;
}

export const useLive = create<LiveState>()((set) => ({
  selectedEntryId: null,
  selectedSlideIndex: 0,
  liveEntryId: null,
  liveSlideIndex: 0,
  cleared: true,
  outputs: { audience: { enabled: false, black: false }, stage: { enabled: false, black: false }, livestream: { enabled: false, black: false } },
  stageAlert: "",

  selectEntry: (id) => set({ selectedEntryId: id, selectedSlideIndex: 0 }),
  selectSlide: (index) => set({ selectedSlideIndex: index }),
  goLive: (entryId, slideIndex) =>
    set({ liveEntryId: entryId, liveSlideIndex: slideIndex, selectedEntryId: entryId, selectedSlideIndex: slideIndex, cleared: false }),
  advanceLiveSlide: (entryId, slideIndex) =>
    set((s) => {
      if (s.cleared || s.liveEntryId !== entryId) return s;
      const syncSelection = s.selectedEntryId === entryId;
      return {
        liveSlideIndex: slideIndex,
        ...(syncSelection ? { selectedSlideIndex: slideIndex } : {}),
      };
    }),
  clear: () => set({ cleared: true }),
  toggleBlack: (kind) =>
    set((s) => ({ outputs: { ...s.outputs, [kind]: { ...s.outputs[kind], black: !s.outputs[kind].black } } })),
  setEnabled: (kind, enabled) => set((s) => ({ outputs: { ...s.outputs, [kind]: { ...s.outputs[kind], enabled } } })),
  setStageAlert: (text) => set({ stageAlert: text.trim() }),
  clearStageAlert: () => set({ stageAlert: "" }),
}));
