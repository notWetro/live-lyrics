/** Song arrangements (versions) and per-schedule-entry musical settings. */
import { uid } from "../id";
import type { Arrangement, Section, SongContent, SongEntry } from "../types";
import { keyUsesFlats, normalizeKey, semitonesBetween, transposeKey } from "./transpose";

export function findArrangement(content: SongContent, arrangementId: string | undefined): Arrangement | null {
  if (!arrangementId) return null;
  return content.arrangements?.find((a) => a.id === arrangementId) ?? null;
}

/** Sections in play order. No arrangement = the song's own section order. Repeats are allowed. */
export function arrangementSections(content: SongContent, arrangement: Arrangement | null): Section[] {
  if (!arrangement) return content.sections;
  const byId = new Map(content.sections.map((s) => [s.id, s]));
  return arrangement.sectionIds.flatMap((id) => {
    const s = byId.get(id);
    return s ? [s] : [];
  });
}

/** Key the chords are written in: the arrangement's own key, else the song's. Never changed by transposing. */
export function originalKey(content: SongContent, arrangement: Arrangement | null): string {
  return arrangement?.key || content.key;
}

export interface EntryMusic {
  arrangement: Arrangement | null;
  sections: Section[];
  originalKey: string;
  /** Key shown and played for this entry. */
  key: string;
  bpm: number | null;
  semitones: number;
  flats: boolean;
}

type EntrySettings = Partial<Pick<SongEntry, "arrangementId" | "key" | "bpm">>;

export function resolveEntryMusic(content: SongContent, entry: EntrySettings = {}): EntryMusic {
  const arrangement = findArrangement(content, entry.arrangementId);
  const orig = originalKey(content, arrangement);
  const key = entry.key && orig ? entry.key : orig;
  return {
    arrangement,
    sections: arrangementSections(content, arrangement),
    originalKey: orig,
    key,
    bpm: entry.bpm ?? arrangement?.bpm ?? content.bpm ?? null,
    semitones: semitonesBetween(orig, key),
    flats: keyUsesFlats(key),
  };
}

/** "Key: G | BPM: 120". BPM is never shown without the key. Empty when the song has neither. */
export function formatMusicInfo(key: string, bpm: number | null): string {
  if (!key && !bpm) return "";
  return `Key: ${key || "–"} | BPM: ${bpm ?? "–"}`;
}

/**
 * Switches the entry's arrangement. The chosen key is kept unless the new arrangement
 * has its own default key; the song itself is never changed.
 */
export function withArrangement(entry: SongEntry, content: SongContent, arrangementId: string | null): SongEntry {
  const next: SongEntry = { ...entry };
  if (arrangementId) next.arrangementId = arrangementId;
  else delete next.arrangementId;
  const arr = findArrangement(content, arrangementId ?? undefined);
  if (arr?.key) delete next.key;
  return next;
}

/** Sets the entry's key; choosing the original key clears the override. */
export function withKey(entry: SongEntry, content: SongContent, key: string | null): SongEntry {
  const next: SongEntry = { ...entry };
  const orig = originalKey(content, findArrangement(content, entry.arrangementId));
  if (!key || !orig || semitonesBetween(orig, key) === 0) delete next.key;
  else next.key = normalizeKey(key);
  return next;
}

/** Moves the entry's key by ±n semitones, always computed from the original key. */
export function shiftKey(entry: SongEntry, content: SongContent, delta: number): SongEntry {
  const music = resolveEntryMusic(content, entry);
  if (!music.originalKey) return entry;
  return withKey(entry, content, transposeKey(music.originalKey, music.semitones + delta));
}

export function withBpm(entry: SongEntry, bpm: number | null): SongEntry {
  const next: SongEntry = { ...entry };
  if (bpm && bpm > 0) next.bpm = Math.round(bpm);
  else delete next.bpm;
  return next;
}

export function newArrangement(content: SongContent, name: string): Arrangement {
  return { id: uid("arr"), name, description: "", sectionIds: content.sections.map((s) => s.id) };
}
