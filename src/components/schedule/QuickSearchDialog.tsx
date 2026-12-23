import { useNavigate } from "@tanstack/react-router";
import { CornerDownLeft, Music, Plus, Search, Send } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { uid } from "@/domain/id";
import { firstLine } from "@/domain/slides";
import { matchesSearch } from "@/domain/songs";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { checkSongFile, refreshSongFolder } from "@/state/songFiles";

interface QuickSearchRow {
  songId: string;
  title: string;
  artist: string;
  key: string;
  bpm?: number | undefined;
  firstLyric: string;
  scheduleEntryId?: string | undefined;
}

export function QuickSearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const schedule = useActiveSchedule();
  const songs = useLibrary((s) => s.songs);
  const revisions = useLibrary((s) => s.revisions);
  const sources = useLibrary((s) => s.songSources);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    if (useLibrary.getState().songFolder) {
      void refreshSongFolder().catch(() => {});
    }
  }, [open]);

  const scheduleEntryBySongId = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of schedule?.entries ?? []) {
      if (entry.type === "song" && !map.has(entry.songId)) {
        map.set(entry.songId, entry.id);
      }
    }
    return map;
  }, [schedule]);

  const results = useMemo<QuickSearchRow[]>(() => {
    const q = query.trim().toLowerCase();
    const rows: QuickSearchRow[] = [];
    const seenSongIds = new Set<string>();

    // Include connected-folder songs
    for (const song of Object.values(songs)) {
      if (!sources[song.id]) continue;
      const rev = revisions[song.latestRevisionId];
      if (!rev) continue;
      const c = rev.content;
      const firstLyric = firstLine(c.sections[0]?.slides[0]?.text ?? "");
      const matches =
        !q ||
        matchesSearch(c, q) ||
        c.key.toLowerCase().includes(q) ||
        firstLyric.toLowerCase().includes(q);
      if (!matches) continue;
      seenSongIds.add(song.id);
      rows.push({
        songId: song.id,
        title: c.title,
        artist: c.artist,
        key: c.key,
        bpm: c.bpm,
        firstLyric,
        scheduleEntryId: scheduleEntryBySongId.get(song.id),
      });
    }

    // Also include songs pinned in the active schedule even if not currently in a connected folder
    for (const entry of schedule?.entries ?? []) {
      if (entry.type !== "song" || seenSongIds.has(entry.songId)) continue;
      const rev = revisions[entry.revisionId];
      if (!rev) continue;
      const c = rev.content;
      const firstLyric = firstLine(c.sections[0]?.slides[0]?.text ?? "");
      const matches =
        !q ||
        matchesSearch(c, q) ||
        c.key.toLowerCase().includes(q) ||
        firstLyric.toLowerCase().includes(q);
      if (!matches) continue;
      seenSongIds.add(entry.songId);
      rows.push({
        songId: entry.songId,
        title: c.title,
        artist: c.artist,
        key: entry.key ?? c.key,
        bpm: entry.bpm ?? c.bpm,
        firstLyric,
        scheduleEntryId: entry.id,
      });
    }

    rows.sort((a, b) => {
      const aIn = a.scheduleEntryId ? 0 : 1;
      const bIn = b.scheduleEntryId ? 0 : 1;
      return aIn - bIn || a.title.localeCompare(b.title);
    });
    return rows;
  }, [songs, sources, revisions, query, schedule, scheduleEntryBySongId]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    el?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const executeRow = async (row: QuickSearchRow, mode: "default" | "live" | "insert-copy") => {
    if (!schedule) {
      toast.error(t("quickSearch.noSchedule"));
      return;
    }

    try {
      // Jump to existing schedule entry when requested
      if (row.scheduleEntryId && mode !== "insert-copy") {
        if (mode === "live") {
          useLive.getState().goLive(row.scheduleEntryId, 0);
        } else {
          useLive.getState().selectEntry(row.scheduleEntryId);
        }
        onOpenChange(false);
        void navigate({ to: "/" });
        return;
      }

      if (sources[row.songId]) {
        await checkSongFile(row.songId);
      }
      const lib = useLibrary.getState();
      const song = lib.songs[row.songId];
      if (!song) return;

      const entryId = uid("ent");
      lib.addEntry(
        { id: entryId, type: "song", songId: song.id, revisionId: song.latestRevisionId },
        useLive.getState().selectedEntryId ?? undefined,
      );
      if (mode === "live") {
        useLive.getState().goLive(entryId, 0);
      } else {
        useLive.getState().selectEntry(entryId);
      }
      onOpenChange(false);
      void navigate({ to: "/" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.length > 0) setActiveIndex((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length > 0) setActiveIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const row = results[activeIndex];
      if (row) void executeRow(row, e.shiftKey ? "live" : "default");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>{t("quickSearch.title")}</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={t("quickSearch.placeholder")}
            aria-label={t("quickSearch.title")}
            className="h-7 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
          />
          <kbd className="hidden shrink-0 rounded-sm border border-border bg-panel px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
            Esc
          </kbd>
        </div>

        {!schedule && (
          <div className="border-b border-border bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
            {t("quickSearch.noSchedule")}
          </div>
        )}

        <ul
          ref={listRef}
          role="listbox"
          aria-label="Search results"
          className="max-h-80 overflow-y-auto divide-y divide-border/50"
        >
          {results.map((row, idx) => {
            const active = idx === activeIndex;
            const inSchedule = Boolean(row.scheduleEntryId);
            return (
              <li
                key={row.songId}
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(idx)}
                className={cn(
                  "flex items-center gap-2.5 px-3 py-2 text-xs transition-colors",
                  active ? "bg-accent text-foreground" : "hover:bg-accent/50",
                )}
              >
                <button
                  type="button"
                  disabled={!schedule}
                  onClick={() => void executeRow(row, "default")}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:opacity-50"
                >
                  <Music className={cn("h-3.5 w-3.5 shrink-0", inSchedule ? "text-live" : "text-primary")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{row.title}</span>
                      {inSchedule && (
                        <span className="shrink-0 rounded-sm border border-primary/40 bg-primary/15 px-1 py-px text-[10px] font-medium text-primary">
                          {t("quickSearch.inSchedule")}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {[row.artist, row.firstLyric].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </div>
                  {(row.key || row.bpm) && (
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                      {[row.key, row.bpm ? `${row.bpm} BPM` : ""].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={!schedule}
                    className="h-6 gap-1 px-1.5 text-[11px]"
                    title={inSchedule ? t("quickSearch.jump") : t("quickSearch.add")}
                    onClick={() => void executeRow(row, "default")}
                  >
                    {inSchedule ? (
                      <>
                        <CornerDownLeft className="h-3 w-3" /> {t("quickSearch.jump")}
                      </>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" /> {t("quickSearch.add")}
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={active ? "default" : "secondary"}
                    disabled={!schedule}
                    className="h-6 gap-1 px-1.5 text-[11px]"
                    title={`${t("quickSearch.goLive")} (⇧Enter)`}
                    onClick={() => void executeRow(row, "live")}
                  >
                    <Send className="h-3 w-3" /> {t("quickSearch.goLive")}
                  </Button>
                </div>
              </li>
            );
          })}
          {results.length === 0 && (
            <li className="px-3 py-8 text-center text-xs text-muted-foreground">
              {t("quickSearch.noMatch")}
            </li>
          )}
        </ul>

        <div className="border-t border-border bg-panel-header/60 px-3 py-1.5 text-[10px] text-muted-foreground">
          {t("quickSearch.hint")}
        </div>
      </DialogContent>
    </Dialog>
  );
}
