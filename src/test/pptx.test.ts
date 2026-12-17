import { unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parsePptx } from "@/domain/import/pptx";
import { expandPptxClickStepsFiles } from "@/domain/import/pptxSteps";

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
            <p:blipFill><a:blip r:embed="rId2"><a:lum bright="70000" contrast="-70000"/></a:blip><a:srcRect l="10000" t="0" r="10000" b="0"/></p:blipFill>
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
      effects: { bright: 0.7, contrast: -0.7 },
    });
  });

  it("parses gradients, scaled group shapes, bullets, and tables", () => {
    const deck = parsePptx(buildSamplePptx());
    const s2 = deck.slides[1]!;
    expect(s2.background).toEqual({
      type: "gradient",
      kind: "linear",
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

  it("resolves clrMapOvr, bgRef theme bgFillStyleLst (phClr), layout showMasterSp=0, AlternateContent, custGeom, and fontRef", () => {
    const zipped = zipSync({
      "ppt/presentation.xml": f(`<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst>
        <p:sldSz cx="12192000" cy="6858000"/>
      </p:presentation>`),
      "ppt/_rels/presentation.xml.rels": f(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
      </Relationships>`),
      "ppt/theme/theme1.xml": f(`<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:themeElements>
          <a:clrScheme name="T">
            <a:dk1><a:srgbClr val="0F172A"/></a:dk1>
            <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
          </a:clrScheme>
          <a:fmtScheme name="F">
            <a:bgFillStyleLst>
              <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
              <a:gradFill>
                <a:gsLst>
                  <a:gs pos="0"><a:schemeClr val="phClr"/></a:gs>
                  <a:gs pos="100000"><a:schemeClr val="phClr"><a:shade val="50000"/></a:schemeClr></a:gs>
                </a:gsLst>
                <a:path path="circle"/>
              </a:gradFill>
            </a:bgFillStyleLst>
          </a:fmtScheme>
        </a:themeElements>
      </a:theme>`),
      "ppt/slideMasters/slideMaster1.xml": f(`<p:sldMaster xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <p:cSld>
          <p:bg><p:bgRef idx="1002"><a:schemeClr val="bg1"/></p:bgRef></p:bg>
          <p:spTree>
            <p:sp><p:nvSpPr><p:cNvPr id="9" name="MasterBar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="952500"/></a:xfrm><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></p:spPr></p:sp>
          </p:spTree>
        </p:cSld>
        <p:clrMap bg1="lt1" tx1="dk1"/>
      </p:sldMaster>`),
      "ppt/slideMasters/_rels/slideMaster1.xml.rels": f(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
      </Relationships>`),
      "ppt/slideLayouts/slideLayout1.xml": f(`<p:sldLayout showMasterSp="0" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <p:cSld><p:spTree/></p:cSld>
        <p:clrMapOvr><a:overrideClrMapping bg1="dk1" tx1="lt1"/></p:clrMapOvr>
      </p:sldLayout>`),
      "ppt/slideLayouts/_rels/slideLayout1.xml.rels": f(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
      </Relationships>`),
      "ppt/slides/slide1.xml": f(`<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">
        <p:cSld><p:spTree>
          <mc:AlternateContent>
            <mc:Choice Requires="a14"/>
            <mc:Fallback>
              <p:sp>
                <p:nvSpPr><p:cNvPr id="5" name="Wave"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
                <p:spPr>
                  <a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm>
                  <a:custGeom><a:pathLst><a:path w="100" h="100"><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="100" y="0"/></a:lnTo><a:lnTo><a:pt x="0" y="100"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>
                  <a:solidFill><a:srgbClr val="2563EB"/></a:solidFill>
                </p:spPr>
                <p:style><a:fontRef idx="minor"><a:schemeClr val="tx1"/></a:fontRef></p:style>
                <p:txBody><a:p><a:r><a:t>Hallo</a:t></a:r></a:p></p:txBody>
              </p:sp>
            </mc:Fallback>
          </mc:AlternateContent>
        </p:spTree></p:cSld>
      </p:sld>`),
      "ppt/slides/_rels/slide1.xml.rels": f(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
      </Relationships>`),
    });

    const deck = parsePptx(unzipSync(zipped));
    const s1 = deck.slides[0]!;
    // Background comes from master bgRef idx=1002 (radial gradient) with layout clrMapOvr bg1=dk1 (#0f172a)
    expect(s1.background).toEqual({
      type: "gradient",
      kind: "radial",
      angle: 0,
      stops: [
        { pos: 0, color: "#0f172a" },
        { pos: 1, color: "#080c15" },
      ],
    });
    // MasterBar was suppressed by layout showMasterSp="0", only the AlternateContent Wave shape remains
    expect(s1.elements).toHaveLength(1);
    const wave = s1.elements[0]!;
    expect(wave.kind).toBe("shape");
    if (wave.kind === "shape") {
      expect(wave.preset).toBe("custGeom");
      expect(wave.customPaths?.[0]?.cmds).toHaveLength(4);
      // fontRef schemeClr tx1 mapped to lt1 (#ffffff) by layout clrMapOvr
      expect(wave.text?.paragraphs[0]?.runs[0]?.color).toBe("#ffffff");
    }
  });

  it("parses hanging bullet marL/indent and expands <p:timing> clickEffect + withEffect animations into step slides", () => {
    const files = unzipSync(
      zipSync({
        "[Content_Types].xml": f(`<?xml version="1.0" encoding="UTF-8"?>
          <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
            <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
          </Types>`),
        "ppt/presentation.xml": f(`<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
          <p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst>
          <p:sldSz cx="12192000" cy="6858000"/>
        </p:presentation>`),
        "ppt/_rels/presentation.xml.rels": f(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
          <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
        </Relationships>`),
        "ppt/slides/slide1.xml": f(`<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <p:cSld><p:spTree>
            <p:sp>
              <p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
              <p:spPr><a:xfrm><a:off x="952500" y="952500"/><a:ext cx="9525000" cy="4762500"/></a:xfrm></p:spPr>
              <p:txBody>
                <a:bodyPr/>
                <a:p><a:r><a:t>Lüge 1</a:t></a:r></a:p>
                <a:p><a:pPr marL="857250" lvl="1" indent="-342900"><a:buChar char="•"/></a:pPr><a:r><a:t>Spr 11,4</a:t></a:r></a:p>
                <a:p><a:r><a:t>Lüge 2</a:t></a:r></a:p>
              </p:txBody>
            </p:sp>
          </p:spTree></p:cSld>
          <p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>
            <p:par><p:cTn id="3"><p:childTnLst>
              <p:par><p:cTn id="4" presetClass="entr" nodeType="clickEffect"><p:childTnLst><p:set><p:cBhvr><p:tgtEl><p:spTgt spid="3"><p:txEl><p:pRg st="0" end="0"/></p:txEl></p:spTgt></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>
              <p:par><p:cTn id="5" presetClass="entr" nodeType="withEffect"><p:childTnLst><p:set><p:cBhvr><p:tgtEl><p:spTgt spid="3"><p:txEl><p:pRg st="1" end="1"/></p:txEl></p:spTgt></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>
            </p:childTnLst></p:cTn></p:par>
            <p:par><p:cTn id="6"><p:childTnLst>
              <p:par><p:cTn id="7" presetClass="entr" nodeType="clickEffect"><p:childTnLst><p:set><p:cBhvr><p:tgtEl><p:spTgt spid="3"><p:txEl><p:pRg st="2" end="2"/></p:txEl></p:spTgt></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>
            </p:childTnLst></p:cTn></p:par>
          </p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>
        </p:sld>`),
      }),
    );

    // 1. Built-in Option C parser expands into 3 step slides (Step 0 -> Click 1 [p0+p1] -> Click 2 [p2])
    const deck = parsePptx(files);
    expect(deck.slides).toHaveLength(3);

    const hiddenAt = (slideIdx: number) => {
      const el = deck.slides[slideIdx]?.elements[0];
      return el?.kind === "shape" ? el.text?.paragraphs.map((p) => Boolean(p.hidden)) : [];
    };
    expect(hiddenAt(0)).toEqual([true, true, true]);
    expect(hiddenAt(1)).toEqual([false, false, true]);
    expect(hiddenAt(2)).toEqual([false, false, false]);

    // Verify hanging bullet marginLeft (857250/9525 = 90px) and hangingIndent (-342900/9525 = -36px)
    const finalBody = deck.slides[2]?.elements[0];
    if (finalBody?.kind === "shape") {
      expect(finalBody.text?.paragraphs[1]?.bullet).toBe("•");
      expect(finalBody.text?.paragraphs[1]?.marginLeft).toBe(90);
      expect(finalBody.text?.paragraphs[1]?.hangingIndent).toBe(-36);
    }

    // 2. Option B ZIP pre-expander clones into 3 static slides inside the .pptx archive
    const expanded = expandPptxClickStepsFiles(files);
    expect(expanded).not.toBeNull();
    const expandedDeck = parsePptx(expanded!);
    expect(expandedDeck.slides).toHaveLength(3);
    // Original slide1.xml in step 0 has <a:noFill/> and <a:buNone/> on hidden paragraphs and no <p:timing>
    const step0Xml = new TextDecoder().decode(expanded!["ppt/slides/slide1.xml"]);
    expect(step0Xml).not.toContain("<p:timing");
    expect(step0Xml).toContain("<a:noFill/>");
    expect(step0Xml).toContain("<a:buNone/>");
  });
});
