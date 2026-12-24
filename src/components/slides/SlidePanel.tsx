import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Pencil, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PanelHeader } from "@/components/app/AppShell";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { clampSlideSize, resolveAudienceStyle, SLIDE_SIZE_RANGE } from "@/domain/settings";
import { entryTitle, firstLine, normalizeSectionColor } from "@/domain/slides";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { useEntrySlides } from "@/state/presentation";
import { EntryMusicBar } from "@/components/schedule/EntryMusicBar";
import { EntryPresentationBar } from "@/components/schedule/EntryPresentationBar";
import { PlaceholderDialog } from "@/components/schedule/PlaceholderDialog";
import { SlideshowDialog } from "@/components/schedule/SlideshowDialog";

export function SlidePanel() {
  const { t } = useT();
  const schedule = useActiveSchedule();
  const revisions = useLibrary((s) => s.revisions);
  const settings = useLibrary((s) => s.settings);
  const updateSettings = useLibrary((s) => s.updateSettings);
  const { selectedEntryId, selectedSlideIndex, liveEntryId, liveSlideIndex, cleared, selectSlide, goLive } = useLive();
  const [editingSlideshow, setEditingSlideshow] = useState(false);
  const [editingSection, setEditingSection] = useState(false);
  const entry = schedule?.entries.find((e) => e.id === selectedEntryId);
  const slides = useEntrySlides(selectedEntryId);
  const style = resolveAudienceStyle(settings);
  const slideSize = clampSlideSize(settings.workspace.slideSize);
  const setSlideSize = (next: number) =>
    updateSettings((s) => ({ ...s, workspace: { ...s.workspace, slideSize: clampSlideSize(next) } }));
  const isLiveEntry = !cleared && liveEntryId === selectedEntryId;

  const sizeControls = (
    <div className="flex items-center gap-1" title={`Slide thumbnail size: ${slideSize}px`}>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-5 w-5"
        aria-label="Smaller slides"
        disabled={slideSize <= SLIDE_SIZE_RANGE.min}
        onClick={() => setSlideSize(slideSize - SLIDE_SIZE_RANGE.step)}
      >
        <ZoomOut className="h-3 w-3" />
      </Button>
      <input
        type="range"
        min={SLIDE_SIZE_RANGE.min}
        max={SLIDE_SIZE_RANGE.max}
        step={10}
        value={slideSize}
        aria-label="Slide size"
        onChange={(e) => setSlideSize(Number(e.target.value))}
        className="h-1.5 w-20 cursor-pointer accent-primary"
      />
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-5 w-5"
        aria-label="Larger slides"
        disabled={slideSize >= SLIDE_SIZE_RANGE.max}
        onClick={() => setSlideSize(slideSize + SLIDE_SIZE_RANGE.step)}
      >
        <ZoomIn className="h-3 w-3" />
      </Button>
    </div>
  );

  if (!entry) {
    return (
      <section className="flex h-full flex-col bg-well">
        <PanelHeader title={t("slides.title")}>{sizeControls}</PanelHeader>
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">{t("slides.selectItem")}</div>
      </section>
    );
  }

  if (entry.type === "placeholder") {
    const sectionColor = normalizeSectionColor(entry.color);
    return (
      <section className="flex h-full flex-col bg-well">
        <PanelHeader title={`${t("schedule.section")} — ${entry.title}`}>
          <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => setEditingSection(true)}>
            <Pencil className="h-3 w-3" /> {t("schedule.editSection")}
          </Button>
        </PanelHeader>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <div
            className="flex items-center gap-2 rounded-md border border-border bg-panel px-4 py-2 text-sm font-semibold uppercase tracking-wide"
            style={
              sectionColor
                ? {
                    borderColor: `${sectionColor}80`,
                    backgroundColor: `${sectionColor}22`,
                  }
                : undefined
            }
          >
            {sectionColor && <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: sectionColor }} />}
            <span>{entry.title}</span>
          </div>
          <p className="text-xs text-muted-foreground">{t("slides.sectionDividerHint")}</p>
        </div>
        <PlaceholderDialog open={editingSection} entry={entry} onOpenChange={setEditingSection} />
      </section>
    );
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-well">
      <PanelHeader title={`${t("slides.title")} — ${entryTitle(entry, revisions)}`}>
        {sizeControls}
        {entry.type === "song" && (
          <Button asChild size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs">
            <Link to="/library/$songId" params={{ songId: entry.songId }}>
              <Pencil className="h-3 w-3" /> {t("schedule.editSong")}
            </Link>
          </Button>
        )}
        {entry.type === "presentation" && entry.kind === "slideshow" && (
          <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => setEditingSlideshow(true)}>
            <Pencil className="h-3 w-3" /> {t("schedule.editSlideshow")}
          </Button>
        )}
      </PanelHeader>
      {entry.type === "song" && <EntryMusicBar entry={entry} />}
      {entry.type === "presentation" && <EntryPresentationBar entry={entry} />}
      <div className="min-h-0 flex-1 overflow-y-scroll p-3 [scrollbar-gutter:stable]">
        <div
          className="grid gap-3"
          data-testid="slide-grid"
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${slideSize}px, 1fr))` }}
        >
          {slides.map((slide, i) => {
            const live = isLiveEntry && liveSlideIndex === i;
            const selected = selectedSlideIndex === i;
            const next = slides[i + 1];
            return (
              <button
                key={slide.key}
                data-testid="slide-thumb"
                aria-label={`Slide ${i + 1}: ${firstLine(slide.text) || slide.sectionLabel}`}
                aria-current={live ? "true" : undefined}
                onClick={() => selectSlide(i)}
                onDoubleClick={() => goLive(entry.id, i)}
                className={cn(
                  "group flex flex-col border bg-panel text-left outline-hidden",
                  live ? "border-live ring-2 ring-live" : selected ? "border-primary ring-1 ring-primary" : "border-border hover:border-muted-foreground",
                )}
              >
                <ScaledCanvas className="aspect-video w-full">
                  <AudienceSlide slide={slide} title={entryTitle(entry, revisions)} next={next ?? null} style={style} />
                </ScaledCanvas>
                <div className={cn("flex h-6 items-center gap-1.5 px-1.5 text-[11px]", live ? "bg-live text-live-foreground" : "text-muted-foreground")}>
                  <span className="tabular-nums">{i + 1}</span>
                  <span className="truncate font-medium uppercase tracking-wide">{slide.sectionLabel}</span>
                  {live && <span className="ml-auto font-semibold">LIVE</span>}
                </div>
              </button>
            );
          })}
        </div>
        {slides.length === 0 && <p className="text-sm text-muted-foreground">{t("slides.empty")}</p>}
      </div>
      <div className="shrink-0 border-t border-border bg-panel/70 px-3 py-1 text-[10px] text-muted-foreground">
        {t("slides.hotkeysHint")}
      </div>
      {entry.type === "presentation" && entry.kind === "slideshow" && (
        <SlideshowDialog open={editingSlideshow} entry={entry} onOpenChange={setEditingSlideshow} />
      )}
    </section>
  );
}
