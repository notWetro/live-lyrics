/**
 * ChordPro inline chords: "[C]Amazing [G]Grace". The bracketed source is what we store;
 * lyrics and chords are derived from it, so export/re-import keeps the original notation.
 */
import { transposeChord } from "./transpose";

export interface ChordSegment {
  /** Chord placed above the start of `text`, or null for text before the first chord. */
  chord: string | null;
  text: string;
}

const CHORD_TOKEN = /\[([^\]\n]*)\]/g;

export function hasChords(text: string | undefined): boolean {
  return /\[[^\]\n]+\]/.test(text ?? "");
}

/** Lyrics only: every [chord] removed. */
export function stripChords(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(CHORD_TOKEN, "").replace(/ {2,}/g, " ").trimEnd())
    .join("\n");
}

/** Splits one line into chord/text segments. */
export function parseChordLine(line: string): ChordSegment[] {
  const out: ChordSegment[] = [];
  let last = 0;
  let chord: string | null = null;
  for (const m of line.matchAll(CHORD_TOKEN)) {
    const at = m.index ?? 0;
    if (at > last || chord !== null) out.push({ chord, text: line.slice(last, at) });
    chord = (m[1] ?? "").trim();
    last = at + m[0].length;
  }
  if (last < line.length || chord !== null || out.length === 0) out.push({ chord, text: line.slice(last) });
  return out;
}

export function parseChordPro(text: string): ChordSegment[][] {
  return text.split("\n").map(parseChordLine);
}

/** Transposes every [chord] in ChordPro text; lyrics stay untouched. */
export function transposeChordPro(text: string, semitones: number, flats: boolean): string {
  return text.replace(CHORD_TOKEN, (_, c: string) => `[${transposeChord(c, semitones, flats)}]`);
}

/**
 * Classic two-line form (chord line above lyric line) with chords at the column of their syllable.
 * Used for plain-text export and tests.
 */
export function toChordOverLyrics(line: string): { chords: string; lyrics: string } {
  let chords = "";
  let lyrics = "";
  for (const seg of parseChordLine(line)) {
    if (seg.chord) {
      if (chords.length > lyrics.length) lyrics = lyrics.padEnd(chords.length, " ");
      chords = chords.padEnd(lyrics.length, " ") + seg.chord + " ";
    }
    lyrics += seg.text;
  }
  return { chords: chords.trimEnd(), lyrics: lyrics.trimEnd() };
}
