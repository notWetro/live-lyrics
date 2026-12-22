import type { OutputFrame } from "./output";
import type { PresentSlide } from "./types";
import type { Settings, TimeFormat } from "./settings";

/** Whitelisted slide navigation commands an authorized tablet may send when host enables remote control. */
export type RemoteSlideCommand = "next" | "prev";

/** Only stage content crosses the LAN: never library records, file paths or image data. */
export interface RemoteStageFrame {
  version: 1;
  sentAt: number;
  title: string;
  info: string;
  key: string;
  bpm: number | null;
  slideNumber: number;
  slideCount: number;
  black: boolean;
  slide: PresentSlide | null;
  next: PresentSlide | null;
  stage: Settings["stage"];
  timeFormat: TimeFormat;
  /** Computer's absolute target timestamp, not the tablet's timezone. */
  countdownEnd: number | null;
  /** True only when the host explicitly allows remote Next/Prev slide control. */
  remoteControl: boolean;
  /** Optional stage-only alert banner text. */
  stageAlert?: string | undefined;
}

function textSlide(slide: PresentSlide | null): PresentSlide | null {
  if (!slide) return null;
  const { presentation, countdown, ...text } = slide;
  return {
    ...text,
    ...(presentation ? { text: `PDF · Page ${presentation.page + 1}`, sectionType: "media" as const } : {}),
    ...(countdown ? { countdown: { target: countdown.target, position: countdown.position, ...(countdown.message ? { message: countdown.message } : {}) } } : {}),
  };
}

export function remoteStageFrame(frame: OutputFrame, timeFormat: TimeFormat, now: Date, remoteControl = false): RemoteStageFrame {
  const black = frame.black; // Independent of whether a physical stage window is open.
  let countdownEnd: number | null = null;
  if (frame.slide?.countdown && !black) {
    const [h, m] = frame.slide.countdown.target.split(":").map(Number);
    const end = new Date(now);
    end.setHours(h ?? 0, m ?? 0, 0, 0);
    countdownEnd = end.getTime();
  }
  return {
    version: 1, sentAt: now.getTime(), black,
    title: black ? "" : frame.title, info: black ? "" : frame.info,
    key: black ? "" : frame.key, bpm: black ? null : frame.bpm,
    slideNumber: frame.slideNumber, slideCount: frame.slideCount,
    slide: black ? null : textSlide(frame.slide), next: black ? null : textSlide(frame.next),
    stage: frame.stage, timeFormat, countdownEnd, remoteControl,
    ...(black ? {} : frame.stageAlert ? { stageAlert: frame.stageAlert } : {}),
  };
}

export function stageJoinUrl(address: string, port: number, token: string): string {
  return `http://${address}:${port}/remote/stage#${encodeURIComponent(token)}`;
}

export function validStagePort(value: number): boolean {
  return Number.isInteger(value) && value >= 1024 && value <= 65535;
}
