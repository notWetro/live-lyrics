import type { AudienceStyle, Settings } from "./settings";
import type { OutputKind, PresentSlide } from "./types";
import { firstLine } from "./slides";

export interface OutputState {
  enabled: boolean;
  black: boolean;
}

/** Everything an output window needs to render. Serializable: sent over the output bus. */
export interface OutputFrame {
  kind: OutputKind;
  enabled: boolean;
  black: boolean;
  slide: PresentSlide | null;
  next: PresentSlide | null;
  title: string;
  info: string;
  /** Key and BPM in effect for the live entry ("" for text slides). */
  key: string;
  bpm: number | null;
  slideNumber: number;
  slideCount: number;
  audience: AudienceStyle;
  stage: Settings["stage"];
}

/** What an output actually shows after its own enabled/black state is applied. */
export function visibleSlide(frame: Pick<OutputFrame, "enabled" | "black" | "slide">): PresentSlide | null {
  if (!frame.enabled || frame.black) return null;
  return frame.slide;
}

/** What the audience canvas renders. Chords only when that output has them switched on. */
export function audienceContent(
  slide: Pick<PresentSlide, "text" | "chordText"> | null,
  style: Pick<AudienceStyle, "showChords">,
): { text: string; chordText: string | null } | null {
  if (!slide) return null;
  return { text: slide.text, chordText: style.showChords && slide.chordText ? slide.chordText : null };
}

export function audienceNextLine(slide: { text: string } | null, next: { text: string } | null, show: boolean): string {
  return show && slide && next ? firstLine(next.text) : "";
}

/** Labels apply to songs only; index is the slide's position in the chosen arrangement. */
export function audienceLabels(
  slide: Partial<Pick<PresentSlide, "index" | "sectionType" | "sectionLabel" | "presentation">> | null,
  title: string,
  style: Pick<AudienceStyle, "showSongTitle" | "showSectionName">,
): { title: string; section: string } {
  if (!slide?.sectionType || slide.sectionType === "text" || slide.sectionType === "media" || slide.presentation) {
    return { title: "", section: "" };
  }
  return {
    title: style.showSongTitle && slide.index === 0 ? title : "",
    section: style.showSectionName ? (slide.sectionLabel ?? "") : "",
  };
}
