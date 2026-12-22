// Pure ChurchTools domain logic: URL validation, payload normalization, fuzzy song matching,
// embedded Bible reference extraction, file prioritization, and schedule import planning.
// No React, no DOM, no network I/O here so everything stays unit-testable and portable.

import {
  BOOK_NAMES,
  findBookNumber,
  formatReference,
  getPassage,
  parseReference,
  type Bible,
  type Passage,
} from "./bible";
import { formatDateParts } from "./date";
import type { DateFormat } from "./settings";
import type { Song, SongRevision } from "./types";

export interface CtFile {
  id: number;
  name: string;
  filename: string;
  fileUrl: string;
  domainType?: string | undefined;
  domainIdentifier?: string | undefined;
  size?: number | undefined;
}

export interface CtEvent {
  id: number;
  name: string;
  startDate: string;
  endDate?: string | undefined;
  note?: string | undefined;
  isCanceled?: boolean | undefined;
  eventFiles: CtFile[];
}

export interface CtAgendaSong {
  songId: number;
  arrangementId: number;
  title: string;
  arrangement?: string | undefined;
  key?: string | undefined;
  bpm?: number | undefined;
  ccli?: string | undefined;
  author?: string | undefined;
  category?: string | undefined;
}

export interface CtAgendaItem {
  id: number;
  position: number;
  title: string;
  type: "song" | "header" | "normal";
  note?: string | undefined;
  isBeforeEvent: boolean;
  duration?: number | undefined;
  song?: CtAgendaSong | undefined;
}

export interface CtAgenda {
  id: number;
  name: string;
  items: CtAgendaItem[];
}

export interface CtWhoAmI {
  id: number;
  firstName: string;
  lastName: string;
  email?: string | undefined;
}

/** Validates and normalizes a ChurchTools instance URL to `https://host[:port]` without trailing slash. */
export function normalizeChurchToolsUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) throw new Error("Please enter your ChurchTools URL (e.g. https://mychurch.church.tools).");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error("Invalid ChurchTools URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("ChurchTools URL must use https://.");
  }
  if (!parsed.hostname) {
    throw new Error("ChurchTools URL is missing a host name.");
  }
  return `${parsed.protocol}//${parsed.host}`;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asNumber(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim());
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function unwrapData(payload: unknown): unknown {
  const rec = asRecord(payload);
  return rec && "data" in rec ? rec["data"] : payload;
}

export function parseCtWhoAmI(payload: unknown): CtWhoAmI {
  const rec = asRecord(unwrapData(payload)) ?? {};
  return {
    id: asNumber(rec["id"]),
    firstName: asString(rec["firstName"]),
    lastName: asString(rec["lastName"]),
    email: asString(rec["email"]) || undefined,
  };
}

export function parseCtFile(raw: unknown): CtFile | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const attrs = asRecord(rec["domainAttributes"]);
  const fileUrl = asString(
    rec["fileUrl"]
    ?? attrs?.["fileUrl"]
    ?? rec["url"]
    ?? rec["relativeUrl"]
    ?? rec["frontendUrl"],
  );
  if (!fileUrl) return null;
  const filename = asString(
    rec["filename"]
    ?? rec["fileName"]
    ?? attrs?.["filename"]
    ?? attrs?.["fileName"],
  );
  const name = asString(rec["name"] ?? rec["title"]) || filename || "file";
  const domainType = asString(rec["domainType"]) || undefined;
  const domainIdentifier = rec["domainIdentifier"] != null ? String(rec["domainIdentifier"]) : undefined;
  const id = asNumber(rec["id"]) || (domainType === "file" ? asNumber(rec["domainIdentifier"]) : 0);
  const size = asNumber(rec["size"] ?? attrs?.["size"]) || undefined;
  return {
    id,
    name,
    filename: filename || name,
    fileUrl,
    domainType,
    domainIdentifier,
    size,
  };
}

export function parseCtFiles(payload: unknown): CtFile[] {
  const data = unwrapData(payload);
  if (!Array.isArray(data)) return [];
  const files: CtFile[] = [];
  for (const entry of data) {
    const f = parseCtFile(entry);
    if (f) files.push(f);
  }
  return files;
}

export function parseCtEvent(raw: unknown): CtEvent | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const id = asNumber(rec["id"]);
  const name = asString(rec["name"]);
  const startDate = asString(rec["startDate"]);
  if (!id || !name) return null;
  const rawFiles = [
    ...(Array.isArray(rec["eventFiles"]) ? rec["eventFiles"] : []),
    ...(Array.isArray(rec["files"]) ? rec["files"] : []),
    ...(Array.isArray(rec["attachments"]) ? rec["attachments"] : []),
  ];
  const eventFiles = deduplicateCtFiles(rawFiles.map(parseCtFile).filter((f): f is CtFile => f !== null));
  return {
    id,
    name,
    startDate,
    endDate: asString(rec["endDate"]) || undefined,
    note: asString(rec["note"]) || undefined,
    isCanceled: Boolean(rec["isCanceled"]),
    eventFiles,
  };
}

export function parseCtEvents(payload: unknown): CtEvent[] {
  const data = unwrapData(payload);
  if (!Array.isArray(data)) return [];
  return data
    .map(parseCtEvent)
    .filter((e): e is CtEvent => e !== null && !e.isCanceled)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function parseCtAgenda(payload: unknown): CtAgenda {
  const rec = asRecord(unwrapData(payload)) ?? {};
  const rawItems = Array.isArray(rec["items"]) ? rec["items"] : [];
  const items: CtAgendaItem[] = [];
  rawItems.forEach((raw, idx) => {
    const item = asRecord(raw);
    if (!item) return;
    const rawSong = asRecord(item["song"]);
    const rawType = asString(item["type"]).toLowerCase();
    const type: CtAgendaItem["type"] =
      rawType === "song" || rawSong
        ? "song"
        : rawType === "header"
          ? "header"
          : "normal";
    let song: CtAgendaSong | undefined;
    if (rawSong) {
      const bpmNum = asNumber(rawSong["bpm"]);
      song = {
        songId: asNumber(rawSong["songId"] ?? rawSong["id"]),
        arrangementId: asNumber(rawSong["arrangementId"]),
        title: asString(rawSong["title"]) || asString(item["title"]),
        arrangement: asString(rawSong["arrangement"]) || undefined,
        key: asString(rawSong["key"]) || undefined,
        bpm: bpmNum > 0 ? Math.round(bpmNum) : undefined,
        ccli: asString(rawSong["ccli"]) || undefined,
        author: asString(rawSong["author"] ?? rawSong["authors"]) || undefined,
        category: asString(rawSong["category"]) || undefined,
      };
    }
    const title = asString(item["title"]) || song?.title || "";
    items.push({
      id: asNumber(item["id"]) || idx + 1,
      position: asNumber(item["position"]) || idx + 1,
      title,
      type,
      note: asString(item["note"]) || undefined,
      isBeforeEvent: Boolean(item["isBeforeEvent"]),
      duration: asNumber(item["duration"]) || undefined,
      song,
    });
  });
  items.sort((a, b) => a.position - b.position);
  return {
    id: asNumber(rec["id"]),
    name: asString(rec["name"]),
    items,
  };
}

/** Picks the most descriptive filename (preferring whichever field carries a file extension). */
export function ctFileName(file: CtFile): string {
  const hasExt = (s: string) => /\.[a-z0-9]{2,5}$/i.test(s.trim());
  if (hasExt(file.filename)) return file.filename.trim();
  if (hasExt(file.name)) return file.name.trim();
  // Some ChurchTools DomainObjects only carry the real filename inside ?filename=... in fileUrl.
  try {
    const m = /[?&]filename=([^&#]+)/i.exec(file.fileUrl);
    if (m?.[1]) {
      const decoded = decodeURIComponent(m[1]).trim();
      if (hasExt(decoded)) return decoded;
    }
  } catch { /* ignore malformed URI sequences */ }
  return (file.filename || file.name || "file").trim();
}

export function ctFileExtension(file: CtFile): string {
  const name = ctFileName(file).toLowerCase();
  const m = /\.([a-z0-9]{2,5})$/.exec(name);
  return m?.[1] ?? "";
}

export function deduplicateCtFiles(files: CtFile[]): CtFile[] {
  const seen = new Set<string>();
  const out: CtFile[] = [];
  for (const f of files) {
    // Prefer matching by numeric file id (or query ?id=...), falling back to normalized URL.
    const urlIdMatch = /[?&]id=(\d+)/i.exec(f.fileUrl);
    const effectiveId = f.id > 0 ? f.id : urlIdMatch ? Number(urlIdMatch[1]) : 0;
    const key = effectiveId > 0 ? `id:${effectiveId}` : `url:${f.fileUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

const SONG_EXT_PRIORITY: Record<string, number> = {
  ll: 1,
  sng: 2,
  pdf: 3,
  txt: 4,
};

function normalizeMusicKey(raw: string): string {
  return raw.trim().replace(/\s+/g, "").replace(/♭/g, "b").replace(/♯/g, "#").toLowerCase();
}

/** Extracts a musical key from filenames like "Gloria-chords-G.pdf", "Song (Eb).pdf", or "Song_Am.sng". */
export function extractKeyFromFilename(fileName: string): string | null {
  const base = fileName.trim().replace(/\.[^.]+$/, "");
  const patterns = [
    /(?:chords?|akkorde?|key|tonart)\s*[-_ ]\s*([A-H][#b]?m?)$/i,
    /[([-]\s*([A-H][#b]?m?)\s*[)\]]$/i,
    /[-_ ]([A-H][#b]?m?)$/,
  ];
  for (const rx of patterns) {
    const m = rx.exec(base);
    if (m?.[1]) return m[1];
  }
  return null;
}

/** Returns all importable song files sorted by best match (extension, key match, chord/lyrics hint). */
export function listSongCandidateFiles(files: CtFile[], preferredKey?: string): CtFile[] {
  const candidates = deduplicateCtFiles(files).filter((f) => SONG_EXT_PRIORITY[ctFileExtension(f)] !== undefined);
  if (candidates.length === 0) return [];
  const wantKey = preferredKey ? normalizeMusicKey(preferredKey) : "";

  const score = (f: CtFile): [number, number, number, number] => {
    const ext = ctFileExtension(f);
    const tier = SONG_EXT_PRIORITY[ext] ?? 99;
    const name = ctFileName(f);
    const lower = `${f.name} ${f.filename}`.toLowerCase();

    // Key preference: exact match (0) < no key suffix (1) < different key (2)
    let keyRank = 1;
    if (wantKey) {
      const fileKey = extractKeyFromFilename(name);
      if (fileKey) {
        keyRank = normalizeMusicKey(fileKey) === wantKey ? 0 : 2;
      }
    }

    // Prefer chord sheets / lyrics over piano scores / audio-adjacent sheets when multiple PDFs exist.
    let hint = 1;
    if (/(chord|akkord|lyric|text|lead)/i.test(lower)) hint = 0;
    else if (/(piano|klavier|noten|score|satb|chor|sheet|partitur|bass|drum)/i.test(lower)) hint = 2;

    return [tier, keyRank, hint, name.length];
  };

  return [...candidates].sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    return sa[0] - sb[0] || sa[1] - sb[1] || sa[2] - sb[2] || sa[3] - sb[3] || ctFileName(a).localeCompare(ctFileName(b));
  });
}

/** Selects the best lyrics/chords file from a ChurchTools song arrangement (respecting key when known). */
export function pickBestSongFile(files: CtFile[], preferredKey?: string): CtFile | null {
  return listSongCandidateFiles(files, preferredKey)[0] ?? null;
}

const PRESENTATION_EXTS = new Set(["pptx", "pdf", "png", "jpg", "jpeg", "webp"]);

export function isPresentationFile(file: CtFile): boolean {
  return PRESENTATION_EXTS.has(ctFileExtension(file));
}

export function filterPresentationFiles(files: CtFile[]): CtFile[] {
  return deduplicateCtFiles(files).filter(isPresentationFile);
}

/** Classifies an event attachment so all event files can be shown in the import picker. */
export interface EventAttachmentOption {
  id: string;
  file: CtFile;
  fileName: string;
  extension: string;
  title: string;
  importable: boolean;
  /** Suggested schedule position hint when filename matches an agenda item (e.g. "Predigt"). */
  matchedAgendaTitle?: string | undefined;
  /** Helpful reason when an attachment cannot be imported directly (e.g. legacy .ppt, audio, link). */
  reason?: string | undefined;
}

export function describeEventAttachment(file: CtFile): Omit<EventAttachmentOption, "id" | "matchedAgendaTitle"> {
  const fileName = ctFileName(file);
  const ext = ctFileExtension(file);
  const title = fileName.replace(/\.[^.]+$/, "") || fileName;
  if (PRESENTATION_EXTS.has(ext)) {
    return { file, fileName, extension: ext, title, importable: true };
  }
  if (ext === "ppt") {
    return {
      file,
      fileName,
      extension: ext,
      title,
      importable: false,
      reason: "Legacy .ppt format — save as .pptx or PDF in PowerPoint to import.",
    };
  }
  if (file.domainType === "link" || (!ext && /^https?:\/\//i.test(file.fileUrl) && !/filedownload/i.test(file.fileUrl))) {
    return {
      file,
      fileName,
      extension: "",
      title,
      importable: false,
      reason: "External link (not a slide file).",
    };
  }
  return {
    file,
    fileName,
    extension: ext,
    title,
    importable: false,
    reason: ext ? `.${ext.toUpperCase()} files cannot be imported as slides.` : "Unsupported attachment type.",
  };
}

// --- Fuzzy song matching ---

function foldUmlauts(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ß/g, "ss");
}

/** Normalizes a song title for comparison (folds umlauts, strips punctuation & extra spaces). */
export function normalizeSongTitle(raw: string): string {
  return foldUmlauts(raw)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strips common leading songbook prefixes ("123 - ", "EG 321 ", "FJ 12: ") and trailing parentheticals. */
function simplifySongTitle(raw: string): string {
  let s = raw.trim();
  // Leading songbook prefix like "123 ", "01. ", "#42 - ", "EG 321 ", "FJ3 12 - "
  const strippedPrefix = s.replace(/^(?:(?:[a-z]{1,4}\d?\s+)?#?\d{1,4}\s*[:.\-–]?\s+)/i, "");
  if (strippedPrefix.trim().length >= 3) s = strippedPrefix;
  // Trailing parenthetical/bracketed note like "(Live)", "[G]", "(Akustik)"
  const strippedParen = s.replace(/\s*[([][^\])]{1,30}[)\]]\s*$/g, "");
  if (strippedParen.trim().length >= 3) s = strippedParen;
  return normalizeSongTitle(s);
}

function tokenJaccard(a: string, b: string): number {
  const ta = new Set(a.split(" ").filter((w) => w.length >= 2));
  const tb = new Set(b.split(" ").filter((w) => w.length >= 2));
  if (ta.size === 0 || tb.size === 0) return 0;
  let common = 0;
  for (const w of ta) if (tb.has(w)) common++;
  const union = ta.size + tb.size - common;
  return union > 0 ? common / union : 0;
}

export interface LocalSongMatch {
  song: Song;
  revision: SongRevision;
  arrangementId?: string | undefined;
  confidence: "exact" | "high" | "medium";
  score: number;
}

/** Collects all unique version/arrangement names present across the local song library. */
export function collectLocalArrangementNames(
  songs: Song[],
  revisions: Record<string, SongRevision>,
): string[] {
  const seen = new Map<string, string>();
  for (const song of songs) {
    const rev = revisions[song.latestRevisionId];
    for (const arr of rev?.content.arrangements ?? []) {
      const trimmed = arr.name.trim();
      const norm = normalizeSongTitle(trimmed);
      if (trimmed && norm && !seen.has(norm)) {
        seen.set(norm, trimmed);
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function findArrangementByName(revision: SongRevision, query: string): string | undefined {
  const arrangements = revision.content.arrangements;
  if (!arrangements?.length) return undefined;
  const q = normalizeSongTitle(query);
  if (!q) return undefined;
  const exact = arrangements.find((a) => normalizeSongTitle(a.name) === q);
  if (exact) return exact.id;
  const partial = arrangements.find((a) => {
    const n = normalizeSongTitle(a.name);
    return n.length >= 3 && (n.includes(q) || q.includes(n));
  });
  return partial?.id;
}

/**
 * Resolves which local arrangement/version id to pick for a song:
 * - When `preferredVersion` (e.g. "Jugend") is set, selects that version if available on the song,
 *   otherwise falls back to default (`undefined`).
 * - When `preferredVersion` is empty, matches ChurchTools' arrangement name if available.
 */
export function resolveSongArrangementId(
  revision: SongRevision,
  preferredVersion?: string,
  ctArrangement?: string,
): string | undefined {
  if (preferredVersion?.trim()) {
    return findArrangementByName(revision, preferredVersion);
  }
  if (ctArrangement?.trim()) {
    return findArrangementByName(revision, ctArrangement);
  }
  return undefined;
}

export function matchLocalSong(
  ctSong: Pick<CtAgendaSong, "title" | "author" | "arrangement">,
  songs: Song[],
  revisions: Record<string, SongRevision>,
  preferredVersion?: string,
): LocalSongMatch | null {
  const qNorm = normalizeSongTitle(ctSong.title);
  const qSimple = simplifySongTitle(ctSong.title);
  const qAuthor = ctSong.author ? normalizeSongTitle(ctSong.author) : "";
  if (!qNorm) return null;

  let best: LocalSongMatch | null = null;

  for (const song of songs) {
    const rev = revisions[song.latestRevisionId];
    if (!rev) continue;
    const cNorm = normalizeSongTitle(rev.content.title);
    const cSimple = simplifySongTitle(rev.content.title);
    if (!cNorm) continue;

    let score = 0;
    let confidence: LocalSongMatch["confidence"] = "medium";

    if (cNorm === qNorm) {
      score = 100;
      confidence = "exact";
    } else if (cSimple === qSimple && qSimple.length >= 3) {
      score = 94;
      confidence = "high";
    } else if (cNorm === qSimple || cSimple === qNorm) {
      score = 92;
      confidence = "high";
    } else {
      const minLen = Math.min(qSimple.length, cSimple.length);
      const maxLen = Math.max(qSimple.length, cSimple.length);
      if (minLen >= 5 && (cSimple.includes(qSimple) || qSimple.includes(cSimple)) && minLen / maxLen >= 0.55) {
        score = Math.round(78 + 14 * (minLen / maxLen));
        confidence = score >= 88 ? "high" : "medium";
      } else {
        const jac = tokenJaccard(qSimple, cSimple);
        if (jac >= 0.65) {
          score = Math.round(65 + jac * 25);
          confidence = jac >= 0.85 ? "high" : "medium";
        }
      }
    }

    if (score === 0) continue;

    // Slight boost if artist matches as well.
    if (qAuthor && rev.content.artist) {
      const cAuthor = normalizeSongTitle(rev.content.artist);
      if (cAuthor && (cAuthor.includes(qAuthor) || qAuthor.includes(cAuthor))) {
        score += 4;
      }
    }

    // Pick local version: preferred version (e.g. "Jugend") -> else default; or CT arrangement when auto.
    const arrangementId = resolveSongArrangementId(rev, preferredVersion, ctSong.arrangement);

    if (!best || score > best.score) {
      best = { song, revision: rev, arrangementId, confidence, score };
    }
  }

  return best;
}

// --- Embedded Bible reference extraction ---

export interface ExtractedBibleRef {
  raw: string;
  passage: Passage;
  formatted: string;
  verseCount?: number | undefined;
}

// Short 2-letter book abbreviations that collide with common German/English words ("Am 12.", "Hi", "Ob", "Mi", "Ri").
const AMBIGUOUS_SHORT_BOOKS = new Set(["am", "hi", "ob", "mi", "ri", "rt", "dn", "ez", "ex"]);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildBookPattern(bible?: Bible): RegExp {
  const names = new Set<string>();
  for (const group of BOOK_NAMES) {
    for (const n of group) {
      if (n.trim()) names.add(n.trim());
    }
  }
  if (bible) {
    for (const b of bible.books) {
      if (b.name.trim()) names.add(b.name.trim());
    }
  }
  // Allow both "1. Mose" and "1 Mose" / "1.Mose" variants for numbered books.
  const variants = new Set<string>();
  for (const n of names) {
    variants.add(n);
    const numMatch = /^([1-3])\s*\.?\s+(.+)$/.exec(n);
    if (numMatch) {
      variants.add(`${numMatch[1]}. ${numMatch[2]}`);
      variants.add(`${numMatch[1]} ${numMatch[2]}`);
      variants.add(`${numMatch[1]}.${numMatch[2]}`);
    }
  }
  const sorted = [...variants]
    .sort((a, b) => b.length - a.length)
    .map((v) => escapeRegex(v).replace(/\\\s+/g, "\\s+"));

  // Match: <book>[.] <chapter> [ (:,.) <from> [ - <toChapter>(:,.)<to> | - <to> | f|ff ] ]
  const bookGroup = `(?:${sorted.join("|")})`;
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(${bookGroup})(\\.?)\\s+(\\d{1,3})(?:\\s*([:,.])\\s*(\\d{1,3})(?:\\s*[-–]\\s*(\\d{1,3})(?:\\s*[:,.]\\s*(\\d{1,3}))?|\\s*(ff?))?)?(?![\\p{L}\\p{N}])`,
    "giu",
  );
}

/**
 * Extracts Bible references embedded inside free text (such as a ChurchTools agenda title or note),
 * avoiding false positives on ordinary words, times ("10:00"), and dates ("Am 15.03.2026").
 */
export function extractBibleReferences(text: string, bible?: Bible): ExtractedBibleRef[] {
  if (!text.trim()) return [];
  const rx = buildBookPattern(bible);
  const found: ExtractedBibleRef[] = [];
  const seen = new Set<string>();

  for (const m of text.matchAll(rx)) {
    const rawMatch = m[0];
    const bookText = (m[1] ?? "").trim();
    const hadDot = Boolean(m[2]);
    const chapterStr = m[3] ?? "";
    const sep = m[4] ?? "";
    const verseStr = m[5] ?? "";
    const tailEnd = (m.index ?? 0) + rawMatch.length;
    const afterChar = text.slice(tailEnd, tailEnd + 6);

    // Reject dates like "Am 15.03.2026" or "Am 15. Mai" (dot immediately following chapter/verse with year or another dot).
    if (sep === "." && /^\.\d{2,4}/.test(afterChar)) continue;
    if (!sep && /^\.\s*(?:\d{2,4}|Jan|Feb|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez)/i.test(afterChar)) continue;
    // Reject times like "10:00" or "09:30" (leading zero on verse or zero verse).
    if (verseStr && (verseStr.startsWith("0") || Number(verseStr) === 0)) continue;
    if (chapterStr.startsWith("0") || Number(chapterStr) === 0) continue;

    // For short ambiguous 2-letter abbreviations ("Am", "Hi", "Ob", "Mi", ...), require explicit verse or trailing dot.
    const cleanBookKey = bookText.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (AMBIGUOUS_SHORT_BOOKS.has(cleanBookKey) && !verseStr && !hadDot) continue;

    const candidateStr = rawMatch.replace(/^((?:[1-3]\s*\.?\s*)?[^\d]+?)\.\s+/, "$1 ");
    const passage = parseReference(candidateStr, bible);
    if (!passage) continue;

    // Sanity bounds when no Bible is loaded yet.
    const maxCh = passage.book === 19 ? 150 : 66;
    if (passage.chapter < 1 || passage.chapter > maxCh) continue;
    if (passage.toChapter && (passage.toChapter < passage.chapter || passage.toChapter > maxCh)) continue;
    if (passage.from !== undefined && (passage.from < 1 || passage.from > 176)) continue;
    if (passage.to !== undefined && (passage.to < 1 || passage.to > 176)) continue;

    const key = `${passage.book}:${passage.chapter}:${passage.from ?? ""}:${passage.toChapter ?? ""}:${passage.to ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const bookNum = passage.book || findBookNumber(bookText, bible);
    const defaultBookName = BOOK_NAMES[bookNum - 1]?.[1] ?? BOOK_NAMES[bookNum - 1]?.[0] ?? bookText;

    if (bible) {
      const resolved = getPassage(bible, passage);
      if (!resolved) continue;
      found.push({
        raw: rawMatch.trim(),
        passage,
        formatted: formatReference(resolved.book.name, passage, resolved.verses),
        verseCount: resolved.verses.length,
      });
    } else {
      const rangeStr =
        passage.from === undefined
          ? `${defaultBookName} ${passage.chapter}`
          : passage.toChapter
            ? `${defaultBookName} ${passage.chapter}:${passage.from}-${passage.toChapter}:${passage.to ?? ""}`
            : passage.to && passage.to !== passage.from
              ? `${defaultBookName} ${passage.chapter}:${passage.from}-${passage.to}`
              : `${defaultBookName} ${passage.chapter}:${passage.from}`;
      found.push({
        raw: rawMatch.trim(),
        passage,
        formatted: rangeStr,
      });
    }
  }

  return found;
}

// --- Schedule import planning ---

export type PlannedItemKind =
  | "matched-song"
  | "new-song"
  | "missing-song"
  | "bible"
  | "presentation"
  | "placeholder";

export type ImageAttachmentMode = "separate" | "slideshow" | "both";

export interface PlannedImportItem {
  id: string;
  kind: PlannedItemKind;
  title: string;
  subtitle?: string | undefined;
  included: boolean;
  isBeforeEvent?: boolean | undefined;
  /** Matched local song (or manually reassigned song in the preview). */
  matchedSongId?: string | undefined;
  matchedRevisionId?: string | undefined;
  matchedArrangementId?: string | undefined;
  matchConfidence?: LocalSongMatch["confidence"] | undefined;
  /** Musical metadata from ChurchTools. */
  ctSong?: CtAgendaSong | undefined;
  /** ChurchTools file to download (for new-song or presentation). */
  sourceFile?: CtFile | undefined;
  /** Alternative importable files on ChurchTools for a new-song (e.g. different keys or lyrics.txt). */
  candidateFiles?: CtFile[] | undefined;
  /** Parsed Bible reference (for kind === "bible"). */
  bibleRef?: ExtractedBibleRef | undefined;
  /** Optional highlight color for section dividers (`kind === "placeholder"`). */
  sectionColor?: string | undefined;
  /** True when this placeholder was generated automatically as a section divider (song block or CT header). */
  autoSection?: boolean | undefined;
  /** True when this presentation attachment is an image (PNG/JPG/WebP) that can be routed into a slideshow. */
  isImageAttachment?: boolean | undefined;
  /** How a downloaded image attachment should be imported: separate slide, into a slideshow, or both. */
  imageMode?: ImageAttachmentMode | undefined;
  /** Target template slideshow item id (or `"__new_slideshow__"`) when `imageMode` includes slideshow. */
  targetSlideshowId?: string | undefined;
}

export interface ChurchToolsImportPlan {
  event: CtEvent;
  scheduleName: string;
  items: PlannedImportItem[];
  /** Non-importable event attachments (e.g. legacy .ppt, audio, links) shown for transparency. */
  unsupportedAttachments: EventAttachmentOption[];
  hasPreEventItems: boolean;
  warnings: string[];
}

export function formatEventScheduleName(event: CtEvent, dateFormat: DateFormat = "DMY"): string {
  const datePart = event.startDate ? event.startDate.slice(0, 10) : "";
  if (!datePart) return event.name;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(datePart);
  if (!m) return event.name;
  const formatted = formatDateParts(Number(m[1]), Number(m[2]), Number(m[3]), dateFormat);
  return event.name.includes(formatted) ? event.name : `${event.name} (${formatted})`;
}

function isPureBibleTitle(title: string, refRaw: string): boolean {
  const stripped = normalizeSongTitle(title.replace(refRaw, ""));
  if (!stripped) return true;
  return /^(textlesung|schriftlesung|lesung|bibeltext|bibellesung|bibelstelle|scripture|reading|bible|text)$/.test(stripped);
}

function filenameSimilarityToTitle(file: CtFile, title: string): number {
  const base = ctFileName(file).replace(/\.[^.]+$/, "");
  const a = normalizeSongTitle(base);
  const b = normalizeSongTitle(title);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.8;
  return tokenJaccard(a, b);
}

export interface BuildPlanInput {
  event: CtEvent;
  agenda: CtAgenda;
  songs: Song[];
  revisions: Record<string, SongRevision>;
  /** Map of ChurchTools arrangementId -> files attached to that arrangement. */
  arrangementFiles: Record<number, CtFile[]>;
  /** Event-level files (from event.eventFiles and/or /api/files/event/{id}). */
  eventFiles: CtFile[];
  bible?: Bible | undefined;
  /** Optional preferred local song version/arrangement name (e.g. "Jugend"); falls back to default when absent on a song. */
  preferredVersion?: string | undefined;
  dateFormat?: DateFormat | undefined;
  /** Automatically insert colored section dividers for CT headers and song blocks. */
  autoSectionDividers?: boolean | undefined;
  warnings?: string[] | undefined;
}

export const NEW_SLIDESHOW_TARGET = "__new_slideshow__";

/** Infers a readable highlight color for an auto-created ChurchTools section divider. */
export function inferSectionColor(title: string): string {
  const norm = title.trim().toLowerCase();
  if (/(lobpreis|worship|song|lied|musik|anbetung|sing)/.test(norm)) return "#3b82f6";
  if (/(predigt|sermon|impuls|message|wort|bibel|lesung|verkündigung)/.test(norm)) return "#f59e0b";
  if (/(gebet|prayer|segen|fürbitte|blessing)/.test(norm)) return "#8b5cf6";
  if (/(begrüß|welcome|info|ankündigung|willkommen|start|einleitung|vorlauf)/.test(norm)) return "#10b981";
  if (/(abendmahl|communion|kollekte|opfer|spende|offering)/.test(norm)) return "#f43f5e";
  if (/(abschluss|ende|outro|closing|ausklang)/.test(norm)) return "#06b6d4";
  return "#64748b";
}

function isSongPlanKind(kind: PlannedItemKind): boolean {
  return kind === "matched-song" || kind === "new-song" || kind === "missing-song";
}

/**
 * Inserts automatic colored section dividers before contiguous song blocks (unless the previous
 * item is already a section divider), and can strip them cleanly when toggled off.
 */
export function syncAutoSongBlockDividers(
  items: PlannedImportItem[],
  enabled: boolean,
): PlannedImportItem[] {
  const withoutSongBlockDividers = items.filter((it) => !(it.autoSection && it.kind === "placeholder" && !it.subtitle?.includes("ChurchTools header")));
  if (!enabled) {
    return withoutSongBlockDividers.filter((it) => !it.autoSection);
  }
  const out: PlannedImportItem[] = [];
  let blockIndex = 0;
  for (let i = 0; i < withoutSongBlockDividers.length; i++) {
    const item = withoutSongBlockDividers[i]!;
    const prev = out[out.length - 1];
    const startsSongBlock =
      isSongPlanKind(item.kind) &&
      (!prev || !isSongPlanKind(prev.kind));
    if (startsSongBlock) {
      const prevIsHeader = prev?.kind === "placeholder" && Boolean(prev.autoSection);
      if (!prevIsHeader) {
        blockIndex += 1;
        // Count songs in this contiguous block for a helpful subtitle.
        let count = 0;
        for (let j = i; j < withoutSongBlockDividers.length; j++) {
          const cur = withoutSongBlockDividers[j]!;
          if (!isSongPlanKind(cur.kind)) break;
          count += 1;
        }
        out.push({
          id: `ct-auto-songs-${blockIndex}-${item.id}`,
          kind: "placeholder",
          title: "Songs",
          subtitle: count === 1 ? "Auto section divider · 1 song" : `Auto section divider · ${count} songs`,
          included: item.included,
          isBeforeEvent: item.isBeforeEvent,
          sectionColor: "#3b82f6",
          autoSection: true,
        });
      }
    }
    out.push(item);
  }
  return out;
}

/** Applies default image attachment routing when a template with slideshows is chosen (or cleared). */
export function applyTemplateImageDefaults(
  items: PlannedImportItem[],
  slideshowItemIds: string[],
  preferSlideshow = true,
): PlannedImportItem[] {
  const defaultSlideshowId = slideshowItemIds[0];
  return items.map((item) => {
    if (!item.isImageAttachment) return item;
    if (defaultSlideshowId) {
      const hasValidTemplateTarget =
        Boolean(item.targetSlideshowId) &&
        (item.targetSlideshowId === NEW_SLIDESHOW_TARGET || slideshowItemIds.includes(item.targetSlideshowId!));
      const nextTarget = hasValidTemplateTarget ? item.targetSlideshowId! : defaultSlideshowId;
      const nextMode: ImageAttachmentMode =
        preferSlideshow && !hasValidTemplateTarget
          ? "slideshow"
          : (item.imageMode ?? "slideshow");
      return {
        ...item,
        imageMode: nextMode,
        targetSlideshowId: nextTarget,
      };
    }
    const keepNew = item.targetSlideshowId === NEW_SLIDESHOW_TARGET;
    return {
      ...item,
      imageMode: keepNew ? (item.imageMode ?? "separate") : "separate",
      targetSlideshowId: keepNew ? NEW_SLIDESHOW_TARGET : undefined,
    };
  });
}

export function buildMatchedSongSubtitle(
  revision: SongRevision,
  arrangementId: string | undefined,
  ctSong?: CtAgendaSong,
  extra?: string,
): string | undefined {
  const arrName = arrangementId ? revArrangementName(revision, arrangementId) : "";
  const bits = [
    arrName ? `Version: ${arrName}` : revision.content.arrangements?.length ? "Version: Default" : "",
    ctSong?.key ? `Key ${ctSong.key}` : "",
    ctSong?.bpm ? `${ctSong.bpm} BPM` : "",
    extra ?? "",
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : undefined;
}

/** Re-applies a preferred version (e.g. "Jugend", or "" for Default/Auto) to all matched songs in a preview list. */
export function applyPreferredVersionToPlanItems(
  items: PlannedImportItem[],
  revisions: Record<string, SongRevision>,
  preferredVersion: string,
): PlannedImportItem[] {
  return items.map((item) => {
    if (item.kind !== "matched-song" || !item.matchedRevisionId) return item;
    const rev = revisions[item.matchedRevisionId];
    if (!rev) return item;
    const arrangementId = resolveSongArrangementId(rev, preferredVersion, item.ctSong?.arrangement);
    return {
      ...item,
      matchedArrangementId: arrangementId,
      subtitle: buildMatchedSongSubtitle(rev, arrangementId, item.ctSong),
    };
  });
}

export function buildChurchToolsImportPlan(input: BuildPlanInput): ChurchToolsImportPlan {
  const { event, agenda, songs, revisions, arrangementFiles, bible, preferredVersion } = input;
  const warnings = [...(input.warnings ?? [])];
  const items: PlannedImportItem[] = [];
  let seq = 0;
  const nextId = () => `ct-plan-${++seq}`;

  const hasPreEventItems = agenda.items.some((i) => i.isBeforeEvent);

  for (const agendaItem of agenda.items) {
    const defaultIncluded = !agendaItem.isBeforeEvent;

    if (agendaItem.type === "song") {
      const ctSong: CtAgendaSong = agendaItem.song ?? {
        songId: 0,
        arrangementId: 0,
        title: agendaItem.title,
      };
      const match = matchLocalSong(ctSong, songs, revisions, preferredVersion);
      if (match) {
        items.push({
          id: nextId(),
          kind: "matched-song",
          title: match.revision.content.title,
          subtitle: buildMatchedSongSubtitle(match.revision, match.arrangementId, ctSong),
          included: defaultIncluded,
          isBeforeEvent: agendaItem.isBeforeEvent,
          matchedSongId: match.song.id,
          matchedRevisionId: match.revision.id,
          matchedArrangementId: match.arrangementId,
          matchConfidence: match.confidence,
          ctSong,
        });
      } else {
        const files = ctSong.arrangementId ? (arrangementFiles[ctSong.arrangementId] ?? []) : [];
        const candidates = listSongCandidateFiles(files, ctSong.key);
        const bestFile = candidates[0] ?? null;
        if (bestFile) {
          const ext = ctFileExtension(bestFile).toUpperCase();
          items.push({
            id: nextId(),
            kind: "new-song",
            title: ctSong.title || agendaItem.title,
            subtitle: `Import from ${ctFileName(bestFile)} (${ext})${ctSong.key ? ` · Key ${ctSong.key}` : ""}`,
            included: defaultIncluded,
            isBeforeEvent: agendaItem.isBeforeEvent,
            ctSong,
            sourceFile: bestFile,
            candidateFiles: candidates,
          });
        } else {
          items.push({
            id: nextId(),
            kind: "missing-song",
            title: ctSong.title || agendaItem.title,
            subtitle: "Not in library & no .ll/.sng/.pdf/.txt attached — imports as placeholder",
            included: defaultIncluded,
            isBeforeEvent: agendaItem.isBeforeEvent,
            ctSong,
          });
        }
      }
      continue;
    }

    // Header rows in ChurchTools are section dividers; skip unless they contain a Bible reference.
    const titleRefs = extractBibleReferences(agendaItem.title, bible);
    const noteRefs = agendaItem.note ? extractBibleReferences(agendaItem.note, bible) : [];
    const combinedRefs = deduplicateBibleRefs([...titleRefs, ...noteRefs]);

    if (agendaItem.type === "header") {
      if (input.autoSectionDividers && agendaItem.title) {
        items.push({
          id: nextId(),
          kind: "placeholder",
          title: agendaItem.title,
          subtitle: "Auto section divider · ChurchTools header",
          included: defaultIncluded,
          isBeforeEvent: agendaItem.isBeforeEvent,
          sectionColor: inferSectionColor(agendaItem.title),
          autoSection: true,
        });
      }
      for (const ref of combinedRefs) {
        items.push({
          id: nextId(),
          kind: "bible",
          title: ref.formatted,
          subtitle: ref.verseCount ? `${ref.verseCount} verses · from header` : "Bible passage",
          included: defaultIncluded,
          isBeforeEvent: agendaItem.isBeforeEvent,
          bibleRef: ref,
        });
      }
      continue;
    }

    // Normal agenda item
    if (combinedRefs.length > 0) {
      const firstTitleRef = titleRefs[0];
      const keepPlaceholder = !firstTitleRef || !isPureBibleTitle(agendaItem.title, firstTitleRef.raw);
      if (keepPlaceholder && agendaItem.title) {
        items.push({
          id: nextId(),
          kind: "placeholder",
          title: agendaItem.title,
          subtitle: agendaItem.note ? truncateNote(agendaItem.note) : undefined,
          included: defaultIncluded,
          isBeforeEvent: agendaItem.isBeforeEvent,
        });
      }
      for (const ref of combinedRefs) {
        items.push({
          id: nextId(),
          kind: "bible",
          title: ref.formatted,
          subtitle: bible
            ? `${ref.verseCount ?? 0} verses · ${bible.name}`
            : "Detected reference (select an offline Bible to generate slides)",
          included: defaultIncluded,
          isBeforeEvent: agendaItem.isBeforeEvent,
          bibleRef: ref,
        });
      }
    } else if (agendaItem.title) {
      items.push({
        id: nextId(),
        kind: "placeholder",
        title: agendaItem.title,
        subtitle: agendaItem.note ? truncateNote(agendaItem.note) : undefined,
        included: defaultIncluded,
        isBeforeEvent: agendaItem.isBeforeEvent,
      });
    }
  }

  // Classify all event attachments: importable decks/images become selectable items,
  // while non-importable attachments (e.g. legacy .ppt, audio, links) are surfaced transparently.
  const allEventFiles = deduplicateCtFiles(input.eventFiles);
  const appendedPresentations: PlannedImportItem[] = [];
  const unsupportedAttachments: EventAttachmentOption[] = [];

  for (const file of allEventFiles) {
    const info = describeEventAttachment(file);
    if (!info.importable) {
      unsupportedAttachments.push({ id: nextId(), ...info });
      continue;
    }

    const ext = info.extension.toUpperCase();
    // Look for a matching non-song agenda item (e.g. "Predigt.pptx" -> after "Predigt").
    let bestIdx = -1;
    let bestSim = 0.45;
    items.forEach((it, idx) => {
      if (it.kind === "placeholder" || it.kind === "bible") {
        const sim = filenameSimilarityToTitle(file, it.title);
        if (sim > bestSim) {
          bestSim = sim;
          bestIdx = idx;
        }
      }
    });

    const matchedTitle = bestIdx >= 0 ? items[bestIdx]?.title : undefined;
    const isImage = /^(png|jpe?g|webp)$/i.test(info.extension);
    const presItem: PlannedImportItem = {
      id: nextId(),
      kind: "presentation",
      title: info.title,
      subtitle: matchedTitle
        ? `${info.fileName} (${ext}) · placed after ${matchedTitle}`
        : `${info.fileName} (${ext})`,
      included: true,
      sourceFile: file,
      ...(isImage ? { isImageAttachment: true, imageMode: "separate" as const } : {}),
    };

    if (bestIdx >= 0) {
      items.splice(bestIdx + 1, 0, presItem);
    } else {
      appendedPresentations.push(presItem);
    }
  }

  items.push(...appendedPresentations);

  const finalItems = input.autoSectionDividers ? syncAutoSongBlockDividers(items, true) : items;

  return {
    event,
    scheduleName: formatEventScheduleName(event, input.dateFormat ?? "DMY"),
    items: finalItems,
    unsupportedAttachments,
    hasPreEventItems,
    warnings,
  };
}

function revArrangementName(rev: SongRevision, arrangementId: string): string {
  return rev.content.arrangements?.find((a) => a.id === arrangementId)?.name ?? "";
}

function deduplicateBibleRefs(refs: ExtractedBibleRef[]): ExtractedBibleRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => {
    const key = `${r.passage.book}:${r.passage.chapter}:${r.passage.from ?? ""}:${r.passage.toChapter ?? ""}:${r.passage.to ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function truncateNote(note: string): string {
  const clean = note.replace(/\s+/g, " ").trim();
  return clean.length > 72 ? `${clean.slice(0, 71)}…` : clean;
}
