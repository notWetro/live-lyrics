import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ChurchToolsSettings } from "./ChurchToolsSettings";
import { StageWifiSettings } from "./StageWifiSettings";
import { ArrowRight, Download, ImagePlus, Info, Monitor, RefreshCw, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PanelHeader } from "@/components/app/AppShell";
import { LivestreamSlide } from "@/components/output/LivestreamSlide";
import { AudienceSlide } from "@/components/output/AudienceSlide";
import { ScaledCanvas } from "@/components/output/ScaledCanvas";
import { StageView } from "@/components/output/StageView";
import {
  BACKGROUND_DIM_RANGE,
  clampBackgroundDim,
  clampFadeDuration,
  clampStageCurrentShare,
  FADE_DURATION_RANGE,
  FONT_OPTIONS,
  resolveAudienceStyle,
  STAGE_CURRENT_SHARE_RANGE,
  type DateFormat,
  type EndOfEntryAction,
  type PptxImportMode,
  type Settings,
  type UiLanguage,
} from "@/domain/settings";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { services, type DisplayInfo, type OfficeConverterKind } from "@/services";
import { exportSettingsBackup, importSettingsBackupFile } from "@/state/backup";
import { useLibrary } from "@/state/library";
import { syncOpenOutputDisplay, useFrames } from "@/state/presentation";

type Section = keyof Settings;
function useSet() {
  const update = useLibrary((s) => s.updateSettings);
  return <K extends Section>(section: K, patch: Partial<Settings[K]>) => update((s) => ({ ...s, [section]: { ...s[section], ...patch } }));
}

const TABS = ["general", "audience", "stage", "livestream", "displays", "integrations"] as const;

function monitorOptions(list: DisplayInfo[], currentId: string) {
  const opts = [
    { value: "__none", label: "Automatic (secondary monitor)" },
    ...list.map((x) => ({ value: x.id, label: `${x.label}${x.primary ? " · Primary" : ""} — ${x.width}×${x.height}` })),
  ];
  if (currentId && !list.some((x) => x.id === currentId)) {
    opts.push({ value: currentId, label: `${currentId} (disconnected)` });
  }
  return opts;
}

function monitorSummary(list: DisplayInfo[], currentId: string): string {
  if (!currentId) return "Automatic (secondary monitor)";
  const found = list.find((x) => x.id === currentId);
  return found ? `${found.label} (${found.width}×${found.height})` : `${currentId} (disconnected)`;
}

export function SettingsView({ initialTab }: { initialTab?: string }) {
  const { t, lang } = useT();
  const settings = useLibrary((s) => s.settings);
  const set = useSet();
  const frames = useFrames();
  const [tab, setTab] = useState<string>(() => (initialTab && (TABS as readonly string[]).includes(initialTab) ? initialTab : "general"));
  const [monitors, setMonitors] = useState<DisplayInfo[]>([]);
  const [officeConverter, setOfficeConverter] = useState<OfficeConverterKind | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const refreshMonitors = useCallback(() => {
    void services.displays.listDisplays().then(setMonitors).catch(() => setMonitors([]));
  }, []);
  useEffect(() => {
    refreshMonitors();
    void services.office?.detectConverter().then(setOfficeConverter).catch(() => setOfficeConverter(null));
  }, [refreshMonitors]);
  useEffect(() => {
    if (initialTab && (TABS as readonly string[]).includes(initialTab)) setTab(initialTab);
  }, [initialTab]);
  const updateDisplays = (patch: Partial<Settings["displays"]>) => {
    set("displays", patch);
    if ("audienceDisplayId" in patch || "fullscreen" in patch) void syncOpenOutputDisplay("audience");
    if ("stageDisplayId" in patch || "fullscreen" in patch) void syncOpenOutputDisplay("stage");
    if ("livestreamDisplayId" in patch || "livestreamFullscreen" in patch) void syncOpenOutputDisplay("livestream");
  };
  const sampleText = "Amazing grace! How sweet the sound\nThat saved a wretch like me!";
  const { general: g, audience: a, stage: st, livestream: ls, displays: d } = settings;
  const showPreviewPane = tab === "general" || tab === "audience" || tab === "stage" || tab === "livestream";

  const pickAudienceBackground = async () => {
    const file = await services.files.pickBinaryFile([".jpg", ".jpeg", ".png", ".webp"]);
    if (!file) return;
    try {
      const { imageToDataUrl } = await import("@/lib/imageData");
      const dataUrl = await imageToDataUrl(file.data, file.name);
      set("audience", { backgroundImage: dataUrl });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read background image.");
    }
  };

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title={t("settings.title")} />
      <Tabs
        value={tab}
        onValueChange={setTab}
        className={cn(
          "grid min-h-0 flex-1 gap-0",
          showPreviewPane ? "grid-cols-[196px_minmax(0,1fr)_380px] xl:grid-cols-[196px_minmax(0,1fr)_420px]" : "grid-cols-[196px_minmax(0,1fr)]",
        )}
      >
        <TabsList className="flex h-full flex-col items-stretch justify-start gap-0.5 rounded-none border-r border-border bg-panel p-1.5">
          {TABS.map((tabId) => (
            <TabsTrigger key={tabId} value={tabId} className="justify-start rounded-sm px-2.5 py-1.5 text-xs">
              {t(`settings.tab.${tabId}` as const)}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="min-h-0 overflow-y-auto p-4">
          <TabsContent value="general" className="mt-0 max-w-xl space-y-5">
            <SettingsSection title={t("settings.sec.appearance")}>
              <Row label={t("settings.language")}>
                <Choice
                  value={g.language ?? "en"}
                  onChange={(v) => set("general", { language: v as UiLanguage })}
                  options={[
                    { value: "en", label: "English" },
                    { value: "de", label: "Deutsch" },
                  ]}
                />
              </Row>
              <Row label={t("settings.theme")}>
                <Choice value={g.theme} onChange={(v) => set("general", { theme: v as "dark" | "light" })} options={[{ value: "dark", label: t("settings.dark") }, { value: "light", label: t("settings.light") }]} />
              </Row>
              <Row label={t("settings.defaultFont")}><Choice value={g.fontFamily} onChange={(v) => set("general", { fontFamily: v })} options={FONT_OPTIONS} /></Row>
              <Row label={t("settings.defaultFontSize")}><Num value={g.fontSize} onChange={(v) => set("general", { fontSize: v })} /></Row>
              <Row label={t("settings.defaultBg")}><Color value={g.background} onChange={(v) => set("general", { background: v })} /></Row>
              <Row label={t("settings.defaultText")}><Color value={g.textColor} onChange={(v) => set("general", { textColor: v })} /></Row>
            </SettingsSection>

            <SettingsSection title={t("settings.sec.formats")}>
              <Row label={t("settings.timeFormat")}>
                <Choice value={g.timeFormat ?? "24h"} onChange={(v) => set("general", { timeFormat: v as "24h" | "12h" })} options={[{ value: "24h", label: "24-hour (14:30)" }, { value: "12h", label: "12-hour (2:30 PM)" }]} />
              </Row>
              <Row label={t("settings.dateFormat")}>
                <Choice
                  value={g.dateFormat ?? "DMY"}
                  onChange={(v) => set("general", { dateFormat: v as DateFormat })}
                  options={[
                    { value: "DMY", label: "DD.MM.YYYY (22.12.2026)" },
                    { value: "YMD", label: "YYYY-MM-DD (2026-12-22)" },
                    { value: "MDY", label: "MM/DD/YYYY (12/22/2026)" },
                  ]}
                />
              </Row>
              <Row label={t("settings.nextOnLast")}>
                <Choice
                  value={g.endOfEntryAction ?? "next"}
                  onChange={(v) => set("general", { endOfEntryAction: v as EndOfEntryAction })}
                  options={
                    lang === "de"
                      ? [
                          { value: "next", label: "Zum nächsten Eintrag weitergehen" },
                          { value: "stay", label: "Auf letzter Folie bleiben" },
                          { value: "clear", label: "Text ausblenden / leeren" },
                        ]
                      : [
                          { value: "next", label: "Advance to next schedule item" },
                          { value: "stay", label: "Stay on last slide (do nothing)" },
                          { value: "clear", label: "Go black / clear output" },
                        ]
                  }
                />
              </Row>
              <Row label={t("settings.quickJump")}>
                <Switch
                  checked={g.quickJumpEnabled ?? false}
                  onCheckedChange={(v) => set("general", { quickJumpEnabled: v })}
                  aria-label="Enable Quick-Jump song section hotkeys"
                />
              </Row>
              <Hint>
                {lang === "de" ? (
                  <>
                    Wenn aktiv, springst du mit <strong className="text-foreground">V</strong> (Verse), <strong className="text-foreground">C</strong> (Chorus),{" "}
                    <strong className="text-foreground">P</strong> (Pre-Chorus), <strong className="text-foreground">G</strong> / <strong className="text-foreground">⇧B</strong> (Bridge),{" "}
                    <strong className="text-foreground">I</strong> (Intro), <strong className="text-foreground">O</strong> (Outro) oder <strong className="text-foreground">T</strong> (Tag) direkt zu Song-Teilen.{" "}
                    <strong className="text-foreground">B</strong> bleibt immer für Publikum schwarz.
                  </>
                ) : (
                  <>
                    When enabled, press <strong className="text-foreground">V</strong> (Verse), <strong className="text-foreground">C</strong> (Chorus),{" "}
                    <strong className="text-foreground">P</strong> (Pre-Chorus), <strong className="text-foreground">G</strong> / <strong className="text-foreground">⇧B</strong> (Bridge),{" "}
                    <strong className="text-foreground">I</strong> (Intro), <strong className="text-foreground">O</strong> (Outro), or <strong className="text-foreground">T</strong> (Tag) to jump directly to song parts.{" "}
                    <strong className="text-foreground">B</strong> always stays Audience Black.
                  </>
                )}
              </Hint>
            </SettingsSection>

            <SettingsSection title={t("settings.sec.imports")}>
              <Row label={t("settings.pptxImport")}>
                <Choice
                  value={g.pptxImportMode ?? "auto"}
                  onChange={(v) => set("general", { pptxImportMode: v as PptxImportMode })}
                  options={[
                    { value: "auto", label: lang === "de" ? "Automatisch (PowerPoint / LibreOffice falls installiert)" : "Automatic (PowerPoint / LibreOffice if installed)" },
                    { value: "builtin", label: lang === "de" ? "Eingebauter Offline-Renderer" : "Built-in offline renderer" },
                  ]}
                />
              </Row>
              <Hint>
                {officeConverter === "powerpoint"
                  ? "Detected Microsoft PowerPoint — imported .pptx decks use native Office export (with click-reveal steps) and fall back to the built-in renderer automatically."
                  : officeConverter === "libreoffice"
                    ? "Detected LibreOffice — imported .pptx decks use silent headless LibreOffice export (with click-reveal steps) and fall back to the built-in renderer automatically."
                    : "No local PowerPoint or LibreOffice detected — .pptx files are rendered with the built-in offline renderer (supports bullets and click-reveal animations)."}
              </Hint>
            </SettingsSection>

            <SettingsSection title={t("settings.sec.backup")}>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  disabled={backupBusy}
                  onClick={async () => {
                    setBackupBusy(true);
                    try {
                      await exportSettingsBackup();
                      toast.success(lang === "de" ? "Einstellungen & Vorlagen exportiert" : "Exported settings & templates");
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : String(e));
                    } finally {
                      setBackupBusy(false);
                    }
                  }}
                >
                  <Download className="h-3.5 w-3.5" /> {t("settings.backupExport")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  disabled={backupBusy}
                  onClick={async () => {
                    setBackupBusy(true);
                    try {
                      await importSettingsBackupFile();
                    } finally {
                      setBackupBusy(false);
                    }
                  }}
                >
                  <Upload className="h-3.5 w-3.5" /> {t("settings.backupImport")}
                </Button>
              </div>
              <Hint>{t("settings.backupHint")}</Hint>
            </SettingsSection>
          </TabsContent>

          <TabsContent value="audience" className="mt-0 max-w-xl space-y-5">
            <MonitorBanner
              label={t("settings.monitor")}
              buttonLabel={t("settings.tab.displays")}
              summary={monitorSummary(monitors, d.audienceDisplayId)}
              onOpenDisplays={() => setTab("displays")}
            />

            <SettingsSection title={t("settings.sec.typographyColors")}>
              <Row label={t("settings.fontFamily")}>
                <Choice value={a.fontFamily || "__default"} onChange={(v) => set("audience", { fontFamily: v === "__default" ? "" : v })} options={[{ value: "__default", label: lang === "de" ? "Standard verwenden" : "Use default" }, ...FONT_OPTIONS]} />
              </Row>
              <Row label={t("settings.fontSizeMax")}><Num value={a.fontSize} onChange={(v) => set("audience", { fontSize: v })} /></Row>
              <Row label={t("settings.textAlign")}>
                <Choice value={a.align} onChange={(v) => set("audience", { align: v as "left" | "center" | "right" })} options={[{ value: "left", label: lang === "de" ? "Links" : "Left" }, { value: "center", label: lang === "de" ? "Zentriert" : "Center" }, { value: "right", label: lang === "de" ? "Rechts" : "Right" }]} />
              </Row>
              <Row label={t("settings.textPosition")}>
                <Choice value={a.position ?? "middle"} onChange={(v) => set("audience", { position: v as "top" | "middle" | "bottom" })} options={[{ value: "top", label: lang === "de" ? "Oben" : "Top" }, { value: "middle", label: lang === "de" ? "Mitte" : "Middle" }, { value: "bottom", label: lang === "de" ? "Unten" : "Bottom" }]} />
              </Row>
              <Row label={t("settings.bgColor")}><Color value={a.background || g.background} onChange={(v) => set("audience", { background: v })} /></Row>
              <Row label={t("settings.bgImage")}>
                <div className="flex flex-wrap items-center gap-2">
                  {a.backgroundImage && (
                    <img
                      src={a.backgroundImage}
                      alt="Audience background"
                      className="h-9 w-16 border border-border object-cover"
                    />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 text-xs"
                    onClick={() => void pickAudienceBackground()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {a.backgroundImage ? t("settings.changeImage") : t("settings.chooseImage")}
                  </Button>
                  {a.backgroundImage && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-destructive"
                      onClick={() => set("audience", { backgroundImage: "" })}
                    >
                      <X className="h-3.5 w-3.5" /> {t("common.remove")}
                    </Button>
                  )}
                </div>
              </Row>
              {a.backgroundImage && (
                <Row label={t("settings.bgDim")}>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={BACKGROUND_DIM_RANGE.min}
                      max={BACKGROUND_DIM_RANGE.max}
                      step={BACKGROUND_DIM_RANGE.step}
                      aria-label="Audience background dim"
                      value={clampBackgroundDim(a.backgroundDim)}
                      onChange={(e) => set("audience", { backgroundDim: clampBackgroundDim(Number(e.target.value)) })}
                      className="h-1.5 w-36 cursor-pointer accent-primary"
                    />
                    <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">
                      {clampBackgroundDim(a.backgroundDim)}%
                    </span>
                  </div>
                </Row>
              )}
              <Row label={t("settings.textColor")}><Color value={a.textColor || g.textColor} onChange={(v) => set("audience", { textColor: v })} /></Row>
              <Row label={t("settings.autoScale")}><Switch checked={a.autoScale} onCheckedChange={(v) => set("audience", { autoScale: v })} aria-label="Automatic font scaling" /></Row>
            </SettingsSection>

            <SettingsSection title={t("settings.sec.transitions")}>
              <Row label={t("settings.lyricsFade")}>
                <Switch
                  checked={a.fadeEnabled ?? true}
                  onCheckedChange={(v) => set("audience", { fadeEnabled: v })}
                  aria-label="Crossfade lyrics and text slides"
                />
              </Row>
              {(a.fadeEnabled ?? true) && (
                <Row label={t("settings.lyricsFadeDuration")}>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={FADE_DURATION_RANGE.min}
                      max={FADE_DURATION_RANGE.max}
                      step={FADE_DURATION_RANGE.step}
                      aria-label="Lyrics crossfade duration"
                      value={clampFadeDuration(a.fadeDurationMs, FADE_DURATION_RANGE.default)}
                      onChange={(e) => set("audience", { fadeDurationMs: clampFadeDuration(Number(e.target.value), FADE_DURATION_RANGE.default) })}
                      className="h-1.5 w-36 cursor-pointer accent-primary"
                    />
                    <span className="w-16 text-right text-xs tabular-nums text-muted-foreground">
                      {clampFadeDuration(a.fadeDurationMs, FADE_DURATION_RANGE.default)} ms
                    </span>
                  </div>
                </Row>
              )}
              <Row label={t("settings.pptFade")}>
                <Switch
                  checked={a.presentationFadeEnabled ?? false}
                  onCheckedChange={(v) => set("audience", { presentationFadeEnabled: v })}
                  aria-label="Crossfade PPT and PDF slides"
                />
              </Row>
              {a.presentationFadeEnabled && (
                <Row label={t("settings.pptFadeDuration")}>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={FADE_DURATION_RANGE.min}
                      max={FADE_DURATION_RANGE.max}
                      step={FADE_DURATION_RANGE.step}
                      aria-label="PPT/PDF crossfade duration"
                      value={clampFadeDuration(a.presentationFadeDurationMs, FADE_DURATION_RANGE.presentationDefault)}
                      onChange={(e) => set("audience", { presentationFadeDurationMs: clampFadeDuration(Number(e.target.value), FADE_DURATION_RANGE.presentationDefault) })}
                      className="h-1.5 w-36 cursor-pointer accent-primary"
                    />
                    <span className="w-16 text-right text-xs tabular-nums text-muted-foreground">
                      {clampFadeDuration(a.presentationFadeDurationMs, FADE_DURATION_RANGE.presentationDefault)} ms
                    </span>
                  </div>
                </Row>
              )}
            </SettingsSection>

            <SettingsSection title={t("settings.sec.overlays")}>
              <Row label={t("settings.songTitleFirst")}><Switch checked={a.showSongTitle ?? false} onCheckedChange={(v) => set("audience", { showSongTitle: v })} aria-label="Show song title on first slide" /></Row>
              <Row label={t("settings.slideSectionName")}><Switch checked={a.showSectionName ?? false} onCheckedChange={(v) => set("audience", { showSectionName: v })} aria-label="Show slide section name" /></Row>
              <Row label={t("settings.nextLine")}><Switch checked={settings.workspace.showNextFirstLine} onCheckedChange={(v) => set("workspace", { showNextFirstLine: v })} aria-label="Show next line on audience display" /></Row>
              <Row label={t("settings.showChords")}><Switch checked={a.showChords} onCheckedChange={(v) => set("audience", { showChords: v })} aria-label="Show chords on audience display" /></Row>
              <Row label={t("settings.showKeyBpm")}><Switch checked={a.showMusicInfo} onCheckedChange={(v) => set("audience", { showMusicInfo: v })} aria-label="Show key and BPM on audience display" /></Row>
            </SettingsSection>

            <SettingsSection title={t("settings.sec.canvas")}>
              <Row label={t("settings.displayResolution")}>
                <Choice value={a.resolution} onChange={(v) => set("audience", { resolution: v })} options={["1920x1080", "1280x720", "3840x2160"].map((r) => ({ value: r, label: r }))} />
              </Row>
              <Hint>Slides are laid out on a 16:9 canvas and scaled to the output; resolution is applied to native output windows in the desktop build.</Hint>
            </SettingsSection>
          </TabsContent>

          <TabsContent value="stage" className="mt-0 max-w-xl space-y-5">
            <MonitorBanner
              label={t("settings.monitor")}
              buttonLabel={t("settings.tab.displays")}
              summary={monitorSummary(monitors, d.stageDisplayId)}
              onOpenDisplays={() => setTab("displays")}
            />

            <SettingsSection title={t("settings.sec.layout")}>
              <Row label="Layout">
                <Choice value={st.layout} onChange={(v) => set("stage", { layout: v as "split" | "stacked" })} options={[{ value: "split", label: "Current | Next (side by side)" }, { value: "stacked", label: "Current over next" }]} />
              </Row>
              <Row label="Current / Next size">
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={STAGE_CURRENT_SHARE_RANGE.min}
                    max={STAGE_CURRENT_SHARE_RANGE.max}
                    step={STAGE_CURRENT_SHARE_RANGE.step}
                    aria-label="Stage current slide size"
                    value={clampStageCurrentShare(st.currentShare)}
                    onChange={(e) => set("stage", { currentShare: clampStageCurrentShare(Number(e.target.value)) })}
                    className="h-1.5 w-36 cursor-pointer accent-primary"
                  />
                  <span className="w-20 text-right text-xs tabular-nums text-muted-foreground">
                    {clampStageCurrentShare(st.currentShare)}% / {100 - clampStageCurrentShare(st.currentShare)}%
                  </span>
                </div>
              </Row>
              <div className="space-y-3 rounded-sm border border-border bg-panel/60 p-3">
                <Row label="Separate layout for PPT / PDF">
                  <Switch
                    checked={st.presentationLayoutEnabled ?? false}
                    onCheckedChange={(v) => set("stage", { presentationLayoutEnabled: v })}
                    aria-label="Separate stage layout for PPT and PDF"
                  />
                </Row>
                {st.presentationLayoutEnabled && (
                  <>
                    <Row label="PPT / PDF layout">
                      <Choice
                        value={st.presentationLayout ?? "split"}
                        onChange={(v) => set("stage", { presentationLayout: v as "split" | "stacked" | "current-only" })}
                        options={[
                          { value: "split", label: "Current | Next (side by side)" },
                          { value: "stacked", label: "Current over next" },
                          { value: "current-only", label: "Current slide only (no next)" },
                        ]}
                      />
                    </Row>
                    {(st.presentationLayout ?? "split") !== "current-only" && (
                      <Row label="PPT / PDF current / next size">
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={STAGE_CURRENT_SHARE_RANGE.min}
                            max={STAGE_CURRENT_SHARE_RANGE.max}
                            step={STAGE_CURRENT_SHARE_RANGE.step}
                            aria-label="Stage PPT/PDF current slide size"
                            value={clampStageCurrentShare(st.presentationCurrentShare, STAGE_CURRENT_SHARE_RANGE.presentationDefault)}
                            onChange={(e) => set("stage", { presentationCurrentShare: clampStageCurrentShare(Number(e.target.value), STAGE_CURRENT_SHARE_RANGE.presentationDefault) })}
                            className="h-1.5 w-36 cursor-pointer accent-primary"
                          />
                          <span className="w-20 text-right text-xs tabular-nums text-muted-foreground">
                            {clampStageCurrentShare(st.presentationCurrentShare, STAGE_CURRENT_SHARE_RANGE.presentationDefault)}% / {100 - clampStageCurrentShare(st.presentationCurrentShare, STAGE_CURRENT_SHARE_RANGE.presentationDefault)}%
                          </span>
                        </div>
                      </Row>
                    )}
                  </>
                )}
              </div>
            </SettingsSection>

            <SettingsSection title={t("settings.sec.visibleElements")}>
              {([
                ["showCurrent", lang === "de" ? "Aktuelle Folie" : "Current slide"],
                ["showNext", lang === "de" ? "Nächste Folie" : "Next slide"],
                ["showNextFirstLine", lang === "de" ? "Erste Zeile nächste Folie" : "Next slide first line"],
                ["showChords", lang === "de" ? "Akkorde" : "Chords"],
                ["showNextChords", lang === "de" ? "Akkorde nächste Folie" : "Next slide chords"],
                ["showSongTitle", lang === "de" ? "Liedtitel" : "Song title"],
                ["showInfo", lang === "de" ? "Informationen" : "Information"],
                ["showNotes", lang === "de" ? "Musiker-Notizen" : "Musician notes"],
                ["showMusicInfo", lang === "de" ? "Tonart & BPM" : "Key & BPM"],
              ] as const).map(([k, label]) => (
                <Row key={k} label={label}><Switch checked={st[k]} onCheckedChange={(v) => set("stage", { [k]: v })} aria-label={label} /></Row>
              ))}
            </SettingsSection>

            <SettingsSection title={t("settings.sec.colors")}>
              <Row label={t("settings.bgColor")}><Color value={st.background} onChange={(v) => set("stage", { background: v })} /></Row>
              <Row label={t("settings.textColor")}><Color value={st.textColor} onChange={(v) => set("stage", { textColor: v })} /></Row>
              <Row label={lang === "de" ? "Akzentfarbe" : "Accent color"}><Color value={st.accentColor} onChange={(v) => set("stage", { accentColor: v })} /></Row>
              <Row label={t("settings.alertColor")}><Color value={st.alertColor || "#f59e0b"} onChange={(v) => set("stage", { alertColor: v })} /></Row>
            </SettingsSection>

            <StageWifiSettings port={settings.stageWifi.port} onPort={(port) => set("stageWifi", { port })} />
          </TabsContent>

          <TabsContent value="livestream" className="mt-0 max-w-xl space-y-5">
            <MonitorBanner
              label={t("settings.monitor")}
              buttonLabel={t("settings.tab.displays")}
              summary={`${monitorSummary(monitors, d.livestreamDisplayId)}${d.livestreamFullscreen ? " · Fullscreen" : ""}`}
              onOpenDisplays={() => setTab("displays")}
            />

            <SettingsSection title={t("settings.sec.typographyLayout")}>
              <Row label={t("settings.fontFamily")}><Choice value={ls.fontFamily} onChange={(v) => set("livestream", { fontFamily: v })} options={FONT_OPTIONS} /></Row>
              <Row label={t("settings.fontSizeMax")}><Num label="Livestream font size" value={ls.fontSize} onChange={(v) => set("livestream", { fontSize: v })} /></Row>
              <Row label={t("settings.textColor")}><Color value={ls.textColor} onChange={(v) => set("livestream", { textColor: v })} /></Row>
              <Row label={t("settings.textAlign")}><Choice value={ls.align} onChange={(v) => set("livestream", { align: v as "left" | "center" | "right" })} options={[{ value: "left", label: lang === "de" ? "Links" : "Left" }, { value: "center", label: lang === "de" ? "Zentriert" : "Center" }, { value: "right", label: lang === "de" ? "Rechts" : "Right" }]} /></Row>
              <Row label={t("settings.textPosition")}><Choice value={ls.position} onChange={(v) => set("livestream", { position: v as "top" | "middle" | "bottom" })} options={[{ value: "top", label: lang === "de" ? "Oben" : "Top" }, { value: "middle", label: lang === "de" ? "Mitte" : "Middle" }, { value: "bottom", label: lang === "de" ? "Unten" : "Bottom" }]} /></Row>
              <Row label={lang === "de" ? "Textfeld-Höhe (px)" : "Text box height (px)"}><Input aria-label="Livestream text box height" type="number" min={120} max={900} value={ls.boxHeight} onChange={(e) => set("livestream", { boxHeight: Math.min(900, Math.max(120, Number(e.target.value) || 120)) })} className="h-8 w-24" /></Row>
              <Row label={lang === "de" ? "Randabstand (px)" : "Edge margin (px)"}><Input aria-label="Livestream edge margin" type="number" min={0} max={200} value={ls.margin} onChange={(e) => set("livestream", { margin: Math.min(200, Math.max(0, Number(e.target.value) || 0)) })} className="h-8 w-24" /></Row>
            </SettingsSection>

            <SettingsSection title={t("settings.sec.captureLabels")}>
              <Row label={t("settings.bgColor")}><Choice value={ls.background} onChange={(v) => set("livestream", { background: v as "transparent" | "green" | "blue" })} options={[{ value: "transparent", label: lang === "de" ? "Transparent (Alpha-Capture)" : "Transparent (alpha capture)" }, { value: "green", label: "Chroma green" }, { value: "blue", label: "Chroma blue" }]} /></Row>
              <Row label={lang === "de" ? "Textschatten" : "Text shadow"}><Switch checked={ls.shadow} onCheckedChange={(v) => set("livestream", { shadow: v })} aria-label="Livestream text shadow" /></Row>
              <Row label={t("settings.songTitleFirst")}><Switch checked={ls.showSongTitle} onCheckedChange={(v) => set("livestream", { showSongTitle: v })} aria-label="Livestream song title on first slide" /></Row>
              <Row label={t("settings.slideSectionName")}><Switch checked={ls.showSectionName} onCheckedChange={(v) => set("livestream", { showSectionName: v })} aria-label="Livestream slide section name" /></Row>
              <Hint>Text-only output follows live lyrics and text slides without chords, next line, PDF decks or timers. Capture via HDMI with chroma-key green/blue or alpha-capable capture software.</Hint>
            </SettingsSection>
          </TabsContent>

          <TabsContent value="displays" className="mt-0 max-w-xl space-y-5">
            <DisplaysTab displays={d} list={monitors} onRefresh={refreshMonitors} onChange={updateDisplays} />
          </TabsContent>

          <TabsContent value="integrations" className="mt-0 max-w-xl space-y-4">
            <ChurchToolsSettings />
          </TabsContent>
        </div>

        {showPreviewPane && (
          <div className="min-h-0 space-y-3 overflow-y-auto border-l border-border bg-panel p-3">
            {(tab === "general" || tab === "audience") && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Audience preview</div>
                <ScaledCanvas className="aspect-video w-full border border-border">
                  <AudienceSlide slide={frames.audience.slide ?? { text: sampleText, index: 0, sectionType: "verse", sectionLabel: "Verse 1" }} title={frames.audience.slide ? frames.audience.title : "Amazing Grace"} next={frames.audience.next} style={resolveAudienceStyle(settings)} music={frames.audience.key ? frames.audience : { key: "G", bpm: 76 }} />
                </ScaledCanvas>
              </div>
            )}
            {(tab === "general" || tab === "stage") && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Stage preview</div>
                <ScaledCanvas className="aspect-video w-full border border-border">
                  <StageView frame={{ ...frames.stage, enabled: true }} />
                </ScaledCanvas>
              </div>
            )}
            {(tab === "general" || tab === "livestream") && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Livestream preview</div>
                <ScaledCanvas className="aspect-video w-full border border-border bg-muted">
                  <LivestreamSlide slide={frames.livestream.slide ?? { key: "sample", text: sampleText, index: 0, sectionType: "verse", sectionLabel: "Verse 1" }} title={frames.livestream.slide ? frames.livestream.title : "Amazing Grace"} style={ls} />
                </ScaledCanvas>
              </div>
            )}
          </div>
        )}
      </Tabs>
    </div>
  );
}

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div className="border-b border-border pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </div>
      <div className="space-y-2.5">{children}</div>
    </section>
  );
}

function MonitorBanner({
  label,
  buttonLabel,
  summary,
  onOpenDisplays,
}: {
  label: string;
  buttonLabel: string;
  summary: string;
  onOpenDisplays: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border border-border bg-panel/70 px-2.5 py-1.5 text-xs">
      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        <Monitor className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="truncate">
          {label} <strong className="font-medium text-foreground">{summary}</strong>
        </span>
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-6 shrink-0 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
        onClick={onOpenDisplays}
      >
        {buttonLabel} <ArrowRight className="h-3 w-3" />
      </Button>
    </div>
  );
}

function DisplaysTab({
  displays,
  list,
  onRefresh,
  onChange,
}: {
  displays: Settings["displays"];
  list: DisplayInfo[];
  onRefresh: () => void;
  onChange: (p: Partial<Settings["displays"]>) => void;
}) {
  const { t } = useT();
  const native = services.displays.native;
  return (
    <>
      {!native && (
        <Hint>
          Running in a browser: only the current screen can be seen and output windows open as normal browser windows you drag to a monitor yourself.
          Real monitor detection and placement come with the desktop build (see docs/TAURI.md).
        </Hint>
      )}
      <div className="border border-border">
        <div className="flex items-center justify-between bg-panel-header px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <span>{t("settings.detectedMonitors")}</span>
          <Button type="button" size="sm" variant="ghost" className="h-5 gap-1 px-1.5 text-[11px]" onClick={onRefresh}>
            <RefreshCw className="h-3 w-3" /> {t("settings.refresh")}
          </Button>
        </div>
        {list.map((x) => (
          <div key={x.id} className="flex justify-between border-t border-border px-2.5 py-1.5 text-xs">
            <span>{x.label}{x.primary ? " (primary)" : ""}</span>
            <span className="tabular-nums text-muted-foreground">{x.width}×{x.height}</span>
          </div>
        ))}
      </div>
      <SettingsSection title={t("settings.sec.monitorAssignment")}>
        <Row label={t("settings.audienceMonitor")}><Choice value={displays.audienceDisplayId || "__none"} onChange={(v) => onChange({ audienceDisplayId: v === "__none" ? "" : v })} options={monitorOptions(list, displays.audienceDisplayId)} /></Row>
        <Row label={t("settings.stageMonitor")}><Choice value={displays.stageDisplayId || "__none"} onChange={(v) => onChange({ stageDisplayId: v === "__none" ? "" : v })} options={monitorOptions(list, displays.stageDisplayId)} /></Row>
        <Row label={t("settings.livestreamMonitor")}><Choice value={displays.livestreamDisplayId || "__none"} onChange={(v) => onChange({ livestreamDisplayId: v === "__none" ? "" : v })} options={monitorOptions(list, displays.livestreamDisplayId)} /></Row>
      </SettingsSection>
      <SettingsSection title={t("settings.sec.windowMode")}>
        <Row label={t("settings.fullscreen")}><Switch checked={displays.fullscreen} onCheckedChange={(v) => onChange({ fullscreen: v })} aria-label="Open outputs fullscreen" /></Row>
        <Row label={t("settings.livestreamFullscreen")}><Switch checked={displays.livestreamFullscreen} onCheckedChange={(v) => onChange({ livestreamFullscreen: v })} aria-label="Open livestream fullscreen" /></Row>
        <Hint>Turn each output on or off from the Live panel or toolbar to open or close its window on the chosen monitor.</Hint>
      </SettingsSection>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[180px_minmax(0,1fr)] items-center gap-3">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex justify-start">{children}</div>
    </div>
  );
}
function Choice({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-64 text-xs"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}
function Num({ value, onChange, label }: { value: number; onChange: (v: number) => void; label?: string }) {
  return <Input aria-label={label} type="number" min={16} max={240} value={value} onChange={(e) => onChange(Math.min(240, Math.max(16, Number(e.target.value) || 16)))} className="h-8 w-24" />;
}
function Color({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer border border-border bg-transparent" />
      <span className="font-mono text-[11px] text-muted-foreground">{value}</span>
    </div>
  );
}
function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2 border border-border bg-muted/40 p-2 text-[11px] text-muted-foreground">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
