import { uid } from "./id";
import type { Schedule, Song, SongContent, SongRevision } from "./types";

export function createSong(content: SongContent, now = Date.now()): { song: Song; revision: SongRevision } {
  const songId = uid("song");
  const revision: SongRevision = { id: uid("rev"), songId, rev: 1, createdAt: now, content };
  const song: Song = { id: songId, latestRevisionId: revision.id, latestRev: 1, createdAt: now, updatedAt: now };
  return { song, revision };
}

export function reviseSong(song: Song, content: SongContent, now = Date.now()): { song: Song; revision: SongRevision } {
  const rev = song.latestRev + 1;
  const revision: SongRevision = { id: uid("rev"), songId: song.id, rev, createdAt: now, content };
  return { song: { ...song, latestRevisionId: revision.id, latestRev: rev, updatedAt: now }, revision };
}

export function isOutdated(entryRevisionId: string, song: Song | undefined): boolean {
  return !!song && song.latestRevisionId !== entryRevisionId;
}

export function updateEntryToLatest(schedule: Schedule, entryId: string, songs: Record<string, Song>): Schedule {
  return {
    ...schedule,
    updatedAt: Date.now(),
    entries: schedule.entries.map((e) => {
      if (e.id !== entryId || e.type !== "song") return e;
      const song = songs[e.songId];
      return song ? { ...e, revisionId: song.latestRevisionId } : e;
    }),
  };
}

export function matchesSearch(content: SongContent, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return (
    content.title.toLowerCase().includes(s) ||
    content.artist.toLowerCase().includes(s) ||
    content.tags.some((t) => t.toLowerCase().includes(s))
  );
}
