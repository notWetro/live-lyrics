// Pure OOXML .pptx click-step expander for native Office (PowerPoint / LibreOffice) PDF export.
// Clones slides that have <p:timing> click-reveal animations into static step slides inside the
// .pptx archive, hiding not-yet-revealed shapes (cNvPr hidden="1") and paragraphs (<a:noFill/> +
// <a:buNone/>) while keeping exact layout geometry and zero vertical jumping.

import { computeClickStepStates, extractSlideClickStepsFromText, type PptxHiddenState } from "./pptx";

const decoder = new TextDecoder("utf-8");
const encoder = new TextEncoder();

function findKeyCI(files: Record<string, Uint8Array>, path: string): string | undefined {
  const norm = path.replace(/^\/+/, "").toLowerCase();
  return Object.keys(files).find((k) => k.replace(/^\/+/, "").toLowerCase() === norm);
}

/** Finds balanced top-level blocks matching `<tag ...>...</tag>` (or self-closing) inside `xml`. */
function findBalancedTags(xml: string, tag: string): { start: number; end: number; text: string }[] {
  const openRe = new RegExp(`<${tag}(?=[\\s/>])`, "g");
  const closeStr = `</${tag}>`;
  const results: { start: number; end: number; text: string }[] = [];
  let pos = 0;

  while (pos < xml.length) {
    openRe.lastIndex = pos;
    const m = openRe.exec(xml);
    if (!m) break;
    const start = m.index;
    const gt = xml.indexOf(">", start);
    if (gt < 0) break;
    if (xml[gt - 1] === "/") {
      results.push({ start, end: gt + 1, text: xml.slice(start, gt + 1) });
      pos = gt + 1;
      continue;
    }
    let depth = 1;
    let cursor = gt + 1;
    while (depth > 0 && cursor < xml.length) {
      openRe.lastIndex = cursor;
      const nextOpen = openRe.exec(xml);
      const nextClose = xml.indexOf(closeStr, cursor);
      if (nextClose < 0) break;
      if (nextOpen && nextOpen.index < nextClose) {
        const ngt = xml.indexOf(">", nextOpen.index);
        if (ngt < 0) break;
        if (xml[ngt - 1] !== "/") depth++;
        cursor = ngt + 1;
      } else {
        depth--;
        cursor = nextClose + closeStr.length;
      }
    }
    if (depth === 0) {
      results.push({ start, end: cursor, text: xml.slice(start, cursor) });
      pos = cursor;
    } else {
      break;
    }
  }
  return results;
}

/** Hides a single `<a:p>` paragraph in OOXML while preserving its exact line height and margins. */
function hideParagraphXml(pXml: string): string {
  // 1. Suppress bullet glyph on this paragraph (<a:buNone/> inside <a:pPr>)
  let out = pXml;
  const pPrMatch = /<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>[\s\S]*?<\/a:pPr>/.exec(out);
  if (pPrMatch) {
    let pPr = pPrMatch[0];
    pPr = pPr
      .replace(/<a:buChar\b[^>]*\/>|<a:buChar\b[^>]*>[\s\S]*?<\/a:buChar>/g, "")
      .replace(/<a:buAutoNum\b[^>]*\/>|<a:buAutoNum\b[^>]*>[\s\S]*?<\/a:buAutoNum>/g, "")
      .replace(/<a:buBlip\b[^>]*>[\s\S]*?<\/a:buBlip>/g, "")
      .replace(/<a:buNone\b[^>]*\/>/g, "");
    if (pPr.endsWith("/>")) {
      pPr = `${pPr.slice(0, -2)}><a:buNone/></a:pPr>`;
    } else {
      pPr = pPr.replace(/<\/a:pPr>$/, "<a:buNone/></a:pPr>");
    }
    out = out.slice(0, pPrMatch.index) + pPr + out.slice(pPrMatch.index + pPrMatch[0].length);
  } else {
    out = out.replace(/^<a:p\b[^>]*>/, (m) => `${m}<a:pPr><a:buNone/></a:pPr>`);
  }

  // 2. Make every text run (<a:r> and <a:fld>) invisible via <a:noFill/> inside <a:rPr>
  const hideRun = (runXml: string): string => {
    const rPrMatch = /<a:rPr\b[^>]*\/>|<a:rPr\b[^>]*>[\s\S]*?<\/a:rPr>/.exec(runXml);
    if (rPrMatch) {
      let rPr = rPrMatch[0]
        .replace(/<a:solidFill\b[^>]*>[\s\S]*?<\/a:solidFill>/g, "")
        .replace(/<a:gradFill\b[^>]*>[\s\S]*?<\/a:gradFill>/g, "")
        .replace(/<a:noFill\b[^>]*\/>/g, "")
        .replace(/\su="[^"]*"/g, "");
      if (rPr.endsWith("/>")) {
        rPr = `${rPr.slice(0, -2)}><a:noFill/></a:rPr>`;
      } else {
        // In DrawingML CT_TextCharacterProperties, fill comes before ln/effectLst/latin — insert right after <a:rPr ...>
        rPr = rPr.replace(/^<a:rPr\b[^>]*>/, (m) => `${m}<a:noFill/>`);
      }
      return runXml.slice(0, rPrMatch.index) + rPr + runXml.slice(rPrMatch.index + rPrMatch[0].length);
    }
    return runXml.replace(/^<(a:r|a:fld)\b[^>]*>/, (m) => `${m}<a:rPr><a:noFill/></a:rPr>`);
  };

  out = out.replace(/<a:r\b[^>]*>[\s\S]*?<\/a:r>/g, hideRun);
  out = out.replace(/<a:fld\b[^>]*>[\s\S]*?<\/a:fld>/g, hideRun);
  return out;
}

/** Applies a step's hidden shapes & hidden paragraphs to a slide XML string and removes `<p:timing>`. */
export function applyHiddenStateToSlideXml(slideXml: string, state: PptxHiddenState): string {
  // Strip <p:timing> so Office exports clean static slides
  let xml = slideXml.replace(/<p:timing\b[^>]*>[\s\S]*?<\/p:timing>/g, "");

  // 1. Mark hidden whole shapes with hidden="1" on <p:cNvPr id="...">
  for (const spid of state.hiddenShapes) {
    const escaped = spid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(`(<p:cNvPr\\b[^>]*\\bid="${escaped}"[^>]*?)(\\/?>)`, "g");
    xml = xml.replace(rx, (_full, head: string, end: string) =>
      /\bhidden=/.test(head) ? `${head.replace(/\bhidden="[^"]*"/, 'hidden="1"')}${end}` : `${head} hidden="1"${end}`,
    );
  }

  // 2. Hide specific paragraphs inside targeted <p:sp> shapes
  if (state.hiddenParas.size > 0) {
    const shapes = findBalancedTags(xml, "p:sp");
    let offset = 0;
    for (const sp of shapes) {
      const idMatch = /<p:cNvPr\b[^>]*\bid="(\d+)"/.exec(sp.text);
      const spid = idMatch?.[1];
      if (!spid) continue;
      const hiddenSet = state.hiddenParas.get(spid);
      if (!hiddenSet || hiddenSet.size === 0) continue;

      const txMatch = /<p:txBody\b[^>]*>[\s\S]*?<\/p:txBody>/.exec(sp.text);
      if (!txMatch) continue;

      const txBody = txMatch[0];
      const paras = findBalancedTags(txBody, "a:p");
      let nextTx = txBody;
      let txOff = 0;
      paras.forEach((p, idx) => {
        if (!hiddenSet.has(idx)) return;
        const hiddenP = hideParagraphXml(p.text);
        nextTx = nextTx.slice(0, p.start + txOff) + hiddenP + nextTx.slice(p.end + txOff);
        txOff += hiddenP.length - p.text.length;
      });

      const nextSp = sp.text.slice(0, txMatch.index) + nextTx + sp.text.slice(txMatch.index + txMatch[0].length);
      xml = xml.slice(0, sp.start + offset) + nextSp + xml.slice(sp.end + offset);
      offset += nextSp.length - sp.text.length;
    }
  }

  return xml;
}

/**
 * Expands any slides containing `<p:timing>` click-reveal animations into separate static slides
 * inside an unzipped `.pptx` archive. Returns `null` if no slide has click animations.
 */
export function expandPptxClickStepsFiles(files: Record<string, Uint8Array>): Record<string, Uint8Array> | null {
  const presKey = findKeyCI(files, "ppt/presentation.xml");
  const presRelsKey = findKeyCI(files, "ppt/_rels/presentation.xml.rels");
  const ctKey = findKeyCI(files, "[Content_Types].xml");
  if (!presKey || !presRelsKey || !ctKey) return null;

  let presXml = decoder.decode(files[presKey]!);
  let presRelsXml = decoder.decode(files[presRelsKey]!);
  let ctXml = decoder.decode(files[ctKey]!);

  // Map rId -> Target (e.g. "slides/slide1.xml")
  const relMap = new Map<string, string>();
  let maxRId = 0;
  for (const m of presRelsXml.matchAll(/<Relationship\b[^>]*\bId="(rId(\d+))"[^>]*\bTarget="([^"]+)"[^>]*\/?>/g)) {
    relMap.set(m[1]!, m[3]!);
    maxRId = Math.max(maxRId, Number(m[2]) || 0);
  }
  // Also handle Target before Id attribute ordering
  for (const m of presRelsXml.matchAll(/<Relationship\b[^>]*\bTarget="([^"]+)"[^>]*\bId="(rId(\d+))"[^>]*\/?>/g)) {
    relMap.set(m[2]!, m[1]!);
    maxRId = Math.max(maxRId, Number(m[3]) || 0);
  }

  // Find ordered <p:sldId id="..." r:id="..."/> entries
  const sldIdLstMatch = /<p:sldIdLst>([\s\S]*?)<\/p:sldIdLst>/.exec(presXml);
  if (!sldIdLstMatch) return null;

  interface SlideRef {
    id: number;
    rId: string;
    target: string;
    zipPath: string;
    rawTag: string;
  }

  const slideRefs: SlideRef[] = [];
  let maxSldId = 256;
  for (const m of sldIdLstMatch[1]!.matchAll(/<p:sldId\b[^>]*\/?>/g)) {
    const tag = m[0];
    const idM = /\bid="(\d+)"/.exec(tag);
    const rIdM = /\br:id="([^"]+)"/.exec(tag);
    if (!idM || !rIdM) continue;
    const id = Number(idM[1]);
    const rId = rIdM[1]!;
    const target = relMap.get(rId);
    if (!target) continue;
    maxSldId = Math.max(maxSldId, id);
    const zipPath = target.startsWith("/") ? target.slice(1) : `ppt/${target.replace(/^\.\//, "")}`;
    slideRefs.push({ id, rId, target, zipPath, rawTag: tag });
  }

  // Check if ANY slide has click animations
  let anyAnimated = false;
  const stepsBySlide = new Map<string, ReturnType<typeof extractSlideClickStepsFromText>>();
  for (const ref of slideRefs) {
    const key = findKeyCI(files, ref.zipPath);
    if (!key) continue;
    const sXml = decoder.decode(files[key]!);
    const steps = extractSlideClickStepsFromText(sXml);
    if (steps.length > 0) {
      anyAnimated = true;
      stepsBySlide.set(ref.zipPath, steps);
    }
  }
  if (!anyAnimated) return null;

  // Find max slide number across existing ppt/slides/slideN.xml files
  let maxSlideNum = 0;
  for (const k of Object.keys(files)) {
    const m = /^ppt\/slides\/slide(\d+)\.xml$/i.exec(k);
    if (m) maxSlideNum = Math.max(maxSlideNum, Number(m[1]) || 0);
  }

  const outFiles: Record<string, Uint8Array> = { ...files };
  const newSldIdTags: string[] = [];
  const newRelTags: string[] = [];
  const newContentTypeTags: string[] = [];

  for (const ref of slideRefs) {
    const steps = stepsBySlide.get(ref.zipPath);
    const origKey = findKeyCI(files, ref.zipPath);
    if (!steps || steps.length === 0 || !origKey) {
      newSldIdTags.push(ref.rawTag);
      continue;
    }

    const origXml = decoder.decode(files[origKey]!);
    const states = computeClickStepStates(steps);

    // Find original slide .rels (strip notesSlide rel on clones so PowerPoint stays 100% happy)
    const slash = origKey.lastIndexOf("/");
    const origRelsPath = `${origKey.slice(0, slash)}/_rels/${origKey.slice(slash + 1)}.rels`;
    const origRelsKey = findKeyCI(files, origRelsPath);
    const cloneRelsXml = origRelsKey
      ? decoder.decode(files[origRelsKey]!).replace(/<Relationship\b[^>]*notesSlide[^>]*\/?>/gi, "")
      : null;

    states.forEach((state, idx) => {
      const stepXml = applyHiddenStateToSlideXml(origXml, state);
      if (idx === 0) {
        outFiles[origKey] = encoder.encode(stepXml);
        newSldIdTags.push(ref.rawTag);
      } else {
        maxSlideNum += 1;
        maxSldId += 1;
        maxRId += 1;
        const cloneName = `slide${maxSlideNum}.xml`;
        const clonePath = `ppt/slides/${cloneName}`;
        const cloneRId = `rId${maxRId}`;
        outFiles[clonePath] = encoder.encode(stepXml);
        if (cloneRelsXml) {
          outFiles[`ppt/slides/_rels/${cloneName}.rels`] = encoder.encode(cloneRelsXml);
        }
        newSldIdTags.push(`<p:sldId id="${maxSldId}" r:id="${cloneRId}"/>`);
        newRelTags.push(
          `<Relationship Id="${cloneRId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/${cloneName}"/>`,
        );
        newContentTypeTags.push(
          `<Override PartName="/${clonePath}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
        );
      }
    });
  }

  presXml = presXml.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/, `<p:sldIdLst>${newSldIdTags.join("")}</p:sldIdLst>`);
  presRelsXml = presRelsXml.replace(/<\/Relationships>/, `${newRelTags.join("")}</Relationships>`);
  ctXml = ctXml.replace(/<\/Types>/, `${newContentTypeTags.join("")}</Types>`);

  outFiles[presKey] = encoder.encode(presXml);
  outFiles[presRelsKey] = encoder.encode(presRelsXml);
  outFiles[ctKey] = encoder.encode(ctXml);

  return outFiles;
}
