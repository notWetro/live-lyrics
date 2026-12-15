import { formatClock } from "@/domain/countdown";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileInput,
  LayoutGrid,
  MonitorPlay,
  Tv,
  MonitorSpeaker,
  Moon,
  Music2,
  Send,
  Settings2,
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
import { OUTPUT_KINDS } from "@/domain/types";
import { cn } from "@/lib/utils";
import { isTauri, services } from "@/services";
import { useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { sendSelectedLive, setOutputEnabled, stepLive, toggleOutput, useFrames } from "@/state/presentation";
import { exportActiveSchedule, importScheduleFile } from "@/state/scheduleFiles";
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
  const navigate = useNavigate();
  const schedule = useActiveSchedule();
  const theme = useLibrary((s) => s.settings.general.theme);
  const outputs = useLive((s) => s.outputs);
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
        <MenubarTrigger className="menu-trigger">File</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={() => ui().set({ schedulePrompt: { mode: "new", value: "" } })}>
            New schedule<MenubarShortcut>{M}⇧N</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => void navigate({ to: "/library/$songId", params: { songId: "new" } })}>New song</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => void importScheduleFile()}>
            Open schedule file…<MenubarShortcut>{M}O</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled={!schedule} onClick={() => void exportActiveSchedule()}>
            Save schedule to file…<MenubarShortcut>{M}S</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => void navigate({ to: "/import" })}>Import songs…</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => void navigate({ to: "/settings" })}>
            Settings…<MenubarShortcut>{M},</MenubarShortcut>
          </MenubarItem>
          {isTauri() && (
            <>
              <MenubarSeparator />
              <MenubarItem onClick={() => void services.windows.quit()}>
                {isMac() ? "Quit Live Lyrics" : "Exit"}
                <MenubarShortcut>{isMac() ? "⌘Q" : "Alt+F4"}</MenubarShortcut>
              </MenubarItem>
            </>
          )}
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">Schedule</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem disabled={!schedule} onClick={() => schedule && ui().set({ schedulePrompt: { mode: "rename", value: schedule.name } })}>
            Rename…
          </MenubarItem>
          <MenubarItem disabled={!schedule} onClick={() => schedule && useLibrary.getState().duplicateSchedule(schedule.id)}>
            Duplicate
          </MenubarItem>
          <MenubarItem disabled={!schedule} className="text-destructive" onClick={() => ui().set({ confirmDeleteSchedule: true })}>
            Delete…
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">View</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={() => void navigate({ to: "/" })}>Workspace</MenubarItem>
          <MenubarItem onClick={() => void navigate({ to: "/library" })}>Song library</MenubarItem>
          <MenubarSeparator />
          <MenubarCheckboxItem checked={livePanelOpen} onCheckedChange={() => ui().toggleLivePanel()}>
            Live panel<MenubarShortcut>Ctrl+L</MenubarShortcut>
          </MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarCheckboxItem checked={theme === "dark"} onCheckedChange={() => setTheme("dark")}>Dark theme</MenubarCheckboxItem>
          <MenubarCheckboxItem checked={theme === "light"} onCheckedChange={() => setTheme("light")}>Light theme</MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => void services.windows.toggleFullscreen()}>
            Full screen<MenubarShortcut>F11</MenubarShortcut>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">Presentation</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={sendSelectedLive}>Go live<MenubarShortcut>Enter</MenubarShortcut></MenubarItem>
          <MenubarItem onClick={() => stepLive(1)}>Next slide<MenubarShortcut>→</MenubarShortcut></MenubarItem>
          <MenubarItem onClick={() => stepLive(-1)}>Previous slide<MenubarShortcut>←</MenubarShortcut></MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => live().clear()}>Clear text<MenubarShortcut>Esc</MenubarShortcut></MenubarItem>
          <MenubarCheckboxItem checked={outputs.audience.black} onCheckedChange={() => live().toggleBlack("audience")}>
            Black audience<MenubarShortcut>B</MenubarShortcut>
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={outputs.stage.black} onCheckedChange={() => live().toggleBlack("stage")}>
            Black stage
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={outputs.livestream.black} onCheckedChange={() => live().toggleBlack("livestream")}>Hide livestream text</MenubarCheckboxItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">Displays</MenubarTrigger>
        <MenubarContent className="menu-content">
          {OUTPUT_KINDS.map((k) => (
            <MenubarSub key={k}>
              <MenubarSubTrigger>{k === "audience" ? "Audience output" : k === "stage" ? "Stage output" : "Livestream output"}</MenubarSubTrigger>
              <MenubarSubContent className="menu-content">
                <MenubarItem onClick={() => void setOutputEnabled(k, true)}>Turn on</MenubarItem>
                <MenubarItem onClick={() => void setOutputEnabled(k, false)}>Turn off</MenubarItem>
                <MenubarSeparator />
                <MenubarCheckboxItem checked={outputs[k].enabled} onCheckedChange={(v) => void setOutputEnabled(k, v)}>Output on</MenubarCheckboxItem>
              </MenubarSubContent>
            </MenubarSub>
          ))}
          <MenubarSeparator />
          <MenubarItem onClick={() => void navigate({ to: "/settings", search: { tab: "displays" } })}>Display settings…</MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      <MenubarMenu>
        <MenubarTrigger className="menu-trigger">Help</MenubarTrigger>
        <MenubarContent className="menu-content">
          <MenubarItem onClick={() => ui().set({ shortcutsOpen: true })}>Keyboard shortcuts</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => ui().set({ aboutOpen: true })}>About Live Lyrics</MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  );
}

function ToolButton({ icon: Icon, label, onClick, className, active }: { icon: LucideIcon; label: string; onClick: () => void; className?: string; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-11 min-w-14 flex-col items-center justify-center gap-0.5 border border-transparent px-2 text-[10px] text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground active:bg-well",
        active && "border-border bg-well text-foreground",
        className,
      )}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

function NavTool({ to, icon: Icon, label }: { to: "/" | "/library" | "/import" | "/settings"; icon: LucideIcon; label: string }) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: to === "/" }}
      className="flex h-11 min-w-14 flex-col items-center justify-center gap-0.5 border border-transparent px-2 text-[10px] text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground"
      activeProps={{ className: "border-border! bg-well! text-foreground!" }}
    >
      <Icon className="h-4 w-4" />
      {label}
    </Link>
  );
}

const Sep = () => <div className="mx-1 h-8 w-px bg-border" />;

export function Toolbar() {
  const outputs = useLive((s) => s.outputs);
  const livePanelOpen = useUi((s) => s.livePanelOpen);
  const live = useLive.getState;
  return (
    <div className="flex h-12 shrink-0 items-center gap-0.5 border-b border-border bg-panel px-1">
      <NavTool to="/" icon={LayoutGrid} label="Workspace" />
      <NavTool to="/library" icon={Music2} label="Library" />
      <NavTool to="/import" icon={FileInput} label="Import" />
      <NavTool to="/settings" icon={Settings2} label="Settings" />
      <Sep />
      <ToolButton icon={ChevronLeft} label="Previous" onClick={() => stepLive(-1)} />
      <ToolButton icon={Send} label="Go live" onClick={sendSelectedLive} className="text-live hover:text-live" />
      <ToolButton icon={ChevronRight} label="Next" onClick={() => stepLive(1)} />
      <Sep />
      <ToolButton icon={Eraser} label="Clear" onClick={() => live().clear()} />
      <ToolButton icon={Moon} label="Black" active={outputs.audience.black} onClick={() => live().toggleBlack("audience")} />
      <Sep />
      <ToolButton icon={MonitorPlay} label="Audience" active={outputs.audience.enabled} onClick={() => void toggleOutput("audience")} />
      <ToolButton icon={MonitorSpeaker} label="Stage" active={outputs.stage.enabled} onClick={() => void toggleOutput("stage")} />
      <ToolButton icon={Tv} label="Livestream" active={outputs.livestream.enabled} onClick={() => void toggleOutput("livestream")} />
      <div className="ml-auto" />
      <ToolButton icon={PanelRight} label="Live panel" active={livePanelOpen} onClick={() => useUi.getState().toggleLivePanel()} />
    </div>
  );
}

function Clock() {
  const format = useLibrary((s) => s.settings.general.timeFormat ?? "24h");
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular-nums">{formatClock(now.getHours(), now.getMinutes(), format, now.getSeconds())}</span>;
}

function Cell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex h-full items-center gap-1.5 border-r border-border px-2.5 last:border-r-0", className)}>{children}</div>;
}

export function StatusBar({ leds }: { leds: ReactNode }) {
  const frames = useFrames();
  const schedule = useActiveSchedule();
  const a = frames.audience;
  return (
    <footer className="flex h-6 shrink-0 items-center border-t border-border bg-panel-header text-[11px] text-muted-foreground">
      <Cell>{isTauri() ? "Desktop" : "Browser preview"} · saved locally</Cell>
      <Cell className="min-w-0 flex-1">
        <span className="truncate">{schedule?.name ?? "No schedule"}</span>
      </Cell>
      <Cell className="min-w-0">
        <span className="truncate">{a.slide ? `On air: ${a.title} · ${a.slideNumber}/${a.slideCount}` : "Nothing on air"}</span>
      </Cell>
      <Cell className="gap-3">{leds}</Cell>
      <Cell><Clock /></Cell>
    </footer>
  );
}
