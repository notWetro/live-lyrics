import { Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PanelHeader } from "@/components/app/AppShell";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { resolveAudienceStyle } from "@/domain/settings";
import { entryTitle, firstLine } from "@/domain/slides";
import { cn } from "@/lib/utils";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { useEntrySlides } from "@/state/presentation";
import { EntryMusicBar } from "@/components/schedule/EntryMusicBar";

export function SlidePanel() {
  const schedule = useActiveSchedule();
  const revisions = useLibrary((s) => s.revisions);
  const settings = useLibrary((s) => s.settings);
  const showNextLine = settings.workspace.showNextFirstLine;
  const { selectedEntryId, selectedSlideIndex, liveEntryId, liveSlideIndex, cleared, selectSlide, goLive } = useLive();
  const entry = schedule?.entries.find((e) => e.id === selectedEntryId);
  const slides = useEntrySlides(selectedEntryId);
  const style = resolveAudienceStyle(settings);
  const isLiveEntry = !cleared && liveEntryId === selectedEntryId;

  if (!entry) {
    return (
      <section className="flex h-full flex-col bg-well">
        <PanelHeader title="Slides" />
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Select an item in the schedule.</div>
      </section>
    );
  }

  if (entry.type === "placeholder") {
    return <section className="flex h-full flex-col bg-well"><PanelHeader title={`Placeholder — ${entry.title}`} /><div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">{entry.title}</div></section>;
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-well">
      <PanelHeader title={`Slides — ${entryTitle(entry, revisions)}`}>
        {entry.type !== "presentation" && (
          <label className="mr-2 flex items-center gap-1 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              checked={showNextLine}
              onChange={(e) => useLibrary.getState().updateSettings((s) => ({ ...s, workspace: { ...s.workspace, showNextFirstLine: e.target.checked } }))}
            />
            Next line
          </label>
        )}
        {entry.type === "song" && (
          <Button asChild size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs">
            <Link to="/library/$songId" params={{ songId: entry.songId }}>
              <Pencil className="h-3 w-3" /> Edit song
            </Link>
          </Button>
        )}
      </PanelHeader>
      {entry.type === "song" && <EntryMusicBar entry={entry} />}
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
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
        {slides.length === 0 && <p className="text-sm text-muted-foreground">This item has no slides.</p>}
        <p className="mt-4 text-[11px] text-muted-foreground">Click to select · Double-click or Enter to send live · ←/→ step live · B black · Esc clear</p>
      </div>
    </section>
  );
}
