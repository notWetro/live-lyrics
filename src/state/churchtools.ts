import { toast } from "sonner";
import { create } from "zustand";
import {
  bibleSlideItems,
  DEFAULT_BIBLE_REFERENCE_COLOR,
  getPassage,
  type Bible,
  type BibleReferenceMode,
  type BibleReferencePosition,
  type BibleSlideOptions,
  type BibleTextAlign,
  type VerseNumberStyle,
} from "@/domain/bible";
import {
  buildChurchToolsImportPlan,
  ctFileExtension,
  ctFileName,
  deduplicateCtFiles,
  NEW_SLIDESHOW_TARGET,
  normalizeChurchToolsUrl,
  parseCtAgenda,
  parseCtEvent,
  parseCtEvents,
  parseCtFiles,
  parseCtSong,
  parseCtSongsPage,
  parseCtWhoAmI,
  type ChurchToolsImportPlan,
  type CtEvent,
  type CtFile,
  type CtSong,
  type CtSongArrangement,
  type CtWhoAmI,
  type PlannedImportItem,
} from "@/domain/churchtools";
import { uid } from "@/domain/id";
import { parseChordPro } from "@/domain/import/chordpro";
import { parseOpenLyrics } from "@/domain/import/openlyrics";
import { parseChordPdf } from "@/domain/import/pdfChords";
import { parsePlainText } from "@/domain/import/plainText";
import { parseSongBeamer } from "@/domain/import/songbeamer";
import { parseLl } from "@/domain/ll";
import { normalizeAutoAdvance } from "@/domain/presentations";
import type {
  PlaceholderEntry,
  PresentationEntry,
  PresentationPage,
  ScheduleEntry,
  ScheduleTemplate,
  Song,
  SongContent,
  SongEntry,
  TextEntry,
} from "@/domain/types";
import { services } from "@/services";
import { getBible, loadBibleIndex, useBibles } from "./bibles";
import { useLibrary } from "./library";
import { useLive } from "./live";
import { loadPresentationPage, renderAndSavePresentation, savePresentation } from "./presentations";
import { saveSongFile } from "./songFiles";

const STORAGE_KEY = "live-lyrics-churchtools";
const BIBLE_PREF_KEY = "ll.bibleDialog";

export interface ChurchToolsConfig {
  baseUrl: string;
  token: string;
  /** Default offline Bible id used for detected scripture references (empty = auto/first Bible). */
  bibleId: string;
  /** Preferred local song version/arrangement name (e.g. "Jugend"); empty = default/auto. */
  preferredVersion: string;
  /** Automatically insert colored section dividers for CT headers and song blocks. */
  autoSectionDividers: boolean;
  /** Default schedule template id applied during ChurchTools import (empty = none). */
  defaultTemplateId: string;
}

interface ChurchToolsState extends ChurchToolsConfig {
  loaded: boolean;
}

/** Local ChurchTools credentials & preferences — stored separately from exportable settings/schedules. */
export const useChurchTools = create<ChurchToolsState>()(() => ({
  loaded: false,
  baseUrl: "",
  token: "",
  bibleId: "",
  preferredVersion: "",
  autoSectionDividers: true,
  defaultTemplateId: "",
}));

export async function loadChurchToolsConfig(): Promise<ChurchToolsConfig> {
  if (useChurchTools.getState().loaded) {
    const { baseUrl, token, bibleId, preferredVersion, autoSectionDividers, defaultTemplateId } = useChurchTools.getState();
    return { baseUrl, token, bibleId, preferredVersion, autoSectionDividers, defaultTemplateId };
  }
  try {
    const raw = await services.storage.get(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChurchToolsConfig>;
      const next: ChurchToolsConfig = {
        baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : "",
        token: typeof parsed.token === "string" ? parsed.token : "",
        bibleId: typeof parsed.bibleId === "string" ? parsed.bibleId : "",
        preferredVersion: typeof parsed.preferredVersion === "string" ? parsed.preferredVersion : "",
        autoSectionDividers: typeof parsed.autoSectionDividers === "boolean" ? parsed.autoSectionDividers : true,
        defaultTemplateId: typeof parsed.defaultTemplateId === "string" ? parsed.defaultTemplateId : "",
      };
      useChurchTools.setState({ ...next, loaded: true });
      return next;
    }
  } catch {
    // Ignore corrupt local config and fall back to empty defaults.
  }
  useChurchTools.setState({ loaded: true });
  return { baseUrl: "", token: "", bibleId: "", preferredVersion: "", autoSectionDividers: true, defaultTemplateId: "" };
}

export async function saveChurchToolsConfig(patch: Partial<ChurchToolsConfig>): Promise<ChurchToolsConfig> {
  const current = await loadChurchToolsConfig();
  const next: ChurchToolsConfig = {
    baseUrl: patch.baseUrl !== undefined ? patch.baseUrl.trim() : current.baseUrl,
    token: patch.token !== undefined ? patch.token.trim() : current.token,
    bibleId: patch.bibleId !== undefined ? patch.bibleId : current.bibleId,
    preferredVersion: patch.preferredVersion !== undefined ? patch.preferredVersion.trim() : current.preferredVersion,
    autoSectionDividers: patch.autoSectionDividers !== undefined ? patch.autoSectionDividers : current.autoSectionDividers,
    defaultTemplateId: patch.defaultTemplateId !== undefined ? patch.defaultTemplateId : current.defaultTemplateId,
  };
  useChurchTools.setState({ ...next, loaded: true });
  await services.storage.set(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function isChurchToolsConfigured(cfg: Pick<ChurchToolsConfig, "baseUrl" | "token">): boolean {
  return Boolean(cfg.baseUrl.trim() && cfg.token.trim());
}

export async function testChurchToolsConnection(baseUrl: string, token: string): Promise<CtWhoAmI> {
  const url = normalizeChurchToolsUrl(baseUrl);
  const tok = token.trim();
  if (!tok) throw new Error("Please enter your ChurchTools Login Token.");
  const payload = await services.churchTools.getJson<unknown>(url, tok, "/api/whoami");
  const who = parseCtWhoAmI(payload);
  if (!who.id && !who.firstName && !who.lastName) {
    throw new Error("ChurchTools responded, but no authenticated user was returned. Please check your Login Token.");
  }
  return who;
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function fetchUpcomingChurchToolsEvents(daysAhead = 35): Promise<CtEvent[]> {
  const cfg = await loadChurchToolsConfig();
  const url = normalizeChurchToolsUrl(cfg.baseUrl);
  const tok = cfg.token.trim();
  if (!tok) throw new Error("ChurchTools Login Token is missing.");

  const from = new Date();
  from.setDate(from.getDate() - 1);
  const to = new Date();
  to.setDate(to.getDate() + Math.max(1, daysAhead));

  const path = `/api/events?from=${isoDate(from)}&to=${isoDate(to)}&direction=forward&limit=50&include=eventFiles`;
  const payload = await services.churchTools.getJson<unknown>(url, tok, path);
  return parseCtEvents(payload);
}

const MAX_SONG_PAGES = 20;

/**
 * Fetches songs from ChurchTools (`GET /api/songs`), following pagination when available.
 * Optionally filters server-side with `query`.
 */
export async function fetchChurchToolsSongs(query?: string): Promise<CtSong[]> {
  const cfg = await loadChurchToolsConfig();
  const url = normalizeChurchToolsUrl(cfg.baseUrl);
  const tok = cfg.token.trim();
  if (!tok) throw new Error("ChurchTools Login Token is missing.");

  const trimmedQuery = query?.trim() ?? "";
  const buildPath = (page: number) => {
    const params = new URLSearchParams({ limit: "100", page: String(page) });
    if (trimmedQuery) params.set("query", trimmedQuery);
    return `/api/songs?${params.toString()}`;
  };

  const firstPayload = await services.churchTools.getJson<unknown>(url, tok, buildPath(1));
  const firstPage = parseCtSongsPage(firstPayload);
  const byId = new Map<number, CtSong>();
  for (const s of firstPage.songs) byId.set(s.id, s);

  const lastPage = Math.min(firstPage.lastPage, MAX_SONG_PAGES);
  if (lastPage > 1 && firstPage.songs.length > 0) {
    for (let page = 2; page <= lastPage; page++) {
      const payload = await services.churchTools.getJson<unknown>(url, tok, buildPath(page));
      const parsed = parseCtSongsPage(payload);
      let addedAny = false;
      for (const s of parsed.songs) {
        if (!byId.has(s.id)) {
          byId.set(s.id, s);
          addedAny = true;
        }
      }
      if (!addedAny || parsed.songs.length === 0) break;
    }
  }

  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/**
 * Loads full arrangements and attached files (`GET /api/files/song_arrangement/{id}`) for a ChurchTools song.
 * Merges and deduplicates any inline files already present on the arrangement.
 */
export async function fetchChurchToolsSongArrangements(song: CtSong): Promise<CtSongArrangement[]> {
  const cfg = await loadChurchToolsConfig();
  const url = normalizeChurchToolsUrl(cfg.baseUrl);
  const tok = cfg.token.trim();
  if (!tok) throw new Error("ChurchTools Login Token is missing.");

  let arrangements = song.arrangements;
  if (arrangements.length === 0) {
    try {
      const detailPayload = await services.churchTools.getJson<unknown>(url, tok, `/api/songs/${song.id}`);
      const detailData =
        detailPayload && typeof detailPayload === "object" && "data" in detailPayload
          ? (detailPayload as { data: unknown }).data
          : detailPayload;
      const detailed = parseCtSong(detailData);
      if (detailed?.arrangements.length) arrangements = detailed.arrangements;
    } catch {
      // Keep empty arrangements if detail endpoint fails.
    }
  }

  const enriched = await Promise.all(
    arrangements.map(async (arr) => {
      try {
        const res = await services.churchTools.getJson<unknown>(
          url,
          tok,
          `/api/files/song_arrangement/${arr.id}`,
        );
        const fetched = parseCtFiles(res);
        return {
          ...arr,
          files: deduplicateCtFiles([...arr.files, ...fetched]),
        };
      } catch {
        return arr;
      }
    }),
  );

  return enriched;
}

/** Downloads a single song attachment file (e.g. chord PDF, .sng, .ll, .txt) from ChurchTools. */
export async function downloadChurchToolsFile(file: CtFile): Promise<{ fileName: string; ext: string; data: ArrayBuffer }> {
  const cfg = await loadChurchToolsConfig();
  const url = normalizeChurchToolsUrl(cfg.baseUrl);
  const tok = cfg.token.trim();
  if (!tok) throw new Error("ChurchTools Login Token is missing.");

  const data = await services.churchTools.downloadFile(url, tok, file.fileUrl);
  return {
    fileName: ctFileName(file),
    ext: ctFileExtension(file),
    data,
  };
}

async function resolveSelectedBible(bibleIdOverride?: string): Promise<Bible | undefined> {
  await loadBibleIndex();
  const metas = useBibles.getState().metas;
  if (metas.length === 0) return undefined;
  const preferredId = bibleIdOverride || useChurchTools.getState().bibleId || metas[0]?.id || "";
  if (!preferredId) return undefined;
  return (await getBible(preferredId)) ?? undefined;
}

/**
 * Fetches agenda, event attachments, and missing-song arrangement files for a ChurchTools event
 * and returns a structured, editable import plan.
 */
export async function analyzeChurchToolsEvent(
  event: CtEvent,
  bibleIdOverride?: string,
  preferredVersionOverride?: string,
  autoSectionDividersOverride?: boolean,
): Promise<ChurchToolsImportPlan> {
  const cfg = await loadChurchToolsConfig();
  const url = normalizeChurchToolsUrl(cfg.baseUrl);
  const tok = cfg.token.trim();
  const preferredVersion = preferredVersionOverride !== undefined ? preferredVersionOverride : cfg.preferredVersion;
  const autoSectionDividers = autoSectionDividersOverride !== undefined ? autoSectionDividersOverride : cfg.autoSectionDividers;
  if (!tok) throw new Error("ChurchTools Login Token is missing.");

  const warnings: string[] = [];

  // 1. Fetch agenda (required)
  const agendaPayload = await services.churchTools.getJson<unknown>(url, tok, `/api/events/${event.id}/agenda`);
  const agenda = parseCtAgenda(agendaPayload);

  // 2. Fetch event-level files from all ChurchTools locations:
  //    - event.eventFiles (from /api/events?include=eventFiles)
  //    - GET /api/events/{id}?include=eventFiles
  //    - GET /api/files/service/{id} (primary ChurchTools domainType for event files)
  //    - GET /api/files/event/{id} (fallback for newer instances)
  const collectedEventFiles: CtFile[] = [...event.eventFiles];
  const [detailResult, serviceFilesResult, eventFilesResult] = await Promise.allSettled([
    services.churchTools.getJson<unknown>(url, tok, `/api/events/${event.id}?include=eventFiles`),
    services.churchTools.getJson<unknown>(url, tok, `/api/files/service/${event.id}`),
    services.churchTools.getJson<unknown>(url, tok, `/api/files/event/${event.id}`),
  ]);
  if (detailResult.status === "fulfilled") {
    const detailed = parseCtEvent(
      detailResult.value && typeof detailResult.value === "object" && "data" in detailResult.value
        ? (detailResult.value as { data: unknown }).data
        : detailResult.value,
    );
    if (detailed?.eventFiles.length) collectedEventFiles.push(...detailed.eventFiles);
  }
  if (serviceFilesResult.status === "fulfilled") {
    collectedEventFiles.push(...parseCtFiles(serviceFilesResult.value));
  }
  if (eventFilesResult.status === "fulfilled") {
    collectedEventFiles.push(...parseCtFiles(eventFilesResult.value));
  }
  const eventFiles = deduplicateCtFiles(collectedEventFiles);

  // 3. Load offline Bible & current local library
  const bible = await resolveSelectedBible(bibleIdOverride);
  const lib = useLibrary.getState();
  const songs = Object.values(lib.songs);
  const revisions = lib.revisions;

  // 4. First build a quick plan without arrangement files to know which songs are missing locally.
  const preliminary = buildChurchToolsImportPlan({
    event,
    agenda,
    songs,
    revisions,
    arrangementFiles: {},
    eventFiles,
    bible,
  });

  // 5. Fetch arrangement files only for songs not found locally.
  const arrangementFiles: Record<number, CtFile[]> = {};
  const missingArrIds = new Set<number>();
  for (const item of preliminary.items) {
    if (item.kind === "missing-song" && item.ctSong?.arrangementId) {
      missingArrIds.add(item.ctSong.arrangementId);
    }
  }

  await Promise.all(
    [...missingArrIds].map(async (arrId) => {
      try {
        const res = await services.churchTools.getJson<unknown>(
          url,
          tok,
          `/api/files/song_arrangement/${arrId}`,
        );
        arrangementFiles[arrId] = parseCtFiles(res);
      } catch {
        // Lack of file permission on one arrangement should never abort the schedule import.
        arrangementFiles[arrId] = [];
      }
    }),
  );

  if (agenda.items.length === 0) {
    warnings.push("This ChurchTools event has no agenda items yet.");
  }

  return buildChurchToolsImportPlan({
    event,
    agenda,
    songs,
    revisions,
    arrangementFiles,
    eventFiles,
    bible,
    preferredVersion,
    dateFormat: lib.settings.general.dateFormat ?? "DMY",
    autoSectionDividers,
    warnings,
  });
}

// --- Import execution ---

export interface CreatedSongSummary {
  songId: string;
  title: string;
  sourceFile: string;
  savedToFolder: boolean;
}

export interface ChurchToolsImportSummary {
  scheduleId: string;
  scheduleName: string;
  totalEntries: number;
  matchedSongs: string[];
  createdSongs: CreatedSongSummary[];
  createdBibles: { title: string; slideCount: number }[];
  importedPresentations: { title: string; pageCount: number; sourceFile: string }[];
  placeholders: string[];
  missingSongs: string[];
  warnings: string[];
}

interface SavedBiblePrefs {
  versesPerSlide?: number;
  maxLinesPerSlide?: number;
  maxCharsPerLine?: number;
  verseNumbers?: boolean;
  verseNumberStyle?: VerseNumberStyle;
  startNewVerseOnNewLine?: boolean;
  referenceOnSlides?: boolean;
  referenceMode?: BibleReferenceMode;
  referencePosition?: BibleReferencePosition;
  referenceColor?: string;
  includeTranslation?: boolean;
  align?: BibleTextAlign;
}

function readBibleSlideOptions(): BibleSlideOptions {
  const defaults: BibleSlideOptions = {
    versesPerSlide: 0,
    maxLinesPerSlide: 4,
    maxCharsPerLine: 46,
    verseNumbers: true,
    verseNumberStyle: "superscript",
    startNewVerseOnNewLine: true,
    referenceOnSlides: true,
    referenceMode: "every-slide",
    referencePosition: "bottom",
    referenceColor: DEFAULT_BIBLE_REFERENCE_COLOR,
    includeTranslation: true,
    align: "left",
  };
  try {
    if (typeof localStorage === "undefined") return defaults;
    const raw = localStorage.getItem(BIBLE_PREF_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw) as SavedBiblePrefs;
    return {
      versesPerSlide: typeof p.versesPerSlide === "number" && p.versesPerSlide >= 0 ? p.versesPerSlide : defaults.versesPerSlide,
      maxLinesPerSlide: typeof p.maxLinesPerSlide === "number" && p.maxLinesPerSlide >= 1 ? p.maxLinesPerSlide : defaults.maxLinesPerSlide!,
      maxCharsPerLine: typeof p.maxCharsPerLine === "number" && p.maxCharsPerLine >= 18 ? p.maxCharsPerLine : defaults.maxCharsPerLine!,
      verseNumbers: p.verseNumbers ?? defaults.verseNumbers,
      verseNumberStyle: p.verseNumberStyle ?? (p.verseNumbers === false ? "none" : defaults.verseNumberStyle!),
      startNewVerseOnNewLine: p.startNewVerseOnNewLine ?? defaults.startNewVerseOnNewLine!,
      referenceOnSlides: p.referenceOnSlides ?? defaults.referenceOnSlides,
      referenceMode: p.referenceMode ?? (p.referenceOnSlides === false ? "none" : defaults.referenceMode!),
      referencePosition: p.referencePosition ?? defaults.referencePosition!,
      referenceColor: p.referenceColor || defaults.referenceColor!,
      includeTranslation: p.includeTranslation ?? defaults.includeTranslation!,
      align: p.align ?? defaults.align!,
    };
  } catch {
    return defaults;
  }
}

export function decodeTextBuffer(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

async function parseDownloadedSong(
  fileName: string,
  data: ArrayBuffer,
  item: PlannedImportItem,
): Promise<SongContent> {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  let content: SongContent;
  const fallbackTitle = item.ctSong?.title || item.title;
  if (ext === "ll") {
    content = parseLl(decodeTextBuffer(data), fileName).content;
  } else if (ext === "cho" || ext === "pro" || ext === "chopro" || ext === "crd") {
    content = parseChordPro(decodeTextBuffer(data), { maxLinesPerSlide: 4, title: fallbackTitle });
  } else if (ext === "xml") {
    content = parseOpenLyrics(decodeTextBuffer(data), { maxLinesPerSlide: 4, title: fallbackTitle });
  } else if (ext === "sng") {
    content = parseSongBeamer(decodeTextBuffer(data), { maxLinesPerSlide: 4, title: fallbackTitle });
  } else if (ext === "pdf") {
    const { readPdfPages } = await import("@/lib/pdfText");
    const pages = await readPdfPages(data);
    content = parseChordPdf(pages, { maxLinesPerSlide: 4, fileName });
  } else {
    content = parsePlainText(decodeTextBuffer(data), { maxLinesPerSlide: 4, title: fallbackTitle });
  }

  const ct = item.ctSong;
  const cleanTitle =
    (!content.title || content.title === "Untitled") && (ct?.title || item.title)
      ? (ct?.title || item.title)
      : content.title;

  const extraNotes: string[] = [];
  if (content.notes) extraNotes.push(content.notes);
  if (ct?.ccli && !content.notes.includes(ct.ccli)) extraNotes.push(`CCLI ${ct.ccli}`);
  extraNotes.push("Imported from ChurchTools");

  return {
    ...content,
    title: cleanTitle || "Untitled",
    artist: content.artist || ct?.author || "",
    key: content.key || ct?.key || "",
    ...(content.bpm ? { bpm: content.bpm } : ct?.bpm ? { bpm: ct.bpm } : {}),
    notes: extraNotes.filter(Boolean).join("\n"),
    sections:
      content.sections.length > 0
        ? content.sections
        : [{ id: uid("sec"), type: "verse", label: "Verse 1", slides: [{ id: uid("sl"), text: "" }] }],
  };
}

async function persistImportedSong(content: SongContent): Promise<{ song: Song; savedToFolder: boolean }> {
  const folder = useLibrary.getState().songFolder;
  if (folder) {
    try {
      const song = await saveSongFile(null, content);
      return { song, savedToFolder: true };
    } catch {
      // Fall back to disambiguated title if filename collided, then to schedule-pinned song.
      try {
        const song = await saveSongFile(null, { ...content, title: `${content.title} (CT)` });
        return { song, savedToFolder: true };
      } catch {
        const song = useLibrary.getState().addSong(content);
        return { song, savedToFolder: false };
      }
    }
  }
  const song = useLibrary.getState().addSong(content);
  return { song, savedToFolder: false };
}

export interface ExecuteImportOptions {
  scheduleName: string;
  items: PlannedImportItem[];
  bibleId?: string | undefined;
  template?: ScheduleTemplate | null | undefined;
  onProgress?: ((message: string) => void) | undefined;
}

function cloneEntryForSchedule(entry: ScheduleEntry): ScheduleEntry {
  if (entry.type === "text") {
    return {
      ...entry,
      id: uid("ent"),
      slides: entry.slides.map((sl) => ({ ...sl, id: uid("sl") })),
    };
  }
  return { ...entry, id: uid("ent") };
}

async function materializeTemplateEntry(
  templateItemId: string,
  entry: ScheduleEntry,
  slideshowAdditions: Map<string, PresentationPage[]>,
): Promise<ScheduleEntry | null> {
  if (entry.type === "presentation") {
    const added = slideshowAdditions.get(templateItemId) ?? [];
    if (added.length > 0) {
      const basePages: PresentationPage[] = [];
      for (let i = 0; i < entry.pageCount; i++) {
        const data = await loadPresentationPage(entry.presentationId, i);
        if (data) basePages.push({ data, width: 1920, height: 1080 });
      }
      const combined = [...basePages, ...added];
      const meta = await savePresentation(entry.title || "Slideshow", combined);
      const next: PresentationEntry = {
        ...entry,
        id: uid("ent"),
        kind: "slideshow",
        presentationId: meta.id,
        pageCount: meta.pageCount,
        autoAdvance: normalizeAutoAdvance(entry.autoAdvance),
      };
      return next;
    }
    if (entry.pageCount <= 0) return null;
  }
  return cloneEntryForSchedule(entry);
}

/**
 * Executes a confirmed ChurchTools import plan: creates a new schedule, applies any selected
 * template items (including appending downloaded images into template slideshows), adds matched
 * songs, downloads & creates new songs, generates Bible slides, downloads presentations, and adds
 * section dividers / placeholders.
 */
export async function executeChurchToolsImport(
  options: ExecuteImportOptions,
): Promise<ChurchToolsImportSummary> {
  const cfg = await loadChurchToolsConfig();
  const baseUrl = normalizeChurchToolsUrl(cfg.baseUrl);
  const token = cfg.token.trim();

  const selected = options.items.filter((i) => i.included);
  const scheduleName = options.scheduleName.trim() || "ChurchTools Service";
  const bible = await resolveSelectedBible(options.bibleId);
  const bibleOpts = readBibleSlideOptions();
  const template = options.template ?? null;

  const scheduleId = useLibrary.getState().createSchedule(scheduleName);
  const summary: ChurchToolsImportSummary = {
    scheduleId,
    scheduleName,
    totalEntries: 0,
    matchedSongs: [],
    createdSongs: [],
    createdBibles: [],
    importedPresentations: [],
    placeholders: [],
    missingSongs: [],
    warnings: [],
  };

  const churchToolsEntries: ScheduleEntry[] = [];
  const slideshowAdditions = new Map<string, PresentationPage[]>();
  const addSlideshowPages = (targetId: string, pages: PresentationPage[]) => {
    const existing = slideshowAdditions.get(targetId) ?? [];
    existing.push(...pages);
    slideshowAdditions.set(targetId, existing);
  };

  for (let i = 0; i < selected.length; i++) {
    const item = selected[i]!;
    options.onProgress?.(`Importing ${i + 1}/${selected.length}: ${item.title}…`);

    if (item.kind === "matched-song" && item.matchedSongId) {
      const lib = useLibrary.getState();
      const song = lib.songs[item.matchedSongId];
      const revisionId = item.matchedRevisionId || song?.latestRevisionId;
      if (song && revisionId) {
        const entry: SongEntry = {
          id: uid("ent"),
          type: "song",
          songId: song.id,
          revisionId,
          ...(item.matchedArrangementId ? { arrangementId: item.matchedArrangementId } : {}),
          ...(item.ctSong?.key ? { key: item.ctSong.key } : {}),
          ...(item.ctSong?.bpm ? { bpm: item.ctSong.bpm } : {}),
        };
        churchToolsEntries.push(entry);
        summary.matchedSongs.push(item.title);
      } else {
        const ph: PlaceholderEntry = { id: uid("ent"), type: "placeholder", title: item.title };
        churchToolsEntries.push(ph);
        summary.missingSongs.push(item.title);
        summary.warnings.push(`Matched song “${item.title}” is no longer in the library — added as placeholder.`);
      }
      continue;
    }

    if (item.kind === "new-song" && item.sourceFile) {
      const fileName = ctFileName(item.sourceFile);
      const ext = ctFileExtension(item.sourceFile);
      try {
        options.onProgress?.(`Downloading song “${item.title}” (${fileName})…`);
        const data = await services.churchTools.downloadFile(baseUrl, token, item.sourceFile.fileUrl);
        const content = await parseDownloadedSong(fileName, data, item);
        const { song, savedToFolder } = await persistImportedSong(content);
        const entry: SongEntry = {
          id: uid("ent"),
          type: "song",
          songId: song.id,
          revisionId: song.latestRevisionId,
          ...(item.ctSong?.key ? { key: item.ctSong.key } : {}),
          ...(item.ctSong?.bpm ? { bpm: item.ctSong.bpm } : {}),
        };
        churchToolsEntries.push(entry);
        summary.createdSongs.push({
          songId: song.id,
          title: content.title,
          sourceFile: fileName,
          savedToFolder,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const ph: PlaceholderEntry = { id: uid("ent"), type: "placeholder", title: item.title };
        churchToolsEntries.push(ph);
        summary.missingSongs.push(item.title);
        summary.warnings.push(`Could not import song “${item.title}” (${ext.toUpperCase()}): ${msg}`);
      }
      continue;
    }

    if (item.kind === "bible" && item.bibleRef) {
      if (bible) {
        const resolved = getPassage(bible, item.bibleRef.passage);
        if (resolved) {
          const slideItems = bibleSlideItems(
            resolved.book.name,
            item.bibleRef.passage.chapter,
            resolved.verses,
            bible.name,
            bibleOpts,
          );
          if (slideItems.length > 0) {
            const entry: TextEntry = {
              id: uid("ent"),
              type: "text",
              title: item.title,
              slides: slideItems.map((sl) => ({
                id: uid("sl"),
                text: sl.text,
                ...(sl.reference ? { reference: sl.reference } : {}),
                ...(sl.referencePosition ? { referencePosition: sl.referencePosition } : {}),
                ...(sl.referenceColor ? { referenceColor: sl.referenceColor } : {}),
                ...(sl.align ? { align: sl.align } : {}),
              })),
            };
            churchToolsEntries.push(entry);
            summary.createdBibles.push({ title: item.title, slideCount: slideItems.length });
            continue;
          }
        }
      }
      const ph: PlaceholderEntry = { id: uid("ent"), type: "placeholder", title: item.title };
      churchToolsEntries.push(ph);
      summary.placeholders.push(item.title);
      summary.warnings.push(
        bible
          ? `Could not resolve “${item.title}” in ${bible.name} — added as placeholder.`
          : `No offline Bible installed for “${item.title}” — added as placeholder.`,
      );
      continue;
    }

    if (item.kind === "presentation" && item.sourceFile) {
      const fileName = ctFileName(item.sourceFile);
      const mode = item.isImageAttachment ? (item.imageMode ?? "separate") : "separate";
      const targetId = item.targetSlideshowId || NEW_SLIDESHOW_TARGET;
      try {
        options.onProgress?.(`Downloading “${fileName}”…`);
        const data = await services.churchTools.downloadFile(baseUrl, token, item.sourceFile.fileUrl);

        if (item.isImageAttachment && (mode === "slideshow" || mode === "both")) {
          options.onProgress?.(`Rendering image “${fileName}”…`);
          const { renderImagePresentation } = await import("@/lib/imagePresentation");
          const pages = await renderImagePresentation(data, fileName);
          if (pages.length === 0) throw new Error("This image file could not be rendered.");
          addSlideshowPages(targetId, pages);

          if (mode === "both") {
            const title = item.title || fileName.replace(/\.[^.]+$/, "") || "Image";
            const meta = await savePresentation(title, pages);
            const sepEntry: PresentationEntry = {
              id: uid("ent"),
              type: "presentation",
              title: meta.name,
              presentationId: meta.id,
              pageCount: meta.pageCount,
            };
            churchToolsEntries.push(sepEntry);
          }

          summary.importedPresentations.push({
            title: item.title,
            pageCount: pages.length,
            sourceFile: fileName,
          });
        } else {
          options.onProgress?.(`Rendering “${fileName}”…`);
          const entry = await renderAndSavePresentation(fileName, data, (done, total) =>
            options.onProgress?.(`Rendering “${fileName}” (${done}/${total})…`),
          );
          churchToolsEntries.push(entry);
          summary.importedPresentations.push({
            title: entry.title,
            pageCount: entry.pageCount,
            sourceFile: fileName,
          });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const ph: PlaceholderEntry = { id: uid("ent"), type: "placeholder", title: item.title };
        churchToolsEntries.push(ph);
        summary.warnings.push(`Could not import “${fileName}”: ${msg}`);
      }
      continue;
    }

    if (item.kind === "missing-song") {
      const ph: PlaceholderEntry = { id: uid("ent"), type: "placeholder", title: item.title };
      churchToolsEntries.push(ph);
      summary.missingSongs.push(item.title);
      continue;
    }

    // Placeholder / section divider
    const ph: PlaceholderEntry = {
      id: uid("ent"),
      type: "placeholder",
      title: item.title,
      ...(item.sectionColor ? { color: item.sectionColor } : {}),
    };
    churchToolsEntries.push(ph);
    summary.placeholders.push(item.title);
  }

  const finalEntries: ScheduleEntry[] = [];
  const consumedTargets = new Set<string>();

  if (template) {
    for (const tplItem of template.items.filter((t) => t.position === "before")) {
      const mat = await materializeTemplateEntry(tplItem.id, tplItem.entry, slideshowAdditions);
      if (slideshowAdditions.has(tplItem.id)) consumedTargets.add(tplItem.id);
      if (mat) finalEntries.push(mat);
    }
  }

  finalEntries.push(...churchToolsEntries);

  if (template) {
    for (const tplItem of template.items.filter((t) => t.position === "after")) {
      const mat = await materializeTemplateEntry(tplItem.id, tplItem.entry, slideshowAdditions);
      if (slideshowAdditions.has(tplItem.id)) consumedTargets.add(tplItem.id);
      if (mat) finalEntries.push(mat);
    }
  }

  const remainingPages: PresentationPage[] = [];
  for (const [targetId, pages] of slideshowAdditions.entries()) {
    if (!consumedTargets.has(targetId)) remainingPages.push(...pages);
  }
  if (remainingPages.length > 0) {
    const meta = await savePresentation("Slideshow", remainingPages);
    finalEntries.push({
      id: uid("ent"),
      type: "presentation",
      kind: "slideshow",
      title: meta.name,
      presentationId: meta.id,
      pageCount: meta.pageCount,
      autoAdvance: { enabled: true, intervalSeconds: 5, loop: true },
    });
  }

  let firstEntryId: string | null = null;
  for (const entry of finalEntries) {
    useLibrary.getState().addEntry(entry);
    summary.totalEntries += 1;
    if (!firstEntryId) firstEntryId = entry.id;
  }

  if (firstEntryId) {
    useLive.getState().selectEntry(firstEntryId);
  }

  const createdParts = [
    summary.createdSongs.length ? `${summary.createdSongs.length} new ${summary.createdSongs.length === 1 ? "song" : "songs"}` : "",
    summary.createdBibles.length ? `${summary.createdBibles.length} Bible` : "",
    summary.importedPresentations.length ? `${summary.importedPresentations.length} deck` : "",
  ].filter(Boolean);
  toast.success(
    createdParts.length
      ? `Imported “${scheduleName}” (${summary.totalEntries} items · ${createdParts.join(", ")})`
      : `Imported “${scheduleName}” (${summary.totalEntries} items)`,
  );

  return summary;
}
