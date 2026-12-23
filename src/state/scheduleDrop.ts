import { toast } from "sonner";
import { uid } from "@/domain/id";
import { parseLl } from "@/domain/ll";
import { looksLikeChordPro, parseChordPro } from "@/domain/import/chordpro";
import { looksLikeOpenLyrics, parseOpenLyrics } from "@/domain/import/openlyrics";
import { looksLikeSongBeamer, parseSongBeamer } from "@/domain/import/songbeamer";
import { textToSlideTexts } from "@/domain/slides";
import type { SongContent, SongEntry, SongRevision, TextEntry } from "@/domain/types";
import type { DroppedFile } from "@/services";
import { useLibrary } from "./library";
import { useLive } from "./live";
import { importImageSlideshowData, importPresentationData } from "./presentations";
import { importScheduleText } from "./scheduleFiles";

const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;
const PRESENTATION_EXT = /\.(pdf|pptx|png|jpe?g|webp)$/i;
const SONG_EXT = /\.(ll|sng|cho|pro|chopro|crd|xml)$/i;
const TEXT_EXT = /\.(txt|md)$/i;

function addPinnedSongToSchedule(content: SongContent, existingSongId?: string): SongEntry {
  const lib = useLibrary.getState();
  const existing = existingSongId ? lib.songs[existingSongId] : undefined;
  let songId: string;
  let revisionId: string;
  if (existing) {
    songId = existing.id;
    revisionId = existing.latestRevisionId;
  } else {
    // Store an immutable revision for the schedule without polluting the connected-folder song library.
    songId = existingSongId || uid("song");
    revisionId = uid("rev");
    const rev: SongRevision = { id: revisionId, songId, rev: 1, createdAt: Date.now(), content };
    useLibrary.setState((s) => ({ revisions: { ...s.revisions, [rev.id]: rev } }));
  }
  const entry: SongEntry = { id: uid("ent"), type: "song", songId, revisionId };
  useLibrary.getState().addEntry(entry, useLive.getState().selectedEntryId ?? undefined);
  useLive.getState().selectEntry(entry.id);
  return entry;
}

/** Handles one or more files dropped onto the Schedule sidebar (desktop native or browser HTML5). */
export async function handleDroppedScheduleFiles(files: DroppedFile[]): Promise<number> {
  if (files.length === 0) return 0;
  let added = 0;

  // Dropping 2+ images together creates one image slideshow instead of separate 1-slide entries.
  const imageFiles = files.filter((f) => IMAGE_EXT.test(f.name));
  const otherFiles = imageFiles.length >= 2 ? files.filter((f) => !IMAGE_EXT.test(f.name)) : files;

  if (imageFiles.length >= 2) {
    if (!useLibrary.getState().activeScheduleId) {
      toast.error("Create or select a schedule first.");
      return 0;
    }
    try {
      const loaded = await Promise.all(imageFiles.map(async (f) => ({ name: f.name, data: await f.readBinary() })));
      const entry = await importImageSlideshowData(loaded);
      if (entry) added += 1;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read slideshow images.");
    }
  }

  for (const file of otherFiles) {
    const name = file.name;
    const lower = name.toLowerCase();

    if (lower.endsWith(".json")) {
      try {
        if (await importScheduleText(await file.readText())) added += 1;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `Could not read “${name}”.`);
      }
      continue;
    }

    if (!useLibrary.getState().activeScheduleId) {
      toast.error("Create or select a schedule first.");
      break;
    }

    if (PRESENTATION_EXT.test(lower)) {
      try {
        const entry = await importPresentationData(name, await file.readBinary());
        if (entry) added += 1;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `Could not read “${name}”.`);
      }
      continue;
    }

    if (SONG_EXT.test(lower)) {
      try {
        const text = await file.readText();
        if (lower.endsWith(".ll")) {
          const parsed = parseLl(text, name);
          addPinnedSongToSchedule(parsed.content, parsed.songId);
          toast.success(`Added “${parsed.content.title}”`);
          added += 1;
        } else if (lower.endsWith(".xml")) {
          const fallbackTitle = name.replace(/\.[^.]+$/, "") || "Song";
          const content = parseOpenLyrics(text, { title: fallbackTitle, maxLinesPerSlide: 4 });
          if (content.sections.length === 0) {
            toast.error(`No OpenLyrics song found in “${name}”.`);
            continue;
          }
          addPinnedSongToSchedule(content);
          toast.success(`Added “${content.title}”`);
          added += 1;
        } else if (/\.(cho|pro|chopro|crd)$/i.test(lower)) {
          const fallbackTitle = name.replace(/\.[^.]+$/, "") || "Song";
          const content = parseChordPro(text, { title: fallbackTitle, maxLinesPerSlide: 4 });
          addPinnedSongToSchedule(content);
          toast.success(`Added “${content.title}”`);
          added += 1;
        } else {
          const fallbackTitle = name.replace(/\.[^.]+$/, "") || "Song";
          const content = parseSongBeamer(text, { title: fallbackTitle, maxLinesPerSlide: 4 });
          addPinnedSongToSchedule(content);
          toast.success(`Added “${content.title}”`);
          added += 1;
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `Could not import “${name}”.`);
      }
      continue;
    }

    if (TEXT_EXT.test(lower)) {
      try {
        const text = await file.readText();
        const title = name.replace(/\.[^.]+$/, "") || "Text";
        if (looksLikeOpenLyrics(text)) {
          const content = parseOpenLyrics(text, { title, maxLinesPerSlide: 4 });
          addPinnedSongToSchedule(content);
          toast.success(`Added “${content.title}”`);
          added += 1;
        } else if (looksLikeChordPro(text)) {
          const content = parseChordPro(text, { title, maxLinesPerSlide: 4 });
          addPinnedSongToSchedule(content);
          toast.success(`Added “${content.title}”`);
          added += 1;
        } else if (looksLikeSongBeamer(text)) {
          const content = parseSongBeamer(text, { title, maxLinesPerSlide: 4 });
          addPinnedSongToSchedule(content);
          toast.success(`Added “${content.title}”`);
          added += 1;
        } else {
          const parts = textToSlideTexts(text);
          if (parts.length === 0) {
            toast.error(`“${name}” is empty.`);
            continue;
          }
          const entry: TextEntry = {
            id: uid("ent"),
            type: "text",
            title,
            slides: parts.map((t) => ({ id: uid("sl"), text: t })),
          };
          useLibrary.getState().addEntry(entry, useLive.getState().selectedEntryId ?? undefined);
          useLive.getState().selectEntry(entry.id);
          toast.success(`Added “${title}” · ${parts.length} ${parts.length === 1 ? "slide" : "slides"}`);
          added += 1;
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `Could not read “${name}”.`);
      }
      continue;
    }

    toast.error(`Unsupported file “${name}”. Drop PDF, PPTX, PNG/JPG, .ll, .cho/.pro, .xml, .sng, .txt or .livelyrics.json.`);
  }

  return added;
}
