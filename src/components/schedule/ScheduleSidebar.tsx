import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowUpCircle, Copy, FileText, GripVertical, MoreHorizontal, Music, Plus, Presentation, Trash2, Type, ListMinus, BookOpen, Timer } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PanelHeader } from "@/components/app/AppShell";
import { entryMusic, entrySlides, entryTitle } from "@/domain/slides";
import { isOutdated } from "@/domain/songs";
import type { CountdownEntry, PlaceholderEntry, ScheduleEntry } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { importPresentationFile, removePresentationIfUnused } from "@/state/presentations";
import { checkSongFile } from "@/state/songFiles";
import { AddSongDialog } from "./AddSongDialog";
import { TextEntryDialog } from "./TextEntryDialog";
import { ScheduleMenu } from "./ScheduleMenu";
import { PlaceholderDialog } from "./PlaceholderDialog";
import { BibleDialog } from "./BibleDialog";
import { CountdownDialog } from "./CountdownDialog";

function selectScheduleEntry(entry: ScheduleEntry) {
  useLive.getState().selectEntry(entry.id);
  if (entry.type === "song") void checkSongFile(entry.songId).then((changed) => {
    if (changed) toast.info("Song file changed. Click Update to use the newer version in this schedule.");
  }).catch((e: unknown) => toast.error(e instanceof Error ? e.message : String(e)));
}

export function ScheduleSidebar() {
  const schedule = useActiveSchedule();
  const moveEntry = useLibrary((s) => s.moveEntry);
  const [addSong, setAddSong] = useState(false);
  const [textEdit, setTextEdit] = useState<{ open: boolean; entry?: ScheduleEntry }>({ open: false });
  const [bibleOpen, setBibleOpen] = useState(false);
  const [placeholder, setPlaceholder] = useState<{ open: boolean; entry?: PlaceholderEntry }>({ open: false });
  const [countdown, setCountdown] = useState<{ open: boolean; entry?: CountdownEntry }>({ open: false });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const onDragEnd = (e: DragEndEvent) => {
    if (!schedule || !e.over || e.active.id === e.over.id) return;
    const from = schedule.entries.findIndex((x) => x.id === e.active.id);
    const to = schedule.entries.findIndex((x) => x.id === e.over?.id);
    if (from >= 0 && to >= 0) moveEntry(from, to);
  };

  return (
    <aside className="flex h-full min-h-0 flex-col border-r border-border bg-panel">
      <PanelHeader title="Schedule">
        <ScheduleMenu />
      </PanelHeader>
      <div className="flex flex-wrap gap-1 border-b border-border p-1.5">
        <Button size="sm" variant="secondary" className="h-7 flex-1 gap-1 text-xs" onClick={() => setAddSong(true)} disabled={!schedule}>
          <Plus className="h-3.5 w-3.5" /> Song
        </Button>
        <Button size="sm" variant="secondary" className="h-7 flex-1 gap-1 text-xs" onClick={() => setTextEdit({ open: true })} disabled={!schedule}>
          <Type className="h-3.5 w-3.5" /> Text slide
        </Button>
        <Button size="sm" variant="secondary" className="h-7 flex-1 gap-1 text-xs" onClick={() => void importPresentationFile()} disabled={!schedule}>
          <Presentation className="h-3.5 w-3.5" /> PDF / PPTX
        </Button>
        <Button size="sm" variant="ghost" className="h-6 flex-1 justify-start gap-1 text-xs" onClick={() => setBibleOpen(true)} disabled={!schedule}>
          <BookOpen className="h-3.5 w-3.5" /> Bible
        </Button>
        <Button size="sm" variant="ghost" className="h-6 flex-1 justify-start gap-1 text-xs" onClick={() => setPlaceholder({ open: true })} disabled={!schedule}>
          <ListMinus className="h-3.5 w-3.5" /> Placeholder
        </Button>
        <Button size="sm" variant="ghost" className="h-6 flex-1 justify-start gap-1 text-xs" onClick={() => setCountdown({ open: true })} disabled={!schedule}>
          <Timer className="h-3.5 w-3.5" /> Timer
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!schedule ? (
          <p className="p-3 text-xs text-muted-foreground">No schedule. Create one from the menu above.</p>
        ) : schedule.entries.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground">Empty schedule. Add songs or text slides.</p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={schedule.entries.map((e) => e.id)} strategy={verticalListSortingStrategy}>
              <ul
                tabIndex={0}
                aria-label="Schedule entries"
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
                  const target = e.target;
                  if (!(target instanceof HTMLElement) || target.closest("button, input, textarea, select, [contenteditable], [role='menu']")) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const current = schedule.entries.findIndex((entry) => entry.id === useLive.getState().selectedEntryId);
                  const index = current < 0
                    ? (e.key === "ArrowDown" ? 0 : schedule.entries.length - 1)
                    : Math.max(0, Math.min(schedule.entries.length - 1, current + (e.key === "ArrowDown" ? 1 : -1)));
                  const entry = schedule.entries[index];
                  if (!entry) return;
                  if (entry.id !== useLive.getState().selectedEntryId) selectScheduleEntry(entry);
                  const row = e.currentTarget.querySelectorAll<HTMLElement>('[data-testid="schedule-entry"]')[index];
                  row?.focus({ preventScroll: true });
                  row?.scrollIntoView?.({ block: "nearest" });
                }}
              >
                {schedule.entries.map((entry, i) => (
                  <EntryRow key={entry.id} entry={entry} index={i} onEditText={() => setTextEdit({ open: true, entry })} onEditPlaceholder={() => { if (entry.type === "placeholder") setPlaceholder({ open: true, entry }); }} onEditCountdown={() => { if (entry.type === "countdown") setCountdown({ open: true, entry }); }} />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>
      <AddSongDialog open={addSong} onOpenChange={setAddSong} />
      <TextEntryDialog open={textEdit.open} entry={textEdit.entry} onOpenChange={(open) => setTextEdit({ open })} />
      <BibleDialog open={bibleOpen} onOpenChange={setBibleOpen} />
      <PlaceholderDialog open={placeholder.open} entry={placeholder.entry} onOpenChange={(open) => setPlaceholder({ open })} />
      <CountdownDialog open={countdown.open} entry={countdown.entry} onOpenChange={(open) => setCountdown({ open })} />
    </aside>
  );
}

function EntryRow({ entry, index, onEditText, onEditPlaceholder, onEditCountdown }: { entry: ScheduleEntry; index: number; onEditText: () => void; onEditPlaceholder: () => void; onEditCountdown: () => void }) {
  const revisions = useLibrary((s) => s.revisions);
  const songs = useLibrary((s) => s.songs);
  const { removeEntry, duplicateEntry, updateEntryToLatest } = useLibrary.getState();
  const selected = useLive((s) => s.selectedEntryId === entry.id);
  const isLive = useLive((s) => !s.cleared && s.liveEntryId === entry.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  const outdated = entry.type === "song" && isOutdated(entry.revisionId, songs[entry.songId]);
  const rev = entry.type === "song" ? revisions[entry.revisionId] : undefined;
  const count = entrySlides(entry, revisions).length;
  const music = entryMusic(entry, revisions);
  const musicLabel = music ? [music.arrangement?.name, music.key, music.bpm ? `${music.bpm} BPM` : ""].filter(Boolean).join(" · ") : "";
  const remove = () => {
    removeEntry(entry.id);
    if (entry.type === "presentation") void removePresentationIfUnused(entry.presentationId);
  };

  return (
    <li
      ref={setNodeRef}
      tabIndex={selected ? 0 : -1}
      aria-current={selected ? "true" : undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group flex h-11 cursor-default items-center gap-1.5 border-b border-border/60 pr-1 text-sm",
        selected ? "bg-accent" : "hover:bg-accent/50",
        isDragging && "relative z-10 opacity-80 shadow-lg",
        entry.type === "placeholder" && "border-y border-border bg-panel-header",
      )}
      onClick={(e) => {
        selectScheduleEntry(entry);
        if (e.target instanceof HTMLElement && !e.target.closest("button")) e.currentTarget.focus({ preventScroll: true });
      }}
      data-testid="schedule-entry"
    >
      <span className={cn("h-full w-0.5 shrink-0", isLive ? "bg-live" : selected ? "bg-primary" : "bg-transparent")} />
      <button {...attributes} {...listeners} className="cursor-grab text-muted-foreground/50 hover:text-foreground" aria-label="Drag to reorder">
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      <span className="w-4 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">{index + 1}</span>
      {entry.type === "song" ? (
        <Music className="h-3.5 w-3.5 shrink-0 text-primary" />
      ) : entry.type === "presentation" ? (
        <Presentation className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : entry.type === "countdown" ? (
        <Timer className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : entry.type === "placeholder" ? (
        <ListMinus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : (
        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      )}
      <div className="min-w-0 flex-1">
        <div className={cn("truncate leading-tight", entry.type === "placeholder" && "text-xs font-semibold uppercase")}>{entryTitle(entry, revisions)}</div>
        <div className="truncate text-[11px] leading-tight text-muted-foreground">
          {entry.type === "placeholder" ? (
            "Placeholder"
          ) : (
            <>
              {entry.type === "song" ? (musicLabel ? `${musicLabel} · rev ${rev?.rev ?? "?"}` : `Song · rev ${rev?.rev ?? "?"}`) : entry.type === "presentation" ? "Presentation" : entry.type === "countdown" ? "Countdown" : "Text"} · {count} slides
            </>
          )}
        </div>
      </div>
      {outdated && (
        <button
          title="A newer version of this song exists. Click to update."
          className="flex items-center gap-0.5 rounded-sm bg-preview/15 px-1 text-[10px] font-medium text-preview"
          onClick={(e) => {
            e.stopPropagation();
            updateEntryToLatest(entry.id);
          }}
        >
          <ArrowUpCircle className="h-3 w-3" /> Update
        </button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
          <Button size="icon" variant="ghost" className="h-6 w-6 opacity-60 group-hover:opacity-100" aria-label="Entry actions">
            <MoreHorizontal className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          {entry.type === "text" && <DropdownMenuItem onClick={onEditText}>Edit text</DropdownMenuItem>}
          {entry.type === "countdown" && <DropdownMenuItem onClick={onEditCountdown}>Edit countdown</DropdownMenuItem>}
          {entry.type === "placeholder" && <DropdownMenuItem onClick={onEditPlaceholder}>Rename placeholder</DropdownMenuItem>}
          {outdated && <DropdownMenuItem onClick={() => updateEntryToLatest(entry.id)}>Update to latest version</DropdownMenuItem>}
          <DropdownMenuItem onClick={() => duplicateEntry(entry.id)}>
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={remove}>
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
