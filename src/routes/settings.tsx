import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { SettingsView } from "@/components/settings/SettingsView";

export const Route = createFileRoute("/settings")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Settings — Live Lyrics" },
      { name: "description", content: "Presentation, stage and display settings." },
      { property: "og:title", content: "Settings — Live Lyrics" },
      { property: "og:description", content: "Presentation, stage and display settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return <AppShell><SettingsView /></AppShell>;
}
