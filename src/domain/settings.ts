export type TextAlign = "left" | "center" | "right";
export type TextPosition = "top" | "middle" | "bottom";
export type TimeFormat = "24h" | "12h";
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
  };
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
  workspace: { showNextFirstLine: true },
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
    stage: { ...DEFAULT_SETTINGS.stage, ...p.stage, showSongTitle: p.stage?.showSongTitle ?? p.stage?.showInfo ?? DEFAULT_SETTINGS.stage.showSongTitle },
    stageWifi: { ...DEFAULT_SETTINGS.stageWifi, ...p.stageWifi },
    livestream: { ...DEFAULT_SETTINGS.livestream, ...p.livestream },
    displays: { ...DEFAULT_SETTINGS.displays, ...p.displays },
    workspace: { ...DEFAULT_SETTINGS.workspace, ...p.workspace },
  };
}
