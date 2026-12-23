import { useEffect, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { usePresentationAutoAdvance } from "@/state/autoAdvance";
import { useLibrary, hydrateLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { useOutputPublisher } from "@/state/publisher";
import { useStageWifi } from "@/state/stageWifi";
import { services } from "@/services";
import { OUTPUT_KINDS, type OutputKind } from "@/domain/types";
import { AppDialogs } from "./AppDialogs";
import { MenuBar, StatusBar, Toolbar, useDesktopShortcuts } from "./DesktopChrome";
import { AppTooltipProvider } from "@/components/ui/shortcut-tooltip";

export function OutputLed({ kind }: { kind: OutputKind }) {
  const out = useLive((s) => s.outputs[kind]);
  const cleared = useLive((s) => s.cleared);
  const state = !out.enabled ? "off" : out.black ? "black" : cleared ? "idle" : "live";
  return (
    <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground" title={`${kind}: ${state}`}>
      <span
        className={cn(
          "h-2 w-2 rounded-full",
          state === "live" && "bg-live",
          state === "black" && "bg-preview",
          state === "idle" && "bg-ok",
          state === "off" && "bg-muted-foreground/30",
        )}
      />
      {kind} <span className="text-foreground/70">{state}</span>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useT();
  const hydrated = useLibrary((s) => s.hydrated);
  const theme = useLibrary((s) => s.settings.general.theme);
  const wifiRunning = useStageWifi((s) => s.status.running);
  useOutputPublisher();
  usePresentationAutoAdvance();
  useEffect(() => {
    void hydrateLibrary();
  }, []);
  useEffect(() => {
    if (!services.stageWifi.native || !wifiRunning) return;
    const timer = setInterval(() => { void useStageWifi.getState().refresh(); }, 3000);
    return () => clearInterval(timer);
  }, [wifiRunning]);
  useEffect(() => {
    document.documentElement.classList.toggle("light", theme === "light");
  }, [theme]);

  useDesktopShortcuts();

  return (
    <AppTooltipProvider>
      <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground select-none">
        <MenuBar />
        <Toolbar />
        <main className="min-h-0 flex-1">
          {hydrated ? children : <div className="p-6 text-muted-foreground">{t("status.loadingLibrary")}</div>}
        </main>
        <StatusBar leds={OUTPUT_KINDS.map((k) => <OutputLed key={k} kind={k} />)} />
        <AppDialogs />
      </div>
    </AppTooltipProvider>
  );
}

export function PanelHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border bg-panel-header px-2.5">
      <span className="truncate text-[11px] font-semibold tracking-tight text-muted-foreground">{title}</span>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  );
}
