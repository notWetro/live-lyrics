import { AlertTriangle, Eye, Loader2, Music2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ChordLyrics } from "@/components/output/ChordLyrics";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { Button } from "@/components/ui/button";
import { matchLocalSong } from "@/domain/churchtools";
import { hasChords, stripChords } from "@/domain/music/chordpro";
import { resolveAudienceStyle } from "@/domain/settings";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { useLibrary } from "@/state/library";
import { songHasAnyChords, type ImportPreviewState, type ImportSource } from "./types";

const EMPTY_HINTS: Record<ImportSource, { title: string; body: string }> = {
  files: {
    title: "No file selected",
    body: "Drop or browse Chord PDF, SongBeamer (.sng), Live Lyrics (.ll), or plain text files to inspect slides and chords here.",
  },
  paste: {
    title: "Nothing to preview yet",
    body: "Paste lyrics or SongBeamer text on the left. Sections and slides are detected live before anything is saved.",
  },
  churchtools: {
    title: "Select a ChurchTools song",
    body: "Pick any song and chord PDF or lyrics attachment on the left to inspect its parsed sections and chords here.",
  },
};

export function ImportPreviewPane({
  preview,
  activeSource,
}: {
  preview: ImportPreviewState;
  activeSource: ImportSource;
}) {
  const { t } = useT();
  const settings = useLibrary((s) => s.settings);
  const songsMap = useLibrary((s) => s.songs);
  const revisions = useLibrary((s) => s.revisions);

  const [showChords, setShowChords] = useState(true);
  const [showSlideCanvas, setShowSlideCanvas] = useState(false);
  const [selectedSlide, setSelectedSlide] = useState<{ s: number; i: number }>({ s: 0, i: 0 });

  const content = preview.content;
  const containsChords = useMemo(() => (content ? songHasAnyChords(content) : false), [content]);

  // Reset selected slide when switching to a different song/source
  useEffect(() => {
    setSelectedSlide({ s: 0, i: 0 });
  }, [content?.title, preview.sourceLabel]);

  const existingMatch = useMemo(() => {
    if (!content?.title) return null;
    return matchLocalSong(
      { title: content.title, author: content.artist || undefined },
      Object.values(songsMap),
      revisions,
    );
  }, [content?.title, content?.artist, songsMap, revisions]);

  const slideCount = useMemo(
    () => (content ? content.sections.reduce((n, sec) => n + sec.slides.length, 0) : 0),
    [content],
  );

  const activeSection = content?.sections[selectedSlide.s];
  const activeSlide = activeSection?.slides[selectedSlide.i];
  const activeFlatIndex = useMemo(() => {
    if (!content) return 0;
    return (
      content.sections
        .slice(0, selectedSlide.s)
        .reduce((count, sec) => count + sec.slides.length, 0) + selectedSlide.i
    );
  }, [content, selectedSlide]);

  const emptyHint = EMPTY_HINTS[activeSource];

  return (
    <div className="flex h-full min-h-0 flex-col bg-well">
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border bg-panel-header px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("import.preview")}
          </span>
          {preview.formatLabel && content && (
            <span className="rounded-sm border border-primary/35 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
              {preview.formatLabel}
            </span>
          )}
        </div>
        {content && (
          <div className="flex items-center gap-1">
            {containsChords && (
              <Button
                type="button"
                size="sm"
                variant={showChords ? "secondary" : "ghost"}
                aria-pressed={showChords}
                className="h-6 px-2 text-[11px]"
                onClick={() => setShowChords((v) => !v)}
              >
                Chords
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant={showSlideCanvas ? "secondary" : "ghost"}
              aria-pressed={showSlideCanvas}
              className="h-6 gap-1 px-2 text-[11px]"
              onClick={() => setShowSlideCanvas((v) => !v)}
            >
              <Eye className="h-3 w-3" /> Slide
            </Button>
          </div>
        )}
      </div>

      {preview.loading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <div>{preview.loadingText || "Reading song…"}</div>
        </div>
      ) : preview.error ? (
        <div className="p-3">
          <div role="alert" className="flex items-start gap-2 border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <div className="font-medium">Could not parse song</div>
              <div className="text-[11px] opacity-90">{preview.error}</div>
            </div>
          </div>
        </div>
      ) : !content ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <Music2 className="h-7 w-7 text-muted-foreground/40" />
          <div className="text-xs font-medium text-foreground/80">{emptyHint.title}</div>
          <p className="max-w-xs text-[11px] leading-relaxed text-muted-foreground">
            {emptyHint.body}
          </p>
        </div>
      ) : (
        <>
          <div className="shrink-0 space-y-2 border-b border-border bg-panel px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-foreground">{content.title}</div>
                {content.artist && (
                  <div className="truncate text-[11px] text-muted-foreground">{content.artist}</div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {content.key && (
                  <span className="rounded-sm border border-border bg-well px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                    Key {content.key}
                  </span>
                )}
                {content.bpm && (
                  <span className="rounded-sm border border-border bg-well px-1.5 py-0.5 tabular-nums text-[11px] text-muted-foreground">
                    {content.bpm} BPM
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span className="tabular-nums">
                {content.sections.length} {content.sections.length === 1 ? "section" : "sections"} · {slideCount} {slideCount === 1 ? "slide" : "slides"}
              </span>
              {containsChords && <span className="text-primary">Inline chords detected</span>}
              {preview.sourceLabel && (
                <span className="truncate font-mono text-[10px] opacity-80" title={preview.sourceLabel}>
                  {preview.sourceLabel}
                </span>
              )}
            </div>

            {existingMatch && (
              <div className="flex items-center gap-1.5 rounded-sm border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Similar song already in library: <strong>{existingMatch.revision.content.title}</strong>
                </span>
              </div>
            )}

            {showSlideCanvas && (
              <div className="pt-1">
                <ScaledCanvas className="aspect-video w-full border border-border">
                  <AudienceSlide
                    slide={
                      activeSlide
                        ? {
                            text: stripChords(activeSlide.text),
                            index: activeFlatIndex,
                            sectionType: activeSection?.type ?? "custom",
                            sectionLabel: activeSection?.label ?? "",
                            ...(hasChords(activeSlide.text) ? { chordText: activeSlide.text } : {}),
                          }
                        : null
                    }
                    title={content.title}
                    style={{ ...resolveAudienceStyle(settings), showChords }}
                  />
                </ScaledCanvas>
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {content.sections.length === 0 ? (
              <p className="text-xs text-muted-foreground">No slides detected yet.</p>
            ) : (
              content.sections.map((section, si) => (
                <div key={section.id} className="mb-3 last:mb-0">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-primary">
                    <span>{section.label}</span>
                    <span className="font-normal text-muted-foreground">
                      {section.slides.length} {section.slides.length === 1 ? "slide" : "slides"}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {section.slides.map((sl, li) => {
                      const isSelected = selectedSlide.s === si && selectedSlide.i === li;
                      const slideHasChords = hasChords(sl.text);
                      return (
                        <button
                          key={sl.id}
                          type="button"
                          onClick={() => setSelectedSlide({ s: si, i: li })}
                          className={cn(
                            "flex w-full items-start gap-2.5 border bg-panel px-2.5 py-2 text-left text-xs transition-colors hover:border-primary/50",
                            isSelected && showSlideCanvas ? "border-primary bg-accent/50" : "border-border",
                          )}
                        >
                          <span className="mt-0.5 w-4 shrink-0 tabular-nums text-[10px] text-muted-foreground">
                            {li + 1}
                          </span>
                          <div className="min-w-0 flex-1 leading-snug text-foreground">
                            {showChords && slideHasChords ? (
                              <ChordLyrics
                                text={sl.text}
                                chordColor="var(--color-primary)"
                                chordScale={0.78}
                              />
                            ) : (
                              <div className="whitespace-pre-wrap">{stripChords(sl.text) || "\u00a0"}</div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
