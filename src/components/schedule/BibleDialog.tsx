import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  bibleSlideItems,
  DEFAULT_BIBLE_REFERENCE_COLOR,
  formatReference,
  getPassage,
  parseReference,
  type Bible,
  type BibleReferenceMode,
  type BibleReferencePosition,
  type BibleTextAlign,
  type VerseNumberStyle,
} from "@/domain/bible";
import { uid } from "@/domain/id";
import { useT } from "@/lib/i18n";
import { getBible, importBibleFile, loadBibleIndex, removeBible, useBibles } from "@/state/bibles";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";

const PREF_KEY = "ll.bibleDialog";

interface SavedBiblePrefs {
  bibleId?: string;
  versesPerSlide?: number;
  maxLinesPerSlide?: number;
  maxCharsPerLine?: number;
  verseNumbers?: boolean;
  verseNumberStyle?: VerseNumberStyle;
  startNewVerseOnNewLine?: boolean;
  referenceOnSlides?: boolean;
  referenceMode?: BibleReferenceMode;
  referencePosition?: BibleReferencePosition;
  referenceColor?: string;
  includeTranslation?: boolean;
  align?: BibleTextAlign;
}

export function BibleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useT();
  const metas = useBibles((s) => s.metas);
  const [bibleId, setBibleId] = useState("");
  const [bible, setBible] = useState<Bible | null>(null);
  const [reference, setReference] = useState("");
  const [pickedBook, setPickedBook] = useState("");
  const [pickedChapter, setPickedChapter] = useState("");
  const [versesPerSlide, setVersesPerSlide] = useState(0); // 0 = auto by maxLinesPerSlide
  const [maxLinesPerSlide, setMaxLinesPerSlide] = useState(4);
  const [maxCharsPerLine, setMaxCharsPerLine] = useState(46);
  const [verseNumberStyle, setVerseNumberStyle] = useState<VerseNumberStyle>("superscript");
  const [startNewVerseOnNewLine, setStartNewVerseOnNewLine] = useState(true);
  const [referenceMode, setReferenceMode] = useState<BibleReferenceMode>("every-slide");
  const [referencePosition, setReferencePosition] = useState<BibleReferencePosition>("bottom");
  const [referenceColor, setReferenceColor] = useState(DEFAULT_BIBLE_REFERENCE_COLOR);
  const [includeTranslation, setIncludeTranslation] = useState(true);
  const [align, setAlign] = useState<BibleTextAlign>("left");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void loadBibleIndex();
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? "{}") as SavedBiblePrefs;
      if (p.bibleId) setBibleId(p.bibleId);
      if (typeof p.versesPerSlide === "number" && p.versesPerSlide >= 0) setVersesPerSlide(p.versesPerSlide);
      if (typeof p.maxLinesPerSlide === "number" && p.maxLinesPerSlide >= 1) setMaxLinesPerSlide(p.maxLinesPerSlide);
      if (typeof p.maxCharsPerLine === "number" && p.maxCharsPerLine >= 18) setMaxCharsPerLine(p.maxCharsPerLine);
      if (p.verseNumberStyle) setVerseNumberStyle(p.verseNumberStyle);
      else if (p.verseNumbers !== undefined) setVerseNumberStyle(p.verseNumbers ? "plain" : "none");
      if (p.startNewVerseOnNewLine !== undefined) setStartNewVerseOnNewLine(p.startNewVerseOnNewLine);
      if (p.referenceMode) setReferenceMode(p.referenceMode);
      else if (p.referenceOnSlides !== undefined) setReferenceMode(p.referenceOnSlides ? "every-slide" : "none");
      if (p.referencePosition) setReferencePosition(p.referencePosition);
      if (p.referenceColor) setReferenceColor(p.referenceColor);
      if (p.includeTranslation !== undefined) setIncludeTranslation(p.includeTranslation);
      if (p.align) setAlign(p.align);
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

  const selectedBook = useMemo(() => {
    if (!bible || !pickedBook) return null;
    return bible.books.find((b) => String(b.number) === pickedBook) ?? null;
  }, [bible, pickedBook]);

  const translation = metas.find((m) => m.id === bibleId)?.name ?? "";
  const result = useMemo(() => {
    if (!bible || !reference.trim()) return null;
    const passage = parseReference(reference, bible);
    if (!passage) return { error: "Unknown reference — try e.g. “Johannes 3,16-18”, “Joh 3:16-4:3” or “Psalm 23”." };
    const found = getPassage(bible, passage);
    if (!found) return { error: "This passage isn't in the selected Bible." };
    const title = formatReference(found.book.name, passage, found.verses);
    const slides = bibleSlideItems(found.book.name, passage.chapter, found.verses, translation, {
      versesPerSlide,
      maxLinesPerSlide,
      maxCharsPerLine,
      verseNumbers: verseNumberStyle !== "none",
      verseNumberStyle,
      startNewVerseOnNewLine,
      referenceOnSlides: referenceMode !== "none",
      referenceMode,
      referencePosition,
      referenceColor,
      includeTranslation,
      align,
    });
    return { title, slides };
  }, [
    bible,
    reference,
    translation,
    versesPerSlide,
    maxLinesPerSlide,
    maxCharsPerLine,
    verseNumberStyle,
    startNewVerseOnNewLine,
    referenceMode,
    referencePosition,
    referenceColor,
    includeTranslation,
    align,
  ]);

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
    try {
      localStorage.setItem(
        PREF_KEY,
        JSON.stringify({
          bibleId,
          versesPerSlide,
          maxLinesPerSlide,
          maxCharsPerLine,
          verseNumbers: verseNumberStyle !== "none",
          verseNumberStyle,
          startNewVerseOnNewLine,
          referenceOnSlides: referenceMode !== "none",
          referenceMode,
          referencePosition,
          referenceColor,
          includeTranslation,
          align,
        } satisfies SavedBiblePrefs),
      );
    } catch { /* ignore */ }
    useLibrary.getState().addEntry(
      {
        id: uid("ent"),
        type: "text",
        title: `${result.title}${translation ? ` (${translation})` : ""}`,
        slides: result.slides.map((item) => ({ id: uid("sl"), ...item })),
      },
      useLive.getState().selectedEntryId ?? undefined,
    );
    onOpenChange(false);
    setReference("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">{t("dialog.addBible")}</DialogTitle>
        </DialogHeader>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <Label htmlFor="bible-translation" className="text-xs text-muted-foreground">Translation</Label>
            <select
              id="bible-translation"
              value={bibleId}
              onChange={(e) => setBibleId(e.target.value)}
              className="h-8 w-full rounded-sm border border-input bg-background px-2 text-xs"
            >
              {metas.length === 0 && <option value="">No Bible imported yet</option>}
              {metas.map((m) => <option key={m.id} value={m.id}>{m.name}{m.language ? ` (${m.language})` : ""}</option>)}
            </select>
          </div>
          <Button size="sm" variant="secondary" className="h-8 text-xs" onClick={() => void importFile()} disabled={busy}>
            {busy ? "Importing…" : "Import Bible (XML)…"}
          </Button>
          {bibleId && (
            <Button size="sm" variant="ghost" className="h-8 text-xs text-muted-foreground hover:text-destructive" onClick={() => void removeBible(bibleId)}>{t("common.remove")}</Button>
          )}
        </div>
        {metas.length === 0 && (
          <p className="text-[11px] text-muted-foreground">
            Import a Zefania, OpenSong, OSIS, or standard XML Bible file. Free public-domain translations are available e.g. from the Zefania project on SourceForge or OpenSong Bible downloads. Once imported, it works fully offline.
          </p>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_170px_90px]">
          <div className="space-y-1">
            <Label htmlFor="bible-reference" className="text-xs">Passage</Label>
            <Input
              id="bible-reference"
              autoFocus
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="e.g. Johannes 3,16-18 · Joh 3:16-4:3 · Psalm 23"
              className="h-8"
              disabled={!bible}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="bible-book-pick" className="text-xs text-muted-foreground">Book</Label>
            <select
              id="bible-book-pick"
              disabled={!bible}
              value={pickedBook}
              onChange={(e) => {
                const num = e.target.value;
                setPickedBook(num);
                setPickedChapter("1");
                const b = bible?.books.find((x) => String(x.number) === num);
                if (b) setReference(`${b.name} 1`);
              }}
              className="h-8 w-full rounded-sm border border-input bg-background px-2 text-xs"
            >
              <option value="">Choose book…</option>
              {bible?.books.map((b) => <option key={b.number} value={String(b.number)}>{b.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="bible-chapter-pick" className="text-xs text-muted-foreground">Chapter</Label>
            <select
              id="bible-chapter-pick"
              disabled={!selectedBook}
              value={pickedChapter}
              onChange={(e) => {
                const ch = e.target.value;
                setPickedChapter(ch);
                if (selectedBook && ch) setReference(`${selectedBook.name} ${ch}`);
              }}
              className="h-8 w-full rounded-sm border border-input bg-background px-2 text-xs"
            >
              {!selectedBook && <option value="">—</option>}
              {selectedBook?.chapters.map((_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
            </select>
          </div>
        </div>

        <div className="border border-border bg-panel/60 text-xs">
          <button
            type="button"
            aria-expanded={optionsOpen}
            onClick={() => setOptionsOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-accent/40"
          >
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-foreground">
              <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
              Layout &amp; display options
            </span>
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="hidden truncate sm:inline">
                {versesPerSlide > 0 ? `Max ${versesPerSlide} verses` : `Max ${maxLinesPerSlide} lines`} · {align} ·{" "}
                {referenceMode === "none" ? "No ref" : `Ref ${referencePosition}`}
              </span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${optionsOpen ? "rotate-180" : ""}`} />
            </span>
          </button>

          {optionsOpen && (
            <div className="grid grid-cols-1 gap-3 border-t border-border p-2.5 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Slide splitting &amp; layout</div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="flex items-center gap-1.5">
                    Max lines
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      value={maxLinesPerSlide}
                      onChange={(e) => setMaxLinesPerSlide(Math.max(1, Math.min(10, Number(e.target.value) || 4)))}
                      className="h-7 w-14"
                      aria-label="Max lines per slide"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    Chars/line
                    <Input
                      type="number"
                      min={24}
                      max={80}
                      value={maxCharsPerLine}
                      onChange={(e) => setMaxCharsPerLine(Math.max(24, Math.min(80, Number(e.target.value) || 46)))}
                      className="h-7 w-16"
                      aria-label="Max characters per line"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    Verses/slide
                    <select
                      aria-label="Verses per slide"
                      value={versesPerSlide}
                      onChange={(e) => setVersesPerSlide(Number(e.target.value))}
                      className="h-7 rounded-sm border border-input bg-background px-1.5 text-xs"
                    >
                      <option value={0}>Auto (by lines)</option>
                      {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>Max {n}</option>)}
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  <label className="flex items-center gap-1.5">
                    Alignment
                    <select
                      aria-label="Bible text alignment"
                      value={align}
                      onChange={(e) => setAlign(e.target.value as BibleTextAlign)}
                      className="h-7 rounded-sm border border-input bg-background px-1.5 text-xs"
                    >
                      <option value="left">Left (scripture only)</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                      <option value="default">Audience default</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2">
                    <Switch
                      checked={startNewVerseOnNewLine}
                      onCheckedChange={setStartNewVerseOnNewLine}
                      aria-label="Start new verse on new line"
                    />
                    New verse on new line
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Verses &amp; reference</div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="flex items-center gap-1.5">
                    Numbers
                    <select
                      aria-label="Verse numbers"
                      value={verseNumberStyle}
                      onChange={(e) => setVerseNumberStyle(e.target.value as VerseNumberStyle)}
                      className="h-7 rounded-sm border border-input bg-background px-1.5 text-xs"
                    >
                      <option value="superscript">Superscript (¹⁶)</option>
                      <option value="plain">Plain (16)</option>
                      <option value="none">Hidden</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    Reference
                    <select
                      aria-label="Bible reference display"
                      value={referenceMode}
                      onChange={(e) => setReferenceMode(e.target.value as BibleReferenceMode)}
                      className="h-7 rounded-sm border border-input bg-background px-1.5 text-xs"
                    >
                      <option value="every-slide">Every slide</option>
                      <option value="first-slide">First slide only</option>
                      <option value="last-slide">Last slide only</option>
                      <option value="none">Hidden</option>
                    </select>
                  </label>
                </div>
                {referenceMode !== "none" && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    <label className="flex items-center gap-1.5">
                      Position
                      <select
                        aria-label="Reference position"
                        value={referencePosition}
                        onChange={(e) => setReferencePosition(e.target.value as BibleReferencePosition)}
                        className="h-7 rounded-sm border border-input bg-background px-1.5 text-xs"
                      >
                        <option value="bottom">Bottom</option>
                        <option value="top">Top</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5">
                      Color
                      <input
                        aria-label="Reference highlight color"
                        type="color"
                        value={referenceColor}
                        onChange={(e) => setReferenceColor(e.target.value)}
                        className="h-7 w-8 cursor-pointer rounded-sm border border-border bg-transparent"
                      />
                      <span className="font-mono text-[10px] text-muted-foreground">{referenceColor}</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <Switch
                        checked={includeTranslation}
                        onCheckedChange={setIncludeTranslation}
                        aria-label="Show translation name"
                      />
                      Translation
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="min-h-[180px] flex-1 overflow-y-auto border border-border bg-well p-2.5 text-xs">
          {!result ? (
            <p className="text-muted-foreground">{bible ? "Type a passage or pick a book to preview the slides." : metas.length ? "Loading Bible…" : "No Bible imported yet."}</p>
          ) : "error" in result ? (
            <p className="text-destructive">{result.error}</p>
          ) : (
            <ol className="space-y-2" aria-label="Bible slides preview">
              {result.slides?.map((s, i) => {
                const previewAlign = s.align ?? "center";
                const refEl = s.reference ? (
                  <div className="font-semibold" style={{ color: s.referenceColor || DEFAULT_BIBLE_REFERENCE_COLOR }}>
                    {s.reference}
                  </div>
                ) : null;
                return (
                  <li key={i} className="border border-border bg-panel p-2.5">
                    <div className="mb-1 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                      <span>Slide {i + 1}</span>
                      <span>{s.text.split("\n").length} lines</span>
                    </div>
                    <div className="space-y-1 whitespace-pre-wrap leading-snug" style={{ textAlign: previewAlign }}>
                      {s.referencePosition === "top" && refEl}
                      <div>{s.text}</div>
                      {s.referencePosition !== "top" && refEl}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button size="sm" onClick={add} disabled={!result || "error" in result}>
            Add to schedule{result && "slides" in result && result.slides ? ` (${result.slides.length} slides)` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
