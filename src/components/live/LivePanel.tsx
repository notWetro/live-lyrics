import { ChevronLeft, ChevronRight, ExternalLink, Eraser, Moon, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PanelHeader } from "@/components/app/AppShell";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { StageView } from "@/components/output/StageView";
import { visibleSlide } from "@/domain/output";
import { firstLine } from "@/domain/slides";
import type { OutputKind } from "@/domain/types";
import { cn } from "@/lib/utils";
import { services } from "@/services";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { sendSelectedLive, stepLive, useFrames } from "@/state/presentation";

export function LivePanel() {
  const frames = useFrames();
  const { clear, cleared } = useLive();
  const a = frames.audience;
  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-border bg-panel">
      <PanelHeader title="Live" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-1 p-2">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-muted-foreground">
            <span>Audience</span>
            <span className="tabular-nums" data-testid="slide-counter">
              {a.slide ? `Slide ${a.slideNumber} / ${a.slideCount}` : "—"}
            </span>
          </div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <AudienceSlide slide={visibleSlide(a)} next={a.next} style={a.audience} black={!a.enabled || a.black} music={a} />
          </ScaledCanvas>
          <div className="flex items-baseline gap-2">
            <div className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{a.title || "Nothing on air"}</div>
            {(a.key || a.bpm) && (
              <div className="shrink-0 font-mono text-sm font-semibold text-primary" data-testid="live-music-info">
                {a.key || "–"} · {a.bpm ?? "–"} BPM
              </div>
            )}
          </div>
          {a.next && <div className="truncate text-[11px] text-muted-foreground">Next: {firstLine(a.next.text)}</div>}
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-2">
          <Button variant="secondary" className="h-14 flex-col gap-0.5 text-xs" onClick={() => stepLive(-1)} aria-label="Previous slide">
            <ChevronLeft className="h-6 w-6" /> Prev
          </Button>
          <Button className="h-14 flex-col gap-0.5 bg-live text-xs text-live-foreground hover:bg-live/85" onClick={() => stepLive(1)} aria-label="Next slide">
            <ChevronRight className="h-6 w-6" /> Next
          </Button>
          <Button variant="secondary" className="h-10 gap-1.5 text-xs" onClick={sendSelectedLive}>
            <Send className="h-4 w-4" /> Go live
          </Button>
          <Button variant="secondary" className={cn("h-10 gap-1.5 text-xs", cleared && "text-muted-foreground")} onClick={clear}>
            <Eraser className="h-4 w-4" /> Clear
          </Button>
        </div>

        <OutputControl kind="audience" />
        <OutputControl kind="stage" />

        <div className="space-y-1 p-2">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Stage preview</div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <StageView frame={frames.stage} />
          </ScaledCanvas>
        </div>
      </div>
    </aside>
  );
}

function OutputControl({ kind }: { kind: OutputKind }) {
  const out = useLive((s) => s.outputs[kind]);
  const { toggleBlack, setEnabled } = useLive.getState();
  const displays = useLibrary((s) => s.settings.displays);
  const label = kind === "audience" ? "Audience" : "Stage";
  return (
    <div className="mx-2 mb-2 border border-border bg-background/40 p-2">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold">{label} output</span>
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {out.enabled ? "On" : "Off"}
          <Switch checked={out.enabled} onCheckedChange={(v) => setEnabled(kind, v)} aria-label={`${label} output enabled`} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          size="sm"
          variant={out.black ? "default" : "secondary"}
          className={cn("h-9 gap-1 text-xs", out.black && "bg-preview text-preview-foreground hover:bg-preview/85")}
          onClick={() => toggleBlack(kind)}
          aria-pressed={out.black}
        >
          <Moon className="h-3.5 w-3.5" /> Black
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="h-9 gap-1 text-xs"
          title="Opens a browser window. Native monitor placement needs the desktop build."
          onClick={() =>
            void services.windows.openOutput(kind, {
              displayId: kind === "audience" ? displays.audienceDisplayId : displays.stageDisplayId,
              fullscreen: displays.fullscreen,
            })
          }
        >
          <ExternalLink className="h-3.5 w-3.5" /> Window
        </Button>
      </div>
    </div>
  );
}
