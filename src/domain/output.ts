import type { AudienceStyle, Settings } from "./settings";
import type { OutputKind, PresentSlide } from "./types";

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
