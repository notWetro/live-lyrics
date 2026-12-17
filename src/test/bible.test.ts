import { describe, expect, it } from "vitest";
import { bibleSlideItems, bibleSlides, getPassage, parseBibleXml, parseReference, wrapBibleLines } from "@/domain/bible";
import { entrySlides } from "@/domain/slides";

const zefania = `<?xml version="1.0" encoding="utf-8"?>
<XMLBIBLE biblename="Test"><INFORMATION><title>Luther 1912</title><language>GER</language></INFORMATION>
<BIBLEBOOK bnumber="43" bname="Johannes">
<CHAPTER cnumber="3">
<VERS vnumber="16">Also hat <gr str="G2316">Gott</gr> die Welt <NOTE>fn</NOTE>geliebt &amp; mehr.</VERS>
<VERS vnumber="17">Denn Gott hat seinen Sohn</VERS>
<VERS vnumber="18">Wer an ihn glaubt</VERS>
</CHAPTER>
<CHAPTER cnumber="4">
<VERS vnumber="1">Als nun der Herr erfuhr</VERS>
<VERS vnumber="2">obwohl Jesus nicht selbst taufte</VERS>
</CHAPTER>
</BIBLEBOOK></XMLBIBLE>`;

const opensong = `<bible n="KJV"><b n="Psalms"><c n="23"><v n="1">The LORD is my shepherd</v><v n="2">He maketh me</v></c></b></bible>`;

const osisContainer = `<osis><osisText osisIDWork="ESV" xml:lang="en"><header><work><title>English Standard Version</title><language>EN</language></work></header>
<div type="book" osisID="John"><title>John</title>
<verse osisID="John.3.16">For <w lemma="strong:G2316">God</w> so loved the world.<note>footnote</note></verse>
</div></osisText></osis>`;

const osisMilestone = `<osis><osisText osisIDWork="LUT"><div type="book" osisID="Ps">
<verse sID="Ps.23.1" osisID="Ps.23.1"/>Der Herr ist mein Hirte.<verse eID="Ps.23.1"/>
<verse sID="Ps.23.2" osisID="Ps.23.2"/>Er weidet mich auf grüner Aue.<verse eID="Ps.23.2"/>
</div></osisText></osis>`;

const genericXml = `<bible translation="Schlachter" language="DE"><testament><book number="43" name="Johannes"><chapter number="3"><verse number="16">Denn so sehr hat Gott die Welt geliebt.</verse></chapter></book></testament></bible>`;

describe("bible", () => {
  it("parses Zefania XML, drops notes, and keeps words inside Strong's <gr> tags", () => {
    const b = parseBibleXml(zefania);
    expect(b.name).toBe("Luther 1912");
    expect(b.books[0]?.chapters[2]?.[15]).toBe("Also hat Gott die Welt geliebt & mehr.");
  });

  it("parses OpenSong, OSIS (container and milestone), and generic book/chapter/verse XML", () => {
    const b = parseBibleXml(opensong);
    expect(b.name).toBe("KJV");
    expect(b.books[0]?.number).toBe(19);

    const o1 = parseBibleXml(osisContainer);
    expect(o1.name).toBe("English Standard Version");
    expect(o1.books[0]?.number).toBe(43);
    expect(o1.books[0]?.chapters[2]?.[15]).toBe("For God so loved the world.");

    const o2 = parseBibleXml(osisMilestone);
    expect(o2.books[0]?.number).toBe(19);
    expect(o2.books[0]?.chapters[22]?.[0]).toBe("Der Herr ist mein Hirte.");
    expect(o2.books[0]?.chapters[22]?.[1]).toBe("Er weidet mich auf grüner Aue.");

    const g = parseBibleXml(genericXml);
    expect(g.name).toBe("Schlachter");
    expect(g.books[0]?.chapters[2]?.[15]).toBe("Denn so sehr hat Gott die Welt geliebt.");
  });

  it("understands German, English, f/ff, and cross-chapter references", () => {
    expect(parseReference("Johannes 3,16-18")).toEqual({ book: 43, chapter: 3, from: 16, to: 18 });
    expect(parseReference("John 3:16")).toEqual({ book: 43, chapter: 3, from: 16, to: 16 });
    expect(parseReference("1. Kor 13, 4-8")).toEqual({ book: 46, chapter: 13, from: 4, to: 8 });
    expect(parseReference("Psalm 23")).toEqual({ book: 19, chapter: 23 });
    expect(parseReference("Joh 3,16f")).toEqual({ book: 43, chapter: 3, from: 16, to: 17 });
    expect(parseReference("Joh 3,16ff")).toEqual({ book: 43, chapter: 3, from: 16 });
    expect(parseReference("Joh 3:17-4:2")).toEqual({ book: 43, chapter: 3, from: 17, toChapter: 4, to: 2 });
    expect(parseReference("1 Joh 1:9")?.book).toBe(62);
    expect(parseReference("Röm 8:28")?.book).toBe(45);
    expect(parseReference("nonsense 3")).toBeNull();
  });

  it("reads cross-chapter passages and whole chapters", () => {
    const b = parseBibleXml(zefania);
    const cross = getPassage(b, parseReference("Joh 3:17-4:1", b)!)!;
    expect(cross.verses.map((v) => `${v.chapter}:${v.number}`)).toEqual(["3:17", "3:18", "4:1"]);

    const os = parseBibleXml(opensong);
    expect(getPassage(os, parseReference("Ps 23", os)!)?.verses).toHaveLength(2);
  });

  it("wraps lines cleanly at clause/sentence boundaries without exceeding the limit", () => {
    const text = "Denn so sehr hat Gott die Welt geliebt, dass er seinen eingeborenen Sohn gab, damit jeder, der an ihn glaubt, nicht verloren geht, sondern ewiges Leben hat.";
    const lines = wrapBibleLines(text, 46);
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(46);
    expect(lines[0]).toBe("Denn so sehr hat Gott die Welt geliebt,");
  });

  it("splits long verses across slides and shows per-slide references, verse styles, and startNewVerseOnNewLine", () => {
    const verses = [
      {
        chapter: 3,
        number: 16,
        text: "Denn so sehr hat Gott die Welt geliebt, dass er seinen eingeborenen Sohn gab, damit jeder, der an ihn glaubt, nicht verloren geht, sondern ewiges Leben hat.",
      },
      {
        chapter: 3,
        number: 17,
        text: "Denn Gott hat seinen Sohn nicht in die Welt gesandt, um die Welt zu richten.",
      },
    ];
    // Split long verse into 2-line slides with superscript verse numbers and reference on every slide
    const longSplit = bibleSlides("Johannes", 3, verses, "LUT", {
      versesPerSlide: 0,
      maxLinesPerSlide: 2,
      maxCharsPerLine: 44,
      verseNumbers: true,
      verseNumberStyle: "superscript",
      startNewVerseOnNewLine: true,
      referenceOnSlides: true,
      referenceMode: "every-slide",
      referencePosition: "bottom",
      includeTranslation: true,
    });
    expect(longSplit.length).toBeGreaterThanOrEqual(3);
    expect(longSplit[0]).toContain("¹⁶ Denn so sehr");
    expect(longSplit[0]).toMatch(/Johannes 3:16 · LUT$/);
    expect(longSplit[1]).toMatch(/Johannes 3:16 · LUT$/);
    expect(longSplit[longSplit.length - 1]).toMatch(/Johannes 3:17 · LUT$/);

    // Start new verse on new line vs flowing inline
    const shortVerses = [
      { chapter: 23, number: 1, text: "Der Herr ist mein Hirte." },
      { chapter: 23, number: 2, text: "Mir wird nichts mangeln." },
    ];
    const newLine = bibleSlides("Psalm", 23, shortVerses, "LUT", {
      versesPerSlide: 2,
      maxLinesPerSlide: 4,
      maxCharsPerLine: 60,
      verseNumbers: true,
      verseNumberStyle: "plain",
      startNewVerseOnNewLine: true,
      referenceOnSlides: true,
      referenceMode: "first-slide",
      referencePosition: "top",
      includeTranslation: false,
    });
    expect(newLine).toEqual(["Psalm 23:1-2\n1 Der Herr ist mein Hirte.\n2 Mir wird nichts mangeln."]);

    const inline = bibleSlides("Psalm", 23, shortVerses, "LUT", {
      versesPerSlide: 2,
      maxLinesPerSlide: 4,
      maxCharsPerLine: 60,
      verseNumbers: false,
      verseNumberStyle: "none",
      startNewVerseOnNewLine: false,
      referenceOnSlides: false,
      referenceMode: "none",
    });
    expect(inline).toEqual(["Der Herr ist mein Hirte. Mir wird nichts mangeln."]);
  });

  it("supports last-slide-only reference mode on multi-slide passages", () => {
    const b = parseBibleXml(zefania);
    const found = getPassage(b, parseReference("Joh 3,16-18", b)!)!;
    const slides = bibleSlides(found.book.name, 3, found.verses, "LUT", {
      versesPerSlide: 1,
      maxLinesPerSlide: 4,
      maxCharsPerLine: 50,
      verseNumbers: true,
      referenceOnSlides: true,
      referenceMode: "last-slide",
    });
    expect(slides).toHaveLength(3);
    expect(slides[0]).not.toContain("Johannes 3:");
    expect(slides[1]).not.toContain("Johannes 3:");
    expect(slides[2]).toContain("Johannes 3:16-18 · LUT");
  });

  it("produces structured Bible slide items with highlight color and per-slide alignment that propagate via entrySlides", () => {
    const items = bibleSlideItems("Johannes", 3, [{ chapter: 3, number: 16, text: "Denn so sehr hat Gott die Welt geliebt." }], "LUT", {
      versesPerSlide: 1,
      verseNumbers: true,
      verseNumberStyle: "superscript",
      referenceOnSlides: true,
      referenceMode: "every-slide",
      referencePosition: "top",
      referenceColor: "#38bdf8",
      align: "left",
    });
    expect(items).toEqual([
      {
        text: "¹⁶ Denn so sehr hat Gott die Welt geliebt.",
        reference: "Johannes 3:16 · LUT",
        referencePosition: "top",
        referenceColor: "#38bdf8",
        align: "left",
      },
    ]);
    const presented = entrySlides(
      { id: "e1", type: "text", title: "Johannes 3:16", slides: items.map((item, i) => ({ id: `s${i}`, ...item })) },
      {},
    );
    expect(presented[0]).toMatchObject({
      text: "¹⁶ Denn so sehr hat Gott die Welt geliebt.",
      reference: "Johannes 3:16 · LUT",
      referencePosition: "top",
      referenceColor: "#38bdf8",
      align: "left",
    });
  });
});
