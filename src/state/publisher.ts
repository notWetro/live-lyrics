import { useEffect } from "react";
import { schedulePreloadDecks } from "@/domain/presentations";
import { remoteStageFrame } from "@/domain/stageWifi";
import { activeStageWifiQr, useStageWifi } from "./stageWifi";
import { getOutputBus, services } from "@/services";
import { buildFrames, stepLive } from "./presentation";
import { useLibrary } from "./library";
import { useLive } from "./live";

/** Control window: pushes output frames to every output window whenever state changes. */
export function useOutputPublisher() {
  useEffect(() => {
    const bus = getOutputBus();
    let lastWifi = "";
    let lastPreload = "";
    const publish = (forcePreload = false) => {
      const lib = useLibrary.getState();
      if (!lib.hydrated) return;
      const schedule = lib.activeScheduleId ? (lib.schedules[lib.activeScheduleId] ?? null) : null;
      const live = useLive.getState();
      const wifi = useStageWifi.getState();
      const frames = buildFrames(schedule, lib.revisions, lib.settings, live, activeStageWifiQr(wifi));
      bus.post({ type: "frame", frame: frames.audience });
      bus.post({ type: "frame", frame: frames.stage });
      bus.post({ type: "frame", frame: frames.livestream });
      const decks = schedulePreloadDecks(schedule, live);
      const preloadSig = JSON.stringify(decks);
      if (forcePreload || lastPreload !== preloadSig) {
        lastPreload = preloadSig;
        if (decks.length > 0) bus.post({ type: "preload", decks });
      }
      if (wifi.status.running) {
        const frame = remoteStageFrame(frames.stage, lib.settings.general.timeFormat, new Date(), wifi.status.remoteControl);
        const signature = JSON.stringify({ ...frame, sentAt: 0 });
        if (lastWifi !== signature) {
          lastWifi = signature;
          void services.stageWifi.publish(frame).catch(() => { lastWifi = ""; });
        }
      } else lastWifi = "";
    };
    const unsubs = [
      useLibrary.subscribe(() => publish()),
      useLive.subscribe(() => publish()),
      useStageWifi.subscribe(() => publish()),
      bus.subscribe((m) => {
        if (m.type === "hello") publish(true);
        else if (m.type === "closed") useLive.getState().setEnabled(m.kind, false);
      }),
      services.stageWifi.onRemoteCommand((cmd) => {
        const wifi = useStageWifi.getState();
        if (!wifi.status.running || !wifi.status.remoteControl) return;
        stepLive(cmd === "next" ? 1 : -1);
      }),
    ];
    publish();
    return () => unsubs.forEach((u) => u());
  }, []);
}
