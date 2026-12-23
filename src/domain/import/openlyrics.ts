import { uid } from "../id";
import type { Arrangement, Section, SectionType, SongContent } from "../types";
import { chunkLines } from "./plainText";
import type { ImportOptions, SongImporter } from "./types";

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
};

function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function getAttr(tag: string, name: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? decodeXml(m[2] ?? m[3] ?? "") : undefined;
}

function stripTags(xml: string): string {
  return decodeXml(
    xml
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/<[^>]+>/g, ""),
  ).trim();
}

function allTagTexts(xml: string, tagName: string): string[] {
  const rx = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  const out: string[] = [];
  for (const m of xml.matchAll(rx)) {
    const text = stripTags(m[1] ?? "");
    if (text) out.push(text);
  }
  return out;
}

function firstTagText(xml: string, tagName: string): string {
  return allTagTexts(xml, tagName)[0] ?? "";
}

function mapVerseName(rawName: string): { type: SectionType; label: string } {
  const clean = rawName.trim();
  const m = /^([a-z]+)(\d+[a-z]?)?$/i.exec(clean);
  if (!m) return { type: "custom", label: clean || "Section" };
  const prefix = (m[1] ?? "").toLowerCase();
  const num = m[2] ?? "";
  const suffix = num ? ` ${num}` : "";
  switch (prefix) {
    case "v":
    case "verse":
      return { type: "verse", label: `Verse${suffix || " 1"}` };
    case "c":
    case "chorus":
      return { type: "chorus", label: `Chorus${suffix}` };
    case "p":
    case "prechorus":
      return { type: "pre-chorus", label: `Pre-Chorus${suffix}` };
    case "b":
    case "bridge":
      return { type: "bridge", label: `Bridge${suffix}` };
    case "i":
    case "intro":
      return { type: "intro", label: `Intro${suffix}` };
    case "e":
    case "o":
    case "outro":
    case "ending":
      return { type: "outro", label: `Outro${suffix}` };
    case "t":
    case "tag":
      return { type: "tag", label: `Tag${suffix}` };
    default:
      return { type: "custom", label: clean };
  }
}

/** Converts an OpenLyrics <chord .../> tag into inline ChordPro [Chord] syntax. */
function formatOpenLyricsChord(tag: string): string {
  const name = getAttr(tag, "name")?.trim();
  if (name) return `[${name}]`;
  const root = getAttr(tag, "root")?.trim();
  if (!root) return "";
  const structure = getAttr(tag, "structure")?.trim() ?? "";
  const bass = getAttr(tag, "bass")?.trim() ?? "";
  const suffix = structure && structure !== "maj" ? (structure === "min" ? "m" : structure) : "";
  return `[${root}${suffix}${bass ? `/${bass}` : ""}]`;
}

/** Converts the inner XML of an OpenLyrics <lines> block into newline-separated text lines. */
function parseLinesBlock(inner: string): string[] {
  const withChords = inner
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<comment\b[^>]*>[\s\S]*?<\/comment>/gi, "")
    .replace(/<chord\b[^>]*\/?>/gi, (tag) => formatOpenLyricsChord(tag))
    .replace(/<\/chord>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");

  return decodeXml(withChords)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}

/** Detects OpenLyrics XML files (<song ...><lyrics><verse ...>). */
export function looksLikeOpenLyrics(input: string): boolean {
  const head = input.slice(0, 2000);
  if (/<song\b[^>]*openlyrics/i.test(head)) return true;
  return /<song\b/i.test(head) && /<lyrics\b/i.test(input) && /<verse\b/i.test(input);
}

/**
 * Pure OpenLyrics (.xml) parser (no DOM dependency).
 * Supports OpenLyrics 0.8/0.9 properties, inline <chord/> tags, multiple <lines> per verse,
 * and <verseOrder> (preserving repeated play orders as a Song Arrangement).
 */
export function parseOpenLyrics(input: string, options: ImportOptions): SongContent {
  const xml = input.replace(/^\uFEFF/, "");
  const songOpenMatch = /<song\b[^>]*>/i.exec(xml);
  const songLang = songOpenMatch ? getAttr(songOpenMatch[0], "xml:lang") ?? "" : "";

  const propsMatch = /<properties\b[^>]*>([\s\S]*?)<\/properties>/i.exec(xml);
  const propsXml = propsMatch?.[1] ?? "";

  const title = firstTagText(propsXml, "title");
  const titleTag = /<title\b[^>]*>/i.exec(propsXml)?.[0];
  const titleLang = titleTag ? getAttr(titleTag, "xml:lang") ?? "" : "";
  const authors = allTagTexts(propsXml, "author");
  const key = firstTagText(propsXml, "key");
  const tempoRaw = firstTagText(propsXml, "tempo");
  const tempoNum = Math.round(Number(tempoRaw));
  const bpm = Number.isFinite(tempoNum) && tempoNum >= 20 && tempoNum <= 300 ? tempoNum : undefined;
  const ccli = firstTagText(propsXml, "ccliNo");
  const copyright = firstTagText(propsXml, "copyright");
  const comments = allTagTexts(propsXml, "comment");
  const themes = allTagTexts(propsXml, "theme");
  const verseOrderTokens = firstTagText(propsXml, "verseOrder")
    .split(/\s+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const notes = [
    ...comments,
    ccli ? `CCLI ${ccli}` : "",
    copyright,
  ]
    .filter(Boolean)
    .join("\n");

  const lyricsMatch = /<lyrics\b[^>]*>([\s\S]*?)<\/lyrics>/i.exec(xml);
  const lyricsXml = lyricsMatch?.[1] ?? xml;

  const byVerseKey = new Map<string, Section>();
  const definedSections: Section[] = [];

  const verseRx = /<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi;
  let verseIdx = 0;
  for (const m of lyricsXml.matchAll(verseRx)) {
    const attrs = m[1] ?? "";
    const body = m[2] ?? "";
    verseIdx += 1;
    const rawName = getAttr(attrs, "name") || `v${verseIdx}`;
    const mapped = mapVerseName(rawName);

    const lineBlocks: string[][] = [];
    const linesRx = /<lines\b[^>]*>([\s\S]*?)<\/lines>/gi;
    let matchedLinesTag = false;
    for (const lm of body.matchAll(linesRx)) {
      matchedLinesTag = true;
      const parsed = parseLinesBlock(lm[1] ?? "");
      if (parsed.length > 0) lineBlocks.push(parsed);
    }
    if (!matchedLinesTag) {
      const parsed = parseLinesBlock(body);
      if (parsed.length > 0) lineBlocks.push(parsed);
    }

    const slides = lineBlocks.flatMap((lines) =>
      chunkLines(lines, options.maxLinesPerSlide).map((chunk) => ({
        id: uid("sl"),
        text: chunk.join("\n"),
      })),
    );
    if (slides.length === 0) continue;

    const keyLower = rawName.trim().toLowerCase();
    const existing = byVerseKey.get(keyLower);
    if (existing) {
      existing.slides.push(...slides);
    } else {
      const section: Section = {
        id: uid("sec"),
        type: mapped.type,
        label: mapped.label,
        slides,
      };
      byVerseKey.set(keyLower, section);
      definedSections.push(section);
    }
  }

  // Resolve <verseOrder>:
  // - If it reorders without repeats, sort sections directly.
  // - If it includes repeats (e.g. v1 c1 v2 c1), keep unique sections and attach a "Standard" arrangement.
  let sections = definedSections;
  let arrangements: Arrangement[] | undefined;
  if (verseOrderTokens.length > 0) {
    const resolvedIds = verseOrderTokens
      .map((tok) => byVerseKey.get(tok)?.id)
      .filter((id): id is string => Boolean(id));
    if (resolvedIds.length > 0) {
      const uniqueIds = new Set(resolvedIds);
      const hasRepeats = resolvedIds.length > uniqueIds.size;
      const byId = new Map(definedSections.map((s) => [s.id, s]));
      const orderedUnique: Section[] = [];
      for (const id of uniqueIds) {
        const sec = byId.get(id);
        if (sec) orderedUnique.push(sec);
      }
      for (const sec of definedSections) {
        if (!uniqueIds.has(sec.id)) orderedUnique.push(sec);
      }
      sections = orderedUnique;
      if (hasRepeats) {
        arrangements = [
          {
            id: uid("arr"),
            name: "Standard",
            description: "Imported from OpenLyrics verseOrder",
            sectionIds: resolvedIds,
          },
        ];
      }
    }
  }

  return {
    title: options.title?.trim() || title || "Untitled",
    artist: authors.join(", "),
    key,
    ...(bpm ? { bpm } : {}),
    language: titleLang || songLang,
    tags: themes,
    notes,
    sections,
    ...(arrangements ? { arrangements } : {}),
  };
}

export const openLyricsImporter: SongImporter = {
  id: "openlyrics",
  label: "OpenLyrics",
  extensions: [".xml"],
  parse: parseOpenLyrics,
};
