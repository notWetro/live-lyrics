// Pure domain model. No React, no browser or native APIs here.

export type SectionType =
  | "verse"
  | "chorus"
  | "pre-chorus"
  | "bridge"
  | "intro"
  | "outro"
  | "tag"
  | "custom";

export const SECTION_TYPES: { value: SectionType; label: string; short: string }[] = [
  { value: "verse", label: "Verse", short: "V" },
  { value: "chorus", label: "Chorus", short: "C" },
  { value: "pre-chorus", label: "Pre-Chorus", short: "PC" },
  { value: "bridge", label: "Bridge", short: "B" },
  { value: "intro", label: "Intro", short: "I" },
  { value: "outro", label: "Outro", short: "O" },
  { value: "tag", label: "Tag", short: "T" },
  { value: "custom", label: "Custom", short: "•" },
];

export interface Slide {
  id: string;
  /** Lyrics in ChordPro form: chords inline in brackets, e.g. "[G]Amazing [C]grace". */
  text: string;
  /** Legacy separate chord line (older songs). New songs keep chords inline in `text`. */
  chords?: string;
  /** Stage-only notes for musicians. */
  stageNotes?: string;
}

export interface Section {
  id: string;
  type: SectionType;
  label: string;
  slides: Slide[];
}

/**
 * A version of a song (e.g. "Edu", "Manu"): its own section order (repeats allowed),
 * optionally its own key and BPM. Sections, and so the original chords, live on the song.
 */
export interface Arrangement {
  id: string;
  name: string;
  description: string;
  /** Section ids in play order. */
  sectionIds: string[];
  /** Original key of this version's chords; defaults to the song key. */
  key?: string;
  bpm?: number;
}

export interface SongContent {
  title: string;
  artist: string;
  /** Original key the chords are written in. Transposing never changes it. */
  key: string;
  bpm?: number;
  /** Versions; without one the song plays its sections in order. */
  arrangements?: Arrangement[];
  language: string;
  tags: string[];
  notes: string;
  sections: Section[];
}

/** Immutable snapshot of a song's content. */
export interface SongRevision {
  id: string;
  songId: string;
  rev: number;
  createdAt: number;
  content: SongContent;
}

/** Stable song identity; content lives in revisions. */
export interface Song {
  id: string;
  latestRevisionId: string;
  latestRev: number;
  createdAt: number;
  updatedAt: number;
}

export interface SongEntry {
  id: string;
  type: "song";
  songId: string;
  /** Pinned revision: later song edits never silently change a schedule. */
  revisionId: string;
  /** Chosen arrangement; absent = the song's default section order. */
  arrangementId?: string;
  /** Key for this entry only; chords are transposed from the original key. */
  key?: string;
  /** BPM override for this entry only. */
  bpm?: number;
}

export interface TextEntry {
  id: string;
  type: "text";
  title: string;
  slides: Slide[];
}

/** Extend this union for media, scripture, countdowns, … */
export interface PlaceholderEntry { id: string; type: "placeholder"; title: string }
export type ScheduleEntry = SongEntry | TextEntry | PlaceholderEntry;

export interface Schedule {
  id: string;
  name: string;
  entries: ScheduleEntry[];
  createdAt: number;
  updatedAt: number;
}

/** A slide flattened for presentation. */
export interface PresentSlide {
  key: string;
  index: number;
  sectionType: SectionType | "text";
  sectionLabel: string;
  /** Lyrics only, chords removed. */
  text: string;
  /** ChordPro source, already transposed for the entry. Only present when the slide has chords. */
  chordText?: string;
  /** Legacy chord line, transposed. */
  chords?: string;
  stageNotes?: string;
}

/** Output kinds; add more (e.g. "livestream") without touching the live engine. */
export type OutputKind = "audience" | "stage";
export const OUTPUT_KINDS: OutputKind[] = ["audience", "stage"];
