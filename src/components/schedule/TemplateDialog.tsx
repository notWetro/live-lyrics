import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Copy, FileText, ImagePlus, Images, ListMinus, Music, Plus, Presentation, Timer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uid } from "@/domain/id";
import { entryTitle } from "@/domain/slides";
import type { PresentationEntry, ScheduleEntry, ScheduleTemplate, ScheduleTemplateItem } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { services } from "@/services";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { removePresentationIfUnused, renderImageFiles, savePresentation } from "@/state/presentations";

function EntryKindIcon({ entry }: { entry: ScheduleEntry }) {
  if (entry.type === "song") return <Music className="h-3.5 w-3.5 shrink-0 text-primary" />;
  if (entry.type === "presentation") {
    return entry.kind === "slideshow" ? (
      <Images className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
    ) : (
      <Presentation className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
    );
  }
  if (entry.type === "countdown") return <Timer className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
  if (entry.type === "placeholder") return <ListMinus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
  return <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
}

export function TemplateDialog({
  open,
  onOpenChange,
  seedFromActive = false,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** When true, starts a new template pre-filled with the active schedule's entries. */
  seedFromActive?: boolean;
  onSaved?: (templateId: string) => void;
}) {
  const { t } = useT();
  const templatesMap = useLibrary((s) => s.templates);
  const revisions = useLibrary((s) => s.revisions);
  const activeSchedule = useActiveSchedule();
  const templates = Object.values(templatesMap).sort((a, b) => b.updatedAt - a.updatedAt);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [items, setItems] = useState<ScheduleTemplateItem[]>([]);
  const [busy, setBusy] = useState(false);

  const loadFromSchedule = () => {
    if (!activeSchedule) return;
    setName((prev) => prev.trim() || `${activeSchedule.name} (Vorlage)`);
    setItems(
      activeSchedule.entries.map((entry) => ({
        id: uid("titem"),
        position: "before",
        entry: { ...entry },
      })),
    );
  };

  useEffect(() => {
    if (!open) return;
    setBusy(false);
    if (seedFromActive && activeSchedule) {
      setEditingId(null);
      setName(`${activeSchedule.name} (Vorlage)`);
      setItems(
        activeSchedule.entries.map((entry) => ({
          id: uid("titem"),
          position: "before",
          entry: { ...entry },
        })),
      );
      return;
    }
    const first = templates[0];
    if (first) {
      setEditingId(first.id);
      setName(first.name);
      setItems(first.items);
    } else {
      setEditingId(null);
      setName("Sonntagsgottesdienst");
      setItems([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seedFromActive]);

  const startNewBlank = () => {
    setEditingId(null);
    setName("New template");
    setItems([]);
  };

  const selectTemplate = (tpl: ScheduleTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setItems(tpl.items);
  };

  const addSlideshowSlot = async (withImages: boolean) => {
    let presentationId = uid("pres");
    let pageCount = 0;
    if (withImages) {
      const files = await services.files.pickBinaryFiles([".png", ".jpg", ".jpeg", ".webp"]);
      if (files.length === 0) return;
      setBusy(true);
      try {
        const pages = await renderImageFiles(files);
        const meta = await savePresentation("Slideshow", pages);
        presentationId = meta.id;
        pageCount = meta.pageCount;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not read images.");
        setBusy(false);
        return;
      } finally {
        setBusy(false);
      }
    }
    const entry: PresentationEntry = {
      id: uid("ent"),
      type: "presentation",
      kind: "slideshow",
      title: "Infos / Slideshow",
      presentationId,
      pageCount,
      autoAdvance: { enabled: true, intervalSeconds: 5, loop: true },
    };
    setItems((prev) => [...prev, { id: uid("titem"), position: "before", entry }]);
  };

  const togglePosition = (id: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, position: it.position === "before" ? "after" : "before" } : it)),
    );
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      if (item) next.splice(target, 0, item);
      return next;
    });
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const save = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const now = Date.now();
    const existing = editingId ? templatesMap[editingId] : undefined;
    const id = existing?.id ?? uid("tpl");
    const template: ScheduleTemplate = {
      id,
      name: cleanName,
      items,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    useLibrary.getState().saveTemplate(template);
    setEditingId(id);
    toast.success(`Saved template “${cleanName}”`);
    onSaved?.(id);
    onOpenChange(false);
  };

  const removeTemplate = async (tpl: ScheduleTemplate) => {
    useLibrary.getState().deleteTemplate(tpl.id);
    for (const item of tpl.items) {
      if (item.entry.type === "presentation") {
        await removePresentationIfUnused(item.entry.presentationId);
      }
    }
    toast.success(`Deleted template “${tpl.name}”`);
    if (editingId === tpl.id) {
      startNewBlank();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">{t("dialog.templates")}</DialogTitle>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-[180px_minmax(0,1fr)] gap-3 overflow-hidden">
          <div className="flex min-h-0 flex-col gap-1.5 border-r border-border pr-2.5">
            <Button type="button" size="sm" variant="secondary" className="h-7 gap-1 text-xs" onClick={startNewBlank}>
              <Plus className="h-3.5 w-3.5" /> New template
            </Button>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {templates.length === 0 ? (
                <p className="p-2 text-[11px] text-muted-foreground">No templates saved yet.</p>
              ) : (
                templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className={cn(
                      "group flex items-center gap-1 rounded-sm px-2 py-1.5 text-xs",
                      editingId === tpl.id ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                    )}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left"
                      onClick={() => selectTemplate(tpl)}
                    >
                      {tpl.name}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete template ${tpl.name}`}
                      className="opacity-60 hover:text-destructive hover:opacity-100"
                      onClick={() => void removeTemplate(tpl)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-col gap-2.5 overflow-hidden text-xs">
            <div className="space-y-1">
              <Label htmlFor="tpl-name" className="text-xs">Template name</Label>
              <Input
                id="tpl-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sonntagsgottesdienst"
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeSchedule && (
                <Button type="button" size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={loadFromSchedule}>
                  <Copy className="h-3 w-3" /> Copy active schedule ({activeSchedule.entries.length})
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-[11px]"
                disabled={busy}
                onClick={() => void addSlideshowSlot(false)}
              >
                <Images className="h-3 w-3" /> + Slideshow slot
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-[11px]"
                disabled={busy}
                onClick={() => void addSlideshowSlot(true)}
              >
                <ImagePlus className="h-3 w-3" /> + Slideshow with images…
              </Button>
            </div>

            <div className="min-h-[160px] flex-1 overflow-y-auto rounded-sm border border-border">
              {items.length === 0 ? (
                <div className="flex h-36 items-center justify-center p-4 text-center text-[11px] text-muted-foreground">
                  Copy entries from your active schedule (e.g. countdowns, slideshows, dividers) or add a slideshow slot for ChurchTools event images.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {items.map((item, idx) => (
                    <div key={item.id} className="flex items-center gap-2 px-2 py-1.5">
                      <EntryKindIcon entry={item.entry} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{entryTitle(item.entry, revisions)}</div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {item.entry.type === "presentation" && item.entry.kind === "slideshow"
                            ? `Slideshow · ${item.entry.pageCount} base ${item.entry.pageCount === 1 ? "image" : "images"}${item.entry.autoAdvance?.enabled ? ` · Auto ${item.entry.autoAdvance.intervalSeconds}s` : ""}`
                            : item.entry.type}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={item.position === "before" ? "secondary" : "outline"}
                        className="h-6 px-2 text-[10px]"
                        title="Click to switch between before and after ChurchTools agenda"
                        onClick={() => togglePosition(item.id)}
                      >
                        {item.position === "before" ? "Before agenda" : "After agenda"}
                      </Button>
                      <button
                        type="button"
                        aria-label={`Move ${entryTitle(item.entry, revisions)} up`}
                        disabled={idx === 0}
                        className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                        onClick={() => moveItem(idx, -1)}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${entryTitle(item.entry, revisions)} down`}
                        disabled={idx === items.length - 1}
                        className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                        onClick={() => moveItem(idx, 1)}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${entryTitle(item.entry, revisions)}`}
                        className="p-0.5 text-muted-foreground hover:text-destructive"
                        onClick={() => removeItem(item.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="button" size="sm" disabled={!name.trim() || busy} onClick={save}>
            Save template
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
