import { Printer } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { resolveEntryMusic } from "@/domain/music/arrangements";
import { KEY_OPTIONS, normalizeKey, parseKey } from "@/domain/music/transpose";
import { buildPrintParts, DEFAULT_PRINT_OPTIONS, partIncluded, partPrintsChords, printLayout, printLineUnits, setAllPartChords, type PrintOptions } from "@/domain/print";
import type { SongContent } from "@/domain/types";
import { services } from "@/services";
import { PrintSheet } from "./PrintSheet";

const DEFAULT_ARR = "__default";
// 210 mm at 96 dpi
const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;
const MARGIN_PX = 45;

/** Print preview and print/PDF for one song. Choices here never change the song. */
export function PrintDialog({ content, open, onOpenChange, initial }: { content: SongContent; open: boolean; onOpenChange: (o: boolean) => void; initial?: { arrangementId?: string; key?: string } }) {
  const [o, setO] = useState<PrintOptions>(DEFAULT_PRINT_OPTIONS);
  const [arrangementId, setArrangementId] = useState<string | undefined>(initial?.arrangementId);
  const [key, setKey] = useState<string | undefined>(initial?.key);
  useEffect(() => {
    if (open) {
      setArrangementId(initial?.arrangementId);
      setKey(initial?.key);
      setO(DEFAULT_PRINT_OPTIONS);
    }
  }, [open, initial?.arrangementId, initial?.key]);

  const settings = { ...(arrangementId ? { arrangementId } : {}), ...(key ? { key } : {}) };
  const music = resolveEntryMusic(content, settings);
  const parts = buildPrintParts(content, settings);
  const layout = printLayout(printLineUnits(parts, o), o.title || o.artist || o.key || o.bpm);
  const info = { title: content.title, artist: content.artist, key: music.key, bpm: music.bpm, notes: content.notes, version: music.arrangement?.name ?? "" };
  const setPart = (k: string, patch: Partial<{ include: boolean; chords: boolean }>) =>
    setO((x) => ({ ...x, parts: { ...x.parts, [k]: { include: x.parts[k]?.include ?? true, chords: x.parts[k]?.chords ?? true, ...patch } } }));
  const minor = parseKey(music.originalKey)?.minor ?? false;
  const keyOptions = KEY_OPTIONS.filter((k) => (parseKey(k)?.minor ?? false) === minor);
  const sheet = <PrintSheet info={info} parts={parts} options={o} layout={layout} />;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[90vh] max-w-[1180px] flex-col gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">Print — {content.title}</DialogTitle>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 grid-cols-[320px_minmax(0,1fr)] gap-4">
          <div className="min-h-0 space-y-3 overflow-y-auto pr-1 text-xs">
            <Group title="Version & key">
              <div className="flex items-center gap-2">
                <Select value={arrangementId ?? DEFAULT_ARR} onValueChange={(v) => setArrangementId(v === DEFAULT_ARR ? undefined : v)}>
                  <SelectTrigger className="h-7 flex-1 text-xs" aria-label="Print version"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={DEFAULT_ARR}>Standard</SelectItem>
                    {(content.arrangements ?? []).map((a) => <SelectItem key={a.id} value={a.id}>{a.name || "Unnamed"}</SelectItem>)}
                  </SelectContent>
                </Select>
                {parseKey(music.originalKey) && (
                  <Select value={normalizeKey(music.key)} onValueChange={(v) => setKey(v)}>
                    <SelectTrigger className="h-7 w-20 font-mono text-xs" aria-label="Print key"><SelectValue /></SelectTrigger>
                    <SelectContent>{keyOptions.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent>
                  </Select>
                )}
              </div>
            </Group>
            <Group title="Include">
              {([["title", "Song title"], ["artist", "Artist / author"], ["key", "Key"], ["bpm", "BPM"], ["sectionLabels", "Section names"], ["notes", "Notes"]] as const).map(([k, label]) => (
                <Check key={k} label={label} checked={o[k]} onChange={(v) => setO((x) => ({ ...x, [k]: v }))} />
              ))}
            </Group>
            <Group title="Chords">
              <Check label="Print chords" checked={o.chords} onChange={(v) => setO((x) => ({ ...x, chords: v }))} />
              <div className="flex gap-1.5">
                <Button size="sm" variant="secondary" className="h-6 flex-1 text-[11px]" onClick={() => setO((x) => setAllPartChords(x, parts, true))}>All with chords</Button>
                <Button size="sm" variant="secondary" className="h-6 flex-1 text-[11px]" onClick={() => setO((x) => setAllPartChords(x, parts, false))}>All without</Button>
              </div>
            </Group>
            <Group title="Sections">
              <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1">
                <span className="text-[10px] uppercase text-muted-foreground">Section</span>
                <span className="text-[10px] uppercase text-muted-foreground">Print</span>
                <span className="text-[10px] uppercase text-muted-foreground">Chords</span>
                {parts.map((p) => (
                  <PartRow key={p.key} label={p.label}>
                    <input type="checkbox" aria-label={`Print ${p.label}`} checked={partIncluded(o, p.key)} onChange={(e) => setPart(p.key, { include: e.target.checked })} />
                    <input
                      type="checkbox"
                      aria-label={`Chords for ${p.label}`}
                      disabled={!o.chords || !p.hasChords || !partIncluded(o, p.key)}
                      checked={partPrintsChords(o, p)}
                      onChange={(e) => setPart(p.key, { chords: e.target.checked })}
                    />
                  </PartRow>
                ))}
              </div>
            </Group>
            <p className="text-[11px] text-muted-foreground">
              {layout.pages === 1 ? "Fits on one A4 page" : `About ${layout.pages} A4 pages`} · {layout.fontPt} pt · {layout.columns} column{layout.columns > 1 ? "s" : ""}. Choose “Save as PDF” in the print dialog to export a PDF.
            </p>
          </div>
          <div className="min-h-0 overflow-auto bg-well p-4" data-testid="print-preview">
            <div className="mx-auto shadow-lg" style={{ width: A4_WIDTH_PX, minHeight: A4_HEIGHT_PX * layout.pages, padding: MARGIN_PX, background: "#fff", backgroundImage: layout.pages > 1 ? `repeating-linear-gradient(to bottom, transparent 0, transparent ${A4_HEIGHT_PX - 1}px, #bbb ${A4_HEIGHT_PX - 1}px, #bbb ${A4_HEIGHT_PX}px)` : undefined }}>
              {sheet}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
          <Button size="sm" className="gap-1.5" onClick={() => void services.print.print()}>
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF…
          </Button>
        </div>
        {open && typeof document !== "undefined" && createPortal(<div className="print-root">{sheet}</div>, document.body)}
      </DialogContent>
    </Dialog>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5 border border-border p-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{title}</div>
      {children}
    </div>
  );
}
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}
function PartRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <span className="truncate">{label}</span>
      {children}
    </>
  );
}
