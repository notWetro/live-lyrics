import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { LibraryView } from "@/components/library/LibraryView";

export const Route = createFileRoute("/library/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Song library — Live Lyrics" },
      { name: "description", content: "Search and manage your songs." },
      { property: "og:title", content: "Song library — Live Lyrics" },
      { property: "og:description", content: "Search and manage your songs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return <AppShell><LibraryView /></AppShell>;
}
