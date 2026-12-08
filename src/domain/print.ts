/** Song sheet printing. Print options are separate from output settings and never change song data. */
import { resolveEntryMusic } from "./music/arrangements";
import { hasChords } from "./music/chordpro";
import { transposeChordPro } from "./music/chordpro";
import type { SectionType, SongContent, SongEntry } from "./types";

export interface PrintPart {
  /** Unique per occurrence (a chorus played twice is two parts). */
  key: string;
  label: string;
  type: SectionType;
  /** ChordPro text of the whole section, transposed. */
  text: string;
  hasChords: boolean;
}

export interface PrintOptions {
  title: boolean;
  artist: boolean;
  key: boolean;
  bpm: boolean;
  sectionLabels: boolean;
  notes: boolean;
  /** Global chord switch; per-part choices apply only while it is on. */
  chords: boolean;
  /** Parts not listed are included, with chords. */
  parts: Record<string, { include: boolean; chords: boolean }>;
}

export const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  title: true,
  artist: true,
  key: true,
  bpm: true,
  sectionLabels: true,
  notes: false,
  chords: true,
  parts: {},
};

type EntrySettings = Partial<Pick<SongEntry, "arrangementId" | "key" | "bpm">>;

export function buildPrintParts(content: SongContent, settings: EntrySettings = {}): PrintPart[] {
  const music = resolveEntryMusic(content, settings);
  const seen = new Map<string, number>();
  return music.sections.map((section) => {
    const n = seen.get(section.id) ?? 0;
    seen.set(section.id, n + 1);
    const text = section.slides.map((s) => s.text.trim()).filter(Boolean).join("\n");
    return {
      key: `${section.id}:${n}`,
      label: section.label,
      type: section.type,
      text: transposeChordPro(text, music.semitones, music.flats),
      hasChords: hasChords(text),
    };
  });
}

export function partIncluded(o: PrintOptions, key: string): boolean {
  return o.parts[key]?.include ?? true;
}

/** Chords print for a part only when chords are on globally and for that part. */
export function partPrintsChords(o: PrintOptions, part: PrintPart): boolean {
  return o.chords && part.hasChords && (o.parts[part.key]?.chords ?? true);
}

export function setAllPartChords(o: PrintOptions, parts: PrintPart[], chords: boolean): PrintOptions {
  const next = { ...o.parts };
  for (const p of parts) next[p.key] = { include: partIncluded(o, p.key), chords };
  return { ...o, chords: chords ? true : o.chords, parts: next };
}

export interface PrintLayout {
  fontPt: number;
  columns: 1 | 2;
  pages: number;
}

// A4 portrait, 12 mm margins: 186 x 273 mm. 1pt = 0.3528 mm.
const USABLE_HEIGHT_MM = 273;
const HEADER_MM = 22;
const LINE_HEIGHT = 1.3;
const CHORD_ROW = 0.75; // chord row height relative to a lyric line
const GAP_LINES = 0.9; // space between sections
const MAX_PT = 14;
const MIN_PT = 10;

/** Line units the sheet needs: lyric lines, chord rows and section gaps. */
export function printLineUnits(parts: PrintPart[], o: PrintOptions): number {
  let units = 0;
  for (const p of parts) {
    if (!partIncluded(o, p.key)) continue;
    const chords = partPrintsChords(o, p);
    for (const line of p.text.split("\n")) units += 1 + (chords && hasChords(line) ? CHORD_ROW : 0);
    units += (o.sectionLabels ? 1 : 0) + GAP_LINES;
  }
  return units;
}

/**
 * Picks a compact but readable layout: one column on one page if possible, otherwise two columns,
 * otherwise more pages at the minimum readable size (never below MIN_PT).
 */
export function printLayout(units: number, hasHeader = true): PrintLayout {
  const lineMm = (pt: number) => pt * 0.3528 * LINE_HEIGHT;
  const avail = USABLE_HEIGHT_MM - (hasHeader ? HEADER_MM : 0);
  const fit = (cols: number) => avail * cols / Math.max(1, units) / (0.3528 * LINE_HEIGHT);
  const one = fit(1);
  if (one >= MIN_PT + 1) return { fontPt: Math.min(MAX_PT, Math.floor(one * 2) / 2), columns: 1, pages: 1 };
  const two = fit(2);
  if (two >= MIN_PT) return { fontPt: Math.min(12, Math.floor(two * 2) / 2), columns: 2, pages: 1 };
  const perPage = (avail * 2) / lineMm(MIN_PT);
  return { fontPt: MIN_PT, columns: 2, pages: Math.ceil(units / perPage) };
}
