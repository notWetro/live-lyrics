import { formatClock } from "@/domain/countdown";
import { formatDate } from "@/domain/date";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eraser,
  FileInput,
  LayoutGrid,
  Megaphone,
  MonitorPlay,
  Tv,
  MonitorSpeaker,
  Moon,
  Music2,
  QrCode,
  Send,
  Settings2,
  Wifi,
  X,
  type LucideIcon,
  PanelRight,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "@/components/ui/menubar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ShortcutTooltip } from "@/components/ui/shortcut-tooltip";
import { Switch } from "@/components/ui/switch";
import { QrSvg } from "@/components/output/QrOverlayView";
import { contrastTextColor } from "@/domain/settings";
import { OUTPUT_KINDS } from "@/domain/types";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { isTauri, services } from "@/services";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { sendSelectedLive, setOutputEnabled, stepLive, toggleOutput, useFrames } from "@/state/presentation";
import { exportActiveSchedule, importScheduleFile } from "@/state/scheduleFiles";
import { stageWifiQrPayload, useStageWifi } from "@/state/stageWifi";
import { useUi } from "@/state/ui";

const isMac = () => typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const mod = () => (isMac() ? "⌘" : "Ctrl+");

function setTheme(theme: "dark" | "light") {
  useLibrary.getState().updateSettings((s) => ({ ...s, general: { ...s.general, theme } }));
}

/** Ctrl/⌘ shortcuts that work on every page. */
export function useDesktopShortcuts() {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const m = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === "F11") {
        e.preventDefault();
        void services.windows.toggleFullscreen();
      } else if (m && e.shiftKey && k === "n") {
        e.preventDefault();
        useUi.getState().set({ schedulePrompt: { mode: "new", value: "" } });
      } else if (m && e.shiftKey && k === "a") {
        e.preventDefault();
        useUi.getState().set({ stageAlertOpen: !useUi.getState().stageAlertOpen });
      } else if (m && !e.shiftKey && k === "k") {
        e.preventDefault();
        useUi.getState().set({ quickSearchOpen: !useUi.getState().quickSearchOpen });
      } else if (m && (k === "z" || k === "y")) {
        const target = e.target;
        const inEditable =
          target instanceof HTMLElement &&
          Boolean(target.closest("input, textarea, select, [contenteditable]"));
        const inSongEditor = Boolean(document.querySelector('[data-song-editor="true"]'));
        if (!inEditable && !inSongEditor) {
          if (k === "z" && !e.shiftKey) {
            if (useLibrary.getState().undoSchedule()) e.preventDefault();
          } else if ((k === "z" && e.shiftKey) || (k === "y" && !e.shiftKey)) {
            if (useLibrary.getState().redoSchedule()) e.preventDefault();
          }
        }
      } else if (m && !e.shiftKey && k === "l") {
        e.preventDefault();
        useUi.getState().toggleLivePanel();
      } else if (m && k === "o") {
        e.preventDefault();
        void importScheduleFile();
      } else if (m && k === "s") {
        e.preventDefault();
        void exportActiveSchedule();
      } else if (m && e.key === ",") {
        e.preventDefault();
        void navigate({ to: "/settings" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
}

export function MenuBar() {
  const { t } = useT();
  const navigate = useNavigate();
  const schedule = useActiveSchedule();
  const canUndo = useLibrary((s) =>
    s.activeScheduleId ? (s.scheduleHistory[s.activeScheduleId]?.past.length ?? 0) > 0 : false,
  );
  const canRedo = useLibrary((s) =>
    s.activeScheduleId ? (s.scheduleHistory[s.activeScheduleId]?.future.length ?? 0) > 0 : false,
  );
  const theme = useLibrary((s) => s.settings.general.theme);
  const outputs = useLive((s) => s.outputs);
  const wifiStatus = useStageWifi((s) => s.status);
  const wifiToken = useStageWifi((s) => s.token);
  const wifiAddress = useStageWifi((s) => s.selectedAddress);
  const projectQr = useStageWifi((s) => s.projectQr);
  const hasWifiQr = !!stageWifiQrPayload({ status: wifiStatus, token: wifiToken, selectedAddress: wifiAddress });
  const ui = useUi.getState;
  const livePanelOpen = useUi((s) => s.livePanelOpen);
  const live = useLive.getState;
  const M = mod();

  return (
    <Menubar className="h-7 shrink-0 gap-0 rounded-none border-0 border-b border-border bg-panel-header px-1 py-0 shadow-none">
      <div className="flex items-center gap-1.5 px-2 text-xs font-semibold">
        <MonitorPlay className="h-3.5 w-3.5 text-live" /> Live Lyrics
      </div>
      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">{t("menu.file")}</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={() => ui().set({ schedulePrompt: { mode: "new", value: "" } })}>
            {t("menu.newSchedule")}<MenubarShortcut>{M}⇧N</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => void navigate({ to: "/library/$songId", params: { songId: "new" } })}>{t("menu.newSong")}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => void importScheduleFile()}>
            {t("menu.openScheduleFile")}<MenubarShortcut>{M}O</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled={!schedule} onClick={() => void exportActiveSchedule()}>
            {t("menu.saveScheduleFile")}<MenubarShortcut>{M}S</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => void navigate({ to: "/import" })}>{t("menu.importSongs")}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => void navigate({ to: "/settings" })}>
            {t("menu.settings")}<MenubarShortcut>{M},</MenubarShortcut>
          </MenubarItem>
          {isTauri() && (
            <>
              <MenubarSeparator />
              <MenubarItem onClick={() => void services.windows.quit()}>
                {isMac() ? t("menu.quitMac") : t("menu.quitOther")}
                <MenubarShortcut>{isMac() ? "⌘Q" : "Alt+F4"}</MenubarShortcut>
              </MenubarItem>
            </>
          )}
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">{t("menu.schedule")}</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={() => ui().set({ quickSearchOpen: true })}>
            {t("menu.quickSearch")}<MenubarShortcut>{M}K</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => ui().set({ churchToolsOpen: true })}>
            {t("menu.importFromChurchTools")}
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem disabled={!canUndo} onClick={() => useLibrary.getState().undoSchedule()}>
            {t("menu.undo")}<MenubarShortcut>{M}Z</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled={!canRedo} onClick={() => useLibrary.getState().redoSchedule()}>
            {t("menu.redo")}<MenubarShortcut>{M}⇧Z</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem disabled={!schedule} onClick={() => schedule && ui().set({ schedulePrompt: { mode: "rename", value: schedule.name } })}>
            {t("menu.rename")}
          </MenubarItem>
          <MenubarItem disabled={!schedule} onClick={() => schedule && useLibrary.getState().duplicateSchedule(schedule.id)}>
            {t("menu.duplicate")}
          </MenubarItem>
          <MenubarItem disabled={!schedule} className="text-destructive" onClick={() => ui().set({ confirmDeleteSchedule: true })}>
            {t("menu.delete")}
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">{t("menu.view")}</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={() => void navigate({ to: "/" })}>{t("menu.workspace")}</MenubarItem>
          <MenubarItem onClick={() => void navigate({ to: "/library" })}>{t("menu.songLibrary")}</MenubarItem>
          <MenubarSeparator />
          <MenubarCheckboxItem checked={livePanelOpen} onCheckedChange={() => ui().toggleLivePanel()}>
            {t("menu.livePanel")}<MenubarShortcut>Ctrl+L</MenubarShortcut>
          </MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarCheckboxItem checked={theme === "dark"} onCheckedChange={() => setTheme("dark")}>{t("menu.darkTheme")}</MenubarCheckboxItem>
          <MenubarCheckboxItem checked={theme === "light"} onCheckedChange={() => setTheme("light")}>{t("menu.lightTheme")}</MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => void services.windows.toggleFullscreen()}>
            {t("menu.fullScreen")}<MenubarShortcut>F11</MenubarShortcut>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">{t("menu.presentation")}</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={sendSelectedLive}>{t("menu.goLive")}<MenubarShortcut>Enter</MenubarShortcut></MenubarItem>
          <MenubarItem onClick={() => stepLive(1)}>{t("menu.nextSlide")}<MenubarShortcut>→</MenubarShortcut></MenubarItem>
          <MenubarItem onClick={() => stepLive(-1)}>{t("menu.prevSlide")}<MenubarShortcut>←</MenubarShortcut></MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => live().clear()}>{t("menu.clearText")}<MenubarShortcut>Esc</MenubarShortcut></MenubarItem>
          <MenubarCheckboxItem checked={outputs.audience.black} onCheckedChange={() => live().toggleBlack("audience")}>
            {t("menu.blackAudience")}<MenubarShortcut>B</MenubarShortcut>
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={outputs.stage.black} onCheckedChange={() => live().toggleBlack("stage")}>
            {t("menu.blackStage")}
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={outputs.livestream.black} onCheckedChange={() => live().toggleBlack("livestream")}>{t("menu.hideLivestream")}</MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => ui().set({ stageAlertOpen: true })}>
            {t("menu.stageAlert")}<MenubarShortcut>{M}⇧A</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarCheckboxItem disabled={!hasWifiQr} checked={projectQr.stage} onCheckedChange={() => useStageWifi.getState().toggleProjectQr("stage")}>
            {t("menu.qrStage")}<MenubarShortcut>Q</MenubarShortcut>
          </MenubarCheckboxItem>
          <MenubarCheckboxItem disabled={!hasWifiQr} checked={projectQr.audience} onCheckedChange={() => useStageWifi.getState().toggleProjectQr("audience")}>
            {t("menu.qrAudience")}<MenubarShortcut>⇧Q</MenubarShortcut>
          </MenubarCheckboxItem>
          <MenubarCheckboxItem disabled={!wifiStatus.running} checked={wifiStatus.remoteControl} onCheckedChange={(v) => { void useStageWifi.getState().setRemoteControl(v); }}>
            {t("menu.remoteClicker")}
          </MenubarCheckboxItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">{t("menu.displays")}</MenubarTrigger>
        <MenubarContent className="menu-content">
          {OUTPUT_KINDS.map((k) => (
            <MenubarSub key={k}>
              <MenubarSubTrigger>{k === "audience" ? t("menu.audienceOutput") : k === "stage" ? t("menu.stageOutput") : t("menu.livestreamOutput")}</MenubarSubTrigger>
              <MenubarSubContent className="menu-content">
                <MenubarItem onClick={() => void setOutputEnabled(k, true)}>{t("menu.turnOn")}</MenubarItem>
                <MenubarItem onClick={() => void setOutputEnabled(k, false)}>{t("menu.turnOff")}</MenubarItem>
                <MenubarSeparator />
                <MenubarCheckboxItem checked={outputs[k].enabled} onCheckedChange={(v) => void setOutputEnabled(k, v)}>{t("menu.outputOn")}</MenubarCheckboxItem>
              </MenubarSubContent>
            </MenubarSub>
          ))}
          <MenubarSeparator />
          <MenubarItem onClick={() => void navigate({ to: "/settings", search: { tab: "displays" } })}>{t("menu.displaySettings")}</MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">{t("menu.help")}</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={() => ui().set({ shortcutsOpen: true })}>{t("menu.keyboardShortcuts")}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => ui().set({ aboutOpen: true })}>{t("menu.about")}</MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  );
}

function ToolButton({
  icon: Icon,
  label,
  tooltip,
  shortcut,
  onClick,
  className,
  active,
  led,
}: {
  icon: LucideIcon;
  label: string;
  tooltip?: string | undefined;
  shortcut?: string | undefined;
  onClick: () => void;
  className?: string | undefined;
  active?: boolean | undefined;
  led?: "on" | "black" | "off" | undefined;
}) {
  const btn = (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative flex h-9 min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-sm border border-transparent px-2 text-[10px] leading-none text-muted-foreground transition-colors hover:border-border hover:bg-accent hover:text-foreground active:bg-well",
        active && "border-border bg-well text-foreground",
        className,
      )}
    >
      {led && (
        <span
          className={cn(
            "absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full",
            led === "on" && "bg-ok",
            led === "black" && "bg-preview",
            led === "off" && "bg-muted-foreground/25",
          )}
        />
      )}
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
    </button>
  );
  if (tooltip || shortcut) {
    return (
      <ShortcutTooltip label={tooltip ?? label} shortcut={shortcut}>
        {btn}
      </ShortcutTooltip>
    );
  }
  return btn;
}

function NavTool({
  to,
  icon: Icon,
  label,
  shortcut,
}: {
  to: "/" | "/library" | "/import" | "/settings";
  icon: LucideIcon;
  label: string;
  shortcut?: string | undefined;
}) {
  const link = (
    <Link
      to={to}
      activeOptions={{ exact: to === "/" }}
      className="flex h-full min-w-[60px] flex-col items-center justify-center gap-0.5 border-b-2 border-b-transparent px-2.5 text-[10px] leading-none text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
      activeProps={{ className: "border-b-primary! bg-well/80! font-medium! text-foreground!" }}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
    </Link>
  );
  if (shortcut) {
    return (
      <ShortcutTooltip label={label} shortcut={shortcut}>
        {link}
      </ShortcutTooltip>
    );
  }
  return link;
}

const Sep = () => <div className="mx-1.5 h-6 w-px bg-border" />;

export function Toolbar() {
  const { t } = useT();
  const outputs = useLive((s) => s.outputs);
  const livePanelOpen = useUi((s) => s.livePanelOpen);
  const live = useLive.getState;
  const M = mod();
  const outputLed = (kind: "audience" | "stage" | "livestream"): "on" | "black" | "off" =>
    !outputs[kind].enabled ? "off" : outputs[kind].black ? "black" : "on";
  return (
    <div className="flex h-11 shrink-0 items-center gap-0.5 border-b border-border bg-panel px-1.5">
      <div className="flex h-full items-stretch gap-0.5">
        <NavTool to="/" icon={LayoutGrid} label={t("toolbar.workspace")} />
        <NavTool to="/library" icon={Music2} label={t("toolbar.library")} />
        <NavTool to="/import" icon={FileInput} label={t("toolbar.import")} />
        <NavTool to="/settings" icon={Settings2} label={t("toolbar.settings")} shortcut={`${M},`} />
      </div>
      <Sep />
      <ToolButton icon={ChevronLeft} label={t("toolbar.previous")} tooltip={t("menu.prevSlide")} shortcut="←" onClick={() => stepLive(-1)} />
      <ToolButton
        icon={Send}
        label={t("toolbar.goLive")}
        tooltip={t("menu.goLive")}
        shortcut="Enter"
        onClick={sendSelectedLive}
        className="border-live/30 bg-live/10 font-medium text-live hover:border-live/60 hover:bg-live/20 hover:text-live"
      />
      <ToolButton icon={ChevronRight} label={t("toolbar.next")} tooltip={t("menu.nextSlide")} shortcut="→" onClick={() => stepLive(1)} />
      <Sep />
      <ToolButton icon={Eraser} label={t("toolbar.clear")} tooltip={t("menu.clearText")} shortcut="Esc" onClick={() => live().clear()} />
      <ToolButton
        icon={Moon}
        label={t("toolbar.black")}
        tooltip={t("menu.blackAudience")}
        shortcut="B"
        active={outputs.audience.black}
        className={outputs.audience.black ? "border-preview/50! bg-preview/15! text-preview!" : undefined}
        onClick={() => live().toggleBlack("audience")}
      />
      <Sep />
      <ToolButton icon={MonitorPlay} label={t("toolbar.audience")} tooltip={t("menu.audienceOutput")} active={outputs.audience.enabled} led={outputLed("audience")} onClick={() => void toggleOutput("audience")} />
      <ToolButton icon={MonitorSpeaker} label={t("toolbar.stage")} tooltip={t("menu.stageOutput")} active={outputs.stage.enabled} led={outputLed("stage")} onClick={() => void toggleOutput("stage")} />
      <ToolButton icon={Tv} label={t("toolbar.livestream")} tooltip={t("menu.livestreamOutput")} active={outputs.livestream.enabled} led={outputLed("livestream")} onClick={() => void toggleOutput("livestream")} />
      <div className="ml-auto" />
      <ToolButton icon={PanelRight} label={t("toolbar.livePanel")} tooltip={t("menu.livePanel")} shortcut={`${M}L`} active={livePanelOpen} onClick={() => useUi.getState().toggleLivePanel()} />
    </div>
  );
}

function Clock() {
  const timeFormat = useLibrary((s) => s.settings.general.timeFormat ?? "24h");
  const dateFormat = useLibrary((s) => s.settings.general.dateFormat ?? "DMY");
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="tabular-nums">
      {formatDate(now, dateFormat)} · {formatClock(now.getHours(), now.getMinutes(), timeFormat, now.getSeconds())}
    </span>
  );
}

function Cell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex h-full items-center gap-1.5 border-r border-border px-2.5 last:border-r-0", className)}>{children}</div>;
}

function StageWifiStatusCell() {
  const navigate = useNavigate();
  const status = useStageWifi((s) => s.status);
  const token = useStageWifi((s) => s.token);
  const selectedAddress = useStageWifi((s) => s.selectedAddress);
  const projectQr = useStageWifi((s) => s.projectQr);
  const toggleProjectQr = useStageWifi((s) => s.toggleProjectQr);
  const setRemoteControl = useStageWifi((s) => s.setRemoteControl);
  const [copied, setCopied] = useState(false);
  if (!status.running) return null;
  const payload = stageWifiQrPayload({ status, token, selectedAddress });
  const projecting = projectQr.stage || projectQr.audience;
  const copyLink = async () => {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore */ }
  };
  return (
    <Cell>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "flex items-center gap-1.5 text-[11px] hover:text-foreground",
              projecting ? "font-semibold text-live" : "text-foreground/80",
            )}
            title="Stage Wi-Fi status and QR code"
          >
            <Wifi className="h-3 w-3 text-ok" />
            <span className="tabular-nums">Wi-Fi · {status.clients}{status.remoteControl ? " · Remote" : ""}</span>
            {projecting && <QrCode className="h-3 w-3" />}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 space-y-2.5 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Stage Wi-Fi</span>
            <span className="tabular-nums text-muted-foreground">
              {status.clients} {status.clients === 1 ? "device" : "devices"}
            </span>
          </div>
          {payload ? (
            <>
              <div className="flex justify-center border border-border bg-white p-2">
                <QrSvg url={payload.url} size={180} />
              </div>
              <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
                <span className="truncate">{payload.label}</span>
                <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[11px]" onClick={() => void copyLink()}>
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copied ? "Copied" : "Copy link"}
                </Button>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                <span>Allow remote clicker</span>
                <Switch
                  checked={status.remoteControl}
                  onCheckedChange={(v) => { void setRemoteControl(v); }}
                  aria-label="Allow remote slide control"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={projectQr.stage ? "default" : "outline"}
                  aria-pressed={projectQr.stage}
                  className="h-7 gap-1 text-[11px]"
                  onClick={() => toggleProjectQr("stage")}
                >
                  <QrCode className="h-3 w-3" /> Stage QR
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={projectQr.audience ? "default" : "outline"}
                  aria-pressed={projectQr.audience}
                  className="h-7 gap-1 text-[11px]"
                  onClick={() => toggleProjectQr("audience")}
                >
                  <QrCode className="h-3 w-3" /> Audience QR
                </Button>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">No local IPv4 address detected.</p>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 w-full justify-start px-1.5 text-[11px] text-muted-foreground"
            onClick={() => void navigate({ to: "/settings", search: { tab: "stage" } })}
          >
            Stage Wi-Fi settings…
          </Button>
        </PopoverContent>
      </Popover>
    </Cell>
  );
}

function StageAlertStatusCell() {
  const { t } = useT();
  const stageAlert = useLive((s) => s.stageAlert);
  const alertColor = useLibrary((s) => s.settings.stage.alertColor || "#f59e0b");
  const open = useUi((s) => s.stageAlertOpen);
  const [draft, setDraft] = useState(stageAlert);
  const M = mod();

  useEffect(() => {
    if (open) setDraft(stageAlert);
  }, [open, stageAlert]);

  const send = () => {
    useLive.getState().setStageAlert(draft);
    useUi.getState().set({ stageAlertOpen: false });
  };

  const clear = () => {
    useLive.getState().clearStageAlert();
    setDraft("");
    useUi.getState().set({ stageAlertOpen: false });
  };

  const fg = contrastTextColor(alertColor);

  return (
    <Cell className="px-1.5">
      <Popover open={open} onOpenChange={(v) => useUi.getState().set({ stageAlertOpen: v })}>
        <div className="flex items-center gap-1">
          <ShortcutTooltip label={t("menu.stageAlert")} shortcut={`${M}⇧A`} side="top">
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Stage alert"
                style={stageAlert ? { backgroundColor: alertColor, color: fg } : undefined}
                className={cn(
                  "flex h-4.5 max-w-52 items-center gap-1 rounded-sm px-1.5 text-[11px] transition-colors",
                  stageAlert
                    ? "font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <Megaphone className="h-3 w-3 shrink-0" />
                <span className="truncate">{stageAlert ? t("status.alertPrefix", { text: stageAlert }) : t("status.stageAlert")}</span>
              </button>
            </PopoverTrigger>
          </ShortcutTooltip>
          {stageAlert && (
            <button
              type="button"
              aria-label="Clear stage alert"
              title={t("status.clearAlert")}
              onClick={() => useLive.getState().clearStageAlert()}
              className="flex h-4 w-4 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <PopoverContent side="top" align="start" className="w-80 space-y-2.5 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold">
              <Megaphone className="h-3.5 w-3.5" style={{ color: alertColor }} />
              {t("status.stageAlert")}
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">{M}⇧A</span>
          </div>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <Input
              autoFocus
              aria-label="Stage alert message"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t("status.stageAlertPlaceholder")}
              className="h-8 text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              {stageAlert ? (
                <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive hover:text-destructive" onClick={clear}>
                  {t("status.clearAlert")}
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" size="sm" className="h-7 gap-1 px-2.5 text-xs" disabled={!draft.trim()}>
                <Send className="h-3 w-3" /> {t("status.showOnStage")}
              </Button>
            </div>
          </form>
          <p className="text-[10px] leading-snug text-muted-foreground">
            {t("status.stageAlertHint")}
          </p>
        </PopoverContent>
      </Popover>
    </Cell>
  );
}

export function StatusBar({ leds }: { leds: ReactNode }) {
  const { t } = useT();
  const frames = useFrames();
  const schedule = useActiveSchedule();
  const canUndo = useLibrary((s) =>
    s.activeScheduleId ? (s.scheduleHistory[s.activeScheduleId]?.past.length ?? 0) > 0 : false,
  );
  const canRedo = useLibrary((s) =>
    s.activeScheduleId ? (s.scheduleHistory[s.activeScheduleId]?.future.length ?? 0) > 0 : false,
  );
  const a = frames.audience;
  return (
    <footer className="flex h-6 shrink-0 items-center border-t border-border bg-panel-header text-[11px] text-muted-foreground">
      <StageAlertStatusCell />
      <Cell>{isTauri() ? t("status.desktop") : t("status.browserPreview")} · {t("status.savedLocally")}</Cell>
      <Cell className="min-w-0 flex-1">
        <span className="truncate">{schedule?.name ?? t("status.noSchedule")}</span>
      </Cell>
      <Cell className="min-w-0">
        <span className="truncate">
          {a.slide ? t("status.onAir", { title: a.title, num: a.slideNumber, total: a.slideCount }) : t("status.nothingOnAir")}
        </span>
      </Cell>
      <StageWifiStatusCell />
      <Cell className="gap-3">{leds}</Cell>
      <Cell><Clock /></Cell>
    </footer>
  );
}
