import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { uid } from "@/domain/id";
import { newArrangement } from "@/domain/music/arrangements";
import { KEY_OPTIONS } from "@/domain/music/transpose";
import type { Arrangement, SongContent } from "@/domain/types";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

const SONG_KEY = "__song";

/** Versions of a song (e.g. "Edu", "Manu"): own section order, optional own key, BPM and description. */
export function ArrangementsEditor({ content, onChange }: { content: SongContent; onChange: (arrangements: Arrangement[]) => void }) {
  const { t } = useT();
  const list = content.arrangements ?? [];
  const [selId, setSelId] = useState<string | null>(list[0]?.id ?? null);
  const sel = list.find((a) => a.id === selId) ?? null;
  const byId = new Map(content.sections.map((s) => [s.id, s]));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const patch = (fn: (a: Arrangement) => Arrangement) => onChange(list.map((a) => (a.id === selId ? fn(a) : a)));
  const moveSec = (i: number, d: number) =>
    patch((a) => {
      const j = i + d;
      if (j < 0 || j >= a.sectionIds.length) return a;
      return { ...a, sectionIds: arrayMove(a.sectionIds, i, j) };
    });

  const add = () => {
    const a = newArrangement(content, `Version ${list.length + 1}`);
    onChange([...list, a]);
    setSelId(a.id);
  };
  const duplicate = () => {
    if (!sel) return;
    const a: Arrangement = { ...sel, id: uid("arr"), name: `${sel.name} (copy)`, sectionIds: [...sel.sectionIds] };
    onChange([...list, a]);
    setSelId(a.id);
  };
  const remove = () => {
    if (!sel) return;
    const rest = list.filter((a) => a.id !== sel.id);
    onChange(rest);
    setSelId(rest[0]?.id ?? null);
  };

  // Sections may repeat in play order, so combine index with sectionId for unique sortable IDs.
  const sortableItems = (sel?.sectionIds ?? []).map((id, i) => `${i}::${id}`);
  const onDragEnd = (e: DragEndEvent) => {
    if (!sel || !e.over || e.active.id === e.over.id) return;
    const from = sortableItems.indexOf(String(e.active.id));
    const to = sortableItems.indexOf(String(e.over.id));
    if (from >= 0 && to >= 0 && from !== to) {
      patch((a) => ({ ...a, sectionIds: arrayMove(a.sectionIds, from, to) }));
    }
  };

  return (
    <div className="space-y-2 border border-border p-2" data-testid="arrangements-editor">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t("editor.versions")}</span>
        <div className="flex gap-0.5">
          <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="New version" title="New version" onClick={add}><Plus className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Duplicate version" title="Duplicate version" onClick={duplicate} disabled={!sel}><Copy className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" aria-label="Delete version" title="Delete version" onClick={remove} disabled={!sel}><Trash2 className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
      {list.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">{t("editor.noVersions")}</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {list.map((a) => (
            <button key={a.id} onClick={() => setSelId(a.id)} className={`rounded-sm border px-1.5 py-0.5 text-[11px] ${a.id === selId ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
              {a.name || "Unnamed"}
            </button>
          ))}
        </div>
      )}
      {sel && (
        <div className="space-y-1.5">
          <Input aria-label="Version name" value={sel.name} onChange={(e) => patch((a) => ({ ...a, name: e.target.value }))} className="h-7 text-xs" />
          <Input aria-label="Version description" placeholder="Description (optional)" value={sel.description} onChange={(e) => patch((a) => ({ ...a, description: e.target.value }))} className="h-7 text-xs" />
          <div className="grid grid-cols-2 gap-1.5">
            <Select
              value={sel.key || SONG_KEY}
              onValueChange={(v) =>
                patch((a) => {
                  const { key: _k, ...rest } = a;
                  return v === SONG_KEY ? rest : { ...rest, key: v };
                })
              }
            >
              <SelectTrigger className="h-7 text-xs" aria-label="Version key"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={SONG_KEY}>Song key{content.key ? ` (${content.key})` : ""}</SelectItem>
                {KEY_OPTIONS.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input
              type="number"
              aria-label="Version BPM"
              placeholder={content.bpm ? `BPM (${content.bpm})` : "BPM"}
              value={sel.bpm ?? ""}
              onChange={(e) =>
                patch((a) => {
                  const { bpm: _b, ...rest } = a;
                  const n = Number(e.target.value);
                  return n > 0 ? { ...rest, bpm: Math.round(n) } : rest;
                })
              }
              className="h-7 text-xs"
            />
          </div>
          <div className="text-[11px] text-muted-foreground">{t("editor.playOrder")}</div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={sortableItems} strategy={verticalListSortingStrategy}>
              <ol className="border border-border/60" aria-label="Version play order">
                {sel.sectionIds.map((id, i) => (
                  <SortableSectionRow
                    key={sortableItems[i]}
                    sortId={sortableItems[i]!}
                    index={i}
                    total={sel.sectionIds.length}
                    label={byId.get(id)?.label ?? "(removed section)"}
                    onMoveUp={() => moveSec(i, -1)}
                    onMoveDown={() => moveSec(i, 1)}
                    onRemove={() => patch((a) => ({ ...a, sectionIds: a.sectionIds.filter((_, j) => j !== i) }))}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
          <Select value="" onValueChange={(v) => patch((a) => ({ ...a, sectionIds: [...a.sectionIds, v] }))}>
            <SelectTrigger className="h-7 text-xs" aria-label="Add section to version"><SelectValue placeholder="+ Add section…" /></SelectTrigger>
            <SelectContent>{content.sections.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}

function SortableSectionRow({
  sortId,
  index,
  total,
  label,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  sortId: string;
  index: number;
  total: number;
  label: string;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sortId });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex items-center gap-1 border-b border-border/40 bg-panel px-1.5 py-1 text-xs last:border-b-0",
        isDragging && "relative z-10 bg-accent opacity-85 shadow-md",
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Drag ${label} to reorder`}
        title="Drag to reorder"
        className="cursor-grab touch-none text-muted-foreground/60 hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical className="h-3 w-3" />
      </button>
      <span className="w-4 text-right tabular-nums text-muted-foreground">{index + 1}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <button
        type="button"
        aria-label="Move up"
        disabled={index === 0}
        className="text-muted-foreground hover:text-foreground disabled:opacity-30"
        onClick={onMoveUp}
      >
        <ArrowUp className="h-3 w-3" />
      </button>
      <button
        type="button"
        aria-label="Move down"
        disabled={index === total - 1}
        className="text-muted-foreground hover:text-foreground disabled:opacity-30"
        onClick={onMoveDown}
      >
        <ArrowDown className="h-3 w-3" />
      </button>
      <button
        type="button"
        aria-label="Remove from version"
        className="text-muted-foreground hover:text-destructive"
        onClick={onRemove}
      >
        <X className="h-3 w-3" />
      </button>
    </li>
  );
}
