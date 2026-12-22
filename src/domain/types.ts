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
  /** Optional scripture reference / caption line styled distinctly from the body text. */
  reference?: string;
  /** Where to show `reference` ("top" | "bottom"); defaults to "bottom". */
  referencePosition?: "top" | "bottom";
  /** Optional highlight color for `reference` (e.g. "#f5b942"). */
  referenceColor?: string;
  /** Optional per-slide text alignment override without changing global audience song alignment. */
  align?: "left" | "center" | "right";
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

export interface PresentationAutoAdvance {
  /** Whether slides advance automatically while this entry is live. */
  enabled: boolean;
  /** Seconds per slide (clamped to 1..3600). */
  intervalSeconds: number;
  /** Whether to wrap back to slide 1 after the last slide. */
  loop: boolean;
}

/**
 * A PDF, PPTX, image, or image slideshow deck imported into the schedule. The pages are rendered
 * once at import and stored locally as 1920x1080 images, so presenting them never needs PowerPoint
 * or the internet.
 */
export interface PresentationEntry {
  id: string;
  type: "presentation";
  title: string;
  presentationId: string;
  pageCount: number;
  /** Optional kind hint for image slideshows vs imported PDF/PPTX decks. */
  kind?: "slideshow";
  /** Optional auto-advance settings (works for slideshows, PDFs, and PPTX decks). */
  autoAdvance?: PresentationAutoAdvance;
}

/** Metadata for a stored presentation; page images live under their own storage keys. */
export interface PresentationMedia {
  id: string;
  name: string;
  pageCount: number;
  createdAt: number;
}

/** One rendered slide, already letterboxed onto a 1920x1080 canvas. */
export interface PresentationPage {
  data: string;
  width: number;
  height: number;
}

/** A presentation together with its pages, used by schedule file export/import. */
export interface PresentationBundle {
  meta: PresentationMedia;
  pages: PresentationPage[];
}

/** Organizational divider / section marker with zero slides (skipped during live projection). */
export interface PlaceholderEntry {
  id: string;
  type: "placeholder";
  title: string;
  /** Optional highlight hex color (e.g. "#3b82f6") to visually structure the schedule. */
  color?: string;
}
/** Where the countdown sits on the audience screen. */
export type TimerPosition = "top-left" | "top-center" | "top-right" | "middle-left" | "middle-center" | "middle-right" | "bottom-left" | "bottom-center" | "bottom-right";
/** Counts down to a time of day (e.g. "10:00"), optionally over a background picture. */
export interface CountdownEntry {
  id: string;
  type: "countdown";
  title: string;
  /** Target time of day, 24-hour "HH:MM". */
  target: string;
  position: TimerPosition;
  /** Text shown above the timer, e.g. "Service starts in". */
  message?: string;
  /** Background picture as a downscaled JPEG data URL. */
  background?: string;
}
export type ScheduleEntry = SongEntry | TextEntry | PresentationEntry | PlaceholderEntry | CountdownEntry;

export interface Schedule {
  id: string;
  name: string;
  entries: ScheduleEntry[];
  createdAt: number;
  updatedAt: number;
}

export type TemplateItemPosition = "before" | "after";

export interface ScheduleTemplateItem {
  id: string;
  position: TemplateItemPosition;
  entry: ScheduleEntry;
}

/** Reusable schedule template (e.g. with countdowns, slideshows, dividers) applied during ChurchTools import. */
export interface ScheduleTemplate {
  id: string;
  name: string;
  items: ScheduleTemplateItem[];
  createdAt: number;
  updatedAt: number;
}

/** A slide flattened for presentation. */
export interface PresentSlide {
  key: string;
  index: number;
  sectionType: SectionType | "text" | "media";
  sectionLabel: string;
  /** Lyrics only, chords removed. For a presentation page this is a short label ("Slide 3"). */
  text: string;
  /** ChordPro source, already transposed for the entry. Only present when the slide has chords. */
  chordText?: string;
  /** Legacy chord line, transposed. */
  chords?: string;
  stageNotes?: string;
  reference?: string;
  referencePosition?: "top" | "bottom";
  referenceColor?: string;
  align?: "left" | "center" | "right";
  /** Reference to an imported PDF page. Small enough to send through the output bus. */
  presentation?: { id: string; page: number };
  countdown?: { target: string; position: TimerPosition; message?: string; background?: string };
}

/** Output kinds; add more (e.g. "livestream") without touching the live engine. */
export type OutputKind = "audience" | "stage" | "livestream";
export const OUTPUT_KINDS: OutputKind[] = ["audience", "stage", "livestream"];
