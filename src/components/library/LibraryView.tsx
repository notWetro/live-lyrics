import { Link, useNavigate } from "@tanstack/react-router";
import { FileInput, FolderOpen, FolderPlus, Plus, Printer, RefreshCw, Search, X } from "lucide-react";
import { PrintDialog } from "@/components/print/PrintDialog";
import type { SongContent } from "@/domain/types";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelHeader } from "@/components/app/AppShell";
import { formatDateTime } from "@/domain/date";
import { matchesSearch } from "@/domain/songs";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { useLibrary } from "@/state/library";
import { addSongFolder, checkSongFile, connectSongFolder, refreshSongFolder, removeSongFolder } from "@/state/songFiles";

function folderDisplayName(label: string): string {
  const clean = label.replace(/[/\\]+$/, "");
  return clean.split(/[/\\]/).pop() || label;
}

export function LibraryView() {
  const { t } = useT();
  const songs = useLibrary((s) => s.songs);
  const revisions = useLibrary((s) => s.revisions);
  const sources = useLibrary((s) => s.songSources);
  const songFolder = useLibrary((s) => s.songFolder);
  const songFolders = useLibrary((s) => s.songFolders);
  const folders = useMemo(
    () => (songFolders.length > 0 ? songFolders : songFolder ? [songFolder] : []),
    [songFolders, songFolder],
  );
  const busy = useLibrary((s) => s.folderBusy);
  const error = useLibrary((s) => s.folderError);
  const dateFormat = useLibrary((s) => s.settings.general.dateFormat ?? "DMY");
  const timeFormat = useLibrary((s) => s.settings.general.timeFormat ?? "24h");
  useEffect(() => { void refreshSongFolder().catch(() => {}); }, []);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [printing, setPrinting] = useState<SongContent | null>(null);

  useEffect(() => {
    if (folderFilter && !folders.some((f) => f.id === folderFilter)) {
      setFolderFilter(null);
    }
  }, [folders, folderFilter]);

  const folderLabelById = useMemo(
    () => new Map(folders.map((f) => [f.id, folderDisplayName(f.label)])),
    [folders],
  );

  const rows = useMemo(
    () =>
      Object.values(songs)
        .filter((song) => !!sources[song.id])
        .flatMap((song) => {
          const rev = revisions[song.latestRevisionId];
          const src = sources[song.id];
          const folderId = src?.folderId ?? songFolder?.id;
          return rev ? [{ song, c: rev.content, folderId }] : [];
        })
        .sort((a, b) => a.c.title.localeCompare(b.c.title)),
    [songs, revisions, sources, songFolder],
  );
  const countByFolder = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (r.folderId) counts.set(r.folderId, (counts.get(r.folderId) ?? 0) + 1);
    }
    return counts;
  }, [rows]);
  const tags = useMemo(() => [...new Set(rows.flatMap((r) => r.c.tags))].sort(), [rows]);
  const filtered = rows.filter(
    (r) =>
      matchesSearch(r.c, q) &&
      (!tag || r.c.tags.includes(tag)) &&
      (!folderFilter || r.folderId === folderFilter),
  );
  const openSong = async (id: string) => {
    try { await checkSongFile(id); await navigate({ to: "/library/$songId", params: { songId: id } }); }
    catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div className="flex h-full flex-col">
      <PanelHeader title={t("library.title", { count: rows.length })}>
        <Button size="icon" variant="ghost" className="h-6 w-6" title={t("library.refresh")} aria-label={t("library.refresh")} disabled={folders.length === 0 || busy} onClick={() => void refreshSongFolder().catch(() => {})}>
          <RefreshCw className={cn("h-3.5 w-3.5", busy && "animate-spin")} />
        </Button>
        <Button asChild size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs">
          <Link to="/import"><FileInput className="h-3.5 w-3.5" /> {t("library.import")}</Link>
        </Button>
        <Button asChild size="sm" className="h-6 gap-1 px-2 text-xs">
          <Link to="/library/$songId" params={{ songId: "new" }}><Plus className="h-3.5 w-3.5" /> {t("library.newSong")}</Link>
        </Button>
      </PanelHeader>
      <div className="border-b border-border bg-panel px-3 py-1.5 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {folders.length === 0 ? (
              <span>{t("library.noFolder")}</span>
            ) : (
              <>
                {folders.map((f) => {
                  const active = folderFilter === f.id;
                  const songCount = countByFolder.get(f.id) ?? 0;
                  return (
                    <span
                      key={f.id}
                      title={f.label}
                      className={cn(
                        "inline-flex max-w-xs items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[11px]",
                        active ? "border-primary bg-primary/15 text-foreground" : "border-border bg-background/50 text-muted-foreground",
                      )}
                    >
                      {folders.length > 1 ? (
                        <button
                          type="button"
                          className="truncate hover:text-foreground"
                          onClick={() => setFolderFilter(active ? null : f.id)}
                        >
                          {folderDisplayName(f.label)} <span className="tabular-nums opacity-70">({songCount})</span>
                        </button>
                      ) : (
                        <span className="truncate">{f.label}</span>
                      )}
                      <button
                        type="button"
                        className="rounded-sm p-0.5 opacity-70 hover:bg-accent hover:text-foreground hover:opacity-100"
                        aria-label={`Remove folder ${folderDisplayName(f.label)}`}
                        title={`Disconnect ${f.label}`}
                        disabled={busy}
                        onClick={() => void removeSongFolder(f.id).catch((e: unknown) => toast.error(e instanceof Error ? e.message : String(e)))}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
                {busy && <span>· Reading…</span>}
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {folders.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="h-6 gap-1 px-2 text-[11px]"
                disabled={busy}
                onClick={() => void addSongFolder().catch((e: unknown) => toast.error(e instanceof Error ? e.message : String(e)))}
              >
                <FolderPlus className="h-3 w-3" /> {t("library.addFolder")}
              </Button>
            )}
            <Button
              size="sm"
              variant={folders.length === 0 ? "secondary" : "ghost"}
              className="h-6 gap-1 px-2 text-[11px]"
              disabled={busy}
              onClick={() => void connectSongFolder().catch((e: unknown) => toast.error(e instanceof Error ? e.message : String(e)))}
            >
              <FolderOpen className="h-3 w-3" /> {folders.length > 0 ? t("library.changeFolder") : t("library.connectFolder")}
            </Button>
          </div>
        </div>
        {error && <p role="alert" className="mt-1 text-destructive">{error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-panel p-2">
        <div className="relative w-72">
          <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("library.searchPlaceholder")} className="h-8 pl-8" aria-label="Search songs" />
        </div>
        <div className="flex flex-wrap gap-1">
          {tags.map((tagName) => (
            <button
              key={tagName}
              onClick={() => setTag(tag === tagName ? null : tagName)}
              className={cn("rounded-sm border px-1.5 py-0.5 text-[11px]", tag === tagName ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}
            >
              {tagName}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-panel-header text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-1.5 font-medium">{t("library.colTitle")}</th>
              <th className="px-3 py-1.5 font-medium">{t("library.colArtist")}</th>
              <th className="px-3 py-1.5 font-medium">{t("library.colKey")}</th>
              <th className="px-3 py-1.5 font-medium">{t("library.colBpm")}</th>
              <th className="px-3 py-1.5 font-medium">{t("library.colVersions")}</th>
              <th className="px-3 py-1.5 font-medium">{t("library.colLanguage")}</th>
              <th className="px-3 py-1.5 font-medium">{t("library.colTags")}</th>
              {folders.length > 1 && <th className="px-3 py-1.5 font-medium">{t("library.colFolder")}</th>}
              <th className="px-3 py-1.5 font-medium">{t("library.colSlides")}</th>
              <th className="px-3 py-1.5 font-medium">{t("library.colRev")}</th>
              <th className="px-3 py-1.5 font-medium">{t("library.colModified")}</th>
              <th className="w-10 px-3 py-1.5 font-medium"><span className="sr-only">{t("editor.print")}</span></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ song, c, folderId }) => (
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
                {folders.length > 1 && (
                  <td className="px-3 py-1.5 text-[11px] text-muted-foreground">
                    {folderId ? (folderLabelById.get(folderId) ?? "") : ""}
                  </td>
                )}
                <td className="px-3 py-1.5 tabular-nums">{c.sections.reduce((n, s) => n + s.slides.length, 0)}</td>
                <td className="px-3 py-1.5 tabular-nums text-muted-foreground">{song.latestRev}</td>
                <td className="whitespace-nowrap px-3 py-1.5 text-[11px] text-muted-foreground">{sources[song.id]?.modifiedAt ? formatDateTime(new Date(sources[song.id]?.modifiedAt ?? 0), dateFormat, timeFormat) : "—"}</td>
                <td className="px-2 py-1">
                  <Button size="icon" variant="ghost" className="h-6 w-6" aria-label={`Print ${c.title}`} title="Print preview" onClick={() => setPrinting(c)}>
                    <Printer className="h-3.5 w-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="p-4 text-sm text-muted-foreground">{folders.length === 0 ? t("library.emptyNoFolder") : rows.length === 0 ? t("library.emptyNoSongs") : t("library.emptyNoMatch")}</p>}
        {printing && <PrintDialog content={printing} open onOpenChange={(o) => !o && setPrinting(null)} />}
      </div>
    </div>
  );
}
