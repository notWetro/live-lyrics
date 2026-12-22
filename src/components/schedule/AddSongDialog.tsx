import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { uid } from "@/domain/id";
import { matchesSearch } from "@/domain/songs";
import { useT } from "@/lib/i18n";
import { useLibrary } from "@/state/library";
import { useLive } from "@/state/live";
import { checkSongFile, refreshSongFolder } from "@/state/songFiles";

export function AddSongDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useT();
  const songs = useLibrary((s) => s.songs);
  const revisions = useLibrary((s) => s.revisions);
  const sources = useLibrary((s) => s.songSources);
  useEffect(() => { if (open) void refreshSongFolder().catch((e: unknown) => toast.error(e instanceof Error ? e.message : String(e))); }, [open]);
  const addEntry = useLibrary((s) => s.addEntry);
  const selectedEntryId = useLive((s) => s.selectedEntryId);
  const [q, setQ] = useState("");
  const list = useMemo(
    () =>
      Object.values(songs)
        .filter((song) => !!sources[song.id])
        .map((song) => ({ song, rev: revisions[song.latestRevisionId] }))
        .filter((x) => x.rev && matchesSearch(x.rev.content, q))
        .sort((a, b) => (a.rev?.content.title ?? "").localeCompare(b.rev?.content.title ?? "")),
    [songs, revisions, sources, q],
  );

  const add = async (songId: string) => {
    try {
    await checkSongFile(songId);
    const song = useLibrary.getState().songs[songId];
    if (!song) return;
    addEntry({ id: uid("ent"), type: "song", songId, revisionId: song.latestRevisionId }, selectedEntryId ?? undefined);
    onOpenChange(false);
    setQ("");
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="text-sm">{t("dialog.addSong")}</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("library.searchPlaceholder")} className="h-8 pl-8" />
        </div>
        <ul className="max-h-80 overflow-y-auto border border-border">
          {list.map(({ song, rev }) => (
            <li key={song.id}>
              <button
                className="flex w-full items-center justify-between gap-2 border-b border-border/60 px-3 py-2 text-left hover:bg-accent"
                onClick={() => void add(song.id)}
              >
                <span className="min-w-0">
                  <span className="block truncate">{rev?.content.title}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{rev?.content.artist}</span>
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">{rev?.content.key}</span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="p-3 text-xs text-muted-foreground">No songs found.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
