import type { SongContent } from "../types";

/** A pluggable importer. Add OpenLyrics, ChordPro, SongSelect… by implementing this. */
export interface SongImporter {
  id: string;
  label: string;
  extensions: string[];
  parse(input: string, options: ImportOptions): SongContent;
}

export interface ImportOptions {
  maxLinesPerSlide: number;
  title?: string;
}
