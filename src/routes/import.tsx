import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { ImportView } from "@/components/import/ImportView";

export const Route = createFileRoute("/import")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { source?: string } =>
    typeof search["source"] === "string" ? { source: search["source"] } : {},
  head: () => ({
    meta: [
      { title: "Import songs — Live Lyrics" },
      { name: "description", content: "Import songs from files, chord PDFs, pasted lyrics, or ChurchTools." },
      { property: "og:title", content: "Import songs — Live Lyrics" },
      { property: "og:description", content: "Import songs from files, chord PDFs, pasted lyrics, or ChurchTools." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const { source } = Route.useSearch();
  return <AppShell><ImportView initialSource={source} /></AppShell>;
}
