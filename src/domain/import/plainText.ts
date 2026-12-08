import { uid } from "../id";
import type { Section, SectionType, SongContent } from "../types";
import type { ImportOptions, SongImporter } from "./types";

const HEADER =
  /^\s*[[(]?\s*(verse|vers|strophe|chorus|refrain|pre-?chorus|bridge|intro|outro|tag|ending)\s*(\d+)?\s*[\])]?\s*:?\s*$/i;

const TYPE_MAP: Record<string, SectionType> = {
  verse: "verse",
  vers: "verse",
  strophe: "verse",
  chorus: "chorus",
  refrain: "chorus",
  prechorus: "pre-chorus",
  "pre-chorus": "pre-chorus",
  bridge: "bridge",
  intro: "intro",
  outro: "outro",
  ending: "outro",
  tag: "tag",
};

const LABELS: Record<SectionType, string> = {
  verse: "Verse",
  chorus: "Chorus",
  "pre-chorus": "Pre-Chorus",
  bridge: "Bridge",
  intro: "Intro",
  outro: "Outro",
  tag: "Tag",
  custom: "Section",
};

export function detectHeader(line: string): { type: SectionType; label: string } | null {
  const m = HEADER.exec(line);
  if (!m) return null;
  const type = TYPE_MAP[(m[1] ?? "").toLowerCase()] ?? "custom";
  const num = m[2];
  return { type, label: num ? `${LABELS[type]} ${num}` : LABELS[type] };
}

export function chunkLines(lines: string[], max: number): string[][] {
  const size = Math.max(1, max);
  const out: string[][] = [];
  for (let i = 0; i < lines.length; i += size) out.push(lines.slice(i, i + size));
  return out;
}

/**
 * With section headers ("Verse 1", "[Chorus]"): blank lines split slides inside a section.
 * Without headers: each blank-line block becomes its own verse.
 * The first non-empty line is the title unless options.title is given.
 */
export function parsePlainText(input: string, options: ImportOptions): SongContent {
  const lines = input.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim());
  let title = options.title?.trim() ?? "";
  if (!title) {
    const idx = lines.findIndex((l) => l !== "" && !detectHeader(l));
    if (idx >= 0) {
      title = lines[idx] ?? "";
      lines.splice(idx, 1);
    }
  }
  const hasHeaders = lines.some((l) => detectHeader(l));

  type Raw = { type: SectionType; label: string; blocks: string[][] };
  const raws: Raw[] = [];
  let current: Raw | null = null;
  let block: string[] = [];
  let verseCount = 0;

  const flush = () => {
    if (block.length === 0) return;
    if (!current || !hasHeaders) {
      verseCount += 1;
      current = { type: "verse", label: `Verse ${verseCount}`, blocks: [] };
      raws.push(current);
    }
    current.blocks.push(block);
    block = [];
  };

  for (const line of lines) {
    const header = detectHeader(line);
    if (header) {
      flush();
      current = { ...header, blocks: [] };
      raws.push(current);
    } else if (line === "" || line === "---") {
      flush();
    } else {
      block.push(line);
    }
  }
  flush();

  const sections: Section[] = raws
    .filter((r) => r.blocks.length > 0)
    .map((r) => ({
      id: uid("sec"),
      type: r.type,
      label: r.label,
      slides: r.blocks.flatMap((b) =>
        chunkLines(b, options.maxLinesPerSlide).map((chunk) => ({ id: uid("sl"), text: chunk.join("\n") })),
      ),
    }));

  return { title: title || "Untitled", artist: "", key: "", language: "", tags: [], notes: "", sections };
}

export const plainTextImporter: SongImporter = {
  id: "plain-text",
  label: "Plain text",
  extensions: [".txt"],
  parse: parsePlainText,
};

export const IMPORTERS: SongImporter[] = [plainTextImporter];
