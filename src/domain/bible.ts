// Offline Bibles: pure parsing of Zefania, OpenSong, OSIS and generic Bible XML,
// passage references, clause-aware line wrapping and slide splitting.
// No DOM here (the XML is read with a small tag scanner) so it stays testable and portable.

export interface BibleBook {
  /** Canonical book number 1–66 (Genesis = 1, Revelation = 66); 0 when unknown. */
  number: number;
  name: string;
  /** chapters[c - 1][v - 1] = verse text ("" for a missing verse). */
  chapters: string[][];
}

export interface Bible {
  name: string;
  language: string;
  books: BibleBook[];
}

export interface BibleMeta {
  id: string;
  name: string;
  language: string;
  bookCount: number;
  importedAt: number;
}

/** [English name, German name, OSIS ID, extra abbreviations…] for books 1–66. */
export const BOOK_NAMES: string[][] = [
  ["Genesis", "1. Mose", "Gen", "1Mo", "1 Mose"], ["Exodus", "2. Mose", "Exod", "Ex", "Exo", "2Mo", "2 Mose"],
  ["Leviticus", "3. Mose", "Lev", "3Mo", "3 Mose"], ["Numbers", "4. Mose", "Num", "4Mo", "4 Mose", "Numeri"],
  ["Deuteronomy", "5. Mose", "Deut", "Dtn", "5Mo", "5 Mose", "Deuteronomium"], ["Joshua", "Josua", "Josh", "Jos"],
  ["Judges", "Richter", "Judg", "Ri"], ["Ruth", "Rut", "Rt"], ["1 Samuel", "1. Samuel", "1Sam", "1Sa"],
  ["2 Samuel", "2. Samuel", "2Sam", "2Sa"], ["1 Kings", "1. Könige", "1Kgs", "1Kön", "1Kings"],
  ["2 Kings", "2. Könige", "2Kgs", "2Kön", "2Kings"], ["1 Chronicles", "1. Chronik", "1Chr", "1Chron"],
  ["2 Chronicles", "2. Chronik", "2Chr", "2Chron"], ["Ezra", "Esra", "Ezra", "Esr"], ["Nehemiah", "Nehemia", "Neh"],
  ["Esther", "Ester", "Esth", "Est"], ["Job", "Hiob", "Ijob", "Hi"], ["Psalms", "Psalm", "Ps", "Psalmen", "Psa"],
  ["Proverbs", "Sprüche", "Prov", "Spr", "Sprichwörter"], ["Ecclesiastes", "Prediger", "Eccl", "Pred", "Koh", "Kohelet"],
  ["Song of Solomon", "Hoheslied", "Song", "Hld", "Hl", "Song of Songs"], ["Isaiah", "Jesaja", "Isa", "Jes"],
  ["Jeremiah", "Jeremia", "Jer"], ["Lamentations", "Klagelieder", "Lam", "Klgl"], ["Ezekiel", "Hesekiel", "Ezek", "Hes", "Ez", "Ezechiel"],
  ["Daniel", "Daniel", "Dan", "Dn"], ["Hosea", "Hosea", "Hos"], ["Joel", "Joel", "Joe"], ["Amos", "Amos", "Am"],
  ["Obadiah", "Obadja", "Obad", "Obd", "Ob"], ["Jonah", "Jona", "Jonah", "Jon"], ["Micah", "Micha", "Mic", "Mi"],
  ["Nahum", "Nahum", "Nah"], ["Habakkuk", "Habakuk", "Hab"], ["Zephaniah", "Zefanja", "Zeph", "Zef", "Zephanja"],
  ["Haggai", "Haggai", "Hag"], ["Zechariah", "Sacharja", "Zech", "Sach"], ["Malachi", "Maleachi", "Mal"],
  ["Matthew", "Matthäus", "Matt", "Mt", "Mat"], ["Mark", "Markus", "Mark", "Mk", "Mar", "Mrk"], ["Luke", "Lukas", "Luke", "Lk", "Luk"],
  ["John", "Johannes", "John", "Joh", "Jn", "Jhn"], ["Acts", "Apostelgeschichte", "Acts", "Apg", "Act"], ["Romans", "Römer", "Rom", "Röm", "Roemer"],
  ["1 Corinthians", "1. Korinther", "1Cor", "1Kor", "1Co"], ["2 Corinthians", "2. Korinther", "2Cor", "2Kor", "2Co"],
  ["Galatians", "Galater", "Gal"], ["Ephesians", "Epheser", "Eph"], ["Philippians", "Philipper", "Phil", "Php"],
  ["Colossians", "Kolosser", "Col", "Kol"], ["1 Thessalonians", "1. Thessalonicher", "1Thess", "1Th"],
  ["2 Thessalonians", "2. Thessalonicher", "2Thess", "2Th"], ["1 Timothy", "1. Timotheus", "1Tim", "1Ti"],
  ["2 Timothy", "2. Timotheus", "2Tim", "2Ti"], ["Titus", "Titus", "Titus", "Tit"], ["Philemon", "Philemon", "Phlm", "Phm"],
  ["Hebrews", "Hebräer", "Heb", "Hebr"], ["James", "Jakobus", "Jas", "Jak"], ["1 Peter", "1. Petrus", "1Pet", "1Petr", "1Pe"],
  ["2 Peter", "2. Petrus", "2Pet", "2Petr", "2Pe"], ["1 John", "1. Johannes", "1John", "1Joh", "1Jn"],
  ["2 John", "2. Johannes", "2John", "2Joh", "2Jn"], ["3 John", "3. Johannes", "3John", "3Joh", "3Jn"],
  ["Jude", "Judas", "Jude", "Jud"], ["Revelation", "Offenbarung", "Rev", "Offb", "Apk", "Offenbarung des Johannes"],
];

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  bdquo: "„", laquo: "«", raquo: "»",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? decodeEntities(m[2] ?? m[3] ?? "") : undefined;
}

/**
 * Verse markup to plain text: footnotes/cross-refs/captions dropped with their contents,
 * inline formatting & Strong's wrappers (<gr>, <w>, <STYLE>, etc.) unwrapped keeping words.
 */
function cleanVerse(inner: string): string {
  return decodeEntities(
    inner
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/<(NOTE|footnote|XREF|REMARK|PROLOG|CAPTION|title)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?»”’])/g, "$1")
    .replace(/([„«“‘])\s+/g, "$1")
    .trim();
}

function setVerse(chapters: string[][], c: number, v: number, text: string) {
  if (c < 1 || v < 1) return;
  while (chapters.length < c) chapters.push([]);
  const ch = chapters[c - 1];
  if (!ch) return;
  while (ch.length < v) ch.push("");
  ch[v - 1] = ch[v - 1] ? `${ch[v - 1]} ${text}` : text;
}

function bookFromName(name: string, fallback: number): number {
  const n = findBookNumber(name);
  return n || fallback;
}

function parseOsisBible(text: string, baseName: string): Bible {
  const books: BibleBook[] = [];
  const bookMap = new Map<number, BibleBook>();
  const ensureBook = (osisBook: string, fallbackIdx: number, declaredTitle?: string): BibleBook => {
    const num = bookFromName(osisBook, fallbackIdx);
    const existing = bookMap.get(num);
    if (existing) return existing;
    const name = declaredTitle || BOOK_NAMES[num - 1]?.[0] || osisBook || `Book ${num}`;
    const b: BibleBook = { number: num, name, chapters: [] };
    bookMap.set(num, b);
    books.push(b);
    return b;
  };

  // Supports both container <verse osisID="Gen.1.1">...</verse> and milestone <verse sID="..." osisID="Gen.1.1"/>...<verse eID="..."/>
  const divBookRe = /<div\b([^>]*\btype\s*=\s*["']book["'][^>]*)>([\s\S]*?)<\/div>(?=\s*(?:<div\b|<\/div>|<\/osisText>|$))/gi;
  const bookTitles = new Map<string, string>();
  let dm: RegExpExecArray | null;
  while ((dm = divBookRe.exec(text))) {
    const id = attr(dm[1] ?? "", "osisID");
    const title = cleanVerse(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(dm[2] ?? "")?.[1] ?? "");
    if (id && title) bookTitles.set(id.toLowerCase(), title);
  }

  let seq = 0;
  // 1) Container verses
  const containerRe = /<verse\b([^>]*?)(?<!\/)>([\s\S]*?)<\/verse>/gi;
  let vm: RegExpExecArray | null;
  while ((vm = containerRe.exec(text))) {
    const osisID = attr(vm[1] ?? "", "osisID");
    if (!osisID) continue;
    const firstRef = osisID.trim().split(/\s+/)[0] ?? "";
    const parts = firstRef.split(".");
    if (parts.length < 3) continue;
    const [bId, cStr, vStr] = parts;
    const c = Number(cStr);
    const v = Number(vStr);
    const verseText = cleanVerse(vm[2] ?? "");
    if (!bId || !Number.isFinite(c) || !Number.isFinite(v) || !verseText) continue;
    seq += 1;
    const book = ensureBook(bId, seq, bookTitles.get(bId.toLowerCase()));
    setVerse(book.chapters, c, v, verseText);
  }

  // 2) Milestone verses (sID ... eID) if container verses weren't used
  if (books.length === 0) {
    const milestoneRe = /<verse\b([^>]*\bsID\s*=\s*["']([^"']+)["'][^>]*)\/>([\s\S]*?)<verse\b[^>]*\beID\s*=\s*["']\2["'][^>]*\/>/gi;
    while ((vm = milestoneRe.exec(text))) {
      const osisID = attr(vm[1] ?? "", "osisID") ?? vm[2] ?? "";
      const firstRef = osisID.trim().split(/\s+/)[0] ?? "";
      const parts = firstRef.split(".");
      if (parts.length < 3) continue;
      const [bId, cStr, vStr] = parts;
      const c = Number(cStr);
      const v = Number(vStr);
      const verseText = cleanVerse(vm[3] ?? "");
      if (!bId || !Number.isFinite(c) || !Number.isFinite(v) || !verseText) continue;
      seq += 1;
      const book = ensureBook(bId, seq, bookTitles.get(bId.toLowerCase()));
      setVerse(book.chapters, c, v, verseText);
    }
  }

  if (books.length === 0) throw new Error("No books found in this OSIS Bible file.");
  const workHeader = /<work\b[^>]*>([\s\S]*?)<\/work>/i.exec(text)?.[1] ?? "";
  const title = cleanVerse(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(workHeader)?.[1] ?? "")
    || attr(/<osisText\b[^>]*>/i.exec(text)?.[0] ?? "", "osisIDWork");
  const language = cleanVerse(/<language\b[^>]*>([\s\S]*?)<\/language>/i.exec(workHeader)?.[1] ?? "")
    || attr(/<osisText\b[^>]*>/i.exec(text)?.[0] ?? "", "xml:lang")
    || "";
  return { name: title || baseName || "Bible", language, books };
}

/** Parse a Zefania, OpenSong, OSIS or generic Beblia/HolyBible XML file. Throws when unrecognized. */
export function parseBibleXml(xml: string, fileName = ""): Bible {
  const text = xml.replace(/^\uFEFF/, "");
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

  if (/<osis\b|<osisText\b/i.test(text)) {
    return parseOsisBible(text, base);
  }

  const zefania = /<XMLBIBLE\b/i.test(text) || /<BIBLEBOOK\b/i.test(text);
  const opensong = !zefania && /<b\s[^>]*n\s*=/i.test(text) && /<c\s[^>]*n\s*=/i.test(text);
  const generic = !zefania && !opensong && /<book\b/i.test(text) && /<chapter\b/i.test(text) && /<verse\b/i.test(text);
  if (!zefania && !opensong && !generic) {
    throw new Error("Unsupported Bible XML format. Expected Zefania, OpenSong, OSIS, or standard book/chapter/verse XML.");
  }

  const [bookTag, chapterTag, verseTag, bookNum, bookName, chNum, vNum] = zefania
    ? ["BIBLEBOOK", "CHAPTER", "VERS", "bnumber", "bname", "cnumber", "vnumber"]
    : opensong
      ? ["b", "c", "v", "", "n", "n", "n"]
      : ["book", "chapter", "verse", "number", "name", "number", "number"];

  const books: BibleBook[] = [];
  const bookRe = new RegExp(`<${bookTag}\\b([^>]*)>([\\s\\S]*?)</${bookTag}>`, "gi");
  const chRe = new RegExp(`<${chapterTag}\\b([^>]*)>([\\s\\S]*?)</${chapterTag}>`, "gi");
  const vRe = new RegExp(`<${verseTag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${verseTag}>)`, "gi");
  let bm: RegExpExecArray | null;
  let index = 0;
  while ((bm = bookRe.exec(text))) {
    index += 1;
    const head = bm[1] ?? "";
    const declaredName = attr(head, bookName) ?? attr(head, "bsname") ?? attr(head, "title") ?? "";
    const declared = bookNum ? Number(attr(head, bookNum)) : NaN;
    const number = Number.isFinite(declared) && declared > 0 ? declared : bookFromName(declaredName, index);
    const name = declaredName || BOOK_NAMES[number - 1]?.[0] || `Book ${number}`;
    const chapters: string[][] = [];
    let cm: RegExpExecArray | null;
    let cIndex = 0;
    chRe.lastIndex = 0;
    while ((cm = chRe.exec(bm[2] ?? ""))) {
      cIndex += 1;
      const c = Number(attr(cm[1] ?? "", chNum) ?? attr(cm[1] ?? "", "n")) || cIndex;
      let vm: RegExpExecArray | null;
      let vIndex = 0;
      vRe.lastIndex = 0;
      while ((vm = vRe.exec(cm[2] ?? ""))) {
        vIndex += 1;
        const v = Number(attr(vm[1] ?? "", vNum) ?? attr(vm[1] ?? "", "n")) || vIndex;
        const verse = cleanVerse(vm[2] ?? "");
        if (verse) setVerse(chapters, c, v, verse);
      }
      if (!chapters[c - 1]) setVerse(chapters, c, 1, "");
    }
    books.push({ number, name, chapters });
  }
  if (books.length === 0) throw new Error("No books found in this Bible file.");
  const title = zefania
    ? cleanVerse(/<title>([\s\S]*?)<\/title>/i.exec(text)?.[1] ?? "") || attr(/<XMLBIBLE\b[^>]*>/i.exec(text)?.[0] ?? "", "biblename")
    : attr(/<bible\b[^>]*>/i.exec(text)?.[0] ?? "", "translation")
      || attr(/<bible\b[^>]*>/i.exec(text)?.[0] ?? "", "name")
      || attr(/<bible\b[^>]*>/i.exec(text)?.[0] ?? "", "n");
  const language = zefania
    ? cleanVerse(/<language>([\s\S]*?)<\/language>/i.exec(text)?.[1] ?? "")
    : attr(/<bible\b[^>]*>/i.exec(text)?.[0] ?? "", "language") ?? "";
  return { name: title || base || "Bible", language, books };
}

const normalize = (s: string) =>
  s.toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss")
    .replace(/oe/g, "o").replace(/ae/g, "a").replace(/ue/g, "u").replace(/[^a-z0-9]/g, "");

/** Book number 1–66 for a name or abbreviation (English, German, or OSIS); 0 when unknown. */
export function findBookNumber(name: string, bible?: Bible): number {
  const q = normalize(name);
  if (!q) return 0;
  const candidates: [number, string][] = [];
  BOOK_NAMES.forEach((names, i) => names.forEach((n) => candidates.push([i + 1, normalize(n)])));
  bible?.books.forEach((b) => candidates.push([b.number, normalize(b.name)]));
  const exact = candidates.find(([, n]) => n === q);
  if (exact) return exact[0];
  const prefix = candidates.filter(([, n]) => n.startsWith(q)).sort((a, b) => a[1].length - b[1].length)[0];
  return prefix?.[0] ?? 0;
}

export interface Passage {
  book: number;
  chapter: number;
  /** Inclusive start verse; absent = whole chapter. */
  from?: number;
  /** End chapter when spanning chapters (e.g. John 3:16-4:3). */
  toChapter?: number;
  /** Inclusive end verse; absent when whole chapter or `ff` (until end of chapter). */
  to?: number;
}

/**
 * Parses German & English references:
 * "Johannes 3:16-18", "Joh 3,16-18", "1. Kor 13, 4-8", "Psalm 23",
 * "Joh 3,16f" (+1 verse), "Joh 3,16ff" (rest of chapter), "Joh 3:16-4:3" (cross-chapter).
 */
export function parseReference(input: string, bible?: Bible): Passage | null {
  const trimmed = input.trim();
  // Cross-chapter: "Joh 3:16-4:3" or "1. Mose 1,26-2,3"
  const cross = /^((?:[1-3]\s*\.?\s*)?[^\d\s][^\d]*?)\s*(\d+)\s*[:,.]\s*(\d+)\s*[-–]\s*(\d+)\s*[:,.]\s*(\d+)$/.exec(trimmed);
  if (cross) {
    const book = findBookNumber(cross[1] ?? "", bible);
    if (!book) return null;
    const chapter = Number(cross[2]);
    const from = Number(cross[3]);
    const toChapter = Number(cross[4]);
    const to = Number(cross[5]);
    if (toChapter < chapter) return null;
    return toChapter === chapter
      ? { book, chapter, from, to: Math.max(to, from) }
      : { book, chapter, from, toChapter, to };
  }

  // Single chapter: "Joh 3,16-18", "Joh 3,16f", "Joh 3,16ff", "Psalm 23"
  const m = /^((?:[1-3]\s*\.?\s*)?[^\d\s][^\d]*?)\s*(\d+)(?:\s*[:,.]\s*(\d+)(?:\s*[-–]\s*(\d+)|\s*(ff?))?)?$/i.exec(trimmed);
  if (!m) return null;
  const book = findBookNumber(m[1] ?? "", bible);
  if (!book) return null;
  const chapter = Number(m[2]);
  const passage: Passage = { book, chapter };
  if (m[3]) {
    passage.from = Number(m[3]);
    const suffix = (m[5] ?? "").toLowerCase();
    if (m[4]) {
      passage.to = Math.max(Number(m[4]), passage.from);
    } else if (suffix === "f") {
      passage.to = passage.from + 1;
    } else if (suffix === "ff") {
      // Leave `to` undefined -> getPassage reads through end of chapter
    } else {
      passage.to = passage.from;
    }
  }
  return passage;
}

export interface PassageVerse {
  number: number;
  text: string;
  /** Chapter number (set on all verses returned by getPassage; optional for manual callers). */
  chapter?: number;
}

export function getPassage(bible: Bible, p: Passage): { book: BibleBook; verses: PassageVerse[] } | null {
  const book = bible.books.find((b) => b.number === p.book);
  if (!book) return null;
  const startCh = p.chapter;
  const endCh = p.toChapter ?? p.chapter;
  if (startCh < 1 || endCh < startCh || startCh > book.chapters.length) return null;
  const verses: PassageVerse[] = [];
  for (let c = startCh; c <= Math.min(endCh, book.chapters.length); c++) {
    const ch = book.chapters[c - 1];
    if (!ch) continue;
    const from = c === startCh ? (p.from ?? 1) : 1;
    const to = c === endCh ? Math.min(p.to ?? ch.length, ch.length) : ch.length;
    for (let v = from; v <= to; v++) {
      const text = ch[v - 1];
      if (text) verses.push({ chapter: c, number: v, text });
    }
  }
  return verses.length ? { book, verses } : null;
}

export function formatVerseRange(
  bookName: string,
  defaultChapter: number,
  first: PassageVerse | undefined,
  last: PassageVerse | undefined,
  wholeChapter = false,
): string {
  if (!first || !last) return `${bookName} ${defaultChapter}`;
  const c1 = first.chapter ?? defaultChapter;
  const c2 = last.chapter ?? defaultChapter;
  if (wholeChapter && c1 === c2) return `${bookName} ${c1}`;
  if (c1 !== c2) return `${bookName} ${c1}:${first.number}-${c2}:${last.number}`;
  return first.number === last.number ? `${bookName} ${c1}:${first.number}` : `${bookName} ${c1}:${first.number}-${last.number}`;
}

export function formatReference(bookName: string, p: Passage, verses: PassageVerse[]): string {
  return formatVerseRange(bookName, p.chapter, verses[0], verses[verses.length - 1], p.from === undefined && !p.toChapter);
}

const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
export function toSuperscript(n: number): string {
  return String(n)
    .split("")
    .map((ch) => {
      const d = ch.charCodeAt(0) - 48;
      return d >= 0 && d <= 9 ? (SUPERSCRIPTS[d] ?? ch) : ch;
    })
    .join("");
}

export type VerseNumberStyle = "superscript" | "plain" | "none";
export type BibleReferenceMode = "every-slide" | "first-slide" | "last-slide" | "none";
export type BibleReferencePosition = "bottom" | "top";
export type BibleTextAlign = "default" | "left" | "center" | "right";

export const DEFAULT_BIBLE_REFERENCE_COLOR = "#f5b942";

export interface BibleSlideItem {
  text: string;
  reference?: string;
  referencePosition?: BibleReferencePosition;
  referenceColor?: string;
  align?: "left" | "center" | "right";
}

export interface BibleSlideOptions {
  /** Maximum verses per slide; 0 = automatic (fill up to maxLinesPerSlide). */
  versesPerSlide: number;
  /** Maximum body text lines per slide (excluding the reference line). */
  maxLinesPerSlide?: number;
  /** Target maximum characters per line for clean wrapping. */
  maxCharsPerLine?: number;
  /** Legacy boolean; used when verseNumberStyle is omitted. */
  verseNumbers: boolean;
  /** How verse numbers are rendered: superscript ("¹⁶ Text"), plain ("16 Text"), or none. */
  verseNumberStyle?: VerseNumberStyle;
  /** Start every new verse on a new line instead of flowing inline. */
  startNewVerseOnNewLine?: boolean;
  /** Legacy boolean; used when referenceMode is omitted. */
  referenceOnSlides: boolean;
  /** On which slides the Bible reference is shown. */
  referenceMode?: BibleReferenceMode;
  /** Place the reference at the bottom or top of the slide. */
  referencePosition?: BibleReferencePosition;
  /** Highlight color for the reference line (e.g. "#f5b942"). */
  referenceColor?: string;
  /** Include translation name in the slide reference (e.g. "Johannes 3:16 · LUT"). */
  includeTranslation?: boolean;
  /** Per-slide text alignment ("default" inherits Audience song alignment). */
  align?: BibleTextAlign;
}

const CLAUSE_END = /[.!?;:,–—»”’)]$/;
const SENTENCE_END = /[.!?»”’]$/;

function formatVersePrefix(v: PassageVerse, style: VerseNumberStyle): string {
  if (style === "none") return "";
  if (style === "superscript") return `${toSuperscript(v.number)}\u00A0`;
  return `${v.number}\u00A0`;
}

/**
 * Wraps a single paragraph into readable, balanced lines up to `maxChars`,
 * preferring breaks after sentence/clause punctuation and avoiding tiny orphan last lines.
 */
export function wrapBibleLines(text: string, maxChars: number): string[] {
  const limit = Math.max(18, Math.floor(maxChars));
  const words = text.trim().split(/ +/).filter(Boolean);
  if (words.length === 0) return [];
  if (text.trim().length <= limit) return [words.join(" ").replace(/\u00A0/g, " ")];

  const lines: string[] = [];
  let idx = 0;
  while (idx < words.length) {
    // Check if the remainder fits on a single line.
    const rest = words.slice(idx).join(" ");
    if (rest.length <= limit) {
      lines.push(rest);
      break;
    }

    // Find the furthest word index that still fits within `limit`.
    let end = idx;
    let len = words[idx]!.length;
    while (end + 1 < words.length && len + 1 + words[end + 1]!.length <= limit) {
      end += 1;
      len += 1 + words[end]!.length;
    }

    // If the remaining text would fit cleanly into 2 lines, balance them so we don't leave a tiny orphan.
    const remainingWords = words.length - idx;
    const minBreakLen = Math.floor(limit * 0.52);
    let chosen = end;

    // Prefer a sentence end, then a clause punctuation mark within [minBreakLen..limit].
    let sentenceBreak = -1;
    let clauseBreak = -1;
    let acc = 0;
    for (let k = idx; k <= end; k++) {
      acc += (k === idx ? 0 : 1) + words[k]!.length;
      if (acc >= minBreakLen && k < words.length - 1) {
        const w = words[k]!;
        if (SENTENCE_END.test(w)) sentenceBreak = k;
        else if (CLAUSE_END.test(w)) clauseBreak = k;
      }
    }

    if (sentenceBreak >= idx) {
      chosen = sentenceBreak;
    } else if (clauseBreak >= idx) {
      chosen = clauseBreak;
    } else if (remainingWords >= 4 && rest.length <= limit * 1.85) {
      // Balance the final two lines around half of the remaining length.
      const target = Math.ceil(rest.length / 2);
      let bestK = end;
      let bestDiff = Infinity;
      let run = 0;
      for (let k = idx; k <= end && k < words.length - 1; k++) {
        run += (k === idx ? 0 : 1) + words[k]!.length;
        const tailLen = rest.length - run - 1;
        if (tailLen <= limit) {
          const diff = Math.abs(run - target);
          if (diff < bestDiff) {
            bestDiff = diff;
            bestK = k;
          }
        }
      }
      chosen = bestK;
    }

    lines.push(words.slice(idx, chosen + 1).join(" "));
    idx = chosen + 1;
  }

  return lines.map((l) => l.replace(/\u00A0/g, " "));
}

/** Splits a wrapped list of lines into chunks of at most `maxLines`, preferring sentence/clause boundaries. */
function splitLinesIntoChunks(lines: string[], maxLines: number): string[][] {
  if (lines.length <= maxLines) return [lines];
  const chunks: string[][] = [];
  let i = 0;
  while (i < lines.length) {
    if (lines.length - i <= maxLines) {
      chunks.push(lines.slice(i));
      break;
    }
    const maxEnd = i + maxLines;
    // Look backwards within the last 1–2 lines of the budget for a sentence or clause end.
    const minEnd = Math.max(i + Math.ceil(maxLines * 0.5), i + 1);
    let cut = maxEnd;
    for (let k = maxEnd; k >= minEnd; k--) {
      if (SENTENCE_END.test(lines[k - 1] ?? "")) { cut = k; break; }
    }
    if (cut === maxEnd) {
      for (let k = maxEnd; k >= minEnd; k--) {
        if (CLAUSE_END.test(lines[k - 1] ?? "")) { cut = k; break; }
      }
    }
    chunks.push(lines.slice(i, cut));
    i = cut;
  }
  return chunks;
}

interface SlideDraft {
  lines: string[];
  verses: PassageVerse[];
}

/**
 * Builds structured Bible slide items with separate styled reference and optional per-slide alignment,
 * so Bible slides can be left-aligned and highlight references without touching song settings.
 */
export function bibleSlideItems(
  bookName: string,
  chapter: number,
  verses: PassageVerse[],
  translation: string,
  o: BibleSlideOptions,
): BibleSlideItem[] {
  if (verses.length === 0) return [];
  const verseCap = o.versesPerSlide > 0 ? Math.floor(o.versesPerSlide) : 0;
  const maxLines = Math.max(1, Math.floor(o.maxLinesPerSlide ?? 4));
  const maxChars = Math.max(18, Math.floor(o.maxCharsPerLine ?? 46));
  const numStyle: VerseNumberStyle = o.verseNumberStyle ?? (o.verseNumbers ? "plain" : "none");
  const newLinePerVerse = o.startNewVerseOnNewLine ?? false;
  const refMode: BibleReferenceMode = o.referenceMode ?? (o.referenceOnSlides ? "every-slide" : "none");
  const refPos: BibleReferencePosition = o.referencePosition ?? "bottom";
  const refColor = o.referenceColor || DEFAULT_BIBLE_REFERENCE_COLOR;
  const showTrans = o.includeTranslation ?? true;
  const slideAlign = o.align && o.align !== "default" ? o.align : undefined;

  const drafts: SlideDraft[] = [];

  if (newLinePerVerse) {
    // Each verse starts on a fresh line; pack verses until verseCap or maxLines is reached.
    let curLines: string[] = [];
    let curVerses: PassageVerse[] = [];
    const flush = () => {
      if (curLines.length > 0) {
        drafts.push({ lines: curLines, verses: curVerses });
        curLines = [];
        curVerses = [];
      }
    };

    for (const v of verses) {
      const wrapped = wrapBibleLines(`${formatVersePrefix(v, numStyle)}${v.text}`, maxChars);
      if (wrapped.length > maxLines) {
        flush();
        for (const chunk of splitLinesIntoChunks(wrapped, maxLines)) {
          drafts.push({ lines: chunk, verses: [v] });
        }
        continue;
      }
      const hitsVerseCap = verseCap > 0 && curVerses.length >= verseCap;
      const hitsLineCap = curLines.length > 0 && curLines.length + wrapped.length > maxLines;
      if (hitsVerseCap || hitsLineCap) flush();
      curLines.push(...wrapped);
      curVerses.push(v);
    }
    flush();
  } else {
    // Flowing inline verses; pack verses onto a slide while wrapped text stays within maxLines & verseCap.
    let curVerses: PassageVerse[] = [];
    const renderFlow = (group: PassageVerse[]) =>
      wrapBibleLines(group.map((v) => `${formatVersePrefix(v, numStyle)}${v.text}`).join(" "), maxChars);

    const flushFlow = () => {
      if (curVerses.length === 0) return;
      const lines = renderFlow(curVerses);
      if (lines.length <= maxLines) {
        drafts.push({ lines, verses: curVerses });
      } else {
        for (const chunk of splitLinesIntoChunks(lines, maxLines)) {
          drafts.push({ lines: chunk, verses: curVerses });
        }
      }
      curVerses = [];
    };

    for (const v of verses) {
      const singleWrapped = renderFlow([v]);
      if (singleWrapped.length > maxLines) {
        flushFlow();
        for (const chunk of splitLinesIntoChunks(singleWrapped, maxLines)) {
          drafts.push({ lines: chunk, verses: [v] });
        }
        continue;
      }
      if (verseCap > 0 && curVerses.length >= verseCap) {
        flushFlow();
      } else if (curVerses.length > 0 && renderFlow([...curVerses, v]).length > maxLines) {
        flushFlow();
      }
      curVerses.push(v);
    }
    flushFlow();
  }

  const fullRange = formatVerseRange(bookName, chapter, verses[0], verses[verses.length - 1]);
  const suffix = showTrans && translation ? ` · ${translation}` : "";

  return drafts.map((d, idx) => {
    const text = d.lines.join("\n");
    const showRef =
      refMode === "every-slide"
      || (refMode === "first-slide" && idx === 0)
      || (refMode === "last-slide" && idx === drafts.length - 1);
    const item: BibleSlideItem = { text, ...(slideAlign ? { align: slideAlign } : {}) };
    if (showRef) {
      const range = refMode === "every-slide"
        ? formatVerseRange(bookName, chapter, d.verses[0], d.verses[d.verses.length - 1])
        : fullRange;
      item.reference = `${range}${suffix}`;
      item.referencePosition = refPos;
      item.referenceColor = refColor;
    }
    return item;
  });
}

/** Plain-text convenience wrapper over `bibleSlideItems`. */
export function bibleSlides(
  bookName: string,
  chapter: number,
  verses: PassageVerse[],
  translation: string,
  o: BibleSlideOptions,
): string[] {
  return bibleSlideItems(bookName, chapter, verses, translation, o).map((item) => {
    if (!item.reference) return item.text;
    return item.referencePosition === "top" ? `${item.reference}\n${item.text}` : `${item.text}\n${item.reference}`;
  });
}
