import { useEffect } from "react";
import { quickJumpSectionType } from "@/domain/live";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { jumpToSection, sendSelectedLive, stepLive } from "@/state/presentation";
import { useStageWifi } from "@/state/stageWifi";

export function useLiveHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      const live = useLive.getState();
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;

      // Opt-in Quick-Jump to song parts (OFF by default in Settings → General)
      if (plain && useLibrary.getState().settings.general.quickJumpEnabled) {
        const targetType = quickJumpSectionType(e.key, e.shiftKey);
        if (targetType) {
          if (jumpToSection(targetType)) {
            e.preventDefault();
          }
          return;
        }
      }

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
          if (plain && !e.shiftKey) live.toggleBlack("audience");
          break;
        case "q":
        case "Q":
          if (plain) {
            useStageWifi.getState().toggleProjectQr(e.shiftKey ? "audience" : "stage");
          }
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
