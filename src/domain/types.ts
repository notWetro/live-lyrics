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
  text: string;
  /** Chord line(s), shown on stage output only. */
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

export interface SongContent {
  title: string;
  artist: string;
  key: string;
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
}

export interface TextEntry {
  id: string;
  type: "text";
  title: string;
  slides: Slide[];
}

/** Extend this union for media, scripture, countdowns, … */
export type ScheduleEntry = SongEntry | TextEntry;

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
  text: string;
  chords?: string;
  stageNotes?: string;
}

/** Output kinds; add more (e.g. "livestream") without touching the live engine. */
export type OutputKind = "audience" | "stage";
export const OUTPUT_KINDS: OutputKind[] = ["audience", "stage"];
