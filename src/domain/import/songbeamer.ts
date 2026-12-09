import { uid } from "../id";
import type { Section, SectionType, SongContent } from "../types";
import { chunkLines, detectHeader } from "./plainText";
import type { ImportOptions, SongImporter } from "./types";

const TAG = /^#([A-Za-z]+)=(.*)$/;
const EXTRA_HEADER = /^\s*(misc|unbekannt|unknown|zwischenspiel|interlude|coda|schluss|vorspiel|pre-?bridge)\s*(\d+)?\s*:?\s*$/i;

function header(line: string): { type: SectionType; label: string } | null {
  const h = detectHeader(line);
  if (h) return h;
  const m = EXTRA_HEADER.exec(line);
  return m ? { type: "custom", label: line.trim().replace(/:$/, "") } : null;
}
const keyOf = (line: string) => (header(line)?.label ?? line.trim()).toLowerCase();

function blocks(lines: string[]): string[][] {
  const out: string[][] = [[]];
  for (const line of lines) {
    if (line.trim() === "---") out.push([]);
    else out[out.length - 1]?.push(line);
  }
  return out;
}

/** SongBeamer .sng files (#Title=, #VerseOrder=) and pasted "title + order list, then --- sections" text. */
export function looksLikeSongBeamer(input: string): boolean {
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  if (lines.some((l) => /^#(Title|VerseOrder|Author|LangCount)=/i.test(l.trim()))) return true;
  const first = (blocks(lines)[0] ?? []).map((l) => l.trim()).filter(Boolean);
  return blocks(lines).length > 1 && first.length >= 2 && first.slice(1).every((l) => header(l));
}

export function parseSongBeamer(input: string, options: ImportOptions): SongContent {
  const lines = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const tags: Record<string, string> = {};
  let i = 0;
  while (i < lines.length && (TAG.test(lines[i]?.trim() ?? "") || (lines[i]?.trim() === "" && Object.keys(tags).length === 0))) {
    const m = TAG.exec(lines[i]?.trim() ?? "");
    if (m) tags[(m[1] ?? "").toLowerCase()] = (m[2] ?? "").trim();
    i++;
  }
  const parts = blocks(lines.slice(i));
  let title = tags["title"] ?? "";
  let order = (tags["verseorder"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const first = (parts[0] ?? []).map((l) => l.trim()).filter(Boolean);
  if (parts.length > 1 && first.length > 0 && !header(first[0] ?? "")) {
    // Pasted form: first block is the title plus an optional order list.
    if (first.slice(1).every((l) => header(l))) {
      if (!title) title = first[0] ?? "";
      if (order.length === 0) order = first.slice(1);
      parts.shift();
    }
  }

  const defs = new Map<string, { type: SectionType; label: string; slides: string[] }>();
  let unnamed = 0;
  for (const part of parts) {
    const trimmed = part.map((l) => l.trim());
    const startIdx = trimmed.findIndex(Boolean);
    if (startIdx < 0) continue;
    const h = header(trimmed[startIdx] ?? "");
    const body = h ? trimmed.slice(startIdx + 1) : trimmed.slice(startIdx);
    const info = h ?? { type: "verse" as SectionType, label: `Verse ${++unnamed}` };
    const slides: string[] = [];
    let page: string[] = [];
    const flush = () => { for (const c of chunkLines(page, options.maxLinesPerSlide)) slides.push(c.join("\n")); page = []; };
    for (const l of body) {
      if (l === "--") flush();
      else if (l) page.push(l);
    }
    flush();
    if (slides.length === 0) continue;
    const key = info.label.toLowerCase();
    const existing = defs.get(key);
    if (existing) existing.slides.push(...slides);
    else defs.set(key, { ...info, slides });
  }

  const sequence = order.length > 0
    ? order.map(keyOf).filter((k) => defs.has(k))
    : [...defs.keys()];
  // Sections listed in the order but missing from the order list still get kept at the end.
  if (order.length > 0) for (const k of defs.keys()) if (!sequence.includes(k)) sequence.push(k);

  // Sections are laid out in play order (repeats copied), so the song plays correctly by default.
  const sections: Section[] = sequence.map((k) => {
    const d = defs.get(k)!;
    return { id: uid("sec"), type: d.type, label: d.label, slides: d.slides.map((text) => ({ id: uid("sl"), text })) };
  });
  const bpm = Number(tags["bpm"] ?? tags["tempo"]);
  return {
    title: options.title?.trim() || title || "Untitled",
    artist: tags["author"] ?? tags["artist"] ?? "",
    key: tags["key"] ?? "",
    language: tags["language"] ?? "",
    tags: [],
    notes: tags["comments"] ?? "",
    sections,
    ...(Number.isFinite(bpm) && bpm > 0 ? { bpm } : {}),
  };
}

export const songBeamerImporter: SongImporter = {
  id: "songbeamer",
  label: "SongBeamer",
  extensions: [".sng"],
  parse: parseSongBeamer,
};
