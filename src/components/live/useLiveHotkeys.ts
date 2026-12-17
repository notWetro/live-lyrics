import { useEffect } from "react";
import { useLive } from "@/state/live";
import { sendSelectedLive, stepLive } from "@/state/presentation";
import { useStageWifi } from "@/state/stageWifi";

export function useLiveHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      const live = useLive.getState();
      switch (e.key) {
        case "ArrowRight":
        case "PageDown":
        case " ":
          e.preventDefault();
          stepLive(1);
          break;
        case "ArrowLeft":
        case "PageUp":
          e.preventDefault();
          stepLive(-1);
          break;
        case "Enter":
          e.preventDefault();
          sendSelectedLive();
          break;
        case "Escape":
          live.clear();
          useStageWifi.getState().clearProjectQr();
          break;
        case "b":
        case "B":
          if (!e.ctrlKey && !e.metaKey && !e.altKey) live.toggleBlack("audience");
          break;
        case "q":
        case "Q":
          if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            useStageWifi.getState().toggleProjectQr(e.shiftKey ? "audience" : "stage");
          }
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
