import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { EMPTY_SONG, SongEditor } from "@/components/editor/SongEditor";
import { useLibrary } from "@/state/library";

export const Route = createFileRoute("/library/$songId")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Song editor — Live Lyrics" },
      { name: "description", content: "Edit song sections, slides, chords and stage notes." },
      { property: "og:title", content: "Song editor — Live Lyrics" },
      { property: "og:description", content: "Edit song sections, slides, chords and stage notes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <AppShell>
      <EditorPage />
    </AppShell>
  );
}

function EditorPage() {
  const { songId } = Route.useParams();
  const navigate = useNavigate();
  const song = useLibrary((s) => s.songs[songId]);
  const rev = useLibrary((s) => (song ? s.revisions[song.latestRevisionId] : undefined));
  if (songId === "new") {
    return <SongEditor songId={null} initial={EMPTY_SONG} revLabel="new" onSaved={(id) => void navigate({ to: "/library/$songId", params: { songId: id } })} />;
  }
  if (!song || !rev) return <div className="p-6 text-sm text-muted-foreground">Song not found.</div>;
  return <SongEditor key={song.id} songId={song.id} initial={rev.content} revLabel={`revision ${rev.rev}`} />;
}
