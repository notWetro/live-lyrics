import { useEffect } from "react";
import { getOutputBus } from "@/services";
import { buildFrames } from "./presentation";
import { useLibrary } from "./library";
import { useLive } from "./live";

/** Control window: pushes output frames to every output window whenever state changes. */
export function useOutputPublisher() {
  useEffect(() => {
    const bus = getOutputBus();
    const publish = () => {
      const lib = useLibrary.getState();
      if (!lib.hydrated) return;
      const schedule = lib.activeScheduleId ? (lib.schedules[lib.activeScheduleId] ?? null) : null;
      const frames = buildFrames(schedule, lib.revisions, lib.settings, useLive.getState());
      bus.post({ type: "frame", frame: frames.audience });
      bus.post({ type: "frame", frame: frames.stage });
      bus.post({ type: "frame", frame: frames.livestream });
    };
    const unsubs = [
      useLibrary.subscribe(publish),
      useLive.subscribe(publish),
      bus.subscribe((m) => {
        if (m.type === "hello") publish();
        else if (m.type === "closed") useLive.getState().setEnabled(m.kind, false);
      }),
    ];
    publish();
    return () => unsubs.forEach((u) => u());
  }, []);
}
