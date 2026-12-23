import { useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Plus, Printer, Redo2, Save, Trash2, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ShortcutTooltip, modKey } from "@/components/ui/shortcut-tooltip";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PanelHeader } from "@/components/app/AppShell";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { emptyHistory, pushHistory, redoHistory, undoHistory, type HistoryStack } from "@/domain/history";
import { uid } from "@/domain/id";
import { resolveAudienceStyle } from "@/domain/settings";
import { SECTION_TYPES, type Section, type SectionType, type Slide, type SongContent } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { PrintDialog } from "@/components/print/PrintDialog";
import { hasChords, stripChords } from "@/domain/music/chordpro";
import { KEY_OPTIONS } from "@/domain/music/transpose";
import { ArrangementsEditor } from "./ArrangementsEditor";
import { useLibrary } from "@/state/library";
import { connectSongFolder, deleteSongFile, saveSongFile } from "@/state/songFiles";

export const EMPTY_SONG: SongContent = {
  title: "",
  artist: "",
  key: "",
  language: "English",
  tags: [],
  notes: "",
  sections: [{ id: "sec_new", type: "verse", label: "Verse 1", slides: [{ id: "sl_new", text: "" }] }],
};

function move<T>(arr: T[], from: number, to: number): T[] {
  if (to < 0 || to >= arr.length) return arr;
  const next = [...arr];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/** Edits a draft; saving creates a new revision (or a new song). Content is passed in, not read from the store. */
export function SongEditor({
  songId,
  initial,
  revLabel,
  targetFolderId,
  onSaved,
  onCancel,
  cancelLabel,
}: {
  songId: string | null;
  initial: SongContent;
  revLabel: string;
  targetFolderId?: string | undefined;
  onSaved?: (id: string) => void;
  onCancel?: () => void;
  cancelLabel?: string;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const settings = useLibrary((s) => s.settings);
  const [draft, setDraft] = useState<SongContent>(initial);
  const [tagsText, setTagsText] = useState(initial.tags.join(", "));
  const [history, setHistory] = useState<HistoryStack<{ draft: SongContent; tagsText: string }>>(() => emptyHistory());
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const [sel, setSel] = useState<{ s: number; i: number }>({ s: 0, i: 0 });
  const [dirty, setDirty] = useState(false);
  const [previewChords, setPreviewChords] = useState(true);
  const [printOpen, setPrintOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const recordUndoSnapshot = useCallback(
    (snapshot: { draft: SongContent; tagsText: string }, coalesceKey?: string) => {
      const now = Date.now();
      const prev = lastCoalesceRef.current;
      if (coalesceKey && prev && prev.key === coalesceKey && now - prev.at < 700) {
        lastCoalesceRef.current = { key: coalesceKey, at: now };
        return;
      }
      lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
      setHistory((h) => pushHistory(h, snapshot));
    },
    [],
  );

  const update = (fn: (d: SongContent) => SongContent, coalesceKey?: string) => {
    recordUndoSnapshot({ draft, tagsText }, coalesceKey);
    setDraft((d) => fn(d));
    setDirty(true);
  };
  const updateTags = (nextTags: string) => {
    recordUndoSnapshot({ draft, tagsText }, "tags");
    setTagsText(nextTags);
    setDirty(true);
  };
  const updateSection = (si: number, fn: (s: Section) => Section, coalesceKey?: string) =>
    update((d) => ({ ...d, sections: d.sections.map((s, i) => (i === si ? fn(s) : s)) }), coalesceKey);
  const updateSlide = (si: number, li: number, patch: Partial<Slide>, coalesceKey?: string) =>
    updateSection(si, (s) => ({ ...s, slides: s.slides.map((sl, i) => (i === li ? { ...sl, ...patch } : sl)) }), coalesceKey);

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const handleUndo = useCallback(() => {
    const res = undoHistory(history, { draft, tagsText });
    if (!res) return;
    lastCoalesceRef.current = null;
    setHistory(res.stack);
    setDraft(res.next.draft);
    setTagsText(res.next.tagsText);
    setDirty(true);
  }, [history, draft, tagsText]);

  const handleRedo = useCallback(() => {
    const res = redoHistory(history, { draft, tagsText });
    if (!res) return;
    lastCoalesceRef.current = null;
    setHistory(res.stack);
    setDraft(res.next.draft);
    setTagsText(res.next.tagsText);
    setDirty(true);
  }, [history, draft, tagsText]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const m = e.ctrlKey || e.metaKey;
      if (!m) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        if (history.past.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((k === "z" && e.shiftKey) || (k === "y" && !e.shiftKey)) {
        if (history.future.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [history.past.length, history.future.length, handleUndo, handleRedo]);

  const save = async () => {
    const content: SongContent = { ...draft, title: draft.title.trim() || "Untitled", tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean) };
    setSaving(true);
    try {
      if (!useLibrary.getState().songFolder) await connectSongFolder();
      if (!useLibrary.getState().songFolder) return;
      const song = await saveSongFile(songId, content, targetFolderId);
      toast.success(songId ? `Saved .ll file as revision ${song.latestRev}. Scheduled versions stay unchanged.` : "Song saved to folder");
      setDirty(false);
      if (!songId) onSaved?.(song.id);
    } catch (error) { toast.error(error instanceof Error ? error.message : String(error)); }
    finally { setSaving(false); }
  };

  const remove = async () => {
    if (!songId) return;
    try { await deleteSongFile(songId); await navigate({ to: "/library" }); }
    catch (error) { toast.error(error instanceof Error ? error.message : String(error)); }
  };

  const selected = draft.sections[sel.s]?.slides[sel.i];

  return (
    <div className="flex h-full flex-col" data-song-editor="true">
      <PanelHeader title={`Song editor — ${draft.title || t("library.newSong")} · ${revLabel}${dirty ? " · unsaved" : ""}`}>
        <ShortcutTooltip label={t("menu.undo")} shortcut={`${modKey()}Z`}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            aria-label={t("menu.undo")}
            disabled={!canUndo}
            onClick={handleUndo}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
        </ShortcutTooltip>
        <ShortcutTooltip label={t("menu.redo")} shortcut={`${modKey()}⇧Z`}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            aria-label={t("menu.redo")}
            disabled={!canRedo}
            onClick={handleRedo}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </ShortcutTooltip>
        {songId && (
          <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-3.5 w-3.5" /> {t("editor.deleteSong")}
          </Button>
        )}
        <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => setPrintOpen(true)}>
          <Printer className="h-3.5 w-3.5" /> {t("editor.print")}
        </Button>
        <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => (onCancel ? onCancel() : void navigate({ to: "/library" }))}>
          <X className="h-3.5 w-3.5" /> {cancelLabel ?? t("editor.close")}
        </Button>
        <Button size="sm" className="h-6 gap-1 px-2 text-xs" onClick={() => void save()} disabled={saving || (!dirty && !!songId)}>
          <Save className="h-3.5 w-3.5" /> {t("editor.save")}
        </Button>
      </PanelHeader>
      <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)_380px] xl:grid-cols-[280px_minmax(0,1fr)_420px]">
        <div className="space-y-3 overflow-y-auto border-r border-border bg-panel p-3">
          <div className="border-b border-border pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("editor.songDetails")}
          </div>
          <Field label={t("editor.title")} id="f-title" value={draft.title} onChange={(v) => update((d) => ({ ...d, title: v }), "title")} />
          <Field label={t("editor.artist")} id="f-artist" value={draft.artist} onChange={(v) => update((d) => ({ ...d, artist: v }), "artist")} />
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="f-key" className="text-xs text-muted-foreground">{t("editor.originalKey")}</Label>
              <Select value={draft.key || "__none"} onValueChange={(v) => update((d) => ({ ...d, key: v === "__none" ? "" : v }))}>
                <SelectTrigger id="f-key" className="h-8 font-mono"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">—</SelectItem>
                  {draft.key && !KEY_OPTIONS.includes(draft.key) && <SelectItem value={draft.key}>{draft.key}</SelectItem>}
                  {KEY_OPTIONS.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="f-bpm" className="text-xs text-muted-foreground">BPM</Label>
              <Input
                id="f-bpm"
                type="number"
                min={20}
                max={300}
                value={draft.bpm ?? ""}
                onChange={(e) =>
                  update((d) => {
                    const { bpm: _b, ...rest } = d;
                    const n = Number(e.target.value);
                    return n > 0 ? { ...rest, bpm: Math.round(n) } : rest;
                  })
                }
                className="h-8"
              />
            </div>
          </div>
          <Field label={t("editor.language")} id="f-lang" value={draft.language} onChange={(v) => update((d) => ({ ...d, language: v }), "lang")} />
          <Field label={t("editor.tags")} id="f-tags" value={tagsText} onChange={updateTags} />
          <div className="space-y-1">
            <Label htmlFor="f-notes" className="text-xs text-muted-foreground">{t("editor.notes")}</Label>
            <Textarea id="f-notes" rows={4} value={draft.notes} onChange={(e) => update((d) => ({ ...d, notes: e.target.value }), "notes")} className="text-xs" />
          </div>
          <ArrangementsEditor content={draft} onChange={(arrangements) => update((d) => ({ ...d, arrangements }))} />
        </div>

        <div className="min-h-0 overflow-y-auto bg-well p-3">
          {draft.sections.map((section, si) => (
            <div key={section.id} className="mb-3 border border-border bg-panel">
              <div className="flex items-center gap-1.5 border-b border-border bg-panel-header px-2 py-1">
                <Select value={section.type} onValueChange={(v) => updateSection(si, (s) => ({ ...s, type: v as SectionType }))}>
                  <SelectTrigger className="h-6 w-28 text-xs" aria-label="Section type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SECTION_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Input aria-label="Section label" value={section.label} onChange={(e) => updateSection(si, (s) => ({ ...s, label: e.target.value }), `sec-label:${section.id}`)} className="h-6 w-40 text-xs" />
                <div className="ml-auto flex">
                  <IconBtn label="Move section up" onClick={() => update((d) => ({ ...d, sections: move(d.sections, si, si - 1) }))}><ArrowUp /></IconBtn>
                  <IconBtn label="Move section down" onClick={() => update((d) => ({ ...d, sections: move(d.sections, si, si + 1) }))}><ArrowDown /></IconBtn>
                  <IconBtn label="Remove section" onClick={() =>
                    update((d) => ({
                      ...d,
                      sections: d.sections.filter((_, i) => i !== si),
                      ...(d.arrangements ? { arrangements: d.arrangements.map((a) => ({ ...a, sectionIds: a.sectionIds.filter((id) => id !== section.id) })) } : {}),
                    }))
                  }><Trash2 /></IconBtn>
                </div>
              </div>
              {section.slides.map((slide, li) => (
                <div
                  key={slide.id}
                  className={cn("grid grid-cols-[minmax(0,1fr)_200px_auto] gap-2 border-b border-border/60 p-2", sel.s === si && sel.i === li && "bg-accent/40")}
                  onFocusCapture={() => setSel({ s: si, i: li })}
                >
                  <Textarea aria-label="Slide text" placeholder="[G]Amazing [C]grace, how [G]sweet the sound" rows={Math.max(2, slide.text.split("\n").length)} value={slide.text} onChange={(e) => updateSlide(si, li, { text: e.target.value }, `sl-text:${slide.id}`)} className="resize-none font-mono text-sm" />
                  <div className="space-y-1">
                    {slide.chords !== undefined && (
                      <Input aria-label="Chord line (old format)" title="Old separate chord line. New chords go inline in the text, e.g. [G]Amazing" placeholder="Chord line (old format)" value={slide.chords} onChange={(e) => updateSlide(si, li, { chords: e.target.value }, `sl-chords:${slide.id}`)} className="h-7 font-mono text-xs" />
                    )}
                    <Input aria-label="Stage note" placeholder="Stage note" value={slide.stageNotes ?? ""} onChange={(e) => updateSlide(si, li, { stageNotes: e.target.value }, `sl-note:${slide.id}`)} className="h-7 text-xs" />
                  </div>
                  <div className="flex flex-col">
                    <IconBtn label="Move slide up" onClick={() => updateSection(si, (s) => ({ ...s, slides: move(s.slides, li, li - 1) }))}><ArrowUp /></IconBtn>
                    <IconBtn label="Move slide down" onClick={() => updateSection(si, (s) => ({ ...s, slides: move(s.slides, li, li + 1) }))}><ArrowDown /></IconBtn>
                    <IconBtn label="Remove slide" onClick={() => updateSection(si, (s) => ({ ...s, slides: s.slides.filter((_, i) => i !== li) }))}><Trash2 /></IconBtn>
                  </div>
                </div>
              ))}
              <button className="flex w-full items-center gap-1 px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground" onClick={() => updateSection(si, (s) => ({ ...s, slides: [...s.slides, { id: uid("sl"), text: "" }] }))}>
                <Plus className="h-3 w-3" /> {t("editor.addSlide")}
              </button>
            </div>
          ))}
          <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs" onClick={() => update((d) => ({ ...d, sections: [...d.sections, { id: uid("sec"), type: "verse", label: `Verse ${d.sections.filter((s) => s.type === "verse").length + 1}`, slides: [{ id: uid("sl"), text: "" }] }] }))}>
            <Plus className="h-3.5 w-3.5" /> {t("editor.addSection")}
          </Button>
        </div>

        <div className="space-y-2 overflow-y-auto border-l border-border bg-panel p-3">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("import.preview")} — {draft.sections[sel.s]?.label ?? ""}</div>
          <ScaledCanvas className="aspect-video w-full border border-border">
            <AudienceSlide
              slide={selected ? { text: stripChords(selected.text), index: draft.sections.slice(0, sel.s).reduce((count, section) => count + section.slides.length, 0) + sel.i, sectionType: draft.sections[sel.s]?.type ?? "custom", sectionLabel: draft.sections[sel.s]?.label ?? "", ...(hasChords(selected.text) ? { chordText: selected.text } : {}) } : null}
              title={draft.title}
              style={{ ...resolveAudienceStyle(settings), showChords: previewChords }}
            />
          </ScaledCanvas>
          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{t("editor.showChordsPreview")}</span>
            <Switch checked={previewChords} onCheckedChange={setPreviewChords} aria-label={t("editor.showChordsPreview")} />
          </label>
          <p className="text-[11px] text-muted-foreground">
            Uses the audience output settings. Write chords in ChordPro form right before the syllable: <code className="font-mono">[G]Amazing [C]grace</code>. Whether chords appear on the audience or stage display is set per display in Settings.
          </p>
        </div>
      </div>
      <PrintDialog content={draft} open={printOpen} onOpenChange={setPrintOpen} />
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete song file?</AlertDialogTitle><AlertDialogDescription>The .ll file will be deleted from the connected folder. Scheduled versions will be kept.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel><AlertDialogAction onClick={() => void remove()}>{t("common.delete")}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Field({ label, id, value, onChange }: { label: string; id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-8" />
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="flex h-6 w-6 items-center justify-center text-muted-foreground hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5">
      {children}
    </button>
  );
}
