/**
 * Keys and chord transposition, international notation (B = German H, Bb = German B).
 * Rules: docs/MUSIC.md. Always transpose from the original chords, never from already transposed ones.
 */

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const BASE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Canonical key names offered in key pickers. */
export const MAJOR_KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
export const MINOR_KEYS = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];
export const KEY_OPTIONS = [...MAJOR_KEYS, ...MINOR_KEYS];

/** Major keys (by pitch class) whose signature uses flats. */
const FLAT_MAJORS = new Set([1, 3, 5, 8, 10]);

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** Pitch class (0–11) of a note name like "F#", "Bb", "Cb", or null. */
export function noteIndex(note: string): number | null {
  const m = /^([A-G])(#|b)?$/.exec(note);
  if (!m) return null;
  const base = BASE[m[1] ?? ""];
  if (base === undefined) return null;
  return mod12(base + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0));
}

export interface ParsedKey {
  root: number;
  minor: boolean;
  /** The key name itself was spelled with b / #. */
  spelling: "flat" | "sharp" | "natural";
}

/** Parses "G", "Em", "F#m", "Bb", "Bbmin", "A minor". */
export function parseKey(key: string | undefined): ParsedKey | null {
  const m = /^\s*([A-G])(#|b)?\s*(m|min|minor|moll)?\s*(maj|major|dur)?\s*$/.exec(key ?? "");
  if (!m) return null;
  const root = noteIndex(`${m[1] ?? ""}${m[2] ?? ""}`);
  if (root === null) return null;
  return { root, minor: !!m[3], spelling: m[2] === "b" ? "flat" : m[2] === "#" ? "sharp" : "natural" };
}

/** Whether chords in this key are written with flats (F, Bb, Eb, Ab, Db, Dm, Gm, Cm…). */
export function keyUsesFlats(key: string | undefined): boolean {
  const k = parseKey(key);
  if (!k) return false;
  if (k.spelling !== "natural") return k.spelling === "flat";
  const major = k.minor ? mod12(k.root + 3) : k.root;
  return FLAT_MAJORS.has(major);
}

/** Semitones (0–11) from one key to another, or 0 when either is unknown. */
export function semitonesBetween(from: string | undefined, to: string | undefined): number {
  const a = parseKey(from);
  const b = parseKey(to);
  if (!a || !b) return 0;
  return mod12(b.root - a.root);
}

/** Key moved by n semitones, spelled canonically ("G" +1 → "Ab", "Em" +2 → "F#m"). */
export function transposeKey(key: string, semitones: number): string {
  const k = parseKey(key);
  if (!k) return key;
  const idx = mod12(k.root + semitones);
  return (k.minor ? MINOR_KEYS[idx] : MAJOR_KEYS[idx]) ?? key;
}

/** Same pitch, canonical spelling ("A#" → "Bb", "Gbm" → "F#m"). */
export function normalizeKey(key: string): string {
  return transposeKey(key, 0);
}

const NOTE = "[A-G](?:#|b)?";
// Chord quality: m, maj7, sus4, add9, dim, aug, +, °, ø, 7, b9, #11, (no3)…
const SUFFIX = "(?:maj|min|m|M|dim|aug|sus|add|alt|no|omit|[0-9]|[#b+\\-°ø()^,])*";
const CHORD_RE = new RegExp(`^(${NOTE})(${SUFFIX})(?:/(${NOTE}))?$`);

export function isChord(token: string): boolean {
  return CHORD_RE.test(token.trim());
}

function moveNote(note: string, semitones: number, flats: boolean): string {
  const idx = noteIndex(note);
  if (idx === null) return note;
  const names = flats ? FLAT_NAMES : SHARP_NAMES;
  return names[mod12(idx + semitones)] ?? note;
}

/**
 * Transposes one chord symbol, including slash chords (C/E). Anything that is not a chord
 * (N.C., x2, a typo) is returned unchanged. `flats` chooses the spelling of the result.
 */
export function transposeChord(chord: string, semitones: number, flats: boolean): string {
  const m = CHORD_RE.exec(chord.trim());
  if (!m) return chord;
  if (mod12(semitones) === 0) return chord.trim();
  const root = moveNote(m[1] ?? "", semitones, flats);
  const bass = m[3] ? `/${moveNote(m[3], semitones, flats)}` : "";
  return `${root}${m[2] ?? ""}${bass}`;
}

/** Transposes every chord token in a plain chord line ("G  G7  C | D"), keeping spacing. */
export function transposeChordLine(line: string, semitones: number, flats: boolean): string {
  return line.replace(/[^\s|]+/g, (tok) => transposeChord(tok, semitones, flats));
}
