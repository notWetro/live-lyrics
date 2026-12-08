import { useUi } from "@/state/ui";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { LivePanel } from "@/components/live/LivePanel";
import { useLiveHotkeys } from "@/components/live/useLiveHotkeys";
import { ScheduleSidebar } from "@/components/schedule/ScheduleSidebar";
import { SlidePanel } from "@/components/slides/SlidePanel";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Workspace — Live Lyrics" },
      { name: "description", content: "Run your service: schedule, slides and live output controls." },
      { property: "og:title", content: "Workspace — Live Lyrics" },
      { property: "og:description", content: "Run your service: schedule, slides and live output controls." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Workspace,
});

function Workspace() {
  return (
    <AppShell>
      <WorkspaceBody />
    </AppShell>
  );
}

function WorkspaceBody() {
  useLiveHotkeys();
  const liveOpen = useUi((s) => s.livePanelOpen);
  return (
    <div className={liveOpen ? "grid h-full grid-cols-[290px_minmax(0,1fr)_320px]" : "grid h-full grid-cols-[290px_minmax(0,1fr)]"}>
      <ScheduleSidebar />
      <SlidePanel />
      {liveOpen ? <LivePanel /> : null}
    </div>
  );
}
