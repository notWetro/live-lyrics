import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Eraser, Moon, Pause, Play, QrCode, Send, Wifi, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShortcutTooltip } from "@/components/ui/shortcut-tooltip";
import { Switch } from "@/components/ui/switch";
import { PanelHeader } from "@/components/app/AppShell";
import { LivestreamSlide } from "@/components/output/LivestreamSlide";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { StageView } from "@/components/output/StageView";
import { normalizeAutoAdvance, withPresentationAutoAdvance } from "@/domain/presentations";
import { clampPreviewWidth, PREVIEW_WIDTH_RANGE } from "@/domain/settings";
import { firstLine } from "@/domain/slides";
import type { OutputKind } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { sendSelectedLive, setOutputEnabled, stepLive, useFrames } from "@/state/presentation";
import { preloadPresentation } from "@/state/presentations";
import { stageWifiQrPayload, useStageWifi } from "@/state/stageWifi";

export function LivePanel() {
  const { t } = useT();
  const frames = useFrames();
  const schedule = useActiveSchedule();
  const updateEntry = useLibrary((s) => s.updateEntry);
  const updateSettings = useLibrary((s) => s.updateSettings);
  const previewWidth = useLibrary((s) => clampPreviewWidth(s.settings.workspace.previewWidth));
  const { clear, cleared, liveEntryId, liveSlideIndex } = useLive();
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const liveEntry = !cleared && liveEntryId ? schedule?.entries.find((e) => e.id === liveEntryId) : undefined;
  const livePresentation = liveEntry?.type === "presentation" && liveEntry.pageCount > 1 ? liveEntry : null;
  const liveAuto = livePresentation ? normalizeAutoAdvance(livePresentation.autoAdvance) : null;
  const a = frames.audience;
  const slidePres = a.slide?.presentation ?? null;
  const nextPres = frames.stage.next?.presentation ?? null;

  const setPreviewWidth = (next: number) => {
    const clamped = clampPreviewWidth(next);
    updateSettings((s) =>
      clampPreviewWidth(s.workspace.previewWidth) === clamped
        ? s
        : { ...s, workspace: { ...s.workspace, previewWidth: clamped } },
    );
  };

  const onResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startWidth: previewWidth };
    let rafId: number | null = null;
    let pendingWidth: number | null = null;
    const flush = () => {
      rafId = null;
      if (pendingWidth !== null) {
        setPreviewWidth(pendingWidth);
        pendingWidth = null;
      }
    };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      pendingWidth = dragRef.current.startWidth + (dragRef.current.startX - ev.clientX);
      if (rafId === null) rafId = window.requestAnimationFrame(flush);
    };
    const onUp = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      flush();
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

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
    <aside className="relative flex h-full min-h-0 flex-col border-l border-border bg-panel">
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize live preview panel"
        title="Drag to resize previews (double-click to reset)"
        onPointerDown={onResizeStart}
        onDoubleClick={() => setPreviewWidth(PREVIEW_WIDTH_RANGE.default)}
        className="absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize hover:bg-primary/30"
      />
      <PanelHeader title={t("live.title")}>
        <div className="flex items-center gap-1" title={`Preview width: ${previewWidth}px`}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-5 w-5"
            aria-label="Smaller previews"
            disabled={previewWidth <= PREVIEW_WIDTH_RANGE.min}
            onClick={() => setPreviewWidth(previewWidth - PREVIEW_WIDTH_RANGE.step)}
          >
            <ZoomOut className="h-3 w-3" />
          </Button>
          <input
            type="range"
            min={PREVIEW_WIDTH_RANGE.min}
            max={PREVIEW_WIDTH_RANGE.max}
            step={10}
            value={previewWidth}
            aria-label="Preview size"
            onChange={(e) => setPreviewWidth(Number(e.target.value))}
            className="h-1.5 w-16 cursor-pointer accent-primary"
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-5 w-5"
            aria-label="Larger previews"
            disabled={previewWidth >= PREVIEW_WIDTH_RANGE.max}
            onClick={() => setPreviewWidth(previewWidth + PREVIEW_WIDTH_RANGE.step)}
          >
            <ZoomIn className="h-3 w-3" />
          </Button>
        </div>
      </PanelHeader>
      <div className="min-h-0 flex-1 overflow-y-scroll [scrollbar-gutter:stable]">
        <div className="space-y-1 p-2">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-muted-foreground">
            <span>{t("toolbar.audience")}{!a.enabled && <span className="ml-1 opacity-70">{t("live.off")}</span>}</span>
            <span className="tabular-nums" data-testid="slide-counter">
              {a.slide ? `Slide ${a.slideNumber} / ${a.slideCount}` : "—"}
            </span>
          </div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <AudienceSlide slide={a.black ? null : a.slide} title={a.title} next={a.next} style={a.audience} black={a.black} music={a} qrOverlay={a.qrOverlay} animate />
          </ScaledCanvas>
          <div className="flex items-baseline gap-2">
            <div className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{a.title || t("status.nothingOnAir")}</div>
            {(a.key || a.bpm) && (
              <div className="shrink-0 font-mono text-sm font-semibold text-primary" data-testid="live-music-info">
                {a.key || "–"} · {a.bpm ?? "–"} BPM
              </div>
            )}
          </div>
          {a.next && <div className="truncate text-[11px] text-muted-foreground">Next: {firstLine(a.next.text)}</div>}
          {livePresentation && liveAuto && (
            <div className="flex items-center justify-between gap-2 rounded-sm border border-border bg-background/40 px-2 py-1 text-[11px]" data-testid="live-auto-advance">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className={cn("h-1.5 w-1.5 rounded-full", liveAuto.enabled ? (liveAuto.loop || liveSlideIndex < livePresentation.pageCount - 1 ? "animate-pulse bg-live" : "bg-muted-foreground") : "bg-muted-foreground/40")} />
                {liveAuto.enabled
                  ? (!liveAuto.loop && liveSlideIndex >= livePresentation.pageCount - 1 ? "Auto-advance finished" : `Auto · every ${liveAuto.intervalSeconds}s`)
                  : `Auto · paused (${liveAuto.intervalSeconds}s)`}
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 gap-1 px-1.5 text-[11px]"
                onClick={() => updateEntry(withPresentationAutoAdvance(livePresentation, { enabled: !liveAuto.enabled }))}
              >
                {liveAuto.enabled ? <><Pause className="h-3 w-3" /> Pause</> : <><Play className="h-3 w-3" /> Resume</>}
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 border-y border-border bg-background/30 p-2">
          <ShortcutTooltip label={t("menu.prevSlide")} shortcut="←">
            <Button variant="secondary" className="h-11 gap-1.5 text-xs font-medium" onClick={() => stepLive(-1)} aria-label="Previous slide">
              <ChevronLeft className="h-4 w-4" /> {t("live.prev")}
            </Button>
          </ShortcutTooltip>
          <ShortcutTooltip label={t("menu.nextSlide")} shortcut="→">
            <Button className="h-11 gap-1.5 bg-live text-xs font-semibold text-live-foreground hover:bg-live/85" onClick={() => stepLive(1)} aria-label="Next slide">
              {t("live.next")} <ChevronRight className="h-4 w-4" />
            </Button>
          </ShortcutTooltip>
          <ShortcutTooltip label={t("menu.goLive")} shortcut="Enter">
            <Button variant="secondary" className="h-8 gap-1.5 text-xs" onClick={sendSelectedLive}>
              <Send className="h-3.5 w-3.5" /> {t("toolbar.goLive")}
            </Button>
          </ShortcutTooltip>
          <ShortcutTooltip label={t("menu.clearText")} shortcut="Esc">
            <Button variant="secondary" className={cn("h-8 gap-1.5 text-xs", cleared && "text-muted-foreground")} onClick={clear}>
              <Eraser className="h-3.5 w-3.5" /> {t("toolbar.clear")}
            </Button>
          </ShortcutTooltip>
        </div>

        <div className="mx-2 my-2 border border-border bg-background/40">
          <div className="border-b border-border bg-panel-header/60 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("live.outputs")}
          </div>
          <div className="divide-y divide-border/70">
            <OutputRow kind="audience" />
            <OutputRow kind="stage" />
            <OutputRow kind="livestream" />
          </div>
        </div>
        <StageWifiQuickControl />
        <div className="space-y-1 p-2">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
            {t("live.stagePreview")}{!frames.stage.enabled && <span className="ml-1 opacity-70">{t("live.off")}</span>}
          </div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <StageView frame={{ ...frames.stage, enabled: true }} />
          </ScaledCanvas>
        </div>

        <div className="space-y-1 p-2 pt-1">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("live.livestreamPreview")}{!frames.livestream.enabled && ` ${t("live.off")}`}</div>
          <ScaledCanvas className="aspect-video w-full border border-border bg-muted">
            <LivestreamSlide
              slide={frames.livestream.slide}
              title={frames.livestream.title}
              style={frames.livestream.livestream}
              hidden={frames.livestream.black}
              animate
              fadeEnabled={a.audience.fadeEnabled}
              fadeDurationMs={a.audience.fadeDurationMs}
            />
          </ScaledCanvas>
        </div>
      </div>
    </aside>
  );
}

function OutputRow({ kind }: { kind: OutputKind }) {
  const { t } = useT();
  const out = useLive((s) => s.outputs[kind]);
  const { toggleBlack } = useLive.getState();
  const label = kind === "audience" ? t("toolbar.audience") : kind === "stage" ? t("toolbar.stage") : t("toolbar.livestream");
  return (
    <div className="flex items-center gap-1.5 px-2 py-1.5 text-xs">
      <span
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          !out.enabled ? "bg-muted-foreground/30" : out.black ? "bg-preview" : "bg-ok",
        )}
      />
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      <ShortcutTooltip
        label={kind === "audience" ? t("menu.blackAudience") : kind === "stage" ? t("menu.blackStage") : t("menu.hideLivestream")}
        shortcut={kind === "audience" ? "B" : undefined}
      >
        <Button
          size="sm"
          variant={out.black ? "default" : "ghost"}
          className={cn(
            "h-6 gap-1 px-2 text-[11px]",
            out.black
              ? "bg-preview text-preview-foreground hover:bg-preview/85"
              : "text-muted-foreground hover:text-foreground",
          )}
          onClick={() => toggleBlack(kind)}
          aria-pressed={out.black}
        >
          <Moon className="h-3 w-3" /> {kind === "livestream" ? t("live.hide") : t("toolbar.black")}
        </Button>
      </ShortcutTooltip>
      <Button
        size="icon"
        variant="ghost"
        className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
        title={`Open or focus ${label.toLowerCase()} window`}
        aria-label={`Focus ${label} window`}
        onClick={() => void setOutputEnabled(kind, true)}
      >
        <ExternalLink className="h-3 w-3" />
      </Button>
      <Switch
        checked={out.enabled}
        onCheckedChange={(v) => void setOutputEnabled(kind, v)}
        aria-label={`${label} output enabled`}
      />
    </div>
  );
}

function StageWifiQuickControl() {
  const { t } = useT();
  const status = useStageWifi((s) => s.status);
  const token = useStageWifi((s) => s.token);
  const selectedAddress = useStageWifi((s) => s.selectedAddress);
  const projectQr = useStageWifi((s) => s.projectQr);
  const toggleProjectQr = useStageWifi((s) => s.toggleProjectQr);
  const setRemoteControl = useStageWifi((s) => s.setRemoteControl);
  const payload = stageWifiQrPayload({ status, token, selectedAddress });
  if (!payload) return null;
  return (
    <div className="mx-2 mb-2 border border-border bg-background/40">
      <div className="flex items-center justify-between border-b border-border bg-panel-header/60 px-2 py-1">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          <Wifi className="h-3 w-3 text-ok" /> Stage Wi-Fi
        </span>
        <span className="text-[10px] tabular-nums text-muted-foreground">
          {status.clients} {status.clients === 1 ? "device" : "devices"}
        </span>
      </div>
      <div className="space-y-1.5 p-2">
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>{t("live.remoteClicker")}</span>
          <Switch
            checked={status.remoteControl}
            onCheckedChange={(v) => { void setRemoteControl(v); }}
            aria-label="Allow remote slide control"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <ShortcutTooltip label={t("menu.qrStage")} shortcut="Q">
            <Button
              size="sm"
              variant={projectQr.stage ? "default" : "secondary"}
              aria-pressed={projectQr.stage}
              className="h-7 gap-1 text-[11px]"
              onClick={() => toggleProjectQr("stage")}
            >
              <QrCode className="h-3 w-3" /> Stage QR
            </Button>
          </ShortcutTooltip>
          <ShortcutTooltip label={t("menu.qrAudience")} shortcut="⇧Q">
            <Button
              size="sm"
              variant={projectQr.audience ? "default" : "secondary"}
              aria-pressed={projectQr.audience}
              className="h-7 gap-1 text-[11px]"
              onClick={() => toggleProjectQr("audience")}
            >
              <QrCode className="h-3 w-3" /> Audience QR
            </Button>
          </ShortcutTooltip>
        </div>
      </div>
    </div>
  );
}
