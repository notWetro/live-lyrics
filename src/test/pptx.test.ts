import { unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parsePptx } from "@/domain/import/pptx";

const enc = new TextEncoder();
const f = (s: string) => enc.encode(s);

function buildSamplePptx(): Record<string, Uint8Array> {
  const zipped = zipSync({
    "ppt/presentation.xml": f(`<?xml version="1.0" encoding="UTF-8"?>
      <p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <p:sldIdLst>
          <p:sldId id="256" r:id="rId1"/>
          <p:sldId id="257" r:id="rId2"/>
        </p:sldIdLst>
        <p:sldSz cx="12192000" cy="6858000"/>
      </p:presentation>`),
    "ppt/_rels/presentation.xml.rels": f(`<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
      </Relationships>`),
    "ppt/theme/theme1.xml": f(`<?xml version="1.0" encoding="UTF-8"?>
      <a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:themeElements>
          <a:clrScheme name="Church">
            <a:dk1><a:srgbClr val="101014"/></a:dk1>
            <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
            <a:accent1><a:srgbClr val="F5B942"/></a:accent1>
          </a:clrScheme>
          <a:fontScheme name="Church">
            <a:majorFont><a:latin typeface="Montserrat Variable"/></a:majorFont>
            <a:minorFont><a:latin typeface="Inter Variable"/></a:minorFont>
          </a:fontScheme>
        </a:themeElements>
      </a:theme>`),
    "ppt/slideMasters/slideMaster1.xml": f(`<?xml version="1.0" encoding="UTF-8"?>
      <p:sldMaster xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <p:cSld>
          <p:bg><p:bgPr><a:solidFill><a:schemeClr val="dk1"/></a:solidFill></p:bgPr></p:bg>
          <p:spTree/>
        </p:cSld>
        <p:clrMap bg1="dk1" tx1="lt1" accent1="accent1"/>
      </p:sldMaster>`),
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": f(`<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
      </Relationships>`),
    "ppt/slideLayouts/slideLayout1.xml": f(`<?xml version="1.0" encoding="UTF-8"?>
      <p:sldLayout xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <p:cSld><p:spTree>
          <p:sp>
            <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
            <p:spPr><a:xfrm><a:off x="914400" y="1828800"/><a:ext cx="10363200" cy="1371600"/></a:xfrm></p:spPr>
          </p:sp>
        </p:spTree></p:cSld>
      </p:sldLayout>`),
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": f(`<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
      </Relationships>`),
    "ppt/slides/slide1.xml": f(`<?xml version="1.0" encoding="UTF-8"?>
      <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <p:cSld><p:spTree>
          <p:sp>
            <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
            <p:spPr/>
            <p:txBody>
              <a:bodyPr anchor="ctr"/>
              <a:p>
                <a:pPr algn="ctr"/>
                <a:r><a:rPr sz="4800" b="1"><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:rPr><a:t>Predigt &amp; Gemeinde</a:t></a:r>
              </a:p>
            </p:txBody>
          </p:sp>
          <p:pic>
            <p:nvPicPr><p:cNvPr id="3" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
            <p:blipFill><a:blip r:embed="rId2"/><a:srcRect l="10000" t="0" r="10000" b="0"/></p:blipFill>
            <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm></p:spPr>
          </p:pic>
        </p:spTree></p:cSld>
      </p:sld>`),
    "ppt/slides/_rels/slide1.xml.rels": f(`<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/>
      </Relationships>`),
    "ppt/slides/slide2.xml": f(`<?xml version="1.0" encoding="UTF-8"?>
      <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <p:cSld>
          <p:bg><p:bgPr><a:gradFill><a:gsLst>
            <a:gs pos="0"><a:srgbClr val="112233"/></a:gs>
            <a:gs pos="100000"><a:srgbClr val="445566"/></a:gs>
          </a:gsLst><a:lin ang="5400000"/></a:gradFill></p:bgPr></p:bg>
          <p:spTree>
            <p:grpSp>
              <p:grpSpPr><a:xfrm><a:off x="952500" y="952500"/><a:ext cx="3810000" cy="1905000"/><a:chOff x="0" y="0"/><a:chExt cx="1905000" cy="952500"/></a:xfrm></p:grpSpPr>
              <p:sp>
                <p:nvSpPr><p:cNvPr id="4" name="Box"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
                <p:spPr><a:xfrm><a:off x="95250" y="95250"/><a:ext cx="952500" cy="476250"/></a:xfrm><a:prstGeom prst="roundRect"/><a:solidFill><a:srgbClr val="223344"/></a:solidFill></p:spPr>
                <p:txBody><a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="2400" i="1"/><a:t>Punkt 1</a:t></a:r></a:p></p:txBody>
              </p:sp>
            </p:grpSp>
            <p:graphicFrame>
              <p:xfrm><a:off x="952500" y="3810000"/><a:ext cx="3810000" cy="952500"/></p:xfrm>
              <a:graphic><a:graphicData><a:tbl>
                <a:tblGrid><a:gridCol w="1905000"/><a:gridCol w="1905000"/></a:tblGrid>
                <a:tr h="476250">
                  <a:tc><a:txBody><a:p><a:r><a:t>Zeit</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="334455"/></a:solidFill></a:tcPr></a:tc>
                  <a:tc><a:txBody><a:p><a:r><a:t>10:00</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>
                </a:tr>
              </a:tbl></a:graphicData></a:graphic>
            </p:graphicFrame>
          </p:spTree>
        </p:cSld>
      </p:sld>`),
    "ppt/slides/_rels/slide2.xml.rels": f(`<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
      </Relationships>`),
    "ppt/media/logo.png": new Uint8Array([137, 80, 78, 71]),
  });
  return unzipSync(zipped);
}

describe("pptx parser", () => {
  it("parses widescreen dimensions, master/theme backgrounds, placeholder geometry, styled text, and cropped images", () => {
    const deck = parsePptx(buildSamplePptx());
    expect(deck.width).toBe(1280);
    expect(deck.height).toBe(720);
    expect(deck.slides).toHaveLength(2);

    const s1 = deck.slides[0]!;
    expect(s1.background).toEqual({ type: "solid", color: "#101014" });
    expect(s1.elements).toHaveLength(2);

    const title = s1.elements[0]!;
    expect(title.kind).toBe("shape");
    if (title.kind === "shape") {
      // Inherited xfrm from slideLayout1 (914400 / 9525 = 96px)
      expect(title.x).toBe(96);
      expect(title.y).toBe(192);
      expect(title.text?.anchor).toBe("middle");
      expect(title.text?.paragraphs[0]?.align).toBe("center");
      expect(title.text?.paragraphs[0]?.runs[0]).toMatchObject({
        text: "Predigt & Gemeinde",
        bold: true,
        color: "#f5b942",
        fontSize: 64,
      });
    }

    const img = s1.elements[1]!;
    expect(img).toMatchObject({
      kind: "image",
      w: 200,
      h: 100,
      mediaPath: "ppt/media/logo.png",
      mimeType: "image/png",
      crop: { l: 0.1, t: 0, r: 0.1, b: 0 },
    });
  });

  it("parses gradients, scaled group shapes, bullets, and tables", () => {
    const deck = parsePptx(buildSamplePptx());
    const s2 = deck.slides[1]!;
    expect(s2.background).toEqual({
      type: "gradient",
      angle: 90,
      stops: [
        { pos: 0, color: "#112233" },
        { pos: 1, color: "#445566" },
      ],
    });

    const box = s2.elements[0]!;
    expect(box.kind).toBe("shape");
    if (box.kind === "shape") {
      // Group scale is 2x: off=(100,100), child=(10,10,100,50) -> (120,120,200,100)
      expect(box.x).toBe(120);
      expect(box.y).toBe(120);
      expect(box.w).toBe(200);
      expect(box.h).toBe(100);
      expect(box.preset).toBe("roundRect");
      expect(box.text?.paragraphs[0]?.bullet).toBe("•");
      expect(box.text?.paragraphs[0]?.runs[0]).toMatchObject({ text: "Punkt 1", italic: true });
    }

    const tbl = s2.elements[1]!;
    expect(tbl.kind).toBe("table");
    if (tbl.kind === "table") {
      expect(tbl.colWidths).toEqual([200, 200]);
      expect(tbl.cells).toHaveLength(2);
      expect(tbl.cells[0]?.text.paragraphs[0]?.runs[0]?.text).toBe("Zeit");
      expect(tbl.cells[1]?.text.paragraphs[0]?.runs[0]?.text).toBe("10:00");
    }
  });

  it("throws a helpful error on invalid zip contents", () => {
    expect(() => parsePptx({})).toThrow(/Not a valid \.pptx/i);
  });
});
