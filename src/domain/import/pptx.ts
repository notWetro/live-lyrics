// Pure offline PPTX (OOXML) parser. No DOM or Canvas dependency so it stays testable and portable.
// Parses slide dimensions, theme colors, slideMaster/slideLayout inheritance, backgrounds,
// shapes, grouped shapes, embedded images, tables, and styled text paragraphs/runs.

const EMU_PER_PX = 9525; // 914400 EMU/inch / 96 px/inch
const PT_TO_PX = 96 / 72;

export interface PptxGradientStop {
  pos: number; // 0..1
  color: string;
}

export type PptxFill =
  | { type: "none" }
  | { type: "solid"; color: string }
  | { type: "gradient"; angle: number; stops: PptxGradientStop[] }
  | { type: "image"; mediaPath: string; mimeType: string };

export interface PptxStroke {
  color: string;
  width: number; // px
}

export interface PptxTextRun {
  text: string;
  fontSize: number; // px
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  isBreak?: boolean;
}

export interface PptxParagraph {
  align: "left" | "center" | "right";
  bullet?: string;
  level: number;
  spaceBefore: number; // px
  spaceAfter: number; // px
  lineSpacing: number; // multiplier (e.g. 1.2)
  runs: PptxTextRun[];
}

export interface PptxTextBody {
  anchor: "top" | "middle" | "bottom";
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
  preset: string; // rect, roundRect, ellipse, triangle, line, etc.
  fill: PptxFill;
  stroke?: PptxStroke;
  text?: PptxTextBody;
}

export interface PptxImageElement extends PptxRect {
  kind: "image";
  mediaPath: string;
  mimeType: string;
  crop?: { l: number; t: number; r: number; b: number }; // 0..1 fractions
  alpha: number; // 0..1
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

export interface PptxDeck {
  width: number; // px at 96dpi (e.g. 1280 for 16:9 widescreen)
  height: number; // px at 96dpi (e.g. 720 for 16:9 widescreen)
  slides: PptxSlide[];
}

// ---------------------------------------------------------------------------
// Minimal pure XML tree parser (preserves exact whitespace in text nodes)
// ---------------------------------------------------------------------------

interface XmlNode {
  tag: string; // local name (namespace prefix stripped)
  attrs: Record<string, string>; // both full and local attr names stored lowercase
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
// Theme & OOXML color helpers
// ---------------------------------------------------------------------------

interface Theme {
  colors: Record<string, string>; // key -> 6-char hex without #
  majorFont: string;
  minorFont: string;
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
};

function parseTheme(zip: ZipIndex, path: string): Theme {
  const theme: Theme = {
    colors: { ...DEFAULT_THEME.colors },
    majorFont: DEFAULT_THEME.majorFont,
    minorFont: DEFAULT_THEME.minorFont,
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
  return theme;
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

function applyColorNode(node: XmlNode | undefined, theme: Theme, clrMap: Record<string, string>): string | undefined {
  if (!node) return undefined;
  let hex: string | undefined;
  if (node.tag === "srgbClr") {
    hex = node.attrs["val"];
  } else if (node.tag === "schemeClr") {
    const key = node.attrs["val"] ?? "";
    const mapped = clrMap[key] ?? key;
    hex = theme.colors[mapped] ?? theme.colors[key];
  } else if (node.tag === "sysClr") {
    hex = node.attrs["lastClr"] ?? (node.attrs["val"] === "windowText" ? "000000" : "ffffff");
  } else if (node.tag === "prstClr") {
    const presetMap: Record<string, string> = {
      black: "000000", white: "ffffff", red: "ff0000", green: "008000", blue: "0000ff",
      yellow: "ffff00", gray: "808080", grey: "808080", orange: "ffa500", purple: "800080",
    };
    hex = presetMap[(node.attrs["val"] ?? "").toLowerCase()];
  }
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;

  let r = parseInt(hex.slice(0, 2), 16);
  let g = parseInt(hex.slice(2, 4), 16);
  let b = parseInt(hex.slice(4, 6), 16);
  let alpha = 1;

  for (const mod of node.children) {
    const v = Number(mod.attrs["val"]);
    if (!Number.isFinite(v)) continue;
    const f = v / 100000;
    if (mod.tag === "alpha") {
      alpha = Math.max(0, Math.min(1, f));
    } else if (mod.tag === "tint") {
      r = clampByte(r * f + 255 * (1 - f));
      g = clampByte(g * f + 255 * (1 - f));
      b = clampByte(b * f + 255 * (1 - f));
    } else if (mod.tag === "shade") {
      r = clampByte(r * f);
      g = clampByte(g * f);
      b = clampByte(b * f);
    } else if (mod.tag === "lumMod" || mod.tag === "lumOff") {
      const [h, s, l] = rgbToHsl(r, g, b);
      const nl = mod.tag === "lumMod" ? Math.max(0, Math.min(1, l * f)) : Math.max(0, Math.min(1, l + f));
      [r, g, b] = hslToRgb(h, s, nl);
    }
  }

  if (alpha < 0.999) return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function parseColorIn(container: XmlNode | undefined, theme: Theme, clrMap: Record<string, string>): string | undefined {
  if (!container) return undefined;
  for (const tag of ["srgbClr", "schemeClr", "sysClr", "prstClr"]) {
    const hit = child(container, tag);
    if (hit) return applyColorNode(hit, theme, clrMap);
  }
  return undefined;
}

function parseFill(
  container: XmlNode | undefined,
  rels: Map<string, RelEntry>,
  theme: Theme,
  clrMap: Record<string, string>,
): PptxFill | undefined {
  if (!container) return undefined;
  if (child(container, "noFill")) return { type: "none" };
  const solid = child(container, "solidFill");
  if (solid) {
    const color = parseColorIn(solid, theme, clrMap);
    return color ? { type: "solid", color } : { type: "none" };
  }
  const grad = child(container, "gradFill");
  if (grad) {
    const gsLst = child(grad, "gsLst");
    const stops: PptxGradientStop[] = [];
    for (const gs of children(gsLst, "gs")) {
      const pos = Math.max(0, Math.min(1, (Number(gs.attrs["pos"]) || 0) / 100000));
      const color = parseColorIn(gs, theme, clrMap);
      if (color) stops.push({ pos, color });
    }
    stops.sort((a, b) => a.pos - b.pos);
    const lin = child(grad, "lin");
    const angle = ((Number(lin?.attrs["ang"]) || 0) / 60000) % 360;
    if (stops.length > 0) return { type: "gradient", angle, stops };
  }
  const blipFill = child(container, "blipFill");
  if (blipFill) {
    const blip = child(blipFill, "blip");
    const rId = blip?.attrs["r:embed"] ?? blip?.attrs["embed"];
    const rel = rId ? rels.get(rId) : undefined;
    if (rel) return { type: "image", mediaPath: rel.target, mimeType: mediaMime(rel.target) };
  }
  return undefined;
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
    const color = parseColorIn(bgRef, theme, clrMap);
    if (color) return { type: "solid", color };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Transform & placeholder inheritance
// ---------------------------------------------------------------------------

interface PlaceholderTemplate {
  key: string; // e.g. "type:title" or "idx:1"
  rect?: PptxRect;
  defaultFontSize?: number;
  defaultAlign?: "left" | "center" | "right";
  defaultColor?: string;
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

function collectPlaceholders(
  doc: XmlNode | undefined,
  theme: Theme,
  clrMap: Record<string, string>,
): Map<string, PlaceholderTemplate> {
  const map = new Map<string, PlaceholderTemplate>();
  const spTree = findDescendant(doc, "spTree");
  for (const sp of children(spTree, "sp")) {
    const ph = getPlaceholderInfo(sp);
    if (!ph) continue;
    const rect = parseXfrm(child(child(sp, "spPr"), "xfrm"));
    const txBody = child(sp, "txBody");
    const lstStyle = child(txBody, "lstStyle");
    const lvl1 = child(lstStyle, "lvl1pPr");
    const defRPr = child(lvl1, "defRPr");
    const sz = Number(defRPr?.attrs["sz"]);
    const defaultFontSize = Number.isFinite(sz) && sz > 0 ? (sz / 100) * PT_TO_PX : undefined;
    const defaultAlign = mapAlign(lvl1?.attrs["algn"]);
    const defaultColor = parseColorIn(child(defRPr, "solidFill"), theme, clrMap);
    const keys: string[] = [];
    if (ph.type && ph.idx) keys.push(`${ph.type}:${ph.idx}`);
    if (ph.type) keys.push(`type:${ph.type}`);
    if (ph.idx) keys.push(`idx:${ph.idx}`);
    for (const key of keys) {
      map.set(key, {
        key,
        ...(rect ? { rect } : {}),
        ...(defaultFontSize ? { defaultFontSize } : {}),
        ...(defaultAlign ? { defaultAlign } : {}),
        ...(defaultColor ? { defaultColor } : {}),
      });
    }
  }
  return map;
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

function resolveFontName(raw: string | undefined, theme: Theme): string {
  if (!raw || raw.startsWith("+mn")) return theme.minorFont;
  if (raw.startsWith("+mj")) return theme.majorFont;
  return raw;
}

function parseTextBody(
  txBody: XmlNode | undefined,
  theme: Theme,
  clrMap: Record<string, string>,
  defaults: { fontSize: number; align: "left" | "center" | "right"; color: string; isTitle?: boolean },
): PptxTextBody | undefined {
  if (!txBody) return undefined;
  const bodyPr = child(txBody, "bodyPr");
  const anchorRaw = bodyPr?.attrs["anchor"];
  const anchor: "top" | "middle" | "bottom" =
    anchorRaw === "ctr" ? "middle" : anchorRaw === "b" ? "bottom" : "top";
  const insets = {
    left: (Number(bodyPr?.attrs["lIns"]) || 91440) / EMU_PER_PX,
    right: (Number(bodyPr?.attrs["rIns"]) || 91440) / EMU_PER_PX,
    top: (Number(bodyPr?.attrs["tIns"]) || 45720) / EMU_PER_PX,
    bottom: (Number(bodyPr?.attrs["bIns"]) || 45720) / EMU_PER_PX,
  };

  const paragraphs: PptxParagraph[] = [];
  let autoNumIndex = 0;

  for (const p of children(txBody, "p")) {
    const pPr = child(p, "pPr");
    const level = Math.max(0, Number(pPr?.attrs["lvl"]) || 0);
    const align = mapAlign(pPr?.attrs["algn"]) ?? defaults.align;
    const defRPr = child(pPr, "defRPr");
    const pDefSz = Number(defRPr?.attrs["sz"]);
    const pFontSize = Number.isFinite(pDefSz) && pDefSz > 0 ? (pDefSz / 100) * PT_TO_PX : defaults.fontSize;
    const pColor = parseColorIn(child(defRPr, "solidFill"), theme, clrMap) ?? defaults.color;

    let bullet: string | undefined;
    if (!child(pPr, "buNone")) {
      const buChar = child(pPr, "buChar");
      const buAuto = child(pPr, "buAutoNum");
      if (buChar?.attrs["char"]) {
        bullet = buChar.attrs["char"];
        autoNumIndex = 0;
      } else if (buAuto) {
        autoNumIndex += 1;
        bullet = `${autoNumIndex}.`;
      } else {
        autoNumIndex = 0;
      }
    } else {
      autoNumIndex = 0;
    }

    const lnSpc = child(pPr, "lnSpc");
    const spcPct = Number(child(lnSpc, "spcPct")?.attrs["val"]);
    const lineSpacing = Number.isFinite(spcPct) && spcPct > 0 ? Math.max(0.9, Math.min(2.5, spcPct / 100000)) : 1.2;

    const spcBefPts = Number(child(child(pPr, "spcBef"), "spcPts")?.attrs["val"]);
    const spcAftPts = Number(child(child(pPr, "spcAft"), "spcPts")?.attrs["val"]);
    const spaceBefore = Number.isFinite(spcBefPts) ? (spcBefPts / 100) * PT_TO_PX : 0;
    const spaceAfter = Number.isFinite(spcAftPts) ? (spcAftPts / 100) * PT_TO_PX : pFontSize * 0.25;

    const runs: PptxTextRun[] = [];
    for (const node of p.children) {
      if (node.tag === "br") {
        runs.push({
          text: "",
          fontSize: pFontSize,
          fontFamily: defaults.isTitle ? theme.majorFont : theme.minorFont,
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
      const text = tNode?.text ?? "";
      if (!text) continue;
      const rPr = child(node, "rPr");
      const sz = Number(rPr?.attrs["sz"]);
      const fontSize = Number.isFinite(sz) && sz > 0 ? (sz / 100) * PT_TO_PX : pFontSize;
      const latin = child(rPr, "latin")?.attrs["typeface"] ?? child(defRPr, "latin")?.attrs["typeface"];
      const fontFamily = resolveFontName(latin, theme);
      const bold = rPr?.attrs["b"] === "1" || rPr?.attrs["b"] === "true" || defRPr?.attrs["b"] === "1";
      const italic = rPr?.attrs["i"] === "1" || rPr?.attrs["i"] === "true" || defRPr?.attrs["i"] === "1";
      const underline = Boolean(rPr?.attrs["u"] && rPr.attrs["u"] !== "none");
      const color = parseColorIn(child(rPr, "solidFill"), theme, clrMap) ?? pColor;
      runs.push({ text, fontSize, fontFamily, bold, italic, underline, color });
    }

    if (runs.length > 0 || paragraphs.length > 0) {
      paragraphs.push({
        align,
        ...(bullet && runs.length > 0 ? { bullet } : {}),
        level,
        spaceBefore,
        spaceAfter,
        lineSpacing,
        runs,
      });
    }
  }

  // Drop trailing empty paragraphs
  while (paragraphs.length > 0 && paragraphs[paragraphs.length - 1]!.runs.length === 0) {
    paragraphs.pop();
  }
  if (paragraphs.length === 0) return undefined;
  return { anchor, insets, paragraphs };
}

interface ParseContext {
  slideW: number;
  slideH: number;
  rels: Map<string, RelEntry>;
  theme: Theme;
  clrMap: Record<string, string>;
  placeholders: Map<string, PlaceholderTemplate>;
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
      out.push({
        kind: "image",
        ...rect,
        mediaPath: rel.target,
        mimeType: mediaMime(rel.target),
        ...(crop ? { crop } : {}),
        alpha,
      });
      continue;
    }

    if (node.tag === "sp" || node.tag === "cxnSp") {
      const ph = getPlaceholderInfo(node);
      if (ctx.skipPlaceholders && ph) continue;
      // Skip non-content footer/slideNum/date placeholders from layouts/slides when empty
      const spPr = child(node, "spPr");
      const phTemplate = ph
        ? (ph.type && ph.idx ? ctx.placeholders.get(`${ph.type}:${ph.idx}`) : undefined)
          ?? (ph.type ? ctx.placeholders.get(`type:${ph.type}`) : undefined)
          ?? (ph.idx ? ctx.placeholders.get(`idx:${ph.idx}`) : undefined)
        : undefined;
      const rawRect = parseXfrm(child(spPr, "xfrm")) ?? phTemplate?.rect ?? (ph ? defaultPlaceholderRect(ph.type, ctx.slideW, ctx.slideH) : undefined);
      if (!rawRect || (rawRect.w <= 0 && rawRect.h <= 0)) continue;
      const rect = mapGroupRect(rawRect, groupTransform);
      const preset = child(spPr, "prstGeom")?.attrs["prst"] ?? (node.tag === "cxnSp" ? "line" : "rect");

      // Fill: explicit spPr fill, else p:style fillRef (when idx > 0)
      let fill: PptxFill = parseFill(spPr, ctx.rels, ctx.theme, ctx.clrMap) ?? { type: "none" };
      if (fill.type === "none" && !child(spPr, "noFill")) {
        const styleFillRef = child(child(node, "style"), "fillRef");
        if (styleFillRef && Number(styleFillRef.attrs["idx"]) > 0) {
          const refColor = parseColorIn(styleFillRef, ctx.theme, ctx.clrMap);
          if (refColor) fill = { type: "solid", color: refColor };
        }
      }

      // Stroke
      let stroke: PptxStroke | undefined;
      const ln = child(spPr, "ln");
      if (ln && !child(ln, "noFill")) {
        const lnColor = parseColorIn(child(ln, "solidFill"), ctx.theme, ctx.clrMap);
        if (lnColor) {
          stroke = { color: lnColor, width: Math.max(1, (Number(ln.attrs["w"]) || 12700) / EMU_PER_PX) };
        }
      }

      const isTitle = ph?.type === "title" || ph?.type === "ctrTitle";
      const shapeDark = fill.type === "solid" ? isDarkBackground(fill) : false;
      const defaultColor =
        phTemplate?.defaultColor
        ?? (fill.type === "solid" ? (shapeDark ? "#ffffff" : "#111111") : ctx.defaultTextColor);
      const defaultAlign = phTemplate?.defaultAlign ?? (ph?.type === "ctrTitle" || ph?.type === "subTitle" ? "center" : "left");
      const defaultFontSize = phTemplate?.defaultFontSize ?? (ph ? defaultPlaceholderFontPx(ph.type) : 18 * PT_TO_PX);

      const text = parseTextBody(child(node, "txBody"), ctx.theme, ctx.clrMap, {
        fontSize: defaultFontSize,
        align: defaultAlign,
        color: defaultColor,
        isTitle,
      });

      if (fill.type === "none" && !stroke && !text) continue;
      out.push({
        kind: "shape",
        ...rect,
        preset,
        fill,
        ...(stroke ? { stroke } : {}),
        ...(text ? { text } : {}),
      });
      continue;
    }

    if (node.tag === "graphicFrame") {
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
          }) ?? { anchor: "middle", insets: { left: 8, right: 8, top: 6, bottom: 6 }, paragraphs: [] };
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
      out.push({ kind: "table", ...rect, colWidths, rowHeights, cells });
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

  // Cache parsed themes, masters, and layouts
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

    const clrMapNode = findDescendant(masterDoc, "clrMap");
    const clrMap: Record<string, string> = clrMapNode ? { ...clrMapNode.attrs } : {};

    // Background inheritance: slide -> layout -> master -> theme bg1
    const background: PptxFill =
      parseBackground(slideDoc, slideRels, theme, clrMap)
      ?? parseBackground(layoutDoc, layoutRels, theme, clrMap)
      ?? parseBackground(masterDoc, masterRels, theme, clrMap)
      ?? { type: "solid", color: `#${theme.colors["bg1"] ?? "ffffff"}` };

    const defaultTextColor = isDarkBackground(background)
      ? `#${theme.colors["lt1"] ?? "ffffff"}`
      : `#${theme.colors["dk1"] ?? "111111"}`;

    // Placeholder geometry inheritance: master -> layout (layout overrides master)
    const placeholders = new Map<string, PlaceholderTemplate>();
    for (const [k, v] of collectPlaceholders(masterDoc, theme, clrMap)) placeholders.set(k, v);
    for (const [k, v] of collectPlaceholders(layoutDoc, theme, clrMap)) placeholders.set(k, { ...placeholders.get(k), ...v });

    const slideRoot = child(slideDoc, "sld");
    const showMasterSp = slideRoot?.attrs["showMasterSp"] !== "0" && slideRoot?.attrs["showMasterSp"] !== "false";

    const elements: PptxElement[] = [];
    if (showMasterSp) {
      elements.push(
        ...parseShapeTree(findDescendant(masterDoc, "spTree"), {
          slideW: width, slideH: height, rels: masterRels, theme, clrMap, placeholders, defaultTextColor, skipPlaceholders: true,
        }),
        ...parseShapeTree(findDescendant(layoutDoc, "spTree"), {
          slideW: width, slideH: height, rels: layoutRels, theme, clrMap, placeholders, defaultTextColor, skipPlaceholders: true,
        }),
      );
    }

    elements.push(
      ...parseShapeTree(findDescendant(slideDoc, "spTree"), {
        slideW: width, slideH: height, rels: slideRels, theme, clrMap, placeholders, defaultTextColor,
      }),
    );

    slides.push({ index: i, background, elements });
  }

  return { width, height, slides };
}
