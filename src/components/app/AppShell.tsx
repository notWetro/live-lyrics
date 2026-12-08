import { Link } from "@tanstack/react-router";
import { MonitorPlay, Music2, Settings2, FileInput, LayoutGrid } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { hydrateLibrary, useActiveSchedule, useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { useOutputPublisher } from "@/state/publisher";
import { OUTPUT_KINDS, type OutputKind } from "@/domain/types";

const NAV = [
  { to: "/", label: "Workspace", icon: LayoutGrid },
  { to: "/library", label: "Library", icon: Music2 },
  { to: "/import", label: "Import", icon: FileInput },
  { to: "/settings", label: "Settings", icon: Settings2 },
] as const;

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
  const hydrated = useLibrary((s) => s.hydrated);
  const theme = useLibrary((s) => s.settings.general.theme);
  const schedule = useActiveSchedule();
  useOutputPublisher();
  useEffect(() => {
    void hydrateLibrary();
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("light", theme === "light");
  }, [theme]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground select-none">
      <header className="flex h-10 shrink-0 items-center gap-4 border-b border-border bg-panel-header px-3">
        <div className="flex items-center gap-2 pr-2 font-semibold tracking-tight">
          <MonitorPlay className="h-4 w-4 text-live" /> Live Lyrics
        </div>
        <nav className="flex h-full items-stretch">
          {NAV.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              activeOptions={{ exact: n.to === "/" }}
              className="flex items-center gap-1.5 border-b-2 border-transparent px-3 text-muted-foreground hover:text-foreground"
              activeProps={{ className: "border-primary! text-foreground!" }}
            >
              <n.icon className="h-3.5 w-3.5" />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0 flex-1 truncate text-center text-muted-foreground">{schedule?.name}</div>
        <div className="flex items-center gap-4">
          {OUTPUT_KINDS.map((k) => (
            <OutputLed key={k} kind={k} />
          ))}
        </div>
      </header>
      <main className="min-h-0 flex-1">
        {hydrated ? children : <div className="p-6 text-muted-foreground">Loading local library…</div>}
      </main>
    </div>
  );
}

export function PanelHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border bg-panel-header px-2.5">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</span>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}
