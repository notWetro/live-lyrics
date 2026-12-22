import type { EndOfEntryAction } from "./live";

export type { EndOfEntryAction };
export type TextAlign = "left" | "center" | "right";
export type TextPosition = "top" | "middle" | "bottom";
export type TimeFormat = "24h" | "12h";
export type DateFormat = "DMY" | "YMD" | "MDY";
export type PptxImportMode = "auto" | "builtin";

export interface Settings {
  general: {
    theme: "dark" | "light";
    fontFamily: string;
    fontSize: number;
    background: string;
    textColor: string;
    /** Clock display: 24-hour or AM/PM. */
    timeFormat: TimeFormat;
    /** Date display: DD.MM.YYYY, YYYY-MM-DD, or MM/DD/YYYY. */
    dateFormat: DateFormat;
    /** Behavior when clicking Next on the last slide of a song/PDF/deck. */
    endOfEntryAction: EndOfEntryAction;
    /** PowerPoint import engine: "auto" (use PowerPoint/LibreOffice if installed, else built-in) or "builtin". */
    pptxImportMode?: PptxImportMode;
  };
  audience: {
    /** Empty string = use general default. */
    fontFamily: string;
    fontSize: number;
    align: TextAlign;
    /** Vertical position of the text block on the audience screen. */
    position: TextPosition;
    background: string;
    textColor: string;
    autoScale: boolean;
    resolution: string;
    /** Chords above the lyrics. Off by default: the congregation sees lyrics only. */
    showChords: boolean;
    /** "Key: G | BPM: 120" in a bottom corner. */
    showMusicInfo: boolean;
    showSongTitle: boolean;
    showSectionName: boolean;
  };
  stage: {
    layout: "split" | "stacked";
    /** Share of the stage canvas given to the current slide (50..85%, default 60%). */
    currentShare: number;
    /** Use a separate stage layout and current/next split when presenting PPT/PDF/image decks. */
    presentationLayoutEnabled: boolean;
    /** Stage layout for PPT/PDF/image decks when `presentationLayoutEnabled` is true. */
    presentationLayout: "split" | "stacked" | "current-only";
    /** Share of the stage canvas given to the current PPT/PDF slide (50..85%, default 75%). */
    presentationCurrentShare: number;
    showCurrent: boolean;
    showNext: boolean;
    showNextFirstLine: boolean;
    showChords: boolean;
    showNextChords: boolean;
    showSongTitle: boolean;
    showInfo: boolean;
    showNotes: boolean;
    showMusicInfo: boolean;
    background: string;
    textColor: string;
    accentColor: string;
  };
  stageWifi: { port: number };
  livestream: {
    fontFamily: string;
    fontSize: number;
    textColor: string;
    align: TextAlign;
    position: TextPosition;
    /** Text box height and edge margin, in pixels on the 1080p canvas. */
    boxHeight: number;
    margin: number;
    background: "transparent" | "green" | "blue";
    shadow: boolean;
    showSongTitle: boolean;
    showSectionName: boolean;
  };
  displays: {
    audienceDisplayId: string;
    stageDisplayId: string;
    livestreamDisplayId: string;
    livestreamFullscreen: boolean;
    fullscreen: boolean;
  };
  workspace: {
    showNextFirstLine: boolean;
    /** Minimum thumbnail width (px) in the center slide overview grid. */
    slideSize: number;
    /** Width (px) of the right live-preview panel, scaling Audience/Stage/Livestream previews. */
    previewWidth: number;
  };
}

export const SLIDE_SIZE_RANGE = { min: 130, max: 420, default: 220, step: 20 } as const;
export const PREVIEW_WIDTH_RANGE = { min: 240, max: 560, default: 320, step: 20 } as const;
export const STAGE_CURRENT_SHARE_RANGE = { min: 50, max: 85, default: 60, presentationDefault: 75, step: 5 } as const;

export function clampStageCurrentShare(value?: number, fallback: number = STAGE_CURRENT_SHARE_RANGE.default): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(STAGE_CURRENT_SHARE_RANGE.max, Math.max(STAGE_CURRENT_SHARE_RANGE.min, Math.round(value)));
}

export interface ResolvedStageLayout {
  layout: "split" | "stacked";
  showNextPanel: boolean;
  currentFlex: number;
  nextFlex: number;
}

/** Resolves effective stage layout and current/next flex proportions for lyrics vs PPT/PDF decks. */
export function resolveStageLayout(stage: Settings["stage"], isPresentation: boolean): ResolvedStageLayout {
  const wantsNext = stage.showNext || stage.showNextFirstLine;
  if (isPresentation && stage.presentationLayoutEnabled) {
    const presLayout = stage.presentationLayout ?? "split";
    const currentFlex = clampStageCurrentShare(stage.presentationCurrentShare, STAGE_CURRENT_SHARE_RANGE.presentationDefault);
    return {
      layout: presLayout === "stacked" ? "stacked" : "split",
      showNextPanel: presLayout !== "current-only" && wantsNext,
      currentFlex,
      nextFlex: 100 - currentFlex,
    };
  }
  const currentFlex = clampStageCurrentShare(stage.currentShare, STAGE_CURRENT_SHARE_RANGE.default);
  return {
    layout: stage.layout,
    showNextPanel: wantsNext,
    currentFlex,
    nextFlex: 100 - currentFlex,
  };
}

export function clampSlideSize(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return SLIDE_SIZE_RANGE.default;
  return Math.min(SLIDE_SIZE_RANGE.max, Math.max(SLIDE_SIZE_RANGE.min, Math.round(value)));
}

export function clampPreviewWidth(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return PREVIEW_WIDTH_RANGE.default;
  return Math.min(PREVIEW_WIDTH_RANGE.max, Math.max(PREVIEW_WIDTH_RANGE.min, Math.round(value)));
}

export const FONT_OPTIONS = [
  { value: "Montserrat Variable", label: "Montserrat" },
  { value: "Inter Variable", label: "Inter" },
  { value: "Merriweather", label: "Merriweather" },
  { value: "system-ui", label: "System UI" },
  { value: "Georgia", label: "Georgia" },
];

export const DEFAULT_SETTINGS: Settings = {
  general: {
    theme: "dark",
    fontFamily: "Montserrat Variable",
    fontSize: 84,
    background: "#000000",
    textColor: "#ffffff",
    timeFormat: "24h",
    dateFormat: "DMY",
    endOfEntryAction: "next",
  },
  audience: {
    fontFamily: "",
    fontSize: 84,
    align: "center",
    position: "middle",
    background: "",
    textColor: "",
    autoScale: true,
    resolution: "1920x1080",
    showChords: false,
    showMusicInfo: false,
    showSongTitle: false,
    showSectionName: false,
  },
  stage: {
    layout: "split",
    currentShare: STAGE_CURRENT_SHARE_RANGE.default,
    presentationLayoutEnabled: false,
    presentationLayout: "split",
    presentationCurrentShare: STAGE_CURRENT_SHARE_RANGE.presentationDefault,
    showCurrent: true,
    showNext: true,
    showNextFirstLine: true,
    showChords: true,
    showNextChords: false,
    showSongTitle: true,
    showInfo: true,
    showNotes: true,
    showMusicInfo: true,
    background: "#0b0b0c",
    textColor: "#f5f5f5",
    accentColor: "#f5b942",
  },
  stageWifi: { port: 8088 },
  livestream: {
    fontFamily: "Montserrat Variable", fontSize: 64, textColor: "#ffffff",
    align: "center", position: "bottom", boxHeight: 300, margin: 80,
    background: "transparent", shadow: true, showSongTitle: false, showSectionName: false,
  },
  displays: { audienceDisplayId: "", stageDisplayId: "", livestreamDisplayId: "", fullscreen: true, livestreamFullscreen: false },
  workspace: { showNextFirstLine: true, slideSize: SLIDE_SIZE_RANGE.default, previewWidth: PREVIEW_WIDTH_RANGE.default },
};

export function resolveAudienceStyle(s: Settings) {
  return {
    fontFamily: s.audience.fontFamily || s.general.fontFamily,
    fontSize: s.audience.fontSize || s.general.fontSize,
    align: s.audience.align,
    position: s.audience.position ?? "middle",
    background: s.audience.background || s.general.background,
    textColor: s.audience.textColor || s.general.textColor,
    autoScale: s.audience.autoScale,
    showChords: s.audience.showChords,
    showMusicInfo: s.audience.showMusicInfo,
    showSongTitle: s.audience.showSongTitle ?? false,
    showSectionName: s.audience.showSectionName ?? false,
    showNextFirstLine: s.workspace.showNextFirstLine,
  };
}
export type AudienceStyle = ReturnType<typeof resolveAudienceStyle>;

export function mergeSettings(partial: unknown): Settings {
  const p = (partial ?? {}) as Partial<Settings>;
  return {
    general: { ...DEFAULT_SETTINGS.general, ...p.general },
    audience: { ...DEFAULT_SETTINGS.audience, ...p.audience },
    stage: {
      ...DEFAULT_SETTINGS.stage,
      ...p.stage,
      currentShare: clampStageCurrentShare(p.stage?.currentShare, STAGE_CURRENT_SHARE_RANGE.default),
      presentationCurrentShare: clampStageCurrentShare(p.stage?.presentationCurrentShare, STAGE_CURRENT_SHARE_RANGE.presentationDefault),
      showSongTitle: p.stage?.showSongTitle ?? p.stage?.showInfo ?? DEFAULT_SETTINGS.stage.showSongTitle,
    },
    stageWifi: { ...DEFAULT_SETTINGS.stageWifi, ...p.stageWifi },
    livestream: { ...DEFAULT_SETTINGS.livestream, ...p.livestream },
    displays: { ...DEFAULT_SETTINGS.displays, ...p.displays },
    workspace: {
      ...DEFAULT_SETTINGS.workspace,
      ...p.workspace,
      slideSize: clampSlideSize(p.workspace?.slideSize),
      previewWidth: clampPreviewWidth(p.workspace?.previewWidth),
    },
  };
}
