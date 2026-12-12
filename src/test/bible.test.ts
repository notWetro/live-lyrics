import { describe, expect, it } from "vitest";
import { bibleSlides, getPassage, parseBibleXml, parseReference } from "@/domain/bible";

const zefania = `<?xml version="1.0" encoding="utf-8"?>
<XMLBIBLE biblename="Test"><INFORMATION><title>Luther 1912</title><language>GER</language></INFORMATION>
<BIBLEBOOK bnumber="43" bname="Johannes"><CHAPTER cnumber="3">
<VERS vnumber="16">Also hat Gott die Welt <NOTE>fn</NOTE>geliebt &amp; mehr.</VERS>
<VERS vnumber="17">Denn Gott hat seinen Sohn</VERS><VERS vnumber="18">Wer an ihn glaubt</VERS>
</CHAPTER></BIBLEBOOK></XMLBIBLE>`;

const opensong = `<bible n="KJV"><b n="Psalms"><c n="23"><v n="1">The LORD is my shepherd</v><v n="2">He maketh me</v></c></b></bible>`;

describe("bible", () => {
  it("parses Zefania XML and drops notes", () => {
    const b = parseBibleXml(zefania);
    expect(b.name).toBe("Luther 1912");
    expect(b.books[0]?.chapters[2]?.[15]).toBe("Also hat Gott die Welt geliebt & mehr.");
  });
  it("parses OpenSong XML and maps book names", () => {
    const b = parseBibleXml(opensong);
    expect(b.name).toBe("KJV");
    expect(b.books[0]?.number).toBe(19);
  });
  it("understands German and English references", () => {
    expect(parseReference("Johannes 3,16-18")).toEqual({ book: 43, chapter: 3, from: 16, to: 18 });
    expect(parseReference("John 3:16")).toEqual({ book: 43, chapter: 3, from: 16, to: 16 });
    expect(parseReference("1. Kor 13, 4-8")).toEqual({ book: 46, chapter: 13, from: 4, to: 8 });
    expect(parseReference("Psalm 23")).toEqual({ book: 19, chapter: 23 });
    expect(parseReference("1 Joh 1:9")?.book).toBe(62);
    expect(parseReference("Röm 8:28")?.book).toBe(45);
    expect(parseReference("nonsense 3")).toBeNull();
  });
  it("splits passages into slides with references", () => {
    const b = parseBibleXml(zefania);
    const p = parseReference("Joh 3,16-18", b)!;
    const found = getPassage(b, p)!;
    const slides = bibleSlides(found.book.name, 3, found.verses, "LUT", { versesPerSlide: 2, verseNumbers: true, referenceOnSlides: true });
    expect(slides).toHaveLength(2);
    expect(slides[0]).toBe("16 Also hat Gott die Welt geliebt & mehr. 17 Denn Gott hat seinen Sohn\nJohannes 3:16-17 · LUT");
    expect(slides[1]).toBe("18 Wer an ihn glaubt\nJohannes 3:18 · LUT");
  });
  it("whole chapter when no verses given", () => {
    const b = parseBibleXml(opensong);
    expect(getPassage(b, parseReference("Ps 23", b)!)?.verses).toHaveLength(2);
  });
});
