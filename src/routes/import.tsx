import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { ImportView } from "@/components/import/ImportView";

export const Route = createFileRoute("/import")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Import song — Live Lyrics" },
      { name: "description", content: "Import songs from text files or pasted lyrics." },
      { property: "og:title", content: "Import song — Live Lyrics" },
      { property: "og:description", content: "Import songs from text files or pasted lyrics." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return <AppShell><ImportView /></AppShell>;
}
