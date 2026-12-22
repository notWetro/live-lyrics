import type { EndOfEntryAction } from "./live";

export type { EndOfEntryAction };
export type TextAlign = "left" | "center" | "right";
export type TextPosition = "top" | "middle" | "bottom";
export type TimeFormat = "24h" | "12h";
export type DateFormat = "DMY" | "YMD" | "MDY";
export type PptxImportMode = "auto" | "builtin";
export type UiLanguage = "en" | "de";

export interface Settings {
  general: {
    /** Application UI language: English ("en") or German ("de"). */
    language: UiLanguage;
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
    /** Opt-in keyboard Quick-Jump to song sections (V/C/P/G/Shift+B/I/O/T). Off by default. */
    quickJumpEnabled: boolean;
  };
  audience: {
    /** Empty string = use general default. */
    fontFamily: string;
    fontSize: number;
    align: TextAlign;
    /** Vertical position of the text block on the audience screen. */
    position: TextPosition;
    background: string;
    /** Optional downscaled JPEG data URL shown behind lyrics/text slides on Audience. */
    backgroundImage: string;
    /** Dark overlay percentage (0..90%) over `backgroundImage` to keep text legible. */
    backgroundDim: number;
    textColor: string;
    autoScale: boolean;
    resolution: string;
    /** Chords above the lyrics. Off by default: the congregation sees lyrics only. */
    showChords: boolean;
    /** "Key: G | BPM: 120" in a bottom corner. */
    showMusicInfo: boolean;
    showSongTitle: boolean;
    showSectionName: boolean;
    /** Smooth crossfade for lyrics and text slides. */
    fadeEnabled: boolean;
    /** Crossfade duration in milliseconds for lyrics and text slides (50..1500ms). */
    fadeDurationMs: number;
    /** Separate crossfade toggle for PPT / PDF / image presentations. */
    presentationFadeEnabled: boolean;
    /** Crossfade duration in milliseconds for PPT / PDF / image presentations (50..1500ms). */
    presentationFadeDurationMs: number;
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
    /** Standout highlight color for bottom-bar Stage Alerts on the stage display and tablets. */
    alertColor: string;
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
export const FADE_DURATION_RANGE = { min: 50, max: 1500, default: 200, presentationDefault: 250, step: 50 } as const;
export const BACKGROUND_DIM_RANGE = { min: 0, max: 90, default: 45, step: 5 } as const;

export function clampFadeDuration(value?: number, fallback: number = FADE_DURATION_RANGE.default): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(FADE_DURATION_RANGE.max, Math.max(FADE_DURATION_RANGE.min, Math.round(value)));
}

export function clampBackgroundDim(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return BACKGROUND_DIM_RANGE.default;
  return Math.min(BACKGROUND_DIM_RANGE.max, Math.max(BACKGROUND_DIM_RANGE.min, Math.round(value)));
}

/** Returns high-contrast dark or light text color for a given hex background color (e.g. Stage Alert banner). */
export function contrastTextColor(hex: string): "#0b0b0c" | "#ffffff" {
  const clean = hex.trim().replace(/^#/, "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return "#0b0b0c";
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.52 ? "#0b0b0c" : "#ffffff";
}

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
    language: "en",
    theme: "dark",
    fontFamily: "Montserrat Variable",
    fontSize: 84,
    background: "#000000",
    textColor: "#ffffff",
    timeFormat: "24h",
    dateFormat: "DMY",
    endOfEntryAction: "next",
    quickJumpEnabled: false,
  },
  audience: {
    fontFamily: "",
    fontSize: 84,
    align: "center",
    position: "middle",
    background: "",
    backgroundImage: "",
    backgroundDim: BACKGROUND_DIM_RANGE.default,
    textColor: "",
    autoScale: true,
    resolution: "1920x1080",
    showChords: false,
    showMusicInfo: false,
    showSongTitle: false,
    showSectionName: false,
    fadeEnabled: true,
    fadeDurationMs: FADE_DURATION_RANGE.default,
    presentationFadeEnabled: false,
    presentationFadeDurationMs: FADE_DURATION_RANGE.presentationDefault,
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
    alertColor: "#f59e0b",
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
    backgroundImage: s.audience.backgroundImage ?? "",
    backgroundDim: clampBackgroundDim(s.audience.backgroundDim),
    textColor: s.audience.textColor || s.general.textColor,
    autoScale: s.audience.autoScale,
    showChords: s.audience.showChords,
    showMusicInfo: s.audience.showMusicInfo,
    showSongTitle: s.audience.showSongTitle ?? false,
    showSectionName: s.audience.showSectionName ?? false,
    showNextFirstLine: s.workspace.showNextFirstLine,
    fadeEnabled: s.audience.fadeEnabled ?? DEFAULT_SETTINGS.audience.fadeEnabled,
    fadeDurationMs: clampFadeDuration(s.audience.fadeDurationMs, FADE_DURATION_RANGE.default),
    presentationFadeEnabled: s.audience.presentationFadeEnabled ?? false,
    presentationFadeDurationMs: clampFadeDuration(s.audience.presentationFadeDurationMs, FADE_DURATION_RANGE.presentationDefault),
  };
}
export type AudienceStyle = ReturnType<typeof resolveAudienceStyle>;

export function mergeSettings(partial: unknown): Settings {
  const p = (partial ?? {}) as Partial<Settings>;
  const lang: UiLanguage = p.general?.language === "de" ? "de" : "en";
  return {
    general: { ...DEFAULT_SETTINGS.general, ...p.general, language: lang },
    audience: {
      ...DEFAULT_SETTINGS.audience,
      ...p.audience,
      backgroundImage: typeof p.audience?.backgroundImage === "string" ? p.audience.backgroundImage : DEFAULT_SETTINGS.audience.backgroundImage,
      backgroundDim: clampBackgroundDim(p.audience?.backgroundDim),
      fadeEnabled: p.audience?.fadeEnabled ?? DEFAULT_SETTINGS.audience.fadeEnabled,
      fadeDurationMs: clampFadeDuration(p.audience?.fadeDurationMs, FADE_DURATION_RANGE.default),
      presentationFadeEnabled: Boolean(p.audience?.presentationFadeEnabled),
      presentationFadeDurationMs: clampFadeDuration(p.audience?.presentationFadeDurationMs, FADE_DURATION_RANGE.presentationDefault),
    },
    stage: {
      ...DEFAULT_SETTINGS.stage,
      ...p.stage,
      currentShare: clampStageCurrentShare(p.stage?.currentShare, STAGE_CURRENT_SHARE_RANGE.default),
      presentationCurrentShare: clampStageCurrentShare(p.stage?.presentationCurrentShare, STAGE_CURRENT_SHARE_RANGE.presentationDefault),
      showSongTitle: p.stage?.showSongTitle ?? p.stage?.showInfo ?? DEFAULT_SETTINGS.stage.showSongTitle,
      alertColor: p.stage?.alertColor || DEFAULT_SETTINGS.stage.alertColor,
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
