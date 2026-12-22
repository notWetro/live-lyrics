import { useEffect } from "react";
import { resolveActiveAutoAdvance } from "@/domain/presentations";
import { useLibrary } from "./library";
import { useLive } from "./live";

/**
 * Starts the presentation auto-advance timer controller.
 * Watches the active schedule and live state, scheduling a timeout whenever the currently live
 * presentation (image slideshow, PDF, or PPTX) has auto-advance enabled.
 */
export function startPresentationAutoAdvance(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let currentKey = "";

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    currentKey = "";
  };

  const sync = () => {
    const lib = useLibrary.getState();
    const schedule = lib.activeScheduleId ? (lib.schedules[lib.activeScheduleId] ?? null) : null;
    const live = useLive.getState();
    const active = resolveActiveAutoAdvance(schedule, live);
    if (!active) {
      cancel();
      return;
    }
    const nextKey = `${active.entryId}:${live.liveSlideIndex}:${active.nextSlideIndex}:${active.intervalMs}`;
    if (nextKey === currentKey && timer !== null) return;
    cancel();
    currentKey = nextKey;
    timer = setTimeout(() => {
      timer = null;
      currentKey = "";
      const latestLib = useLibrary.getState();
      const latestSchedule = latestLib.activeScheduleId
        ? (latestLib.schedules[latestLib.activeScheduleId] ?? null)
        : null;
      const latestLive = useLive.getState();
      const latest = resolveActiveAutoAdvance(latestSchedule, latestLive);
      if (!latest || latest.entryId !== active.entryId) return;
      useLive.getState().advanceLiveSlide(latest.entryId, latest.nextSlideIndex);
    }, active.intervalMs);
  };

  const unsubs = [useLibrary.subscribe(sync), useLive.subscribe(sync)];
  sync();
  return () => {
    cancel();
    unsubs.forEach((u) => u());
  };
}

export function usePresentationAutoAdvance() {
  useEffect(() => startPresentationAutoAdvance(), []);
}
