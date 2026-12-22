import type { AudienceStyle, Settings } from "./settings";
import type { OutputKind, PresentSlide } from "./types";
import { firstLine } from "./slides";

export interface OutputState {
  enabled: boolean;
  black: boolean;
}

/** Temporary pairing QR shown on Stage or Audience outputs while Stage Wi-Fi is running. */
export interface QrOverlay {
  url: string;
  /** Short host:port display string without the pairing token. */
  label: string;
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
  livestream: Settings["livestream"];
  qrOverlay?: QrOverlay | null;
  /** Optional stage-only alert banner shown at the bottom of the Stage display & Stage Wi-Fi tablets. */
  stageAlert?: string | undefined;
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

/** Chroma is for HDMI/window capture; transparent requires alpha-aware capture. */
export function livestreamBackground(mode: Settings["livestream"]["background"]): string {
  return mode === "green" ? "#00ff00" : mode === "blue" ? "#0000ff" : "transparent";
}

/** Text only: do not accidentally cover the video with PDF pages or timer backgrounds. */
export function livestreamContent(slide: PresentSlide | null): PresentSlide | null {
  return !slide || slide.presentation || slide.countdown || slide.sectionType === "media" ? null : slide;
}
