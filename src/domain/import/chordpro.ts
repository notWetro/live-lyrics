import { uid } from "../id";
import type { Section, SectionType, SongContent } from "../types";
import { chunkLines, detectHeader } from "./plainText";
import type { ImportOptions, SongImporter } from "./types";

const CHORDPRO_DIRECTIVE_LINE = /^\s*\{([a-z_]+)(?:\s*[:=]\s*(.*?)?)?\s*\}\s*$/i;
const CHORDPRO_SIGNATURE =
  /^\s*\{(title|t|subtitle|st|artist|composer|lyricist|author|key|tempo|bpm|ccli|copyright|capo|comment|c|ci|cb|comment_italic|comment_box|meta|start_of_chorus|soc|end_of_chorus|eoc|start_of_verse|sov|end_of_verse|eov|start_of_bridge|sob|end_of_bridge|eob|start_of_tab|sot|end_of_tab|eot|start_of_grid|sog|end_of_grid|eog)\b[^}]*\}\s*$/im;

function labelForDirective(type: SectionType, rawLabel: string | undefined, counts: Record<string, number>): string {
  const clean = (rawLabel ?? "").trim().replace(/:$/, "");
  if (clean) return clean;
  if (type === "verse") {
    counts["verse"] = (counts["verse"] ?? 0) + 1;
    return `Verse ${counts["verse"]}`;
  }
  if (type === "chorus") return "Chorus";
  if (type === "bridge") return "Bridge";
  if (type === "pre-chorus") return "Pre-Chorus";
  if (type === "intro") return "Intro";
  if (type === "outro") return "Outro";
  if (type === "tag") return "Tag";
  return "Section";
}

/** Detects ChordPro files (.cho, .pro, .chopro, .crd) by their {directive} markers. */
export function looksLikeChordPro(input: string): boolean {
  return CHORDPRO_SIGNATURE.test(input);
}

/**
 * Pure ChordPro (.cho / .pro / .chopro / .crd) parser.
 * Preserves inline [Chord] annotations verbatim because Live Lyrics stores chords in ChordPro format.
 */
export function parseChordPro(input: string, options: ImportOptions): SongContent {
  const lines = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");

  let title = "";
  let artist = "";
  let subtitle = "";
  let key = "";
  let bpm: number | undefined;
  let language = "";
  const tags: string[] = [];
  const noteLines: string[] = [];

  type RawSection = { type: SectionType; label: string; blocks: string[][] };
  const raws: RawSection[] = [];
  let current: RawSection | null = null;
  let block: string[] = [];
  let inSkippedBlock = false;
  const counts: Record<string, number> = {};

  const flushBlock = () => {
    if (block.length === 0) return;
    if (!current) {
      counts["verse"] = (counts["verse"] ?? 0) + 1;
      current = { type: "verse", label: `Verse ${counts["verse"]}`, blocks: [] };
      raws.push(current);
    }
    current.blocks.push(block);
    block = [];
  };

  const startSection = (type: SectionType, label: string) => {
    flushBlock();
    current = { type, label, blocks: [] };
    raws.push(current);
  };

  const endSection = () => {
    flushBlock();
    current = null;
  };

  const applyMeta = (name: string, val: string) => {
    const v = val.trim();
    if (!v) return;
    switch (name) {
      case "title":
      case "t":
        if (!title) title = v;
        break;
      case "artist":
      case "composer":
      case "lyricist":
      case "author":
        artist = artist ? (artist.includes(v) ? artist : `${artist}, ${v}`) : v;
        break;
      case "subtitle":
      case "st":
        if (!subtitle) subtitle = v;
        break;
      case "key":
        if (!key) key = v;
        break;
      case "tempo":
      case "bpm": {
        const m = /(\d+(?:\.\d+)?)/.exec(v);
        if (m) {
          const n = Math.round(Number(m[1]));
          if (Number.isFinite(n) && n >= 20 && n <= 300) bpm = n;
        }
        break;
      }
      case "language":
      case "lang":
        if (!language) language = v;
        break;
      case "tag":
      case "tags":
        for (const item of v.split(/[,;]/).map((s) => s.trim()).filter(Boolean)) {
          if (!tags.includes(item)) tags.push(item);
        }
        break;
      case "ccli":
        noteLines.push(`CCLI ${v}`);
        break;
      case "copyright":
        noteLines.push(v);
        break;
      case "capo":
        noteLines.push(`Capo ${v}`);
        break;
      default:
        break;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    // ChordPro comment line starting with '#'
    if (trimmed.startsWith("#")) continue;

    const dm = CHORDPRO_DIRECTIVE_LINE.exec(trimmed);
    if (dm) {
      const directive = (dm[1] ?? "").toLowerCase();
      const arg = (dm[2] ?? "").trim();

      if (directive === "start_of_tab" || directive === "sot" || directive === "start_of_grid" || directive === "sog") {
        flushBlock();
        inSkippedBlock = true;
        continue;
      }
      if (directive === "end_of_tab" || directive === "eot" || directive === "end_of_grid" || directive === "eog") {
        inSkippedBlock = false;
        continue;
      }
      if (inSkippedBlock) continue;

      if (directive === "meta") {
        const parts = /^(\S+)\s+(.+)$/.exec(arg);
        if (parts) applyMeta((parts[1] ?? "").toLowerCase(), parts[2] ?? "");
        continue;
      }

      if (directive === "start_of_verse" || directive === "sov") {
        startSection("verse", labelForDirective("verse", arg, counts));
        continue;
      }
      if (directive === "start_of_chorus" || directive === "soc") {
        startSection("chorus", labelForDirective("chorus", arg, counts));
        continue;
      }
      if (directive === "start_of_bridge" || directive === "sob") {
        startSection("bridge", labelForDirective("bridge", arg, counts));
        continue;
      }
      if (
        directive === "end_of_verse" ||
        directive === "eov" ||
        directive === "end_of_chorus" ||
        directive === "eoc" ||
        directive === "end_of_bridge" ||
        directive === "eob"
      ) {
        endSection();
        continue;
      }
      if (directive === "comment" || directive === "c" || directive === "ci" || directive === "cb" || directive === "comment_italic" || directive === "comment_box") {
        if (arg) {
          const detected = detectHeader(arg);
          if (detected) {
            startSection(detected.type, detected.label);
          } else if (arg.length <= 36 && !/[.!?]$/.test(arg)) {
            startSection("custom", arg.replace(/:$/, ""));
          }
        }
        continue;
      }

      applyMeta(directive, arg);
      continue;
    }

    if (inSkippedBlock) continue;

    if (trimmed === "" || trimmed === "---") {
      flushBlock();
      continue;
    }

    // Plain section headers like "Verse 1:" or "[Chorus]" on their own line
    const plainHeader = detectHeader(trimmed);
    if (plainHeader) {
      startSection(plainHeader.type, plainHeader.label);
      continue;
    }

    block.push(trimmed);
  }
  flushBlock();

  const sections: Section[] = raws
    .filter((r) => r.blocks.length > 0)
    .map((r) => ({
      id: uid("sec"),
      type: r.type,
      label: r.label,
      slides: r.blocks.flatMap((b) =>
        chunkLines(b, options.maxLinesPerSlide).map((chunk) => ({
          id: uid("sl"),
          text: chunk.join("\n"),
        })),
      ),
    }));

  return {
    title: options.title?.trim() || title || "Untitled",
    artist: artist || subtitle,
    key,
    ...(bpm ? { bpm } : {}),
    language,
    tags,
    notes: noteLines.join("\n"),
    sections,
  };
}

export const chordProImporter: SongImporter = {
  id: "chordpro",
  label: "ChordPro",
  extensions: [".cho", ".pro", ".chopro", ".crd"],
  parse: parseChordPro,
};
