import { Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { resolveEntryMusic, shiftKey, withArrangement, withBpm, withKey } from "@/domain/music/arrangements";
import { KEY_OPTIONS, normalizeKey, parseKey } from "@/domain/music/transpose";
import type { SongEntry } from "@/domain/types";
import { useLibrary } from "@/state/library";

const DEFAULT_ARR = "__default";

/** Version, key and BPM of one schedule entry. Changes apply to this entry only, never to the song. */
export function EntryMusicBar({ entry }: { entry: SongEntry }) {
  const rev = useLibrary((s) => s.revisions[entry.revisionId]);
  const updateEntry = useLibrary((s) => s.updateEntry);
  if (!rev) return null;
  const content = rev.content;
  const music = resolveEntryMusic(content, entry);
  const arrangements = content.arrangements ?? [];
  const minor = parseKey(music.originalKey)?.minor ?? false;
  const keyOptions = KEY_OPTIONS.filter((k) => (parseKey(k)?.minor ?? false) === minor);
  const keyValue = music.key ? normalizeKey(music.key) : "";
  const canTranspose = !!parseKey(music.originalKey);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-panel px-3 py-1.5 text-xs" data-testid="entry-music-bar">
      <label className="flex items-center gap-1.5 text-muted-foreground">
        Version
        <Select value={entry.arrangementId ?? DEFAULT_ARR} onValueChange={(v) => updateEntry(withArrangement(entry, content, v === DEFAULT_ARR ? null : v))}>
          <SelectTrigger className="h-6 w-36 text-xs" aria-label="Version"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT_ARR}>Standard</SelectItem>
            {arrangements.map((a) => <SelectItem key={a.id} value={a.id}>{a.name || "Unnamed"}</SelectItem>)}
          </SelectContent>
        </Select>
      </label>
      <div className="flex items-center gap-1.5 text-muted-foreground">
        Key
        {canTranspose ? (
          <>
            <Select value={keyOptions.includes(keyValue) ? keyValue : (keyOptions[0] ?? "")} onValueChange={(v) => updateEntry(withKey(entry, content, v))}>
              <SelectTrigger className="h-6 w-20 font-mono text-xs" aria-label="Key"><SelectValue /></SelectTrigger>
              <SelectContent>{keyOptions.map((k) => <SelectItem key={k} value={k}>{k}{normalizeKey(music.originalKey) === k ? " (orig.)" : ""}</SelectItem>)}</SelectContent>
            </Select>
            <Button size="icon" variant="secondary" className="h-6 w-6" aria-label="Semitone down" title="Semitone down (−1)" onClick={() => updateEntry(shiftKey(entry, content, -1))}><Minus className="h-3 w-3" /></Button>
            <Button size="icon" variant="secondary" className="h-6 w-6" aria-label="Semitone up" title="Semitone up (+1)" onClick={() => updateEntry(shiftKey(entry, content, 1))}><Plus className="h-3 w-3" /></Button>
            <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Back to original key" title={`Back to original key (${music.originalKey})`} disabled={!entry.key} onClick={() => updateEntry(withKey(entry, content, null))}><RotateCcw className="h-3 w-3" /></Button>
          </>
        ) : (
          <span className="italic">set a key in the song editor to transpose</span>
        )}
      </div>
      <label className="flex items-center gap-1.5 text-muted-foreground">
        BPM
        <Input
          type="number"
          min={20}
          max={300}
          aria-label="BPM"
          className="h-6 w-16 text-xs"
          value={entry.bpm ?? ""}
          placeholder={String(music.arrangement?.bpm ?? content.bpm ?? "")}
          onChange={(e) => updateEntry(withBpm(entry, e.target.value ? Number(e.target.value) : null))}
        />
      </label>
      {music.semitones !== 0 && <span className="text-[11px] text-primary">Transposed from {music.originalKey}</span>}
    </div>
  );
}
