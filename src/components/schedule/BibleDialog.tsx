import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { bibleSlides, formatReference, getPassage, parseReference, type Bible } from "@/domain/bible";
import { uid } from "@/domain/id";
import { getBible, importBibleFile, loadBibleIndex, removeBible, useBibles } from "@/state/bibles";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";

const PREF_KEY = "ll.bibleDialog";

export function BibleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const metas = useBibles((s) => s.metas);
  const [bibleId, setBibleId] = useState("");
  const [bible, setBible] = useState<Bible | null>(null);
  const [reference, setReference] = useState("");
  const [versesPerSlide, setVersesPerSlide] = useState(1);
  const [verseNumbers, setVerseNumbers] = useState(true);
  const [referenceOnSlides, setReferenceOnSlides] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void loadBibleIndex();
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? "{}") as { bibleId?: string; versesPerSlide?: number; verseNumbers?: boolean; referenceOnSlides?: boolean };
      if (p.bibleId) setBibleId(p.bibleId);
      if (p.versesPerSlide) setVersesPerSlide(p.versesPerSlide);
      if (p.verseNumbers !== undefined) setVerseNumbers(p.verseNumbers);
      if (p.referenceOnSlides !== undefined) setReferenceOnSlides(p.referenceOnSlides);
    } catch { /* ignore */ }
  }, [open]);

  useEffect(() => {
    if (!metas.some((m) => m.id === bibleId)) setBibleId(metas[0]?.id ?? "");
  }, [metas, bibleId]);

  useEffect(() => {
    let alive = true;
    setBible(null);
    if (bibleId) void getBible(bibleId).then((b) => alive && setBible(b));
    return () => { alive = false; };
  }, [bibleId]);

  const translation = metas.find((m) => m.id === bibleId)?.name ?? "";
  const result = useMemo(() => {
    if (!bible || !reference.trim()) return null;
    const passage = parseReference(reference, bible);
    if (!passage) return { error: "Unknown reference — try e.g. “John 3:16-18” or “Psalm 23”." };
    const found = getPassage(bible, passage);
    if (!found) return { error: "This passage isn't in the selected Bible." };
    const title = formatReference(found.book.name, passage, found.verses);
    const slides = bibleSlides(found.book.name, passage.chapter, found.verses, translation, { versesPerSlide, verseNumbers, referenceOnSlides });
    return { title, slides };
  }, [bible, reference, translation, versesPerSlide, verseNumbers, referenceOnSlides]);

  const importFile = async () => {
    setBusy(true);
    try {
      const meta = await importBibleFile();
      if (meta) {
        setBibleId(meta.id);
        toast.success(`Imported ${meta.name} (${meta.bookCount} books)`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not import this Bible file.");
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    if (!result || !("slides" in result) || !result.slides) return;
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ bibleId, versesPerSlide, verseNumbers, referenceOnSlides })); } catch { /* ignore */ }
    useLibrary.getState().addEntry(
      { id: uid("ent"), type: "text", title: `${result.title}${translation ? ` (${translation})` : ""}`, slides: result.slides.map((text) => ({ id: uid("sl"), text })) },
      useLive.getState().selectedEntryId ?? undefined,
    );
    onOpenChange(false);
    setReference("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">Add Bible passage</DialogTitle>
        </DialogHeader>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <Label htmlFor="bible-translation" className="text-xs">Translation</Label>
            <select
              id="bible-translation"
              value={bibleId}
              onChange={(e) => setBibleId(e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              {metas.length === 0 && <option value="">No Bible imported yet</option>}
              {metas.map((m) => <option key={m.id} value={m.id}>{m.name}{m.language ? ` (${m.language})` : ""}</option>)}
            </select>
          </div>
          <Button size="sm" variant="secondary" className="h-8 text-xs" onClick={() => void importFile()} disabled={busy}>
            {busy ? "Importing…" : "Import Bible (XML)…"}
          </Button>
          {bibleId && (
            <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => void removeBible(bibleId)}>Remove</Button>
          )}
        </div>
        {metas.length === 0 && (
          <p className="text-[11px] text-muted-foreground">
            Import a Zefania XML or OpenSong XML Bible file. Free public-domain translations are available e.g. from the Zefania project on SourceForge or the OpenSong Bible downloads. Once imported, it works fully offline.
          </p>
        )}
        <div className="space-y-1">
          <Label htmlFor="bible-reference" className="text-xs">Passage</Label>
          <Input
            id="bible-reference"
            autoFocus
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            placeholder="e.g. Johannes 3,16-18 · John 3:16 · Psalm 23"
            className="h-8"
            disabled={!bible}
          />
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2">
            Verses per slide
            <Input type="number" min={1} max={10} value={versesPerSlide} onChange={(e) => setVersesPerSlide(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} className="h-7 w-14" aria-label="Verses per slide" />
          </label>
          <label className="flex items-center gap-2"><Switch checked={verseNumbers} onCheckedChange={setVerseNumbers} aria-label="Verse numbers" /> Verse numbers</label>
          <label className="flex items-center gap-2"><Switch checked={referenceOnSlides} onCheckedChange={setReferenceOnSlides} aria-label="Reference on each slide" /> Reference on each slide</label>
        </div>
        <div className="max-h-64 min-h-16 overflow-y-auto rounded-md border border-border bg-panel p-2 text-xs">
          {!result ? (
            <p className="text-muted-foreground">{bible ? "Type a passage to preview the slides." : metas.length ? "Loading Bible…" : "No Bible imported yet."}</p>
          ) : "error" in result ? (
            <p className="text-destructive">{result.error}</p>
          ) : (
            <ol className="space-y-2" aria-label="Bible slides preview">
              {result.slides?.map((s, i) => (
                <li key={i} className="whitespace-pre-wrap border-b border-border pb-2 last:border-0">
                  <span className="mr-2 font-mono text-muted-foreground">{i + 1}</span>{s}
                </li>
              ))}
            </ol>
          )}
        </div>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={add} disabled={!result || "error" in result}>
            Add to schedule{result && "slides" in result && result.slides ? ` (${result.slides.length} slides)` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
