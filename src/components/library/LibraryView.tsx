import { Link, useNavigate } from "@tanstack/react-router";
import { FileInput, FolderOpen, Plus, Printer, RefreshCw, Search } from "lucide-react";
import { PrintDialog } from "@/components/print/PrintDialog";
import type { SongContent } from "@/domain/types";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelHeader } from "@/components/app/AppShell";
import { matchesSearch } from "@/domain/songs";
import { cn } from "@/lib/utils";
import { useLibrary } from "@/state/library";
import { checkSongFile, connectSongFolder, refreshSongFolder } from "@/state/songFiles";

export function LibraryView() {
  const songs = useLibrary((s) => s.songs);
  const revisions = useLibrary((s) => s.revisions);
  const sources = useLibrary((s) => s.songSources);
  const folder = useLibrary((s) => s.songFolder);
  const busy = useLibrary((s) => s.folderBusy);
  const error = useLibrary((s) => s.folderError);
  useEffect(() => { void refreshSongFolder().catch(() => {}); }, []);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [printing, setPrinting] = useState<SongContent | null>(null);

  const rows = useMemo(
    () =>
      Object.values(songs)
        .filter((song) => !!sources[song.id])
        .flatMap((song) => {
          const rev = revisions[song.latestRevisionId];
          return rev ? [{ song, c: rev.content }] : [];
        })
        .sort((a, b) => a.c.title.localeCompare(b.c.title)),
    [songs, revisions, sources],
  );
  const tags = useMemo(() => [...new Set(rows.flatMap((r) => r.c.tags))].sort(), [rows]);
  const filtered = rows.filter((r) => matchesSearch(r.c, q) && (!tag || r.c.tags.includes(tag)));
  const openSong = async (id: string) => {
    try { await checkSongFile(id); await navigate({ to: "/library/$songId", params: { songId: id } }); }
    catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title={`Song library — ${rows.length} songs`}>
        <Button size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" disabled={busy} onClick={() => void connectSongFolder().catch((e: unknown) => toast.error(e instanceof Error ? e.message : String(e)))}>
          <FolderOpen className="h-3.5 w-3.5" /> {folder ? "Change folder…" : "Connect folder…"}
        </Button>
        <Button size="icon" variant="ghost" className="h-6 w-6" title="Refresh songs from folder" aria-label="Refresh songs" disabled={!folder || busy} onClick={() => void refreshSongFolder().catch(() => {})}>
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
        <Button asChild size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs">
          <Link to="/import"><FileInput className="h-3.5 w-3.5" /> Import</Link>
        </Button>
        <Button asChild size="sm" className="h-6 gap-1 px-2 text-xs">
          <Link to="/library/$songId" params={{ songId: "new" }}><Plus className="h-3.5 w-3.5" /> New song</Link>
        </Button>
      </PanelHeader>
      <div className="border-b border-border bg-panel px-3 py-1 text-[11px] text-muted-foreground">
        {folder ? <span title={folder.label} className="block truncate">{folder.label}{busy ? " · Reading…" : ""}</span> : "No song folder connected"}
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-panel p-2">
        <div className="relative w-72">
          <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, artist, tag…" className="h-8 pl-8" aria-label="Search songs" />
        </div>
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <button
              key={t}
              onClick={() => setTag(tag === t ? null : t)}
              className={cn("rounded-sm border px-1.5 py-0.5 text-[11px]", tag === t ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-panel-header text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-1.5 font-medium">Title</th>
              <th className="px-3 py-1.5 font-medium">Artist / Author</th>
              <th className="px-3 py-1.5 font-medium">Key</th>
              <th className="px-3 py-1.5 font-medium">BPM</th>
              <th className="px-3 py-1.5 font-medium">Versions</th>
              <th className="px-3 py-1.5 font-medium">Language</th>
              <th className="px-3 py-1.5 font-medium">Tags</th>
              <th className="px-3 py-1.5 font-medium">Slides</th>
              <th className="px-3 py-1.5 font-medium">Rev</th>
              <th className="px-3 py-1.5 font-medium">Modified</th>
              <th className="w-10 px-3 py-1.5 font-medium"><span className="sr-only">Print</span></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ song, c }) => (
              <tr
                key={song.id}
                className="cursor-default border-b border-border/60 hover:bg-accent/60"
                onDoubleClick={() => void openSong(song.id)}
              >
                <td className="px-3 py-1.5">
                  <Button variant="link" className="h-auto justify-start p-0 text-sm" onClick={() => void openSong(song.id)}>{c.title}</Button>
                </td>
                <td className="px-3 py-1.5 text-muted-foreground">{c.artist}</td>
                <td className="px-3 py-1.5 font-mono">{c.key}</td>
                <td className="px-3 py-1.5 tabular-nums">{c.bpm ?? ""}</td>
                <td className="px-3 py-1.5 text-[11px] text-muted-foreground">{(c.arrangements ?? []).map((a) => a.name).join(", ")}</td>
                <td className="px-3 py-1.5 text-muted-foreground">{c.language}</td>
                <td className="px-3 py-1.5 text-[11px] text-muted-foreground">{c.tags.join(", ")}</td>
                <td className="px-3 py-1.5 tabular-nums">{c.sections.reduce((n, s) => n + s.slides.length, 0)}</td>
                <td className="px-3 py-1.5 tabular-nums text-muted-foreground">{song.latestRev}</td>
                <td className="whitespace-nowrap px-3 py-1.5 text-[11px] text-muted-foreground">{sources[song.id]?.modifiedAt ? new Date(sources[song.id]?.modifiedAt ?? 0).toLocaleString() : "—"}</td>
                <td className="px-2 py-1">
                  <Button size="icon" variant="ghost" className="h-6 w-6" aria-label={`Print ${c.title}`} title="Print preview" onClick={() => setPrinting(c)}>
                    <Printer className="h-3.5 w-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="p-4 text-sm text-muted-foreground">{!folder ? "Connect a local song folder." : rows.length === 0 ? "No .ll songs in this folder." : "No songs match."}</p>}
        {printing && <PrintDialog content={printing} open onOpenChange={(o) => !o && setPrinting(null)} />}
      </div>
    </div>
  );
}
