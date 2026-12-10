import { useNavigate } from "@tanstack/react-router";
import { FileText, FileUp, Save } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PanelHeader } from "@/components/app/AppShell";
import { SongEditor } from "@/components/editor/SongEditor";
import { plainTextImporter } from "@/domain/import/plainText";
import { looksLikeSongBeamer, songBeamerImporter } from "@/domain/import/songbeamer";

const IMPORTERS = [plainTextImporter, songBeamerImporter];
import type { SongContent } from "@/domain/types";
import { services } from "@/services";
import { LL_METADATA, parseLl, serializeLl } from "@/domain/ll";
import { parseChordPdf } from "@/domain/import/pdfChords";
import { uid } from "@/domain/id";

const SAMPLE = `It Is Well With My Soul
Verse 1
When peace like a river attendeth my way,
When sorrows like sea billows roll;
Whatever my lot, Thou hast taught me to say,
It is well, it is well with my soul.

Chorus
It is well with my soul,
It is well, it is well with my soul.`;

export function ImportView() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [maxLines, setMaxLines] = useState(4);
  const [review, setReview] = useState<{ content: SongContent; key: number } | null>(null);
  const [llMode, setLlMode] = useState(false);

  const parsed = useMemo(() => {
    try { return { content: text.trim() ? (llMode || text.includes(LL_METADATA) ? parseLl(text, title || "Untitled.ll").content : (looksLikeSongBeamer(text) ? songBeamerImporter : plainTextImporter).parse(text, { maxLinesPerSlide: maxLines, title })) : null, error: "" }; }
    catch (e) { return { content: null, error: e instanceof Error ? e.message : String(e) }; }
  }, [text, maxLines, title, llMode]);
  const preview = parsed.content;

  const pick = async () => {
    const accept = [".ll", ".md", ...IMPORTERS.flatMap((i) => i.extensions)];
    const file = await services.files.pickTextFile(accept);
    if (!file) return;
    setText(file.text);
    setLlMode(file.name.toLowerCase().endsWith(".ll"));
    setTitle(file.name.replace(/\.[^.]+$/, ""));
  };

  const pdfInput = useRef<HTMLInputElement>(null);
  const openPdf = async (file: File) => {
    try {
      const { readPdfPages } = await import("@/lib/pdfText");
      const pages = await readPdfPages(await file.arrayBuffer());
      const content = parseChordPdf(pages, { maxLinesPerSlide: maxLines, fileName: file.name });
      if (content.sections.length === 0) throw new Error("No song sections found in this PDF.");
      setText(serializeLl(content, uid("song")));
      setLlMode(true);
      setTitle(content.title);
      toast.success(`Read “${content.title}” from PDF`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read this PDF");
    }
  };

  if (review) {
    return (
      <SongEditor
        key={review.key}
        songId={null}
        initial={review.content}
        revLabel="import review — not saved yet"
        onSaved={(id) => {
          toast.success("Imported into the library");
          void navigate({ to: "/library/$songId", params: { songId: id } });
        }}
      />
    );
  }

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Import song — plain text / SongBeamer / PDF">
        <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => void pick()}>
          <FileUp className="h-3.5 w-3.5" /> Open song file…
        </Button>
        <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => pdfInput.current?.click()}>
          <FileText className="h-3.5 w-3.5" /> Open chord PDF…
        </Button>
        <input ref={pdfInput} type="file" accept=".pdf,application/pdf" className="hidden" data-testid="pdf-input" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void openPdf(f); }} />
        <Button size="sm" className="h-6 gap-1 px-2 text-xs" disabled={!preview || preview.sections.length === 0} onClick={() => preview && setReview({ content: preview, key: Date.now() })}>
          <Save className="h-3.5 w-3.5" /> Review & correct
        </Button>
      </PanelHeader>
      <div className="grid min-h-0 flex-1 grid-cols-2">
        <div className="flex min-h-0 flex-col gap-2 border-r border-border bg-panel p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_140px] gap-2">
            <div className="space-y-1">
              <Label htmlFor="imp-title" className="text-xs text-muted-foreground">Title (blank = first line)</Label>
              <Input id="imp-title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-8" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="imp-lines" className="text-xs text-muted-foreground">Max lines / slide</Label>
              <Input id="imp-lines" type="number" min={1} max={12} value={maxLines} onChange={(e) => setMaxLines(Math.min(12, Math.max(1, Number(e.target.value) || 1)))} className="h-8" />
            </div>
          </div>
          <Label htmlFor="imp-text" className="text-xs text-muted-foreground">
            Paste lyrics. Headings like “Verse 1”, “[Chorus]”, “Bridge:” start sections; empty lines split slides.
          </Label>
          <Textarea id="imp-text" value={text} onChange={(e) => setText(e.target.value)} className="min-h-0 flex-1 resize-none font-mono text-xs" placeholder={SAMPLE} />
          {parsed.error && <p role="alert" className="text-xs text-destructive">{parsed.error}</p>}
          {!text && <Button size="sm" variant="ghost" className="h-6 self-start text-xs" onClick={() => setText(SAMPLE)}>Use example text</Button>}
        </div>
        <div className="min-h-0 overflow-y-auto bg-well p-3">
          <div className="mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">Detected structure</div>
          {!preview ? (
            <p className="text-sm text-muted-foreground">Paste text or open a file to see the preview. Nothing is saved until you review it.</p>
          ) : (
            <>
              <div className="mb-3 text-base font-semibold">{preview.title}{!llMode && looksLikeSongBeamer(text) && <span className="ml-2 text-[11px] font-normal text-muted-foreground">SongBeamer format · song order applied</span>}</div>
              {preview.sections.map((s) => (
                <div key={s.id} className="mb-3">
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-primary">{s.label} · {s.slides.length} slide{s.slides.length === 1 ? "" : "s"}</div>
                  {s.slides.map((sl, i) => (
                    <pre key={sl.id} className="mb-1 whitespace-pre-wrap border border-border bg-panel p-2 font-sans text-xs">
                      <span className="mr-2 text-muted-foreground">{i + 1}</span>
                      {sl.text}
                    </pre>
                  ))}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
