import { useEffect } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Eraser, Moon, QrCode, Send, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PanelHeader } from "@/components/app/AppShell";
import { LivestreamSlide } from "@/components/output/LivestreamSlide";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { StageView } from "@/components/output/StageView";
import { firstLine } from "@/domain/slides";
import type { OutputKind } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useLive } from "@/state/live";
import { sendSelectedLive, setOutputEnabled, stepLive, useFrames } from "@/state/presentation";
import { preloadPresentation } from "@/state/presentations";
import { stageWifiQrPayload, useStageWifi } from "@/state/stageWifi";

export function LivePanel() {
  const frames = useFrames();
  const { clear, cleared } = useLive();
  const a = frames.audience;
  const slidePres = a.slide?.presentation ?? null;
  const nextPres = frames.stage.next?.presentation ?? null;
  useEffect(() => {
    if (slidePres) {
      void preloadPresentation(slidePres.id, slidePres.page, {
        ...(a.slideCount > 0 ? { pageCount: a.slideCount } : {}),
        decode: true,
      });
    }
    if (nextPres && nextPres.id !== slidePres?.id) {
      void preloadPresentation(nextPres.id, nextPres.page, { decode: true });
    }
  }, [slidePres?.id, slidePres?.page, nextPres?.id, nextPres?.page, a.slideCount]);
  return (
    <aside className="flex h-full min-h-0 flex-col border-l border-border bg-panel">
      <PanelHeader title="Live" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-1 p-2">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-muted-foreground">
            <span>Audience{!a.enabled && <span className="ml-1 opacity-70">(off)</span>}</span>
            <span className="tabular-nums" data-testid="slide-counter">
              {a.slide ? `Slide ${a.slideNumber} / ${a.slideCount}` : "—"}
            </span>
          </div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <AudienceSlide slide={a.black ? null : a.slide} title={a.title} next={a.next} style={a.audience} black={a.black} music={a} qrOverlay={a.qrOverlay} />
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
        <OutputControl kind="livestream" />
        <StageWifiQuickControl />
        <div className="space-y-1 p-2">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Livestream preview{!frames.livestream.enabled && " (off)"}</div>
          <ScaledCanvas className="aspect-video w-full border border-border bg-muted">
            <LivestreamSlide slide={frames.livestream.slide} title={frames.livestream.title} style={frames.livestream.livestream} hidden={frames.livestream.black} />
          </ScaledCanvas>
        </div>

        <div className="space-y-1 p-2">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Stage preview{!frames.stage.enabled && <span className="ml-1 opacity-70">(off)</span>}
          </div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <StageView frame={{ ...frames.stage, enabled: true }} />
          </ScaledCanvas>
        </div>
      </div>
    </aside>
  );
}

function OutputControl({ kind }: { kind: OutputKind }) {
  const out = useLive((s) => s.outputs[kind]);
  const { toggleBlack } = useLive.getState();
  const label = kind === "audience" ? "Audience" : kind === "stage" ? "Stage" : "Livestream";
  return (
    <div className="mx-2 mb-2 border border-border bg-background/40 p-2">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold">{label} output</span>
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {out.enabled ? "On" : "Off"}
          <Switch checked={out.enabled} onCheckedChange={(v) => void setOutputEnabled(kind, v)} aria-label={`${label} output enabled`} />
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
          <Moon className="h-3.5 w-3.5" /> {kind === "livestream" ? "Hide text" : "Black"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="h-9 gap-1 text-xs"
          title="Open or focus the output window on the assigned monitor."
          onClick={() => void setOutputEnabled(kind, true)}
        >
          <ExternalLink className="h-3.5 w-3.5" /> Window
        </Button>
      </div>
    </div>
  );
}

function StageWifiQuickControl() {
  const status = useStageWifi((s) => s.status);
  const token = useStageWifi((s) => s.token);
  const selectedAddress = useStageWifi((s) => s.selectedAddress);
  const projectQr = useStageWifi((s) => s.projectQr);
  const toggleProjectQr = useStageWifi((s) => s.toggleProjectQr);
  const setRemoteControl = useStageWifi((s) => s.setRemoteControl);
  const payload = stageWifiQrPayload({ status, token, selectedAddress });
  if (!payload) return null;
  return (
    <div className="mx-2 mb-2 border border-border bg-background/40 p-2">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          <Wifi className="h-3.5 w-3.5 text-ok" /> Stage Wi-Fi
        </span>
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {status.clients} {status.clients === 1 ? "device" : "devices"}
        </span>
      </div>
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>Allow remote clicker</span>
        <Switch
          checked={status.remoteControl}
          onCheckedChange={(v) => { void setRemoteControl(v); }}
          aria-label="Allow remote slide control"
        />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          size="sm"
          variant={projectQr.stage ? "default" : "secondary"}
          aria-pressed={projectQr.stage}
          className="h-8 gap-1 text-xs"
          title="Temporarily show pairing QR on Stage display (Q)"
          onClick={() => toggleProjectQr("stage")}
        >
          <QrCode className="h-3.5 w-3.5" /> Stage QR
        </Button>
        <Button
          size="sm"
          variant={projectQr.audience ? "default" : "secondary"}
          aria-pressed={projectQr.audience}
          className="h-8 gap-1 text-xs"
          title="Temporarily show pairing QR on Audience display (Shift+Q)"
          onClick={() => toggleProjectQr("audience")}
        >
          <QrCode className="h-3.5 w-3.5" /> Audience QR
        </Button>
      </div>
    </div>
  );
}
