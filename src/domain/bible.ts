// Offline Bibles: pure parsing of Zefania XML / OpenSong XML, passage references and slide splitting.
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

/** [English name, German name, extra abbreviations…] for books 1–66. */
export const BOOK_NAMES: string[][] = [
  ["Genesis", "1. Mose", "Gen", "1Mo", "1 Mose"], ["Exodus", "2. Mose", "Ex", "Exo", "2Mo", "2 Mose"],
  ["Leviticus", "3. Mose", "Lev", "3Mo", "3 Mose"], ["Numbers", "4. Mose", "Num", "4Mo", "4 Mose", "Numeri"],
  ["Deuteronomy", "5. Mose", "Deut", "Dtn", "5Mo", "5 Mose", "Deuteronomium"], ["Joshua", "Josua", "Jos", "Josh"],
  ["Judges", "Richter", "Ri", "Judg"], ["Ruth", "Rut", "Rt"], ["1 Samuel", "1. Samuel", "1Sam", "1Sa"],
  ["2 Samuel", "2. Samuel", "2Sam", "2Sa"], ["1 Kings", "1. Könige", "1Kön", "1Kön", "1Kings", "1Kgs"],
  ["2 Kings", "2. Könige", "2Kön", "2Kings", "2Kgs"], ["1 Chronicles", "1. Chronik", "1Chr", "1Chron"],
  ["2 Chronicles", "2. Chronik", "2Chr", "2Chron"], ["Ezra", "Esra", "Esr"], ["Nehemiah", "Nehemia", "Neh"],
  ["Esther", "Ester", "Est"], ["Job", "Hiob", "Ijob", "Hi"], ["Psalms", "Psalm", "Ps", "Psalmen", "Psa"],
  ["Proverbs", "Sprüche", "Spr", "Prov", "Sprichwörter"], ["Ecclesiastes", "Prediger", "Pred", "Koh", "Kohelet", "Eccl"],
  ["Song of Solomon", "Hoheslied", "Hld", "Hl", "Song of Songs", "Song"], ["Isaiah", "Jesaja", "Jes", "Isa"],
  ["Jeremiah", "Jeremia", "Jer"], ["Lamentations", "Klagelieder", "Klgl", "Lam"], ["Ezekiel", "Hesekiel", "Hes", "Ez", "Ezechiel", "Ezek"],
  ["Daniel", "Daniel", "Dan", "Dn"], ["Hosea", "Hosea", "Hos"], ["Joel", "Joel", "Joe"], ["Amos", "Amos", "Am"],
  ["Obadiah", "Obadja", "Obd", "Ob", "Obad"], ["Jonah", "Jona", "Jon"], ["Micah", "Micha", "Mi", "Mic"],
  ["Nahum", "Nahum", "Nah"], ["Habakkuk", "Habakuk", "Hab"], ["Zephaniah", "Zefanja", "Zef", "Zeph", "Zephanja"],
  ["Haggai", "Haggai", "Hag"], ["Zechariah", "Sacharja", "Sach", "Zech"], ["Malachi", "Maleachi", "Mal"],
  ["Matthew", "Matthäus", "Mt", "Matt", "Mat"], ["Mark", "Markus", "Mk", "Mar", "Mrk"], ["Luke", "Lukas", "Lk", "Luk"],
  ["John", "Johannes", "Joh", "Jn", "Jhn"], ["Acts", "Apostelgeschichte", "Apg", "Act"], ["Romans", "Römer", "Röm", "Rom", "Roemer"],
  ["1 Corinthians", "1. Korinther", "1Kor", "1Cor", "1Co"], ["2 Corinthians", "2. Korinther", "2Kor", "2Cor", "2Co"],
  ["Galatians", "Galater", "Gal"], ["Ephesians", "Epheser", "Eph"], ["Philippians", "Philipper", "Phil", "Php"],
  ["Colossians", "Kolosser", "Kol", "Col"], ["1 Thessalonians", "1. Thessalonicher", "1Thess", "1Th"],
  ["2 Thessalonians", "2. Thessalonicher", "2Thess", "2Th"], ["1 Timothy", "1. Timotheus", "1Tim", "1Ti"],
  ["2 Timothy", "2. Timotheus", "2Tim", "2Ti"], ["Titus", "Titus", "Tit"], ["Philemon", "Philemon", "Phlm", "Phm"],
  ["Hebrews", "Hebräer", "Hebr", "Heb"], ["James", "Jakobus", "Jak", "Jas"], ["1 Peter", "1. Petrus", "1Petr", "1Pet", "1Pe"],
  ["2 Peter", "2. Petrus", "2Petr", "2Pet", "2Pe"], ["1 John", "1. Johannes", "1Joh", "1Jn", "1John"],
  ["2 John", "2. Johannes", "2Joh", "2Jn", "2John"], ["3 John", "3. Johannes", "3Joh", "3Jn", "3John"],
  ["Jude", "Judas", "Jud"], ["Revelation", "Offenbarung", "Offb", "Rev", "Apk", "Offenbarung des Johannes"],
];

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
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

/** Verse markup to plain text: footnotes/notes dropped, other tags removed, whitespace collapsed. */
function cleanVerse(inner: string): string {
  return decodeEntities(
    inner
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/<(NOTE|note|footnote|FOOTNOTE|gr|GRAM)\b[^>]*>[\s\S]*?<\/\1>/g, "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, ""),
  ).replace(/\s+/g, " ").trim();
}

function setVerse(chapters: string[][], c: number, v: number, text: string) {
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

/** Parse a Zefania XML or OpenSong XML Bible. Throws when the file is neither. */
export function parseBibleXml(xml: string, fileName = ""): Bible {
  const text = xml.replace(/^\uFEFF/, "");
  const zefania = /<XMLBIBLE\b/i.test(text) || /<BIBLEBOOK\b/i.test(text);
  const opensong = !zefania && /<b\s[^>]*n\s*=/i.test(text) && /<c\s[^>]*n\s*=/i.test(text);
  if (!zefania && !opensong) throw new Error("Not a Zefania or OpenSong Bible XML file.");
  const [bookTag, chapterTag, verseTag, bookNum, bookName, chNum, vNum] = zefania
    ? ["BIBLEBOOK", "CHAPTER", "VERS", "bnumber", "bname", "cnumber", "vnumber"]
    : ["b", "c", "v", "", "n", "n", "n"];
  const books: BibleBook[] = [];
  const bookRe = new RegExp(`<${bookTag}\\b([^>]*)>([\\s\\S]*?)</${bookTag}>`, "gi");
  const chRe = new RegExp(`<${chapterTag}\\b([^>]*)>([\\s\\S]*?)</${chapterTag}>`, "gi");
  const vRe = new RegExp(`<${verseTag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${verseTag}>)`, "gi");
  let bm: RegExpExecArray | null;
  let index = 0;
  while ((bm = bookRe.exec(text))) {
    index += 1;
    const head = bm[1] ?? "";
    const declaredName = attr(head, bookName) ?? attr(head, "bsname") ?? "";
    const declared = bookNum ? Number(attr(head, bookNum)) : NaN;
    const number = Number.isFinite(declared) && declared > 0 ? declared : bookFromName(declaredName, index);
    const name = declaredName || BOOK_NAMES[number - 1]?.[0] || `Book ${number}`;
    const chapters: string[][] = [];
    let cm: RegExpExecArray | null;
    let cIndex = 0;
    chRe.lastIndex = 0;
    while ((cm = chRe.exec(bm[2] ?? ""))) {
      cIndex += 1;
      const c = Number(attr(cm[1] ?? "", chNum)) || cIndex;
      let vm: RegExpExecArray | null;
      let vIndex = 0;
      vRe.lastIndex = 0;
      while ((vm = vRe.exec(cm[2] ?? ""))) {
        vIndex += 1;
        const v = Number(attr(vm[1] ?? "", vNum)) || vIndex;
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
    : attr(/<bible\b[^>]*>/i.exec(text)?.[0] ?? "", "n");
  const language = zefania ? cleanVerse(/<language>([\s\S]*?)<\/language>/i.exec(text)?.[1] ?? "") : "";
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return { name: title || base || "Bible", language, books };
}

const normalize = (s: string) =>
  s.toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss")
    .replace(/oe/g, "o").replace(/ae/g, "a").replace(/ue/g, "u").replace(/[^a-z0-9]/g, "");

/** Book number 1–66 for a name or abbreviation (English or German); 0 when unknown. */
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
  /** Inclusive; absent = whole chapter. */
  from?: number;
  to?: number;
}

/** "Johannes 3:16-18", "Joh 3,16-18", "1. Kor 13, 4-8", "Psalm 23", "John 3:16". */
export function parseReference(input: string, bible?: Bible): Passage | null {
  const m = /^\s*((?:[1-3]\s*\.?\s*)?[^\d\s][^\d]*?)\s*(\d+)(?:\s*[:,.]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/.exec(input);
  if (!m) return null;
  const book = findBookNumber(m[1] ?? "", bible);
  if (!book) return null;
  const chapter = Number(m[2]);
  const passage: Passage = { book, chapter };
  if (m[3]) {
    passage.from = Number(m[3]);
    passage.to = m[4] ? Math.max(Number(m[4]), passage.from) : passage.from;
  }
  return passage;
}

export interface PassageVerse { number: number; text: string }

export function getPassage(bible: Bible, p: Passage): { book: BibleBook; verses: PassageVerse[] } | null {
  const book = bible.books.find((b) => b.number === p.book);
  const chapter = book?.chapters[p.chapter - 1];
  if (!book || !chapter) return null;
  const from = p.from ?? 1;
  const to = Math.min(p.to ?? chapter.length, chapter.length);
  const verses: PassageVerse[] = [];
  for (let v = from; v <= to; v++) {
    const text = chapter[v - 1];
    if (text) verses.push({ number: v, text });
  }
  return verses.length ? { book, verses } : null;
}

export function formatReference(bookName: string, p: Passage, verses: PassageVerse[]): string {
  const first = verses[0]?.number;
  const last = verses[verses.length - 1]?.number;
  if (first === undefined || last === undefined) return `${bookName} ${p.chapter}`;
  if (p.from === undefined) return `${bookName} ${p.chapter}`;
  return first === last ? `${bookName} ${p.chapter}:${first}` : `${bookName} ${p.chapter}:${first}-${last}`;
}

export interface BibleSlideOptions {
  versesPerSlide: number;
  verseNumbers: boolean;
  /** Append the reference (e.g. "John 3:16 · KJV") as the last line of every slide. */
  referenceOnSlides: boolean;
}

/** Split verses into slide texts. */
export function bibleSlides(bookName: string, chapter: number, verses: PassageVerse[], translation: string, o: BibleSlideOptions): string[] {
  const per = Math.max(1, Math.floor(o.versesPerSlide));
  const slides: string[] = [];
  for (let i = 0; i < verses.length; i += per) {
    const group = verses.slice(i, i + per);
    const body = group.map((v) => (o.verseNumbers ? `${v.number} ${v.text}` : v.text)).join(" ");
    const first = group[0]?.number ?? 0;
    const last = group[group.length - 1]?.number ?? first;
    const ref = `${bookName} ${chapter}:${first === last ? first : `${first}-${last}`}${translation ? ` · ${translation}` : ""}`;
    slides.push(o.referenceOnSlides ? `${body}\n${ref}` : body);
  }
  return slides;
}
