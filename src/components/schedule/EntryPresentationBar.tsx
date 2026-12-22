import { useEffect, useState } from "react";
import { Pause, Play, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AUTO_ADVANCE_PRESETS,
  clampAutoAdvanceSeconds,
  MAX_AUTO_ADVANCE_SECONDS,
  MIN_AUTO_ADVANCE_SECONDS,
  normalizeAutoAdvance,
  withPresentationAutoAdvance,
} from "@/domain/presentations";
import type { PresentationEntry } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";

/** Auto-advance timing & loop controls for any presentation (image slideshow, PDF, or PPTX). */
export function EntryPresentationBar({ entry }: { entry: PresentationEntry }) {
  const updateEntry = useLibrary((s) => s.updateEntry);
  const isLive = useLive((s) => !s.cleared && s.liveEntryId === entry.id);
  const liveSlideIndex = useLive((s) => s.liveSlideIndex);
  const auto = normalizeAutoAdvance(entry.autoAdvance);
  const canAutoAdvance = entry.pageCount > 1;
  const [customValue, setCustomValue] = useState(String(auto.intervalSeconds));

  useEffect(() => {
    setCustomValue(String(auto.intervalSeconds));
  }, [entry.id, auto.intervalSeconds]);

  const patch = (next: Partial<typeof auto>) => {
    updateEntry(withPresentationAutoAdvance(entry, next));
  };

  const atEndWithoutLoop = !auto.loop && isLive && liveSlideIndex >= entry.pageCount - 1;

  return (
    <div
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-border bg-panel px-3 py-1.5 text-xs"
      data-testid="entry-presentation-bar"
    >
      <Button
        type="button"
        size="sm"
        variant={auto.enabled ? "default" : "secondary"}
        className="h-6 gap-1 px-2 text-xs"
        disabled={!canAutoAdvance}
        aria-pressed={auto.enabled}
        onClick={() => patch({ enabled: !auto.enabled })}
      >
        {auto.enabled ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        {auto.enabled ? "Auto-advance on" : "Auto-advance"}
      </Button>

      <div className={cn("flex items-center gap-1", !canAutoAdvance && "opacity-50")}>
        {AUTO_ADVANCE_PRESETS.map((sec) => (
          <Button
            key={sec}
            type="button"
            size="sm"
            variant={auto.intervalSeconds === sec ? "default" : "ghost"}
            className="h-6 px-1.5 text-xs tabular-nums"
            disabled={!canAutoAdvance}
            onClick={() => patch({ intervalSeconds: sec })}
          >
            {sec}s
          </Button>
        ))}
      </div>

      <label className={cn("flex items-center gap-1 text-muted-foreground", !canAutoAdvance && "opacity-50")}>
        Custom
        <Input
          type="number"
          min={MIN_AUTO_ADVANCE_SECONDS}
          max={MAX_AUTO_ADVANCE_SECONDS}
          aria-label="Auto-advance seconds"
          disabled={!canAutoAdvance}
          className="h-6 w-16 text-xs tabular-nums"
          value={customValue}
          onChange={(e) => {
            const raw = e.target.value;
            setCustomValue(raw);
            const n = Number(raw);
            if (Number.isFinite(n) && n >= MIN_AUTO_ADVANCE_SECONDS) {
              patch({ intervalSeconds: clampAutoAdvanceSeconds(n) });
            }
          }}
          onBlur={() => {
            const n = Number(customValue);
            const clamped = Number.isFinite(n) && n > 0 ? clampAutoAdvanceSeconds(n) : auto.intervalSeconds;
            setCustomValue(String(clamped));
            if (clamped !== auto.intervalSeconds) patch({ intervalSeconds: clamped });
          }}
        />
        <span>s</span>
      </label>

      <Button
        type="button"
        size="sm"
        variant={auto.loop ? "secondary" : "ghost"}
        className={cn("h-6 gap-1 px-2 text-xs", !auto.loop && "text-muted-foreground")}
        disabled={!canAutoAdvance}
        aria-pressed={auto.loop}
        title="Loop back to slide 1 after the last slide"
        onClick={() => patch({ loop: !auto.loop })}
      >
        <Repeat className="h-3 w-3" /> Loop
      </Button>

      {!canAutoAdvance ? (
        <span className="text-[11px] text-muted-foreground">Needs 2+ slides</span>
      ) : isLive && auto.enabled ? (
        <span className="ml-auto flex items-center gap-1.5 text-[11px] font-medium text-primary" data-testid="auto-advance-status">
          <span className={cn("h-1.5 w-1.5 rounded-full", atEndWithoutLoop ? "bg-muted-foreground" : "animate-pulse bg-live")} />
          {atEndWithoutLoop ? "Reached last slide" : `Running · every ${auto.intervalSeconds}s`}
        </span>
      ) : null}
    </div>
  );
}
