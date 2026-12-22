import { uid } from "../id";
import type { Section, SectionType, SongContent } from "../types";
import { chunkLines, detectHeader } from "./plainText";

/** One positioned text run from a PDF page (PDF coordinates: y grows upwards). */
export interface PdfTextItem {
  x: number;
  y: number;
  size: number;
  text: string;
  /** Rendered width; used to tell where words are separated. */
  width?: number;
}
export interface PdfPage {
  width: number;
  items: PdfTextItem[];
}

const CHORD = /^[A-H](#|b)?(m|maj|min|dim|aug|sus|add|M)?\d*(sus\d*|add\d+|maj\d*|b\d+|#\d+)*(\/[A-H](#|b)?)?$/;
const EXTRA_HEADER = /^(turnaround|interlude|zwischenspiel|instrumental|vorspiel|nachspiel|schluss|ending|coda|pre-?bridge)\s*(\d+)?$/i;
const FOOTER = /ccli|songselect|©|rechte vorbehalten|all rights reserved|nutzungsbedingungen|www\./i;

interface Line { y: number; spans: PdfTextItem[] }

function header(text: string): { type: SectionType; label: string } | null {
  const t = text.trim();
  const h = detectHeader(t);
  if (h) return h;
  const m = EXTRA_HEADER.exec(t);
  if (!m) return null;
  const word = t.toLowerCase();
  const label = word.charAt(0).toUpperCase() + word.slice(1);
  return { type: /ending|schluss|nachspiel/.test(word) ? "outro" : /vorspiel/.test(word) ? "intro" : "custom", label };
}

/** Joins runs, adding a space where the gap between two runs is wider than a letter gap. */
function joined(spans: PdfTextItem[]): string {
  let out = "";
  spans.forEach((sp, i) => {
    const prev = spans[i - 1];
    if (prev) {
      const end = prev.x + (prev.width ?? prev.text.length * prev.size * 0.5);
      if (sp.x - end > sp.size * 0.12 && !/\s$/.test(out) && !/^\s/.test(sp.text)) out += " ";
    }
    out += sp.text;
  });
  return out;
}
const lineText = (l: Line) => joined(l.spans).replace(/\s+/g, " ").trim();
const tokens = (l: Line) => lineText(l).split(" ").filter(Boolean);
const isChordLine = (l: Line) => {
  const t = tokens(l).filter((x) => x !== "|");
  return t.length > 0 && t.every((x) => CHORD.test(x));
};

/** Groups runs into lines; small superscripts ("sus") are glued onto the chord before them. */
function toLines(items: readonly PdfTextItem[]): Line[] {
  // Clone items so repeated calls (e.g. live maxLinesPerSlide re-chunking) never mutate caller data.
  const cloned = items.map((i) => ({ ...i }));
  const sizes = cloned.map((i) => i.size).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 12;
  const normal = cloned.filter((i) => i.size >= median * 0.92 || i.text.trim().length > 4);
  const small = cloned.filter((i) => !normal.includes(i));
  const lines: Line[] = [];
  for (const it of [...normal].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find((l) => Math.abs(l.y - it.y) < 2.5);
    if (line) line.spans.push(it);
    else lines.push({ y: it.y, spans: [it] });
  }
  for (const s of small) {
    const host = lines
      .filter((l) => Math.abs(l.y - s.y) < s.size * 0.7)
      .flatMap((l) => l.spans)
      .filter((sp) => sp.x <= s.x + 1)
      .sort((a, b) => b.x - a.x)[0];
    if (host) {
      host.text = host.text.trimEnd() + s.text.trim();
      host.width = s.x + (s.width ?? 0) - host.x;
    }
  }
  for (const l of lines) l.spans.sort((a, b) => a.x - b.x);
  return lines;
}

/** Puts each chord of `chords` inline as [Chord] at the lyric character under it. */
function mergeChords(chords: Line, lyric: Line): string {
  const chars: { ch: string; x: number }[] = [];
  lyric.spans.forEach((sp, i) => {
    const prev = lyric.spans[i - 1];
    if (prev) {
      const end = prev.x + (prev.width ?? prev.text.length * prev.size * 0.5);
      const last = chars[chars.length - 1]?.ch ?? "";
      if (sp.x - end > sp.size * 0.12 && last !== " " && !/^\s/.test(sp.text)) chars.push({ ch: " ", x: end });
    }
    const next = lyric.spans[i + 1];
    const w = sp.width ? sp.width / Math.max(1, sp.text.length) : next && next.x > sp.x ? (next.x - sp.x) / Math.max(1, sp.text.length) : sp.size * 0.5;
    [...sp.text].forEach((ch, k) => chars.push({ ch, x: sp.x + k * w }));
  });
  const inserts = chords.spans
    .flatMap((sp) => sp.text.split(/\s+/).filter((t) => t && t !== "|").map((t) => ({ t, x: sp.x })))
    .map(({ t, x }) => {
      let idx = chars.findIndex((c) => c.x >= x - 2);
      if (idx < 0) idx = chars.length;
      return { t, idx };
    });
  let out = "";
  for (let i = 0; i <= chars.length; i++) {
    for (const ins of inserts.filter((n) => n.idx === i)) out += `[${ins.t}]`;
    if (i < chars.length) out += chars[i]?.ch ?? "";
  }
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Chord sheets exported as PDF (e.g. CCLI SongSelect): chord rows above lyric rows become
 * inline ChordPro, CAPS headings start sections, two-column pages are read left then right.
 */
export function parseChordPdf(pages: PdfPage[], opts: { maxLinesPerSlide: number; fileName?: string }): SongContent {
  const ordered: Line[] = [];
  for (const page of pages) {
    const mid = page.width / 2;
    const all = toLines(page.items);
    // Everything above the first section heading (title, credits) spans the full width.
    const topHeader = Math.max(-Infinity, ...all.filter((l) => header(lineText(l)) || l.spans.some((sp) => header(sp.text))).map((l) => l.y));
    const full = all.filter((l) => l.y > topHeader + 1);
    const rest = all.filter((l) => !full.includes(l));
    const split = (side: 0 | 1) =>
      rest
        .map((l) => ({ y: l.y, spans: l.spans.filter((s) => (s.x < mid - 5 ? 0 : 1) === side) }))
        .filter((l) => l.spans.length > 0);
    const left = split(0);
    const right = split(1);
    const hasColumns = right.some((l) => header(lineText(l)));
    const body = hasColumns ? [...left, ...right] : rest;
    ordered.push(...[...full].sort((a, b) => b.y - a.y), ...(hasColumns ? body : body.sort((a, b) => b.y - a.y)));
    if (hasColumns) {
      left.sort((a, b) => b.y - a.y);
      right.sort((a, b) => b.y - a.y);
      ordered.splice(ordered.length - body.length, body.length, ...left, ...right);
    }
  }

  const meta: string[] = [];
  let title = "";
  let key = "";
  let bpm: number | undefined;
  let ccli = "";
  type Raw = { type: SectionType; label: string; lines: string[] };
  const raws: Raw[] = [];
  let cur: Raw | null = null;

  for (let i = 0; i < ordered.length; i++) {
    const line = ordered[i];
    if (!line) continue;
    const text = lineText(line);
    if (!text) continue;
    const num = /CCLI-?(Liednummer|Song)\s*#?\s*(\d+)/i.exec(text);
    if (num) ccli = num[2] ?? "";
    if (FOOTER.test(text)) continue;
    const h = header(text);
    if (h) {
      cur = { ...h, lines: [] };
      raws.push(cur);
      continue;
    }
    if (!cur) {
      const k = /(Tonart|Key)\s*[-:]\s*([A-H][#b]?m?)/i.exec(text);
      if (k) key = k[2] ?? "";
      const t = /(Tempo)\s*[-:]\s*(\d+)/i.exec(text);
      if (t) bpm = Number(t[2]);
      if (!k && !t) meta.push(text);
      continue;
    }
    if (isChordLine(line)) {
      const next = ordered[i + 1];
      const nextText = next ? lineText(next) : "";
      const lyricBelow = next && nextText && !isChordLine(next) && !header(nextText) && !FOOTER.test(nextText) && line.y - next.y < line.spans[0]!.size * 2;
      if (lyricBelow) {
        cur.lines.push(mergeChords(line, next));
        i++;
      } else {
        cur.lines.push(tokens(line).filter((t) => t !== "|").map((t) => `[${t}]`).join(" "));
      }
      continue;
    }
    cur.lines.push(text);
  }

  // The title is the largest text above the first section.
  const firstHeader = ordered.findIndex((l) => header(lineText(l)));
  const top = ordered.slice(0, firstHeader < 0 ? 0 : firstHeader).filter((l) => lineText(l) && !FOOTER.test(lineText(l)));
  const big = [...top].sort((a, b) => (b.spans[0]?.size ?? 0) - (a.spans[0]?.size ?? 0))[0];
  if (big) {
    title = lineText(big);
    const at = meta.indexOf(title);
    if (at >= 0) meta.splice(at, 1);
  }

  // Sheets named "...-chords-C.pdf" are written in that key, which can differ from the "Tonart" line.
  const fileKey = /chords-([A-H][#b]?m?)(\.pdf)?$/i.exec(opts.fileName ?? "");
  if (fileKey) key = fileKey[1] ?? key;
  const notes = [...meta, ccli ? `CCLI ${ccli}` : ""].filter(Boolean).join("\n");

  const sections: Section[] = raws
    .filter((r) => r.lines.length > 0)
    .map((r) => ({
      id: uid("sec"),
      type: r.type,
      label: r.label,
      slides: chunkLines(r.lines, opts.maxLinesPerSlide).map((c) => ({ id: uid("sl"), text: c.join("\n") })),
    }));

  return { title: title || opts.fileName?.replace(/(-chords-.*)?\.pdf$/i, "").replace(/_/g, " ") || "Untitled", artist: "", key, ...(bpm ? { bpm } : {}), language: "", tags: [], notes, sections };
}
