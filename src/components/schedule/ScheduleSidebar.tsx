import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpCircle, Ban, ChevronDown, Copy, FileText, GripVertical, Image as ImageIcon, Images, MoreHorizontal, Music, Pencil, Plus, Presentation, Search, Trash2, Type, ListMinus, BookOpen, Timer, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ShortcutTooltip, modKey } from "@/components/ui/shortcut-tooltip";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PanelHeader } from "@/components/app/AppShell";
import { entryMusic, entrySlides, entryTitle, normalizeSectionColor, SECTION_COLORS } from "@/domain/slides";
import { isOutdated } from "@/domain/songs";
import type { CountdownEntry, PlaceholderEntry, PresentationEntry, ScheduleEntry } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { services, type DroppedFile } from "@/services";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { useUi } from "@/state/ui";
import { importPresentationFile, removePresentationIfUnused } from "@/state/presentations";
import { handleDroppedScheduleFiles } from "@/state/scheduleDrop";
import { checkSongFile } from "@/state/songFiles";
import { AddSongDialog } from "./AddSongDialog";
import { TextEntryDialog } from "./TextEntryDialog";
import { ScheduleMenu } from "./ScheduleMenu";
import { PlaceholderDialog } from "./PlaceholderDialog";
import { BibleDialog } from "./BibleDialog";
import { CountdownDialog } from "./CountdownDialog";
import { SlideshowDialog } from "./SlideshowDialog";

function selectScheduleEntry(entry: ScheduleEntry) {
  useLive.getState().selectEntry(entry.id);
  if (entry.type === "song") void checkSongFile(entry.songId).then((changed) => {
    if (changed) toast.info("Song file changed. Click Update to use the newer version in this schedule.");
  }).catch((e: unknown) => toast.error(e instanceof Error ? e.message : String(e)));
}

export function ScheduleSidebar() {
  const { t } = useT();
  const navigate = useNavigate();
  const schedule = useActiveSchedule();
  const moveEntry = useLibrary((s) => s.moveEntry);
  const [addSong, setAddSong] = useState(false);
  const [textEdit, setTextEdit] = useState<{ open: boolean; entry?: ScheduleEntry }>({ open: false });
  const [bibleOpen, setBibleOpen] = useState(false);
  const [placeholder, setPlaceholder] = useState<{ open: boolean; entry?: PlaceholderEntry }>({ open: false });
  const [countdown, setCountdown] = useState<{ open: boolean; entry?: CountdownEntry }>({ open: false });
  const [slideshow, setSlideshow] = useState<{ open: boolean; entry?: PresentationEntry }>({ open: false });
  const [draggingFiles, setDraggingFiles] = useState(false);
  const dragDepth = useRef(0);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const openSong = async (songId: string) => {
    try {
      await checkSongFile(songId);
      await navigate({ to: "/library/$songId", params: { songId } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    return services.files?.onFileDrop?.({
      onHover: (active) => {
        if (active && document.querySelector('[role="dialog"]')) return;
        setDraggingFiles(active);
      },
      onDrop: (files) => {
        setDraggingFiles(false);
        if (document.querySelector('[role="dialog"]')) return;
        void handleDroppedScheduleFiles(files);
      },
    });
  }, []);

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDraggingFiles(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDraggingFiles(false);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDraggingFiles(false);
    const list = Array.from(e.dataTransfer.files);
    if (list.length === 0) return;
    const dropped: DroppedFile[] = list.map((f) => ({
      name: f.name,
      readBinary: () => f.arrayBuffer(),
      readText: () => f.text(),
    }));
    void handleDroppedScheduleFiles(dropped);
  };

  const onDragEnd = (e: DragEndEvent) => {
    if (!schedule || !e.over || e.active.id === e.over.id) return;
    const from = schedule.entries.findIndex((x) => x.id === e.active.id);
    const to = schedule.entries.findIndex((x) => x.id === e.over?.id);
    if (from >= 0 && to >= 0) moveEntry(from, to);
  };

  return (
    <aside
      className="relative flex h-full min-h-0 flex-col border-r border-border bg-panel"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <PanelHeader title={t("schedule.title")}>
        <ShortcutTooltip label={t("quickSearch.title")} shortcut={`${modKey()}K`}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            aria-label={t("quickSearch.title")}
            disabled={!schedule}
            onClick={() => useUi.getState().set({ quickSearchOpen: true })}
          >
            <Search className="h-3.5 w-3.5" />
          </Button>
        </ShortcutTooltip>
        <ScheduleMenu />
      </PanelHeader>
      <div className="flex items-center gap-1 border-b border-border p-1.5">
        <Button size="sm" className="h-7 flex-1 gap-1 text-xs" onClick={() => setAddSong(true)} disabled={!schedule}>
          <Plus className="h-3.5 w-3.5" /> {t("schedule.song")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => setPlaceholder({ open: true })}
          disabled={!schedule}
          title="Add section divider to structure the schedule"
        >
          <ListMinus className="h-3.5 w-3.5" /> {t("schedule.section")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="secondary" className="h-7 gap-1 px-2 text-xs" disabled={!schedule} aria-label="Add other schedule item">
              <Plus className="h-3.5 w-3.5" /> {t("schedule.more")} <ChevronDown className="h-3 w-3 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={() => setBibleOpen(true)}>
              <BookOpen className="h-3.5 w-3.5" /> {t("schedule.biblePassage")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTextEdit({ open: true })}>
              <Type className="h-3.5 w-3.5" /> {t("schedule.textSlide")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void importPresentationFile()}>
              <ImageIcon className="h-3.5 w-3.5" /> {t("schedule.presentationImage")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setSlideshow({ open: true })}>
              <Images className="h-3.5 w-3.5" /> {t("schedule.imageSlideshow")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setCountdown({ open: true })}>
              <Timer className="h-3.5 w-3.5" /> {t("schedule.countdownTimer")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!schedule ? (
          <p className="p-3 text-xs text-muted-foreground">{t("schedule.none")}</p>
        ) : schedule.entries.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground">{t("schedule.empty")}</p>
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
                  <EntryRow
                    key={entry.id}
                    entry={entry}
                    index={i}
                    onEditSong={() => { if (entry.type === "song") void openSong(entry.songId); }}
                    onEditText={() => setTextEdit({ open: true, entry })}
                    onEditPlaceholder={() => { if (entry.type === "placeholder") setPlaceholder({ open: true, entry }); }}
                    onEditCountdown={() => { if (entry.type === "countdown") setCountdown({ open: true, entry }); }}
                    onEditSlideshow={() => { if (entry.type === "presentation" && entry.kind === "slideshow") setSlideshow({ open: true, entry }); }}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>
      {draggingFiles && (
        <div
          data-testid="schedule-drop-overlay"
          className="pointer-events-none absolute inset-1.5 z-30 flex flex-col items-center justify-center gap-1.5 rounded-md border-2 border-dashed border-primary bg-panel/95 p-4 text-center"
        >
          <Upload className="h-6 w-6 text-primary" />
          <div className="text-xs font-semibold">{t("schedule.dropTitle")}</div>
          <div className="text-[11px] text-muted-foreground">PDF · PPTX · PNG/JPG · .ll · .sng · .txt</div>
        </div>
      )}
      <AddSongDialog open={addSong} onOpenChange={setAddSong} />
      <TextEntryDialog open={textEdit.open} entry={textEdit.entry} onOpenChange={(open) => setTextEdit({ open })} />
      <BibleDialog open={bibleOpen} onOpenChange={setBibleOpen} />
      <PlaceholderDialog open={placeholder.open} entry={placeholder.entry} onOpenChange={(open) => setPlaceholder({ open })} />
      <CountdownDialog open={countdown.open} entry={countdown.entry} onOpenChange={(open) => setCountdown({ open })} />
      <SlideshowDialog open={slideshow.open} entry={slideshow.entry} onOpenChange={(open) => setSlideshow({ open })} />
    </aside>
  );
}

function EntryMenuItems({
  Item,
  Separator,
  entry,
  outdated,
  onEditSong,
  onEditText,
  onEditCountdown,
  onEditPlaceholder,
  onEditSlideshow,
  onSetPlaceholderColor,
  onUpdate,
  onDuplicate,
  onRemove,
}: {
  Item: ComponentType<{ className?: string; onClick?: () => void; children?: ReactNode }>;
  Separator: ComponentType;
  entry: ScheduleEntry;
  outdated: boolean;
  onEditSong: () => void;
  onEditText: () => void;
  onEditCountdown: () => void;
  onEditPlaceholder: () => void;
  onEditSlideshow: () => void;
  onSetPlaceholderColor: (color?: string) => void;
  onUpdate: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const sectionColor = entry.type === "placeholder" ? normalizeSectionColor(entry.color) : undefined;
  return (
    <>
      {entry.type === "song" && (
        <Item onClick={onEditSong}>
          <Pencil className="h-3.5 w-3.5" /> {t("schedule.editSong")}
        </Item>
      )}
      {entry.type === "presentation" && entry.kind === "slideshow" && (
        <Item onClick={onEditSlideshow}>
          <Pencil className="h-3.5 w-3.5" /> {t("schedule.editSlideshow")}
        </Item>
      )}
      {entry.type === "text" && <Item onClick={onEditText}>{t("schedule.editText")}</Item>}
      {entry.type === "countdown" && <Item onClick={onEditCountdown}>{t("schedule.editCountdown")}</Item>}
      {entry.type === "placeholder" && (
        <>
          <Item onClick={onEditPlaceholder}>
            <Pencil className="h-3.5 w-3.5" /> {t("schedule.editSection")}
          </Item>
          <div className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{t("schedule.color")}</div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Clear section color"
                title="No color"
                onClick={() => onSetPlaceholderColor(undefined)}
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full border border-border bg-panel-header text-muted-foreground hover:scale-110",
                  !sectionColor && "ring-1 ring-primary ring-offset-1 ring-offset-popover",
                )}
              >
                <Ban className="h-2.5 w-2.5" />
              </button>
              {SECTION_COLORS.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  aria-label={`Set section color ${swatch.label}`}
                  title={swatch.label}
                  onClick={() => onSetPlaceholderColor(swatch.value)}
                  style={{ backgroundColor: swatch.value }}
                  className={cn(
                    "h-4 w-4 rounded-full transition-transform hover:scale-110",
                    sectionColor === swatch.value && "ring-1 ring-foreground ring-offset-1 ring-offset-popover",
                  )}
                />
              ))}
            </div>
          </div>
          <Separator />
        </>
      )}
      {outdated && <Item onClick={onUpdate}>{t("schedule.updateLatest")}</Item>}
      <Item onClick={onDuplicate}>
        <Copy className="h-3.5 w-3.5" /> {t("menu.duplicate")}
      </Item>
      <Separator />
      <Item className="text-destructive focus:text-destructive" onClick={onRemove}>
        <Trash2 className="h-3.5 w-3.5" /> {t("schedule.remove")}
      </Item>
    </>
  );
}

function EntryRow({
  entry,
  index,
  onEditSong,
  onEditText,
  onEditPlaceholder,
  onEditCountdown,
  onEditSlideshow,
}: {
  entry: ScheduleEntry;
  index: number;
  onEditSong: () => void;
  onEditText: () => void;
  onEditPlaceholder: () => void;
  onEditCountdown: () => void;
  onEditSlideshow: () => void;
}) {
  const revisions = useLibrary((s) => s.revisions);
  const songs = useLibrary((s) => s.songs);
  const { removeEntry, duplicateEntry, updateEntry, updateEntryToLatest } = useLibrary.getState();
  const selected = useLive((s) => s.selectedEntryId === entry.id);
  const isLive = useLive((s) => !s.cleared && s.liveEntryId === entry.id);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  const outdated = entry.type === "song" && isOutdated(entry.revisionId, songs[entry.songId]);
  const rev = entry.type === "song" ? revisions[entry.revisionId] : undefined;
  const count = entrySlides(entry, revisions).length;
  const music = entryMusic(entry, revisions);
  const musicLabel = music ? [music.arrangement?.name, music.key, music.bpm ? `${music.bpm} BPM` : ""].filter(Boolean).join(" · ") : "";
  const sectionColor = entry.type === "placeholder" ? normalizeSectionColor(entry.color) : undefined;
  const remove = () => {
    removeEntry(entry.id);
    if (entry.type === "presentation") void removePresentationIfUnused(entry.presentationId);
  };
  const setPlaceholderColor = (color?: string) => {
    if (entry.type !== "placeholder") return;
    const normalized = normalizeSectionColor(color);
    const next = { id: entry.id, type: "placeholder" as const, title: entry.title, ...(normalized ? { color: normalized } : {}) };
    updateEntry(next);
  };
  const menuProps = {
    entry,
    outdated,
    onEditSong,
    onEditText,
    onEditCountdown,
    onEditPlaceholder,
    onEditSlideshow,
    onSetPlaceholderColor: setPlaceholderColor,
    onUpdate: () => updateEntryToLatest(entry.id),
    onDuplicate: () => duplicateEntry(entry.id),
    onRemove: remove,
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <li
          ref={setNodeRef}
          tabIndex={selected ? 0 : -1}
          aria-current={selected ? "true" : undefined}
          style={{
            transform: CSS.Transform.toString(transform),
            transition,
            ...(sectionColor
              ? {
                  backgroundColor: selected ? `${sectionColor}38` : `${sectionColor}1f`,
                  borderTopColor: `${sectionColor}55`,
                  borderBottomColor: `${sectionColor}55`,
                }
              : {}),
          }}
          className={cn(
            "group flex cursor-default items-center gap-1.5 border-b border-border/60 pr-1 text-sm",
            entry.type === "placeholder" ? "h-9 border-y border-border bg-panel-header" : "h-11",
            selected && !sectionColor && "bg-accent",
            !selected && !sectionColor && "hover:bg-accent/50",
            isDragging && "relative z-10 opacity-80 shadow-lg",
          )}
          onClick={(e) => {
            selectScheduleEntry(entry);
            if (e.target instanceof HTMLElement && !e.target.closest("button")) e.currentTarget.focus({ preventScroll: true });
          }}
          data-testid="schedule-entry"
        >
          <span
            className={cn(
              "h-full shrink-0",
              sectionColor ? "w-1.5" : "w-0.5",
              !sectionColor && (isLive ? "bg-live" : selected ? "bg-primary" : "bg-transparent"),
            )}
            style={sectionColor ? { backgroundColor: sectionColor } : undefined}
          />
          <button {...attributes} {...listeners} className="cursor-grab text-muted-foreground/50 hover:text-foreground" aria-label="Drag to reorder">
            <GripVertical className="h-3.5 w-3.5" />
          </button>
          <span className="w-4 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">{index + 1}</span>
          {entry.type === "song" ? (
            <Music className="h-3.5 w-3.5 shrink-0 text-primary" />
          ) : entry.type === "presentation" ? (
            entry.kind === "slideshow" ? (
              <Images className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <Presentation className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )
          ) : entry.type === "countdown" ? (
            <Timer className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          ) : entry.type === "placeholder" ? (
            <ListMinus
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
              style={sectionColor ? { color: sectionColor } : undefined}
            />
          ) : (
            <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <div className="min-w-0 flex-1">
            <div className={cn("truncate leading-tight", entry.type === "placeholder" && "text-xs font-semibold uppercase tracking-wide")}>{entryTitle(entry, revisions)}</div>
            {entry.type !== "placeholder" && (
              <div className="truncate text-[11px] leading-tight text-muted-foreground">
                {entry.type === "song"
                  ? (musicLabel ? `${musicLabel} · rev ${rev?.rev ?? "?"}` : `Song · rev ${rev?.rev ?? "?"}`)
                  : entry.type === "presentation"
                    ? (entry.kind === "slideshow" ? "Slideshow" : count === 1 ? "Image / Slide" : "Presentation")
                    : entry.type === "countdown"
                      ? "Countdown"
                      : "Text"} · {count} {count === 1 ? "slide" : "slides"}
                {entry.type === "presentation" && entry.autoAdvance?.enabled && count > 1 && ` · Auto ${entry.autoAdvance.intervalSeconds}s`}
              </div>
            )}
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
              <EntryMenuItems Item={DropdownMenuItem} Separator={DropdownMenuSeparator} {...menuProps} />
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      </ContextMenuTrigger>
      <ContextMenuContent onClick={(e) => e.stopPropagation()}>
        <EntryMenuItems Item={ContextMenuItem} Separator={ContextMenuSeparator} {...menuProps} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
