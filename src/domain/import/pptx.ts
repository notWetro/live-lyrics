// Pure offline PPTX (OOXML) parser. No DOM or Canvas dependency so it stays testable and portable.
// Parses slide dimensions, theme colors & fill/bg style matrices, clrMap/clrMapOvr,
// slideMaster/slideLayout inheritance, mc:AlternateContent, custom vector geometries (custGeom),
// shapes, grouped shapes, embedded images, tables, and styled text paragraphs/runs.

const EMU_PER_PX = 9525; // 914400 EMU/inch / 96 px/inch
const PT_TO_PX = 96 / 72;

export interface PptxGradientStop {
  pos: number; // 0..1
  color: string;
}

export interface PptxImageEffects {
  /** -1..1 from <a:lum bright="-100000..100000"/> */
  bright?: number;
  /** -1..1 from <a:lum contrast="-100000..100000"/> */
  contrast?: number;
  /** true when <a:grayscl/> is present */
  grayscale?: boolean;
}

export type PptxFill =
  | { type: "none" }
  | { type: "solid"; color: string }
  | { type: "gradient"; kind: "linear" | "radial"; angle: number; stops: PptxGradientStop[] }
  | { type: "image"; mediaPath: string; mimeType: string; crop?: { l: number; t: number; r: number; b: number }; effects?: PptxImageEffects };

export interface PptxStroke {
  color: string;
  width: number; // px
}

export type PptxPathCmd =
  | { op: "M"; x: number; y: number }
  | { op: "L"; x: number; y: number }
  | { op: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { op: "Q"; x1: number; y1: number; x: number; y: number }
  | { op: "Z" };

export interface PptxCustomPath {
  w: number;
  h: number;
  cmds: PptxPathCmd[];
}

export interface PptxTextRun {
  text: string;
  fontSize: number; // px
  fontFamily: string;
  /** Optional OOXML font hints used for accurate cross-platform fallbacks when a font isn't installed. */
  pitchFamily?: number;
  panose?: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  isBreak?: boolean;
}

export interface PptxParagraph {
  /** Original 0-based paragraph index in <p:txBody> (used for <p:pRg> animation targeting). */
  origIndex: number;
  align: "left" | "center" | "right";
  bullet?: string;
  bulletColor?: string;
  bulletSizePct?: number;
  bulletFont?: string;
  level: number;
  /** Left text margin in px (from OOXML marL). */
  marginLeft: number;
  /** First-line offset relative to marginLeft in px (negative = hanging bullet, from OOXML indent). */
  hangingIndent: number;
  spaceBefore: number; // px
  spaceAfter: number; // px
  lineSpacing: number; // multiplier (e.g. 1.2)
  /** True when hidden in an earlier click-animation step (still reserves layout height). */
  hidden?: boolean;
  runs: PptxTextRun[];
}

export interface PptxTextBody {
  anchor: "top" | "middle" | "bottom";
  /** False when <a:bodyPr wrap="none"/> is set (no automatic word-wrapping at box width). */
  wrap: boolean;
  insets: { left: number; top: number; right: number; bottom: number };
  paragraphs: PptxParagraph[];
}

export interface PptxRect {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number; // degrees
  flipH?: boolean;
  flipV?: boolean;
}

export interface PptxShapeElement extends PptxRect {
  kind: "shape";
  spid?: string;
  preset: string; // rect, roundRect, ellipse, triangle, line, custGeom, etc.
  customPaths?: PptxCustomPath[];
  fill: PptxFill;
  stroke?: PptxStroke;
  text?: PptxTextBody;
}

export interface PptxImageElement extends PptxRect {
  kind: "image";
  spid?: string;
  mediaPath: string;
  mimeType: string;
  crop?: { l: number; t: number; r: number; b: number }; // 0..1 fractions
  alpha: number; // 0..1
  effects?: PptxImageEffects;
}

export interface PptxTableCell {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  fill: PptxFill;
  borderColor?: string;
  text: PptxTextBody;
}

export interface PptxTableElement extends PptxRect {
  kind: "table";
  spid?: string;
  colWidths: number[];
  rowHeights: number[];
  cells: PptxTableCell[];
}

export type PptxElement = PptxShapeElement | PptxImageElement | PptxTableElement;

export interface PptxSlide {
  index: number;
  background: PptxFill;
  elements: PptxElement[];
}

export interface PptxEmbeddedFont {
  typeface: string;
  mediaPath: string;
  bold: boolean;
  italic: boolean;
}

export interface PptxDeck {
  width: number; // px at 96dpi (e.g. 1280 for 16:9 widescreen)
  height: number; // px at 96dpi (e.g. 720 for 16:9 widescreen)
  slides: PptxSlide[];
  embeddedFonts: PptxEmbeddedFont[];
}

// ---------------------------------------------------------------------------
// Minimal pure XML tree parser (preserves exact whitespace & unwraps AlternateContent)
// ---------------------------------------------------------------------------

interface XmlNode {
  tag: string; // local name (namespace prefix stripped)
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00A0",
};

function decodeXml(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function localName(raw: string): string {
  const i = raw.indexOf(":");
  return i >= 0 ? raw.slice(i + 1) : raw;
}

function parseAttrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const key = m[1]!;
    const val = decodeXml(m[2] ?? m[3] ?? "");
    out[key] = val;
    const loc = localName(key);
    if (!(loc in out)) out[loc] = val;
  }
  return out;
}

/** Unwraps <mc:AlternateContent> preferring <mc:Fallback> (widest OOXML compatibility), else <mc:Choice>. */
function unwrapAlternateContent(node: XmlNode): void {
  const next: XmlNode[] = [];
  for (const c of node.children) {
    unwrapAlternateContent(c);
    if (c.tag === "AlternateContent") {
      const fb = c.children.find((x) => x.tag === "Fallback");
      const ch = c.children.find((x) => x.tag === "Choice");
      const chosen = fb && fb.children.length > 0 ? fb : ch;
      if (chosen) next.push(...chosen.children);
    } else {
      next.push(c);
    }
  }
  node.children = next;
}

function parseXml(xml: string): XmlNode {
  const clean = xml
    .replace(/^\uFEFF/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "");
  const root: XmlNode = { tag: "#root", attrs: {}, children: [], text: "" };
  const stack: XmlNode[] = [root];
  const tokenRe = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/)?([^\s/>]+)([^>]*?)(\/)?>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(clean))) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) {
      top.text += m[1];
    } else if (m[6] !== undefined) {
      top.text += decodeXml(m[6]);
    } else if (m[2]) {
      const closeTag = localName(m[3] ?? "");
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i]!.tag === closeTag) {
          stack.length = i;
          break;
        }
      }
    } else if (m[3]) {
      const node: XmlNode = {
        tag: localName(m[3]),
        attrs: parseAttrs(m[4] ?? ""),
        children: [],
        text: "",
      };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    }
  }
  unwrapAlternateContent(root);
  return root;
}

const child = (n: XmlNode | undefined, tag: string): XmlNode | undefined =>
  n?.children.find((c) => c.tag === tag);
const children = (n: XmlNode | undefined, tag: string): XmlNode[] =>
  n ? n.children.filter((c) => c.tag === tag) : [];
const findDescendant = (n: XmlNode | undefined, tag: string): XmlNode | undefined => {
  if (!n) return undefined;
  for (const c of n.children) {
    if (c.tag === tag) return c;
    const hit = findDescendant(c, tag);
    if (hit) return hit;
  }
  return undefined;
};

// ---------------------------------------------------------------------------
// File lookup & relationship resolution
// ---------------------------------------------------------------------------

interface ZipIndex {
  files: Record<string, Uint8Array>;
  lowerMap: Map<string, string>;
  decoder: TextDecoder;
}

function createZipIndex(files: Record<string, Uint8Array>): ZipIndex {
  const lowerMap = new Map<string, string>();
  for (const key of Object.keys(files)) {
    lowerMap.set(key.replace(/^\/+/, "").toLowerCase(), key);
  }
  return { files, lowerMap, decoder: new TextDecoder("utf-8") };
}

function getBytes(zip: ZipIndex, path: string): Uint8Array | undefined {
  const norm = path.replace(/^\/+/, "").toLowerCase();
  const real = zip.lowerMap.get(norm);
  return real ? zip.files[real] : undefined;
}

function getXml(zip: ZipIndex, path: string): XmlNode | undefined {
  const bytes = getBytes(zip, path);
  return bytes ? parseXml(zip.decoder.decode(bytes)) : undefined;
}

function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const seg of path.replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

function resolveRelPath(baseFile: string, target: string): string {
  if (target.startsWith("/")) return normalizePath(target.slice(1));
  const dir = baseFile.includes("/") ? baseFile.slice(0, baseFile.lastIndexOf("/") + 1) : "";
  return normalizePath(dir + target);
}

function relsPathFor(partPath: string): string {
  const idx = partPath.lastIndexOf("/");
  if (idx < 0) return `_rels/${partPath}.rels`;
  return `${partPath.slice(0, idx)}/_rels/${partPath.slice(idx + 1)}.rels`;
}

interface RelEntry {
  id: string;
  type: string;
  target: string;
}

function parseRels(zip: ZipIndex, partPath: string): Map<string, RelEntry> {
  const map = new Map<string, RelEntry>();
  const doc = getXml(zip, relsPathFor(partPath));
  const relsNode = child(doc, "Relationships");
  for (const r of children(relsNode, "Relationship")) {
    const id = r.attrs["Id"] ?? r.attrs["id"];
    const type = r.attrs["Type"] ?? r.attrs["type"] ?? "";
    const target = r.attrs["Target"] ?? r.attrs["target"] ?? "";
    const mode = r.attrs["TargetMode"] ?? r.attrs["targetMode"] ?? "";
    if (id && target && mode.toLowerCase() !== "external") {
      map.set(id, { id, type, target: resolveRelPath(partPath, target) });
    }
  }
  return map;
}

function mediaMime(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "png": return "image/png";
    case "jpg":
    case "jpeg": return "image/jpeg";
    case "gif": return "image/gif";
    case "webp": return "image/webp";
    case "svg": return "image/svg+xml";
    case "bmp": return "image/bmp";
    default: return "application/octet-stream";
  }
}

// ---------------------------------------------------------------------------
// Theme, color maps & OOXML color helpers
// ---------------------------------------------------------------------------

interface Theme {
  colors: Record<string, string>; // key -> 6-char hex without #
  majorFont: string;
  minorFont: string;
  fillStyleLst: XmlNode[];
  bgFillStyleLst: XmlNode[];
  lnStyleLst: XmlNode[];
  rels: Map<string, RelEntry>;
}

const DEFAULT_THEME: Theme = {
  colors: {
    dk1: "000000", lt1: "ffffff", dk2: "1f497d", lt2: "eeece1",
    tx1: "000000", bg1: "ffffff", tx2: "1f497d", bg2: "eeece1",
    accent1: "4f81bd", accent2: "c0504d", accent3: "9bbb59",
    accent4: "8064a2", accent5: "4bacc6", accent6: "f79646",
    hlink: "0000ff", folHlink: "800080",
  },
  majorFont: "Inter Variable",
  minorFont: "Inter Variable",
  fillStyleLst: [],
  bgFillStyleLst: [],
  lnStyleLst: [],
  rels: new Map(),
};

function parseTheme(zip: ZipIndex, path: string): Theme {
  const theme: Theme = {
    colors: { ...DEFAULT_THEME.colors },
    majorFont: DEFAULT_THEME.majorFont,
    minorFont: DEFAULT_THEME.minorFont,
    fillStyleLst: [],
    bgFillStyleLst: [],
    lnStyleLst: [],
    rels: parseRels(zip, path),
  };
  const doc = getXml(zip, path);
  const clrScheme = findDescendant(doc, "clrScheme");
  if (clrScheme) {
    for (const entry of clrScheme.children) {
      const srgb = child(entry, "srgbClr");
      const sys = child(entry, "sysClr");
      const hex = srgb?.attrs["val"] ?? sys?.attrs["lastClr"] ?? sys?.attrs["val"];
      if (hex && /^[0-9a-f]{6}$/i.test(hex)) {
        theme.colors[entry.tag] = hex.toLowerCase();
      }
    }
    theme.colors["tx1"] = theme.colors["dk1"] ?? "000000";
    theme.colors["bg1"] = theme.colors["lt1"] ?? "ffffff";
    theme.colors["tx2"] = theme.colors["dk2"] ?? "1f497d";
    theme.colors["bg2"] = theme.colors["lt2"] ?? "eeece1";
  }
  const fontScheme = findDescendant(doc, "fontScheme");
  const major = child(child(fontScheme, "majorFont"), "latin")?.attrs["typeface"];
  const minor = child(child(fontScheme, "minorFont"), "latin")?.attrs["typeface"];
  if (major) theme.majorFont = major;
  if (minor) theme.minorFont = minor;

  const fmtScheme = findDescendant(doc, "fmtScheme");
  if (fmtScheme) {
    theme.fillStyleLst = child(fmtScheme, "fillStyleLst")?.children ?? [];
    theme.bgFillStyleLst = child(fmtScheme, "bgFillStyleLst")?.children ?? [];
    theme.lnStyleLst = child(fmtScheme, "lnStyleLst")?.children ?? [];
  }
  return theme;
}

function resolveColorMap(masterDoc: XmlNode | undefined, layoutDoc: XmlNode | undefined, slideDoc: XmlNode | undefined): Record<string, string> {
  const map: Record<string, string> = {
    bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2",
    accent1: "accent1", accent2: "accent2", accent3: "accent3",
    accent4: "accent4", accent5: "accent5", accent6: "accent6",
    hlink: "hlink", folHlink: "folHlink",
  };
  const masterMap = findDescendant(masterDoc, "clrMap");
  if (masterMap) Object.assign(map, masterMap.attrs);
  for (const doc of [layoutDoc, slideDoc]) {
    const ovr = findDescendant(doc, "clrMapOvr");
    const overrideMapping = child(ovr, "overrideClrMapping");
    if (overrideMapping) Object.assign(map, overrideMapping.attrs);
  }
  return map;
}

function resolveSchemeHex(key: string, theme: Theme, clrMap: Record<string, string>, phHex?: string): string | undefined {
  if (key === "phClr") return phHex;
  const mapped = clrMap[key] ?? key;
  return theme.colors[mapped] ?? theme.colors[key];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = clampByte(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clampByte(hue2rgb(p, q, h + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, h) * 255),
    clampByte(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function extractRawHex(node: XmlNode | undefined, theme: Theme, clrMap: Record<string, string>, phHex?: string): string | undefined {
  if (!node) return undefined;
  if (node.tag === "srgbClr") return node.attrs["val"];
  if (node.tag === "schemeClr") return resolveSchemeHex(node.attrs["val"] ?? "", theme, clrMap, phHex);
  if (node.tag === "sysClr") return node.attrs["lastClr"] ?? (node.attrs["val"] === "windowText" ? "000000" : "ffffff");
  if (node.tag === "prstClr") {
    const presetMap: Record<string, string> = {
      black: "000000", white: "ffffff", red: "ff0000", green: "008000", blue: "0000ff",
      yellow: "ffff00", gray: "808080", grey: "808080", orange: "ffa500", purple: "800080",
    };
    return presetMap[(node.attrs["val"] ?? "").toLowerCase()];
  }
  return undefined;
}

function applyColorNode(node: XmlNode | undefined, theme: Theme, clrMap: Record<string, string>, phHex?: string): string | undefined {
  if (!node) return undefined;
  const hex = extractRawHex(node, theme, clrMap, phHex);
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;

  let r = parseInt(hex.slice(0, 2), 16);
  let g = parseInt(hex.slice(2, 4), 16);
  let b = parseInt(hex.slice(4, 6), 16);
  let alpha = 1;

  // Apply HSL modifiers together so lumMod + lumOff don't lose hue on intermediate clamping.
  let hsl: [number, number, number] | null = null;
  const flushHsl = () => {
    if (!hsl) return;
    [r, g, b] = hslToRgb(hsl[0], Math.max(0, Math.min(1, hsl[1])), Math.max(0, Math.min(1, hsl[2])));
    hsl = null;
  };

  for (const mod of node.children) {
    const v = Number(mod.attrs["val"]);
    if (!Number.isFinite(v)) continue;
    const f = v / 100000;
    if (mod.tag === "alpha") {
      alpha = Math.max(0, Math.min(1, f));
    } else if (mod.tag === "lumMod" || mod.tag === "lumOff" || mod.tag === "satMod" || mod.tag === "satOff") {
      hsl ??= rgbToHsl(r, g, b);
      if (mod.tag === "lumMod") hsl[2] *= f;
      else if (mod.tag === "lumOff") hsl[2] += f;
      else if (mod.tag === "satMod") hsl[1] *= f;
      else if (mod.tag === "satOff") hsl[1] += f;
    } else {
      flushHsl();
      if (mod.tag === "tint") {
        r = clampByte(r * f + 255 * (1 - f));
        g = clampByte(g * f + 255 * (1 - f));
        b = clampByte(b * f + 255 * (1 - f));
      } else if (mod.tag === "shade") {
        r = clampByte(r * f);
        g = clampByte(g * f);
        b = clampByte(b * f);
      }
    }
  }
  flushHsl();

  if (alpha < 0.999) return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function parseColorIn(container: XmlNode | undefined, theme: Theme, clrMap: Record<string, string>, phHex?: string): string | undefined {
  if (!container) return undefined;
  for (const tag of ["srgbClr", "schemeClr", "sysClr", "prstClr"]) {
    const hit = child(container, tag);
    if (hit) return applyColorNode(hit, theme, clrMap, phHex);
  }
  return undefined;
}

function colorToHex6(color: string | undefined): string | undefined {
  if (!color) return undefined;
  if (color.startsWith("#") && color.length >= 7) return color.slice(1, 7);
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
  if (!m) return undefined;
  return [m[1], m[2], m[3]].map((n) => clampByte(Number(n)).toString(16).padStart(2, "0")).join("");
}

function parseBlipEffects(blip: XmlNode | undefined): PptxImageEffects | undefined {
  if (!blip) return undefined;
  const lum = child(blip, "lum");
  const bright = lum?.attrs["bright"] !== undefined ? Number(lum.attrs["bright"]) / 100000 : undefined;
  const contrast = lum?.attrs["contrast"] !== undefined ? Number(lum.attrs["contrast"]) / 100000 : undefined;
  const grayscale = Boolean(child(blip, "grayscl"));
  const hasBright = bright !== undefined && Number.isFinite(bright) && Math.abs(bright) > 0.001;
  const hasContrast = contrast !== undefined && Number.isFinite(contrast) && Math.abs(contrast) > 0.001;
  if (!hasBright && !hasContrast && !grayscale) return undefined;
  return {
    ...(hasBright ? { bright: Math.max(-1, Math.min(1, bright)) } : {}),
    ...(hasContrast ? { contrast: Math.max(-1, Math.min(1, contrast)) } : {}),
    ...(grayscale ? { grayscale: true } : {}),
  };
}

function parseFillElement(
  el: XmlNode | undefined,
  rels: Map<string, RelEntry>,
  theme: Theme,
  clrMap: Record<string, string>,
  phHex?: string,
): PptxFill | undefined {
  if (!el) return undefined;
  if (el.tag === "noFill") return { type: "none" };
  if (el.tag === "solidFill") {
    const color = parseColorIn(el, theme, clrMap, phHex);
    return color ? { type: "solid", color } : { type: "none" };
  }
  if (el.tag === "gradFill") {
    const gsLst = child(el, "gsLst");
    const stops: PptxGradientStop[] = [];
    for (const gs of children(gsLst, "gs")) {
      const pos = Math.max(0, Math.min(1, (Number(gs.attrs["pos"]) || 0) / 100000));
      const color = parseColorIn(gs, theme, clrMap, phHex);
      if (color) stops.push({ pos, color });
    }
    stops.sort((a, b) => a.pos - b.pos);
    const lin = child(el, "lin");
    const pathGrad = child(el, "path");
    const kind: "linear" | "radial" = pathGrad && !lin ? "radial" : "linear";
    const angle = ((Number(lin?.attrs["ang"]) || 0) / 60000) % 360;
    if (stops.length > 0) return { type: "gradient", kind, angle, stops };
  }
  if (el.tag === "blipFill") {
    const blip = child(el, "blip");
    const rId = blip?.attrs["r:embed"] ?? blip?.attrs["embed"];
    const rel = rId ? rels.get(rId) : undefined;
    if (rel) {
      const srcRect = child(el, "srcRect");
      const crop = srcRect
        ? {
            l: (Number(srcRect.attrs["l"]) || 0) / 100000,
            t: (Number(srcRect.attrs["t"]) || 0) / 100000,
            r: (Number(srcRect.attrs["r"]) || 0) / 100000,
            b: (Number(srcRect.attrs["b"]) || 0) / 100000,
          }
        : undefined;
      const effects = parseBlipEffects(blip);
      return {
        type: "image",
        mediaPath: rel.target,
        mimeType: mediaMime(rel.target),
        ...(crop ? { crop } : {}),
        ...(effects ? { effects } : {}),
      };
    }
  }
  if (el.tag === "pattFill") {
    const color = parseColorIn(child(el, "bgClr"), theme, clrMap, phHex) ?? parseColorIn(child(el, "fgClr"), theme, clrMap, phHex);
    if (color) return { type: "solid", color };
  }
  return undefined;
}

function parseFill(
  container: XmlNode | undefined,
  rels: Map<string, RelEntry>,
  theme: Theme,
  clrMap: Record<string, string>,
  phHex?: string,
): PptxFill | undefined {
  if (!container) return undefined;
  for (const tag of ["noFill", "solidFill", "gradFill", "blipFill", "pattFill"]) {
    const hit = child(container, tag);
    if (hit) return parseFillElement(hit, rels, theme, clrMap, phHex);
  }
  return undefined;
}

function resolveStyleFillRef(
  refNode: XmlNode | undefined,
  theme: Theme,
  clrMap: Record<string, string>,
): PptxFill | undefined {
  if (!refNode) return undefined;
  const idx = Number(refNode.attrs["idx"]);
  if (!Number.isFinite(idx) || idx === 0) return undefined;
  const refColor = parseColorIn(refNode, theme, clrMap);
  const phHex = colorToHex6(refColor);
  const styleNode = idx >= 1001 ? theme.bgFillStyleLst[idx - 1001] : theme.fillStyleLst[idx - 1];
  if (styleNode) {
    const resolved = parseFillElement(styleNode, theme.rels, theme, clrMap, phHex);
    if (resolved) return resolved;
  }
  return refColor ? { type: "solid", color: refColor } : undefined;
}

function parseBackground(
  doc: XmlNode | undefined,
  rels: Map<string, RelEntry>,
  theme: Theme,
  clrMap: Record<string, string>,
): PptxFill | undefined {
  const cSld = findDescendant(doc, "cSld");
  const bg = child(cSld, "bg");
  if (!bg) return undefined;
  const bgPr = child(bg, "bgPr");
  if (bgPr) {
    const fill = parseFill(bgPr, rels, theme, clrMap);
    if (fill) return fill;
  }
  const bgRef = child(bg, "bgRef");
  if (bgRef) {
    return resolveStyleFillRef(bgRef, theme, clrMap);
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Custom vector paths (<a:custGeom>)
// ---------------------------------------------------------------------------

function parseCustomGeom(spPr: XmlNode | undefined, rectW: number, rectH: number): PptxCustomPath[] | undefined {
  const custGeom = child(spPr, "custGeom");
  const pathLst = child(custGeom, "pathLst");
  if (!pathLst) return undefined;
  const out: PptxCustomPath[] = [];
  for (const p of children(pathLst, "path")) {
    const pw = Number(p.attrs["w"]) || rectW * EMU_PER_PX || 1;
    const ph = Number(p.attrs["h"]) || rectH * EMU_PER_PX || 1;
    const cmds: PptxPathCmd[] = [];
    for (const op of p.children) {
      if (op.tag === "moveTo") {
        const pt = child(op, "pt");
        if (pt) cmds.push({ op: "M", x: Number(pt.attrs["x"]) || 0, y: Number(pt.attrs["y"]) || 0 });
      } else if (op.tag === "lnTo") {
        const pt = child(op, "pt");
        if (pt) cmds.push({ op: "L", x: Number(pt.attrs["x"]) || 0, y: Number(pt.attrs["y"]) || 0 });
      } else if (op.tag === "cubicBezTo") {
        const pts = children(op, "pt");
        if (pts.length >= 3) {
          cmds.push({
            op: "C",
            x1: Number(pts[0]!.attrs["x"]) || 0, y1: Number(pts[0]!.attrs["y"]) || 0,
            x2: Number(pts[1]!.attrs["x"]) || 0, y2: Number(pts[1]!.attrs["y"]) || 0,
            x: Number(pts[2]!.attrs["x"]) || 0, y: Number(pts[2]!.attrs["y"]) || 0,
          });
        }
      } else if (op.tag === "quadBezTo") {
        const pts = children(op, "pt");
        if (pts.length >= 2) {
          cmds.push({
            op: "Q",
            x1: Number(pts[0]!.attrs["x"]) || 0, y1: Number(pts[0]!.attrs["y"]) || 0,
            x: Number(pts[1]!.attrs["x"]) || 0, y: Number(pts[1]!.attrs["y"]) || 0,
          });
        }
      } else if (op.tag === "close") {
        cmds.push({ op: "Z" });
      }
    }
    if (cmds.length > 0) out.push({ w: pw, h: ph, cmds });
  }
  return out.length > 0 ? out : undefined;
}

// ---------------------------------------------------------------------------
// Transform, master txStyles & placeholder inheritance
// ---------------------------------------------------------------------------

interface TextLevelDefault {
  fontSize?: number;
  align?: "left" | "center" | "right";
  color?: string;
  bold?: boolean;
  fontFamily?: string;
  bullet?: string;
  bulletNone?: boolean;
  bulletColor?: string;
  bulletSizePct?: number;
  bulletFont?: string;
  marginLeft?: number;
  hangingIndent?: number;
}

interface PlaceholderTemplate {
  key: string;
  rect?: PptxRect;
  fill?: PptxFill;
  stroke?: PptxStroke;
  anchor?: "top" | "middle" | "bottom";
  levels: Record<number, TextLevelDefault>;
}

function parseXfrm(xfrm: XmlNode | undefined): PptxRect | undefined {
  if (!xfrm) return undefined;
  const off = child(xfrm, "off");
  const ext = child(xfrm, "ext");
  if (!off || !ext) return undefined;
  const x = (Number(off.attrs["x"]) || 0) / EMU_PER_PX;
  const y = (Number(off.attrs["y"]) || 0) / EMU_PER_PX;
  const w = (Number(ext.attrs["cx"]) || 0) / EMU_PER_PX;
  const h = (Number(ext.attrs["cy"]) || 0) / EMU_PER_PX;
  const rot = Number(xfrm.attrs["rot"]);
  return {
    x,
    y,
    w,
    h,
    ...(Number.isFinite(rot) && rot !== 0 ? { rotation: rot / 60000 } : {}),
    ...(xfrm.attrs["flipH"] === "1" || xfrm.attrs["flipH"] === "true" ? { flipH: true } : {}),
    ...(xfrm.attrs["flipV"] === "1" || xfrm.attrs["flipV"] === "true" ? { flipV: true } : {}),
  };
}

function getPlaceholderInfo(sp: XmlNode): { type: string; idx: string } | null {
  const nvSpPr = child(sp, "nvSpPr");
  const nvPr = child(nvSpPr, "nvPr");
  const ph = child(nvPr, "ph");
  if (!ph) return null;
  return { type: ph.attrs["type"] ?? "", idx: ph.attrs["idx"] ?? "" };
}

function mapAlign(algn: string | undefined): "left" | "center" | "right" | undefined {
  if (algn === "ctr") return "center";
  if (algn === "r") return "right";
  if (algn === "l" || algn === "just") return "left";
  return undefined;
}

function resolveFontName(raw: string | undefined, theme: Theme): string {
  if (!raw || raw.startsWith("+mn")) return theme.minorFont;
  if (raw.startsWith("+mj")) return theme.majorFont;
  return raw;
}

function parseLevelStyles(
  container: XmlNode | undefined,
  theme: Theme,
  clrMap: Record<string, string>,
): Record<number, TextLevelDefault> {
  const levels: Record<number, TextLevelDefault> = {};
  if (!container) return levels;
  for (let lvl = 0; lvl < 9; lvl++) {
    const pPr = child(container, `lvl${lvl + 1}pPr`) ?? (lvl === 0 ? child(container, "defPPr") : undefined);
    if (!pPr) continue;
    const defRPr = child(pPr, "defRPr");
    const sz = Number(defRPr?.attrs["sz"]);
    const fontSize = Number.isFinite(sz) && sz > 0 ? (sz / 100) * PT_TO_PX : undefined;
    const align = mapAlign(pPr.attrs["algn"]);
    const color = parseColorIn(child(defRPr, "solidFill"), theme, clrMap);
    const bold = defRPr?.attrs["b"] === "1" || defRPr?.attrs["b"] === "true" ? true : undefined;
    const latin = child(defRPr, "latin")?.attrs["typeface"];
    const fontFamily = latin ? resolveFontName(latin, theme) : undefined;
    const bulletNone = Boolean(child(pPr, "buNone"));
    const bullet = !bulletNone ? child(pPr, "buChar")?.attrs["char"] : undefined;
    const bulletColor = parseColorIn(child(pPr, "buClr"), theme, clrMap);
    const buSzRaw = Number(child(pPr, "buSzPct")?.attrs["val"]);
    const bulletSizePct = Number.isFinite(buSzRaw) && buSzRaw > 0 ? buSzRaw / 100000 : undefined;
    const buFontRaw = child(pPr, "buFont")?.attrs["typeface"];
    const bulletFont = buFontRaw ? resolveFontName(buFontRaw, theme) : undefined;
    const marLRaw = Number(pPr.attrs["marL"]);
    const marginLeft = pPr.attrs["marL"] !== undefined && Number.isFinite(marLRaw) ? marLRaw / EMU_PER_PX : undefined;
    const indRaw = Number(pPr.attrs["indent"]);
    const hangingIndent = pPr.attrs["indent"] !== undefined && Number.isFinite(indRaw) ? indRaw / EMU_PER_PX : undefined;
    levels[lvl] = {
      ...(fontSize ? { fontSize } : {}),
      ...(align ? { align } : {}),
      ...(color ? { color } : {}),
      ...(bold !== undefined ? { bold } : {}),
      ...(fontFamily ? { fontFamily } : {}),
      ...(bullet ? { bullet } : {}),
      ...(bulletNone ? { bulletNone } : {}),
      ...(bulletColor ? { bulletColor } : {}),
      ...(bulletSizePct !== undefined ? { bulletSizePct } : {}),
      ...(bulletFont ? { bulletFont } : {}),
      ...(marginLeft !== undefined ? { marginLeft } : {}),
      ...(hangingIndent !== undefined ? { hangingIndent } : {}),
    };
  }
  return levels;
}

interface MasterTextStyles {
  title: Record<number, TextLevelDefault>;
  body: Record<number, TextLevelDefault>;
  other: Record<number, TextLevelDefault>;
}

function parseMasterTxStyles(masterDoc: XmlNode | undefined, theme: Theme, clrMap: Record<string, string>): MasterTextStyles {
  const txStyles = findDescendant(masterDoc, "txStyles");
  return {
    title: parseLevelStyles(child(txStyles, "titleStyle"), theme, clrMap),
    body: parseLevelStyles(child(txStyles, "bodyStyle"), theme, clrMap),
    other: parseLevelStyles(child(txStyles, "otherStyle"), theme, clrMap),
  };
}

function collectPlaceholders(
  doc: XmlNode | undefined,
  rels: Map<string, RelEntry>,
  theme: Theme,
  clrMap: Record<string, string>,
): Map<string, PlaceholderTemplate> {
  const map = new Map<string, PlaceholderTemplate>();
  const spTree = findDescendant(doc, "spTree");
  for (const sp of children(spTree, "sp")) {
    const ph = getPlaceholderInfo(sp);
    if (!ph) continue;
    const spPr = child(sp, "spPr");
    const rect = parseXfrm(child(spPr, "xfrm"));
    const fill = parseFill(spPr, rels, theme, clrMap);
    const ln = child(spPr, "ln");
    const lnColor = ln && !child(ln, "noFill") ? parseColorIn(child(ln, "solidFill"), theme, clrMap) : undefined;
    const stroke = lnColor ? { color: lnColor, width: Math.max(1, (Number(ln?.attrs["w"]) || 12700) / EMU_PER_PX) } : undefined;
    const txBody = child(sp, "txBody");
    const anchorRaw = child(txBody, "bodyPr")?.attrs["anchor"];
    const anchor: "top" | "middle" | "bottom" | undefined =
      anchorRaw === "ctr" ? "middle" : anchorRaw === "b" ? "bottom" : anchorRaw === "t" ? "top" : undefined;
    const levels = parseLevelStyles(child(txBody, "lstStyle"), theme, clrMap);
    const keys: string[] = [];
    if (ph.type && ph.idx) keys.push(`${ph.type}:${ph.idx}`);
    if (ph.type) keys.push(`type:${ph.type}`);
    if (ph.idx) keys.push(`idx:${ph.idx}`);
    for (const key of keys) {
      map.set(key, {
        key,
        ...(rect ? { rect } : {}),
        ...(fill ? { fill } : {}),
        ...(stroke ? { stroke } : {}),
        ...(anchor ? { anchor } : {}),
        levels,
      });
    }
  }
  return map;
}

function mergePlaceholder(a: PlaceholderTemplate | undefined, b: PlaceholderTemplate): PlaceholderTemplate {
  if (!a) return b;
  const levels: Record<number, TextLevelDefault> = { ...a.levels };
  for (const [k, v] of Object.entries(b.levels)) {
    const n = Number(k);
    levels[n] = { ...levels[n], ...v };
  }
  return {
    key: b.key,
    ...(b.rect ?? a.rect ? { rect: b.rect ?? a.rect } : {}),
    ...(b.fill ?? a.fill ? { fill: b.fill ?? a.fill } : {}),
    ...(b.stroke ?? a.stroke ? { stroke: b.stroke ?? a.stroke } : {}),
    ...(b.anchor ?? a.anchor ? { anchor: b.anchor ?? a.anchor } : {}),
    levels,
  };
}

function defaultPlaceholderRect(type: string, slideW: number, slideH: number): PptxRect {
  if (type === "ctrTitle") return { x: slideW * 0.08, y: slideH * 0.28, w: slideW * 0.84, h: slideH * 0.24 };
  if (type === "subTitle") return { x: slideW * 0.12, y: slideH * 0.54, w: slideW * 0.76, h: slideH * 0.2 };
  if (type === "title") return { x: slideW * 0.06, y: slideH * 0.06, w: slideW * 0.88, h: slideH * 0.16 };
  return { x: slideW * 0.06, y: slideH * 0.25, w: slideW * 0.88, h: slideH * 0.65 };
}

function defaultPlaceholderFontPx(type: string): number {
  if (type === "ctrTitle") return 44 * PT_TO_PX;
  if (type === "title") return 36 * PT_TO_PX;
  if (type === "subTitle") return 24 * PT_TO_PX;
  return 20 * PT_TO_PX;
}

function isDarkBackground(bg: PptxFill): boolean {
  const hex = bg.type === "solid" ? bg.color : bg.type === "gradient" ? bg.stops[0]?.color : undefined;
  if (!hex || !hex.startsWith("#") || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 120;
}

// ---------------------------------------------------------------------------
// Text body, shapes, images, tables & groups
// ---------------------------------------------------------------------------

function parseTextBody(
  txBody: XmlNode | undefined,
  theme: Theme,
  clrMap: Record<string, string>,
  defaults: {
    fontSize: number;
    align: "left" | "center" | "right";
    color: string;
    anchor?: "top" | "middle" | "bottom";
    isTitle?: boolean;
    levelStyles?: Record<number, TextLevelDefault>;
    fontRefFamily?: string;
    fontRefColor?: string;
  },
): PptxTextBody | undefined {
  if (!txBody) return undefined;
  const bodyPr = child(txBody, "bodyPr");
  const anchorRaw = bodyPr?.attrs["anchor"];
  const anchor: "top" | "middle" | "bottom" =
    anchorRaw === "ctr" ? "middle" : anchorRaw === "b" ? "bottom" : anchorRaw === "t" ? "top" : (defaults.anchor ?? "top");
  const wrap = bodyPr?.attrs["wrap"] !== "none";
  const insets = {
    left: (Number(bodyPr?.attrs["lIns"]) || 91440) / EMU_PER_PX,
    right: (Number(bodyPr?.attrs["rIns"]) || 91440) / EMU_PER_PX,
    top: (Number(bodyPr?.attrs["tIns"]) || 45720) / EMU_PER_PX,
    bottom: (Number(bodyPr?.attrs["bIns"]) || 45720) / EMU_PER_PX,
  };

  const shapeLst = parseLevelStyles(child(txBody, "lstStyle"), theme, clrMap);
  const paragraphs: PptxParagraph[] = [];
  const autoNumCounters = new Map<number, number>();
  const pNodes = children(txBody, "p");

  for (let origIndex = 0; origIndex < pNodes.length; origIndex++) {
    const p = pNodes[origIndex]!;
    const pPr = child(p, "pPr");
    const level = Math.max(0, Number(pPr?.attrs["lvl"]) || 0);
    const lvlStyle = { ...defaults.levelStyles?.[level], ...shapeLst[level] };
    const align = mapAlign(pPr?.attrs["algn"]) ?? lvlStyle.align ?? defaults.align;
    const defRPr = child(pPr, "defRPr");
    const pDefSz = Number(defRPr?.attrs["sz"]);
    const pFontSize = Number.isFinite(pDefSz) && pDefSz > 0 ? (pDefSz / 100) * PT_TO_PX : (lvlStyle.fontSize ?? defaults.fontSize);
    const pColor =
      parseColorIn(child(defRPr, "solidFill"), theme, clrMap)
      ?? lvlStyle.color
      ?? defaults.fontRefColor
      ?? defaults.color;
    const pFontFamily =
      resolveFontName(child(defRPr, "latin")?.attrs["typeface"], theme) !== theme.minorFont
        ? resolveFontName(child(defRPr, "latin")?.attrs["typeface"], theme)
        : (lvlStyle.fontFamily ?? defaults.fontRefFamily ?? (defaults.isTitle ? theme.majorFont : theme.minorFont));

    let bullet: string | undefined;
    const hasExplicitBuNone = Boolean(child(pPr, "buNone"));
    const buChar = child(pPr, "buChar");
    const buAuto = child(pPr, "buAutoNum");
    if (!hasExplicitBuNone) {
      if (buChar?.attrs["char"]) {
        bullet = buChar.attrs["char"];
        autoNumCounters.delete(level);
      } else if (buAuto) {
        const startAt = Number(buAuto.attrs["startAt"]) || 1;
        const nextNum = (autoNumCounters.get(level) ?? startAt - 1) + 1;
        autoNumCounters.set(level, nextNum);
        const autoType = buAuto.attrs["type"] ?? "arabicPeriod";
        bullet = formatAutoBullet(autoType, nextNum);
      } else if (!lvlStyle.bulletNone && lvlStyle.bullet && !defaults.isTitle) {
        bullet = lvlStyle.bullet;
        autoNumCounters.delete(level);
      } else {
        autoNumCounters.delete(level);
      }
    } else {
      autoNumCounters.delete(level);
    }

    const bulletColor = parseColorIn(child(pPr, "buClr"), theme, clrMap) ?? lvlStyle.bulletColor;
    const buSzRaw = Number(child(pPr, "buSzPct")?.attrs["val"]);
    const bulletSizePct = Number.isFinite(buSzRaw) && buSzRaw > 0 ? buSzRaw / 100000 : lvlStyle.bulletSizePct;
    const buFontRaw = child(pPr, "buFont")?.attrs["typeface"];
    const bulletFont = buFontRaw ? resolveFontName(buFontRaw, theme) : lvlStyle.bulletFont;

    const marLRaw = Number(pPr?.attrs["marL"]);
    const explicitMarL = pPr?.attrs["marL"] !== undefined && Number.isFinite(marLRaw) ? marLRaw / EMU_PER_PX : undefined;
    const indRaw = Number(pPr?.attrs["indent"]);
    const explicitIndent = pPr?.attrs["indent"] !== undefined && Number.isFinite(indRaw) ? indRaw / EMU_PER_PX : undefined;

    const marginLeft = Math.max(0, explicitMarL ?? lvlStyle.marginLeft ?? (level * 30 + (bullet ? 24 : 0)));
    const hangingIndent = explicitIndent ?? lvlStyle.hangingIndent ?? (bullet ? -24 : 0);

    const lnSpc = child(pPr, "lnSpc");
    const spcPct = Number(child(lnSpc, "spcPct")?.attrs["val"]);
    const lineSpacing = Number.isFinite(spcPct) && spcPct > 0 ? Math.max(0.9, Math.min(2.5, spcPct / 100000)) : 1.2;

    const spcBefPts = Number(child(child(pPr, "spcBef"), "spcPts")?.attrs["val"]);
    const spcAftPts = Number(child(child(pPr, "spcAft"), "spcPts")?.attrs["val"]);
    const spaceBefore = Number.isFinite(spcBefPts) ? (spcBefPts / 100) * PT_TO_PX : 0;
    const spaceAfter = Number.isFinite(spcAftPts) ? (spcAftPts / 100) * PT_TO_PX : 0;

    const runs: PptxTextRun[] = [];
    for (const node of p.children) {
      if (node.tag === "br") {
        runs.push({
          text: "",
          fontSize: pFontSize,
          fontFamily: pFontFamily,
          bold: false,
          italic: false,
          underline: false,
          color: pColor,
          isBreak: true,
        });
        continue;
      }
      if (node.tag !== "r" && node.tag !== "fld") continue;
      const tNode = child(node, "t");
      const text = (tNode?.text ?? "").replace(/\t/g, "    ");
      if (!text) continue;
      const rPr = child(node, "rPr");
      const sz = Number(rPr?.attrs["sz"]);
      const fontSize = Number.isFinite(sz) && sz > 0 ? (sz / 100) * PT_TO_PX : pFontSize;
      const latinNode = child(rPr, "latin") ?? child(defRPr, "latin");
      const latin = latinNode?.attrs["typeface"];
      const fontFamily = latin ? resolveFontName(latin, theme) : pFontFamily;
      const pitchFamilyRaw = Number(latinNode?.attrs["pitchFamily"]);
      const pitchFamily = Number.isFinite(pitchFamilyRaw) ? pitchFamilyRaw : undefined;
      const panose = latinNode?.attrs["panose"];
      const bAttr = rPr?.attrs["b"];
      const bold = bAttr !== undefined ? (bAttr === "1" || bAttr === "true") : (defRPr?.attrs["b"] === "1" || Boolean(lvlStyle.bold));
      const iAttr = rPr?.attrs["i"];
      const italic = iAttr !== undefined ? (iAttr === "1" || iAttr === "true") : defRPr?.attrs["i"] === "1";
      const underline = Boolean(rPr?.attrs["u"] && rPr.attrs["u"] !== "none");
      const color = parseColorIn(child(rPr, "solidFill"), theme, clrMap) ?? pColor;
      runs.push({
        text,
        fontSize,
        fontFamily,
        ...(pitchFamily !== undefined ? { pitchFamily } : {}),
        ...(panose ? { panose } : {}),
        bold,
        italic,
        underline,
        color,
      });
    }

    const hasVisibleText = runs.some((r) => !r.isBreak && r.text.trim().length > 0);
    if (runs.length > 0 || paragraphs.length > 0) {
      paragraphs.push({
        origIndex,
        align,
        ...(bullet && hasVisibleText ? { bullet } : {}),
        ...(bullet && hasVisibleText && bulletColor ? { bulletColor } : {}),
        ...(bullet && hasVisibleText && bulletSizePct !== undefined ? { bulletSizePct } : {}),
        ...(bullet && hasVisibleText && bulletFont ? { bulletFont } : {}),
        level,
        marginLeft,
        hangingIndent,
        spaceBefore,
        spaceAfter,
        lineSpacing,
        runs,
      });
    }
  }

  while (paragraphs.length > 0 && paragraphs[paragraphs.length - 1]!.runs.length === 0) {
    paragraphs.pop();
  }
  if (paragraphs.length === 0) return undefined;
  return { anchor, wrap, insets, paragraphs };
}

interface ParseContext {
  slideW: number;
  slideH: number;
  rels: Map<string, RelEntry>;
  theme: Theme;
  clrMap: Record<string, string>;
  placeholders: Map<string, PlaceholderTemplate>;
  txStyles: MasterTextStyles;
  slideBackground: PptxFill;
  defaultTextColor: string;
  skipPlaceholders?: boolean;
}

function mapGroupRect(
  rect: PptxRect,
  group: { offX: number; offY: number; extW: number; extH: number; chOffX: number; chOffY: number; chExtW: number; chExtH: number } | null,
): PptxRect {
  if (!group || group.chExtW <= 0 || group.chExtH <= 0) return rect;
  const sx = group.extW / group.chExtW;
  const sy = group.extH / group.chExtH;
  return {
    ...rect,
    x: group.offX + (rect.x - group.chOffX) * sx,
    y: group.offY + (rect.y - group.chOffY) * sy,
    w: rect.w * sx,
    h: rect.h * sy,
  };
}

function mergeLevelStyles(
  base: Record<number, TextLevelDefault>,
  over: Record<number, TextLevelDefault> | undefined,
): Record<number, TextLevelDefault> {
  if (!over) return base;
  const out: Record<number, TextLevelDefault> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const n = Number(k);
    out[n] = { ...out[n], ...v };
  }
  return out;
}

function parseShapeTree(
  spTree: XmlNode | undefined,
  ctx: ParseContext,
  groupTransform: { offX: number; offY: number; extW: number; extH: number; chOffX: number; chOffY: number; chExtW: number; chExtH: number } | null = null,
): PptxElement[] {
  if (!spTree) return [];
  const out: PptxElement[] = [];

  for (const node of spTree.children) {
    if (node.tag === "grpSp") {
      const grpPr = child(node, "grpSpPr");
      const xfrm = child(grpPr, "xfrm");
      const off = child(xfrm, "off");
      const ext = child(xfrm, "ext");
      const chOff = child(xfrm, "chOff");
      const chExt = child(xfrm, "chExt");
      let nextGroup = groupTransform;
      if (off && ext && chOff && chExt) {
        const rawRect = mapGroupRect(
          {
            x: (Number(off.attrs["x"]) || 0) / EMU_PER_PX,
            y: (Number(off.attrs["y"]) || 0) / EMU_PER_PX,
            w: (Number(ext.attrs["cx"]) || 0) / EMU_PER_PX,
            h: (Number(ext.attrs["cy"]) || 0) / EMU_PER_PX,
          },
          groupTransform,
        );
        nextGroup = {
          offX: rawRect.x,
          offY: rawRect.y,
          extW: rawRect.w,
          extH: rawRect.h,
          chOffX: (Number(chOff.attrs["x"]) || 0) / EMU_PER_PX,
          chOffY: (Number(chOff.attrs["y"]) || 0) / EMU_PER_PX,
          chExtW: (Number(chExt.attrs["cx"]) || 0) / EMU_PER_PX,
          chExtH: (Number(chExt.attrs["cy"]) || 0) / EMU_PER_PX,
        };
      }
      out.push(...parseShapeTree(node, ctx, nextGroup));
      continue;
    }

    if (node.tag === "pic") {
      if (ctx.skipPlaceholders && getPlaceholderInfo(node)) continue;
      const spid = child(child(node, "nvPicPr"), "cNvPr")?.attrs["id"];
      const spPr = child(node, "spPr");
      const rawRect = parseXfrm(child(spPr, "xfrm"));
      const blipFill = child(node, "blipFill");
      const blip = child(blipFill, "blip");
      const rId = blip?.attrs["r:embed"] ?? blip?.attrs["embed"];
      const rel = rId ? ctx.rels.get(rId) : undefined;
      if (!rawRect || !rel) continue;
      const rect = mapGroupRect(rawRect, groupTransform);
      const srcRect = child(blipFill, "srcRect");
      const crop = srcRect
        ? {
            l: (Number(srcRect.attrs["l"]) || 0) / 100000,
            t: (Number(srcRect.attrs["t"]) || 0) / 100000,
            r: (Number(srcRect.attrs["r"]) || 0) / 100000,
            b: (Number(srcRect.attrs["b"]) || 0) / 100000,
          }
        : undefined;
      const alphaMod = Number(child(blip, "alphaModFix")?.attrs["amt"]);
      const alpha = Number.isFinite(alphaMod) ? Math.max(0, Math.min(1, alphaMod / 100000)) : 1;
      const effects = parseBlipEffects(blip);
      out.push({
        kind: "image",
        ...(spid && !ctx.skipPlaceholders ? { spid } : {}),
        ...rect,
        mediaPath: rel.target,
        mimeType: mediaMime(rel.target),
        ...(crop ? { crop } : {}),
        alpha,
        ...(effects ? { effects } : {}),
      });
      continue;
    }

    if (node.tag === "sp" || node.tag === "cxnSp") {
      const ph = getPlaceholderInfo(node);
      if (ctx.skipPlaceholders && ph) continue;
      const spid = child(child(node, "nvSpPr") ?? child(node, "nvCxnSpPr"), "cNvPr")?.attrs["id"];
      const spPr = child(node, "spPr");
      const phTemplate = ph
        ? (ph.type && ph.idx ? ctx.placeholders.get(`${ph.type}:${ph.idx}`) : undefined)
          ?? (ph.type ? ctx.placeholders.get(`type:${ph.type}`) : undefined)
          ?? (ph.idx ? ctx.placeholders.get(`idx:${ph.idx}`) : undefined)
        : undefined;
      const rawRect = parseXfrm(child(spPr, "xfrm")) ?? phTemplate?.rect ?? (ph ? defaultPlaceholderRect(ph.type, ctx.slideW, ctx.slideH) : undefined);
      if (!rawRect || (rawRect.w <= 0 && rawRect.h <= 0)) continue;
      const rect = mapGroupRect(rawRect, groupTransform);

      const customPaths = parseCustomGeom(spPr, rect.w, rect.h);
      const preset = customPaths
        ? "custGeom"
        : (child(spPr, "prstGeom")?.attrs["prst"] ?? (node.tag === "cxnSp" ? "line" : "rect"));

      // Fill: explicit spPr fill -> useBgFill -> style fillRef -> inherited placeholder fill
      const explicitFill = parseFill(spPr, ctx.rels, ctx.theme, ctx.clrMap);
      const styleNode = child(node, "style");
      let fill: PptxFill = explicitFill ?? { type: "none" };
      if (!explicitFill) {
        if (node.attrs["useBgFill"] === "1" || node.attrs["useBgFill"] === "true") {
          fill = ctx.slideBackground;
        } else {
          fill = resolveStyleFillRef(child(styleNode, "fillRef"), ctx.theme, ctx.clrMap) ?? phTemplate?.fill ?? { type: "none" };
        }
      }

      // Stroke: explicit spPr ln -> style lnRef -> inherited placeholder stroke
      let stroke: PptxStroke | undefined;
      const ln = child(spPr, "ln");
      if (ln) {
        if (!child(ln, "noFill")) {
          const lnColor = parseColorIn(child(ln, "solidFill"), ctx.theme, ctx.clrMap);
          if (lnColor) stroke = { color: lnColor, width: Math.max(1, (Number(ln.attrs["w"]) || 12700) / EMU_PER_PX) };
        }
      } else {
        const lnRef = child(styleNode, "lnRef");
        if (lnRef && Number(lnRef.attrs["idx"]) > 0) {
          const lnColor = parseColorIn(lnRef, ctx.theme, ctx.clrMap);
          if (lnColor) stroke = { color: lnColor, width: 1.5 };
        } else if (phTemplate?.stroke) {
          stroke = phTemplate.stroke;
        }
      }

      const fontRef = child(styleNode, "fontRef");
      const fontRefIdx = fontRef?.attrs["idx"];
      const fontRefFamily = fontRefIdx === "major" ? ctx.theme.majorFont : fontRefIdx === "minor" ? ctx.theme.minorFont : undefined;
      const fontRefColor = parseColorIn(fontRef, ctx.theme, ctx.clrMap);

      const isTitle = ph?.type === "title" || ph?.type === "ctrTitle";
      const masterLevels = isTitle ? ctx.txStyles.title : ph ? ctx.txStyles.body : ctx.txStyles.other;
      const levelStyles = mergeLevelStyles(masterLevels, phTemplate?.levels);

      const shapeDark = fill.type === "solid" ? isDarkBackground(fill) : false;
      const defaultColor = fill.type === "solid" ? (shapeDark ? "#ffffff" : "#111111") : ctx.defaultTextColor;
      const defaultAlign: "left" | "center" | "right" = ph?.type === "ctrTitle" || ph?.type === "subTitle" ? "center" : "left";
      const defaultFontSize = ph ? defaultPlaceholderFontPx(ph.type) : 18 * PT_TO_PX;

      const text = parseTextBody(child(node, "txBody"), ctx.theme, ctx.clrMap, {
        fontSize: defaultFontSize,
        align: defaultAlign,
        color: defaultColor,
        ...(phTemplate?.anchor ? { anchor: phTemplate.anchor } : {}),
        isTitle,
        levelStyles,
        ...(fontRefFamily ? { fontRefFamily } : {}),
        ...(fontRefColor ? { fontRefColor } : {}),
      });

      if (fill.type === "none" && !stroke && !text) continue;
      out.push({
        kind: "shape",
        ...(spid && !ctx.skipPlaceholders ? { spid } : {}),
        ...rect,
        preset,
        ...(customPaths ? { customPaths } : {}),
        fill,
        ...(stroke ? { stroke } : {}),
        ...(text ? { text } : {}),
      });
      continue;
    }

    if (node.tag === "graphicFrame") {
      const spid = child(child(node, "nvGraphicFramePr"), "cNvPr")?.attrs["id"];
      const tbl = findDescendant(node, "tbl");
      const rawRect = parseXfrm(child(node, "xfrm"));
      if (!tbl || !rawRect) continue;
      const rect = mapGroupRect(rawRect, groupTransform);
      const tblGrid = child(tbl, "tblGrid");
      const colWidths = children(tblGrid, "gridCol").map((c) => (Number(c.attrs["w"]) || 0) / EMU_PER_PX);
      const rows = children(tbl, "tr");
      const rowHeights = rows.map((r) => (Number(r.attrs["h"]) || 370840) / EMU_PER_PX);
      const cells: PptxTableCell[] = [];
      rows.forEach((tr, ri) => {
        children(tr, "tc").forEach((tc, ci) => {
          if (tc.attrs["hMerge"] === "1" || tc.attrs["vMerge"] === "1") return;
          const tcPr = child(tc, "tcPr");
          const fill = parseFill(tcPr, ctx.rels, ctx.theme, ctx.clrMap) ?? { type: "none" };
          const borderColor =
            parseColorIn(child(child(tcPr, "lnB"), "solidFill"), ctx.theme, ctx.clrMap)
            ?? parseColorIn(child(child(tcPr, "lnT"), "solidFill"), ctx.theme, ctx.clrMap)
            ?? "#cccccc";
          const cellDark = fill.type === "solid" ? isDarkBackground(fill) : false;
          const text = parseTextBody(child(tc, "txBody"), ctx.theme, ctx.clrMap, {
            fontSize: 16 * PT_TO_PX,
            align: "left",
            color: fill.type === "solid" ? (cellDark ? "#ffffff" : "#111111") : ctx.defaultTextColor,
          }) ?? { anchor: "middle", wrap: true, insets: { left: 8, right: 8, top: 6, bottom: 6 }, paragraphs: [] };
          cells.push({
            row: ri,
            col: ci,
            rowSpan: Math.max(1, Number(tc.attrs["rowSpan"]) || 1),
            colSpan: Math.max(1, Number(tc.attrs["gridSpan"]) || 1),
            fill,
            borderColor,
            text,
          });
        });
      });
      out.push({ kind: "table", ...(spid && !ctx.skipPlaceholders ? { spid } : {}), ...rect, colWidths, rowHeights, cells });
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Top-level PPTX parser
// ---------------------------------------------------------------------------

export function parsePptx(files: Record<string, Uint8Array>): PptxDeck {
  const zip = createZipIndex(files);
  const pres = getXml(zip, "ppt/presentation.xml");
  if (!pres) throw new Error("Not a valid .pptx file (missing ppt/presentation.xml).");

  const presRoot = child(pres, "presentation");
  const sldSz = child(presRoot, "sldSz");
  const width = Math.max(320, (Number(sldSz?.attrs["cx"]) || 12192000) / EMU_PER_PX);
  const height = Math.max(240, (Number(sldSz?.attrs["cy"]) || 6858000) / EMU_PER_PX);

  const presRels = parseRels(zip, "ppt/presentation.xml");
  const sldIdLst = child(presRoot, "sldIdLst");
  const slidePaths: string[] = [];
  for (const sldId of children(sldIdLst, "sldId")) {
    const rId = sldId.attrs["r:id"] ?? sldId.attrs["id"];
    const rel = rId ? presRels.get(rId) : undefined;
    if (rel) slidePaths.push(rel.target);
  }
  if (slidePaths.length === 0) throw new Error("This PowerPoint presentation has no slides.");

  const themeCache = new Map<string, Theme>();
  const getTheme = (path: string | undefined): Theme => {
    if (!path) return DEFAULT_THEME;
    let t = themeCache.get(path);
    if (!t) {
      t = parseTheme(zip, path);
      themeCache.set(path, t);
    }
    return t;
  };

  const slides: PptxSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i]!;
    const slideDoc = getXml(zip, slidePath);
    if (!slideDoc) continue;
    const slideRels = parseRels(zip, slidePath);

    // Resolve layout -> master -> theme
    const layoutRel = [...slideRels.values()].find((r) => r.type.endsWith("/slideLayout"));
    const layoutDoc = layoutRel ? getXml(zip, layoutRel.target) : undefined;
    const layoutRels = layoutRel ? parseRels(zip, layoutRel.target) : new Map<string, RelEntry>();

    const masterRel = [...layoutRels.values()].find((r) => r.type.endsWith("/slideMaster"));
    const masterDoc = masterRel ? getXml(zip, masterRel.target) : undefined;
    const masterRels = masterRel ? parseRels(zip, masterRel.target) : new Map<string, RelEntry>();

    const themeRel = [...masterRels.values()].find((r) => r.type.endsWith("/theme"));
    const theme = getTheme(themeRel?.target);

    // Honor clrMap on master AND clrMapOvr overrides on layout and slide
    const clrMap = resolveColorMap(masterDoc, layoutDoc, slideDoc);

    // Background inheritance: slide -> layout -> master -> clrMap["bg1"]
    const fallbackBgHex = resolveSchemeHex("bg1", theme, clrMap) ?? "ffffff";
    const background: PptxFill =
      parseBackground(slideDoc, slideRels, theme, clrMap)
      ?? parseBackground(layoutDoc, layoutRels, theme, clrMap)
      ?? parseBackground(masterDoc, masterRels, theme, clrMap)
      ?? { type: "solid", color: `#${fallbackBgHex}` };

    const defaultTxHex = resolveSchemeHex("tx1", theme, clrMap);
    const defaultTextColor = defaultTxHex
      ? `#${defaultTxHex}`
      : isDarkBackground(background)
        ? `#${theme.colors["lt1"] ?? "ffffff"}`
        : `#${theme.colors["dk1"] ?? "111111"}`;

    const txStyles = parseMasterTxStyles(masterDoc, theme, clrMap);

    // Placeholder geometry & style inheritance: master -> layout (layout overrides master)
    const placeholders = new Map<string, PlaceholderTemplate>();
    for (const [k, v] of collectPlaceholders(masterDoc, masterRels, theme, clrMap)) placeholders.set(k, v);
    for (const [k, v] of collectPlaceholders(layoutDoc, layoutRels, theme, clrMap)) {
      placeholders.set(k, mergePlaceholder(placeholders.get(k), v));
    }

    const slideRoot = child(slideDoc, "sld");
    const layoutRoot = child(layoutDoc, "sldLayout");
    const slideShowsMaster = slideRoot?.attrs["showMasterSp"] !== "0" && slideRoot?.attrs["showMasterSp"] !== "false";
    const layoutShowsMaster = layoutRoot?.attrs["showMasterSp"] !== "0" && layoutRoot?.attrs["showMasterSp"] !== "false";

    const elements: PptxElement[] = [];
    if (slideShowsMaster && layoutShowsMaster) {
      elements.push(
        ...parseShapeTree(findDescendant(masterDoc, "spTree"), {
          slideW: width, slideH: height, rels: masterRels, theme, clrMap, placeholders, txStyles, slideBackground: background, defaultTextColor, skipPlaceholders: true,
        }),
      );
    }
    if (slideShowsMaster) {
      elements.push(
        ...parseShapeTree(findDescendant(layoutDoc, "spTree"), {
          slideW: width, slideH: height, rels: layoutRels, theme, clrMap, placeholders, txStyles, slideBackground: background, defaultTextColor, skipPlaceholders: true,
        }),
      );
    }

    elements.push(
      ...parseShapeTree(findDescendant(slideDoc, "spTree"), {
        slideW: width, slideH: height, rels: slideRels, theme, clrMap, placeholders, txStyles, slideBackground: background, defaultTextColor,
      }),
    );

    const clickSteps = extractSlideClickStepsFromXml(slideDoc);
    if (clickSteps.length === 0) {
      slides.push({ index: slides.length, background, elements });
    } else {
      const expanded = expandElementsForClickSteps(elements, clickSteps);
      for (const stepElements of expanded) {
        slides.push({ index: slides.length, background, elements: stepElements });
      }
    }
  }

  const embeddedFonts: PptxEmbeddedFont[] = [];
  const embLst = child(presRoot, "embeddedFontLst");
  for (const emb of children(embLst, "embeddedFont")) {
    const typeface = child(emb, "font")?.attrs["typeface"];
    if (!typeface) continue;
    const variants: [string, boolean, boolean][] = [
      ["regular", false, false],
      ["bold", true, false],
      ["italic", false, true],
      ["boldItalic", true, true],
    ];
    for (const [tag, bold, italic] of variants) {
      const node = child(emb, tag);
      const rId = node?.attrs["r:id"] ?? node?.attrs["id"];
      const rel = rId ? presRels.get(rId) : undefined;
      if (rel) embeddedFonts.push({ typeface, mediaPath: rel.target, bold, italic });
    }
  }

  return { width, height, slides, embeddedFonts };
}

// ---------------------------------------------------------------------------
// Auto-numbering bullets & OOXML <p:timing> click-step animation expansion
// ---------------------------------------------------------------------------

function formatAutoBullet(type: string, n: number): string {
  const alphaLower = (k: number) => String.fromCharCode(97 + ((k - 1) % 26));
  const alphaUpper = (k: number) => String.fromCharCode(65 + ((k - 1) % 26));
  switch (type) {
    case "alphaLcPeriod": return `${alphaLower(n)}.`;
    case "alphaUcPeriod": return `${alphaUpper(n)}.`;
    case "alphaLcParenR": return `${alphaLower(n)})`;
    case "alphaUcParenR": return `${alphaUpper(n)})`;
    case "arabicParenR": return `${n})`;
    case "arabicPlain": return `${n}`;
    default: return `${n}.`;
  }
}

export interface PptxAnimTarget {
  spid: string;
  /** Inclusive 0-based paragraph range in <p:txBody>; absent means the whole shape. */
  paraStart?: number;
  paraEnd?: number;
}

export interface PptxClickStep {
  reveal: PptxAnimTarget[];
  hide: PptxAnimTarget[];
}

const MAX_CLICK_STEPS_PER_SLIDE = 30;

function collectSpTargets(node: XmlNode): PptxAnimTarget[] {
  const out: PptxAnimTarget[] = [];
  const seen = new Set<string>();
  const walk = (n: XmlNode) => {
    if (n.tag === "spTgt") {
      const spid = n.attrs["spid"];
      if (spid) {
        const txEl = child(n, "txEl");
        const pRg = child(txEl, "pRg");
        if (pRg && pRg.attrs["st"] !== undefined) {
          const st = Number(pRg.attrs["st"]);
          const end = Number(pRg.attrs["end"] ?? st);
          if (Number.isFinite(st) && Number.isFinite(end)) {
            const key = `${spid}:${st}-${end}`;
            if (!seen.has(key)) {
              seen.add(key);
              out.push({ spid, paraStart: st, paraEnd: Math.max(st, end) });
            }
          }
        } else {
          const key = `${spid}:*`;
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ spid });
          }
        }
      }
      return;
    }
    for (const c of n.children) walk(c);
  };
  walk(node);
  return out;
}

function findMainSeq(node: XmlNode | undefined): XmlNode | undefined {
  if (!node) return undefined;
  if (node.tag === "cTn" && node.attrs["nodeType"] === "mainSeq") return node;
  for (const c of node.children) {
    const hit = findMainSeq(c);
    if (hit) return hit;
  }
  return undefined;
}

function extractSlideClickStepsFromXml(slideDoc: XmlNode | undefined): PptxClickStep[] {
  const timing = findDescendant(slideDoc, "timing");
  if (!timing) return [];
  const mainSeq = findMainSeq(timing);
  const childLst = child(mainSeq, "childTnLst");
  if (!childLst) return [];

  const steps: PptxClickStep[] = [];
  let current: PptxClickStep | null = null;

  const pushTarget = (bucket: PptxAnimTarget[], t: PptxAnimTarget) => {
    const exists = bucket.some(
      (x) => x.spid === t.spid && x.paraStart === t.paraStart && x.paraEnd === t.paraEnd,
    );
    if (!exists) bucket.push(t);
  };

  const visitEffectPar = (par: XmlNode) => {
    const cTn = child(par, "cTn");
    const nodeType = cTn?.attrs["nodeType"];
    const presetClass = cTn?.attrs["presetClass"];

    if (nodeType === "clickEffect") {
      if (steps.length >= MAX_CLICK_STEPS_PER_SLIDE) return;
      current = { reveal: [], hide: [] };
      steps.push(current);
    }

    if (presetClass === "entr" || presetClass === "exit") {
      if (!current) {
        if (steps.length >= MAX_CLICK_STEPS_PER_SLIDE) return;
        current = { reveal: [], hide: [] };
        steps.push(current);
      }
      const targets = collectSpTargets(par);
      for (const t of targets) {
        if (presetClass === "entr") pushTarget(current.reveal, t);
        else pushTarget(current.hide, t);
      }
      return;
    }

    const inner = child(cTn, "childTnLst");
    if (inner) {
      for (const c of inner.children) {
        if (c.tag === "par") visitEffectPar(c);
      }
    }
  };

  for (const clickGroup of children(childLst, "par")) {
    // Each direct <p:par> child of mainSeq represents a click trigger group.
    const prevLen = steps.length;
    visitEffectPar(clickGroup);
    if (steps.length === prevLen) {
      // Fallback: handle direct <p:set> visibility toggles without presetClass.
      const sets = children(clickGroup, "set");
      void sets;
    }
  }

  return steps.filter((s) => s.reveal.length > 0 || s.hide.length > 0);
}

/** Public helper for inspecting click-reveal animation steps of a slide XML string. */
export function extractSlideClickStepsFromText(slideXml: string): PptxClickStep[] {
  return extractSlideClickStepsFromXml(parseXml(slideXml));
}

export interface PptxHiddenState {
  hiddenShapes: Set<string>;
  hiddenParas: Map<string, Set<number>>;
}

/** Computes the initial (Step 0) and per-click hidden states for a slide's click steps. */
export function computeClickStepStates(steps: PptxClickStep[]): PptxHiddenState[] {
  const hiddenShapes = new Set<string>();
  const hiddenParas = new Map<string, Set<number>>();

  const addHidden = (t: PptxAnimTarget) => {
    if (t.paraStart !== undefined && t.paraEnd !== undefined) {
      let set = hiddenParas.get(t.spid);
      if (!set) {
        set = new Set<number>();
        hiddenParas.set(t.spid, set);
      }
      for (let p = t.paraStart; p <= t.paraEnd; p++) set.add(p);
    } else {
      hiddenShapes.add(t.spid);
    }
  };

  const removeHidden = (t: PptxAnimTarget) => {
    if (t.paraStart !== undefined && t.paraEnd !== undefined) {
      const set = hiddenParas.get(t.spid);
      if (set) {
        for (let p = t.paraStart; p <= t.paraEnd; p++) set.delete(p);
        if (set.size === 0) hiddenParas.delete(t.spid);
      }
    } else {
      hiddenShapes.delete(t.spid);
    }
  };

  const cloneState = (): PptxHiddenState => ({
    hiddenShapes: new Set(hiddenShapes),
    hiddenParas: new Map([...hiddenParas.entries()].map(([k, v]) => [k, new Set(v)])),
  });

  // Everything revealed by an entrance animation starts hidden in Step 0.
  for (const step of steps) {
    for (const t of step.reveal) addHidden(t);
  }

  const states: PptxHiddenState[] = [cloneState()];
  for (const step of steps) {
    for (const t of step.reveal) removeHidden(t);
    for (const t of step.hide) addHidden(t);
    states.push(cloneState());
  }
  return states;
}

function expandElementsForClickSteps(elements: PptxElement[], steps: PptxClickStep[]): PptxElement[][] {
  const states = computeClickStepStates(steps);
  return states.map(({ hiddenShapes, hiddenParas }) => {
    const out: PptxElement[] = [];
    for (const el of elements) {
      if (el.spid && hiddenShapes.has(el.spid)) continue;
      if (el.kind === "shape" && el.spid && el.text) {
        const hp = hiddenParas.get(el.spid);
        if (hp && hp.size > 0) {
          out.push({
            ...el,
            text: {
              ...el.text,
              paragraphs: el.text.paragraphs.map((p) =>
                hp.has(p.origIndex) ? { ...p, hidden: true } : p,
              ),
            },
          });
          continue;
        }
      }
      out.push(el);
    }
    return out;
  });
}
