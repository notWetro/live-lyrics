import { z } from "zod";
import { uid } from "./id";
import { SECTION_TYPES, type SongContent } from "./types";

export const LL_METADATA = "<!-- live-lyrics -->";
const slideMeta = z.object({ id: z.string(), chords: z.string().optional(), stageNotes: z.string().optional() });
const sectionMeta = z.object({ id: z.string(), type: z.enum(SECTION_TYPES.map((s) => s.value)), label: z.string(), slides: z.array(slideMeta) });
const metadataSchema = z.object({
  format: z.literal(1).default(1), songId: z.string().optional(),
  title: z.string().default(""), artist: z.string().default(""), key: z.string().default(""),
  bpm: z.number().positive().optional(), language: z.string().default(""),
  tags: z.array(z.string()).default([]), notes: z.string().default(""),
  sections: z.array(sectionMeta).default([]),
  arrangements: z.array(z.object({ id: z.string(), name: z.string(), description: z.string(), sectionIds: z.array(z.string()), key: z.string().optional(), bpm: z.number().positive().optional() })).optional(),
});

/** Lyrics first; a JSON footer keeps all non-lyric data editable and lossless. */
export function serializeLl(content: SongContent, songId: string): string {
  const { sections, ...info } = content;
  const lyrics = sections.flatMap((s) => s.slides.map((sl) => {
    if (sl.text.split(/\r?\n/).some((line) => line.trim() === "---" || line.trim() === LL_METADATA)) {
      throw new Error("A lyric line cannot be a reserved .ll separator.");
    }
    return sl.text.replace(/\r\n?/g, "\n");
  })).join("\n---\n");
  const metadata = { format: 1, songId, ...info, sections: sections.map((s) => ({ ...s, slides: s.slides.map(({ text: _text, ...meta }) => meta) })) };
  return `${lyrics}\n\n${LL_METADATA}\n${JSON.stringify(metadata, null, 2)}\n`;
}

export function parseLl(input: string, filename = "Untitled.ll"): { songId?: string; content: SongContent } {
  const normalized = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const marker = normalized.split("\n").findIndex((line) => line.trim() === LL_METADATA);
  const lines = normalized.split("\n");
  const meta = metadataSchema.parse(marker < 0 ? {} : JSON.parse(lines.slice(marker + 1).join("\n")));
  const beforeFooter = lines.slice(0, marker).join("\n");
  const body = marker < 0 ? normalized.trim() : lines[marker - 1] === "" ? beforeFooter.slice(0, -1) : beforeFooter;
  const texts = body || meta.sections.some((s) => s.slides.length > 0) ? body.split(/^[\t ]*---[\t ]*$/m).map((text, i, all) => {
    // The newlines around separators belong to the format, not the lyrics.
    const start = i > 0 ? text.replace(/^\n/, "") : text;
    return i < all.length - 1 ? start.replace(/\n$/, "") : start;
  }) : [];
  let index = 0;
  const sections: SongContent["sections"] = meta.sections.map((s) => ({ ...s, slides: s.slides.flatMap((sl) => {
    const text = texts[index++];
    return text === undefined ? [] : [{ id: sl.id, text, ...(sl.chords !== undefined ? { chords: sl.chords } : {}), ...(sl.stageNotes !== undefined ? { stageNotes: sl.stageNotes } : {}) }];
  }) })).filter((s) => s.slides.length > 0);
  for (; index < texts.length; index++) {
    sections.push({ id: uid("sec"), type: "verse", label: `Verse ${sections.length + 1}`, slides: [{ id: uid("sl"), text: texts[index] ?? "" }] });
  }
  return { ...(meta.songId ? { songId: meta.songId } : {}), content: {
    title: meta.title || filename.replace(/\.ll$/i, ""), artist: meta.artist, key: meta.key,
    language: meta.language, tags: meta.tags, notes: meta.notes, sections,
    ...(meta.bpm !== undefined ? { bpm: meta.bpm } : {}),
    ...(meta.arrangements ? { arrangements: meta.arrangements.map((a) => ({ id: a.id, name: a.name, description: a.description, sectionIds: a.sectionIds, ...(a.key !== undefined ? { key: a.key } : {}), ...(a.bpm !== undefined ? { bpm: a.bpm } : {}) })) } : {}),
  } };
}

export function llFilename(title: string, id: string): string {
  const base = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/g, "").slice(0, 80) || "Untitled";
  return `${base}-${id}.ll`;
}