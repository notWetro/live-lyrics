import { Eraser, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { chordProImporter, looksLikeChordPro } from "@/domain/import/chordpro";
import { looksLikeOpenLyrics, openLyricsImporter } from "@/domain/import/openlyrics";
import { plainTextImporter } from "@/domain/import/plainText";
import { looksLikeSongBeamer, songBeamerImporter } from "@/domain/import/songbeamer";
import { LL_METADATA, parseLl } from "@/domain/ll";
import { useT } from "@/lib/i18n";
import type { ImportPreviewState } from "./types";

const SAMPLE_LYRICS = `It Is Well With My Soul
Verse 1
When peace like a river attendeth my way,
When sorrows like sea billows roll;
Whatever my lot, Thou hast taught me to say,
It is well, it is well with my soul.

Chorus
It is well with my soul,
It is well, it is well with my soul.`;

export function PasteImportPane({
  active,
  onPreviewChange,
}: {
  active: boolean;
  onPreviewChange: (state: ImportPreviewState) => void;
}) {
  const { t } = useT();
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [maxLines, setMaxLines] = useState(4);

  const parsed = useMemo<ImportPreviewState>(() => {
    if (!text.trim()) {
      return { content: null, formatLabel: "" };
    }
    try {
      if (text.includes(LL_METADATA)) {
        const ll = parseLl(text, title || "Untitled.ll").content;
        const content = title.trim() ? { ...ll, title: title.trim() } : ll;
        return { content, formatLabel: "Live Lyrics (.ll)" };
      }
      if (looksLikeOpenLyrics(text)) {
        const content = openLyricsImporter.parse(text, { maxLinesPerSlide: maxLines, title });
        return { content, formatLabel: "OpenLyrics" };
      }
      if (looksLikeChordPro(text)) {
        const content = chordProImporter.parse(text, { maxLinesPerSlide: maxLines, title });
        return { content, formatLabel: "ChordPro" };
      }
      if (looksLikeSongBeamer(text)) {
        const content = songBeamerImporter.parse(text, { maxLinesPerSlide: maxLines, title });
        return { content, formatLabel: "SongBeamer" };
      }
      const content = plainTextImporter.parse(text, { maxLinesPerSlide: maxLines, title });
      return { content, formatLabel: "Plain text" };
    } catch (e) {
      return {
        content: null,
        formatLabel: "",
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }, [text, title, maxLines]);

  useEffect(() => {
    if (active) onPreviewChange(parsed);
  }, [active, parsed, onPreviewChange]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_130px] gap-2">
        <div className="space-y-1">
          <Label htmlFor="imp-paste-title" className="text-xs text-muted-foreground">
            Title (blank = first line)
          </Label>
          <Input
            id="imp-paste-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Auto-detected from first line"
            className="h-8 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="imp-paste-lines" className="text-xs text-muted-foreground">
            {t("import.maxLinesSlide")}
          </Label>
          <Input
            id="imp-paste-lines"
            type="number"
            min={1}
            max={12}
            value={maxLines}
            onChange={(e) => setMaxLines(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
            className="h-8 text-xs"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>
          Headings like <code className="font-mono text-foreground/80">Verse 1</code>,{" "}
          <code className="font-mono text-foreground/80">[Chorus]</code>, or{" "}
          <code className="font-mono text-foreground/80">Bridge:</code> start sections; blank lines split slides.
        </span>
        {parsed.formatLabel && (
          <span className="shrink-0 rounded-sm border border-border bg-well px-1.5 py-0.5 text-[10px] text-foreground/80">
            Detected: {parsed.formatLabel}
          </span>
        )}
      </div>

      <Textarea
        id="imp-paste-text"
        aria-label="Paste lyrics"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={SAMPLE_LYRICS}
        className="min-h-0 flex-1 resize-none font-mono text-xs leading-relaxed"
      />

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {!text ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              onClick={() => setText(SAMPLE_LYRICS)}
            >
              <Sparkles className="h-3.5 w-3.5" /> {t("import.insertExample")}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5 text-xs text-muted-foreground"
              onClick={() => {
                setText("");
                setTitle("");
              }}
            >
              <Eraser className="h-3.5 w-3.5" /> {t("import.clear")}
            </Button>
          )}
        </div>
        <span className="text-[11px] text-muted-foreground">
          Supports inline ChordPro chords like <code className="font-mono">[G]Amazing [C]grace</code>
        </span>
      </div>
    </div>
  );
}
