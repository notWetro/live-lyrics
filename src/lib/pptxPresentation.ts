import { unzipSync, zipSync } from "fflate";
import {
  parsePptx,
  type PptxCustomPath,
  type PptxEmbeddedFont,
  type PptxFill,
  type PptxImageEffects,
  type PptxImageElement,
  type PptxRect,
  type PptxShapeElement,
  type PptxTableElement,
  type PptxTextBody,
  type PptxTextRun,
} from "@/domain/import/pptx";
import { expandPptxClickStepsFiles } from "@/domain/import/pptxSteps";
import type { PresentationPage } from "@/domain/types";
import { services } from "@/services";
import { useLibrary } from "@/state/library";

const WIDTH = 1920;
const HEIGHT = 1080;

function lookupFile(files: Record<string, Uint8Array>, path: string): Uint8Array | undefined {
  const norm = path.replace(/^\/+/, "").toLowerCase();
  for (const key of Object.keys(files)) {
    if (key.replace(/^\/+/, "").toLowerCase() === norm) return files[key];
  }
  return undefined;
}

type DrawableImage = HTMLImageElement | HTMLCanvasElement;

function applyImageEffects(img: HTMLImageElement, effects: PptxImageEffects): HTMLCanvasElement {
  const w = Math.max(1, img.naturalWidth);
  const h = Math.max(1, img.naturalHeight);
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const ctx = off.getContext("2d");
  if (!ctx) return off;
  ctx.drawImage(img, 0, 0, w, h);

  const b = effects.bright ?? 0;
  const c = effects.contrast ?? 0;
  const factor = c < 0 ? 1 + c : c >= 0.999 ? 1000 : 1 / (1 - c);
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    let v = i / 255;
    if (c !== 0) v = (v - 0.5) * factor + 0.5;
    if (b !== 0) v += b * 0.5;
    lut[i] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }

  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    let r = lut[px[i]!]!;
    let g = lut[px[i + 1]!]!;
    let bl = lut[px[i + 2]!]!;
    if (effects.grayscale) {
      const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * bl);
      r = g = bl = gray;
    }
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = bl;
  }
  ctx.putImageData(data, 0, 0);
  return off;
}

class ImageLoader {
  private rawCache = new Map<string, HTMLImageElement | null>();
  private processedCache = new Map<string, DrawableImage | null>();
  private urls: string[] = [];

  constructor(private files: Record<string, Uint8Array>) {}

  private async getRaw(mediaPath: string, mimeType: string): Promise<HTMLImageElement | null> {
    const key = mediaPath.toLowerCase();
    if (this.rawCache.has(key)) return this.rawCache.get(key) ?? null;
    const bytes = lookupFile(this.files, mediaPath);
    if (!bytes) {
      this.rawCache.set(key, null);
      return null;
    }
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const url = URL.createObjectURL(new Blob([copy], { type: mimeType }));
    this.urls.push(url);
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = url;
    });
    this.rawCache.set(key, img);
    return img;
  }

  async get(mediaPath: string, mimeType: string, effects?: PptxImageEffects): Promise<DrawableImage | null> {
    const raw = await this.getRaw(mediaPath, mimeType);
    if (!raw || !effects) return raw;
    const key = `${mediaPath.toLowerCase()}|${effects.bright ?? 0}|${effects.contrast ?? 0}|${effects.grayscale ? 1 : 0}`;
    if (this.processedCache.has(key)) return this.processedCache.get(key) ?? null;
    const processed = applyImageEffects(raw, effects);
    this.processedCache.set(key, processed);
    return processed;
  }

  dispose() {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls = [];
    this.rawCache.clear();
    this.processedCache.clear();
  }
}

function makeGradient(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: "linear" | "radial",
  angleDeg: number,
  stops: { pos: number; color: string }[],
): CanvasGradient {
  const cx = x + w / 2;
  const cy = y + h / 2;
  let grad: CanvasGradient;
  if (kind === "radial") {
    const r = Math.hypot(w, h) / 2;
    grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, r));
  } else {
    const rad = (angleDeg * Math.PI) / 180;
    const halfLen = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2;
    const dx = Math.cos(rad) * halfLen;
    const dy = Math.sin(rad) * halfLen;
    grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  }
  for (const s of stops) grad.addColorStop(s.pos, s.color);
  return grad;
}

function imageDims(img: DrawableImage): { nw: number; nh: number } {
  return img instanceof HTMLImageElement
    ? { nw: img.naturalWidth, nh: img.naturalHeight }
    : { nw: img.width, nh: img.height };
}

function drawFillImage(
  ctx: CanvasRenderingContext2D,
  img: DrawableImage,
  x: number,
  y: number,
  w: number,
  h: number,
  crop?: { l: number; t: number; r: number; b: number },
) {
  ctx.save();
  ctx.clip();
  const { nw, nh } = imageDims(img);
  if (crop && (crop.l || crop.t || crop.r || crop.b)) {
    const sx = crop.l * nw;
    const sy = crop.t * nh;
    const sw = Math.max(1, nw * (1 - crop.l - crop.r));
    const sh = Math.max(1, nh * (1 - crop.t - crop.b));
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  } else {
    // Cover-fit preserving aspect ratio without distortion
    const scale = Math.max(w / nw, h / nh);
    const dw = nw * scale;
    const dh = nh * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  ctx.restore();
}

async function applyFill(
  ctx: CanvasRenderingContext2D,
  fill: PptxFill,
  x: number,
  y: number,
  w: number,
  h: number,
  images: ImageLoader,
): Promise<boolean> {
  if (fill.type === "none") return false;
  if (fill.type === "solid") {
    ctx.fillStyle = fill.color;
    return true;
  }
  if (fill.type === "gradient" && fill.stops.length > 0) {
    ctx.fillStyle = makeGradient(ctx, x, y, w, h, fill.kind, fill.angle, fill.stops);
    return true;
  }
  if (fill.type === "image") {
    const img = await images.get(fill.mediaPath, fill.mimeType, fill.effects);
    if (!img) return false;
    drawFillImage(ctx, img, x, y, w, h, fill.crop);
    return false; // Already drawn inside clip
  }
  return false;
}

function buildCustomPaths(ctx: CanvasRenderingContext2D, paths: PptxCustomPath[], x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  for (const p of paths) {
    const sx = w / (p.w || 1);
    const sy = h / (p.h || 1);
    for (const c of p.cmds) {
      if (c.op === "M") ctx.moveTo(x + c.x * sx, y + c.y * sy);
      else if (c.op === "L") ctx.lineTo(x + c.x * sx, y + c.y * sy);
      else if (c.op === "C") ctx.bezierCurveTo(x + c.x1 * sx, y + c.y1 * sy, x + c.x2 * sx, y + c.y2 * sy, x + c.x * sx, y + c.y * sy);
      else if (c.op === "Q") ctx.quadraticCurveTo(x + c.x1 * sx, y + c.y1 * sy, x + c.x * sx, y + c.y * sy);
      else if (c.op === "Z") ctx.closePath();
    }
  }
}

function buildShapePath(
  ctx: CanvasRenderingContext2D,
  preset: string,
  x: number,
  y: number,
  w: number,
  h: number,
  customPaths?: PptxCustomPath[],
) {
  if (customPaths && customPaths.length > 0) {
    buildCustomPaths(ctx, customPaths, x, y, w, h);
    return;
  }
  ctx.beginPath();
  if (preset === "ellipse" || preset === "oval") {
    ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2);
  } else if (preset === "roundRect" || preset === "round1Rect" || preset === "round2SameRect") {
    const r = Math.min(Math.abs(w), Math.abs(h)) * 0.12;
    ctx.roundRect(x, y, w, h, r);
  } else if (preset === "triangle" || preset === "isoscelesTriangle") {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else if (preset === "rtTriangle") {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else if (preset === "diamond") {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
  } else if (preset === "parallelogram") {
    const skew = w * 0.2;
    ctx.moveTo(x + skew, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - skew, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else if (preset === "trapezoid") {
    const inset = w * 0.18;
    ctx.moveTo(x + inset, y);
    ctx.lineTo(x + w - inset, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else if (preset === "chevron") {
    const tip = Math.min(w * 0.25, h * 0.5);
    ctx.moveTo(x, y);
    ctx.lineTo(x + w - tip, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w - tip, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + tip, y + h / 2);
    ctx.closePath();
  } else if (preset === "rightArrow") {
    const head = Math.min(w * 0.35, h * 0.6);
    const barY = h * 0.25;
    ctx.moveTo(x, y + barY);
    ctx.lineTo(x + w - head, y + barY);
    ctx.lineTo(x + w - head, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w - head, y + h);
    ctx.lineTo(x + w - head, y + h - barY);
    ctx.lineTo(x, y + h - barY);
    ctx.closePath();
  } else if (preset === "leftArrow") {
    const head = Math.min(w * 0.35, h * 0.6);
    const barY = h * 0.25;
    ctx.moveTo(x + w, y + barY);
    ctx.lineTo(x + head, y + barY);
    ctx.lineTo(x + head, y);
    ctx.lineTo(x, y + h / 2);
    ctx.lineTo(x + head, y + h);
    ctx.lineTo(x + head, y + h - barY);
    ctx.lineTo(x + w, y + h - barY);
    ctx.closePath();
  } else if (preset === "line" || preset === "straightConnector1") {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function withRectTransform(ctx: CanvasRenderingContext2D, rect: PptxRect, draw: (lx: number, ly: number) => void) {
  if (!rect.rotation && !rect.flipH && !rect.flipV) {
    draw(rect.x, rect.y);
    return;
  }
  ctx.save();
  ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
  if (rect.rotation) ctx.rotate((rect.rotation * Math.PI) / 180);
  if (rect.flipH || rect.flipV) ctx.scale(rect.flipH ? -1 : 1, rect.flipV ? -1 : 1);
  draw(-rect.w / 2, -rect.h / 2);
  ctx.restore();
}

const FONT_FALLBACKS: Record<string, string> = {
  // Handwriting / casual script fonts (Windows -> macOS/cross-platform equivalents)
  "mv boli": '"Noteworthy", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", cursive',
  "segoe print": '"Noteworthy", "Bradley Hand", "Chalkboard SE", cursive',
  "ink free": '"Bradley Hand", "Noteworthy", cursive',
  "kristen itc": '"Chalkboard SE", "Comic Sans MS", "Noteworthy", cursive',
  "comic sans ms": '"Chalkboard SE", "Marker Felt", cursive',
  "segoe script": '"Brush Script MT", "Snell Roundhand", "Apple Chancery", cursive',
  "lucida handwriting": '"Apple Chancery", "Snell Roundhand", "Brush Script MT", cursive',
  "brush script mt": '"Snell Roundhand", "Apple Chancery", cursive',
  "freestyle script": '"Snell Roundhand", "Brush Script MT", cursive',
  "bradley hand itc": '"Bradley Hand", "Noteworthy", cursive',
  // Serif fonts
  "cambria": '"Merriweather", Georgia, "Times New Roman", serif',
  "times new roman": 'Georgia, "Merriweather", serif',
  "palatino linotype": '"Palatino", Georgia, serif',
  "book antiqua": '"Palatino", Georgia, serif',
  "constantia": 'Georgia, "Merriweather", serif',
  "garamond": 'Georgia, "Merriweather", serif',
  // Monospace fonts
  "consolas": '"SF Mono", Menlo, Monaco, "Courier New", monospace',
  "lucida console": '"SF Mono", Menlo, "Courier New", monospace',
  "courier new": '"SF Mono", Menlo, monospace',
};

function fontStackFor(run: PptxTextRun): string {
  const family = run.fontFamily || "Inter Variable";
  const key = family.trim().toLowerCase();
  const mapped = FONT_FALLBACKS[key];
  if (mapped) return `"${family}", ${mapped}`;

  // Use OOXML PANOSE (first byte 03 = Script/Handwritten, 04 = Decorative) or pitchFamily high nibble
  const panoseFamily = run.panose && run.panose.length >= 2 ? run.panose.slice(0, 2) : "";
  const pitchHigh = run.pitchFamily !== undefined ? run.pitchFamily & 0xf0 : 0;
  if (panoseFamily === "03" || pitchHigh === 0x40 || /script|hand|brush|boli|chalk|comic|marker/i.test(key)) {
    return `"${family}", "Noteworthy", "Bradley Hand", "Chalkboard SE", cursive`;
  }
  if (pitchHigh === 0x10 || /serif|times|garamond|palatino|georgia|cambria/i.test(key)) {
    return `"${family}", "Merriweather", Georgia, serif`;
  }
  if (pitchHigh === 0x30 || /mono|courier|consolas|code/i.test(key)) {
    return `"${family}", "SF Mono", Menlo, monospace`;
  }
  return `"${family}", "Inter Variable", system-ui, sans-serif`;
}

function setRunFont(ctx: CanvasRenderingContext2D, run: PptxTextRun) {
  const style = run.italic ? "italic " : "";
  const weight = run.bold ? "700 " : "400 ";
  ctx.font = `${style}${weight}${Math.max(8, run.fontSize)}px ${fontStackFor(run)}`;
}

/** De-obfuscates ODTTF (.odttf) embedded fonts when a GUID is present in the filename. */
function deobfuscateFontBytes(mediaPath: string, bytes: Uint8Array): Uint8Array {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  // Check for standard TTF/OTF/WOFF magic first — if already plain, return as-is.
  const magic = (copy[0] ?? 0) << 24 | (copy[1] ?? 0) << 16 | (copy[2] ?? 0) << 8 | (copy[3] ?? 0);
  if (magic === 0x00010000 || magic === 0x4f54544f || magic === 0x74727565 || magic === 0x774f4646) return copy;
  const guidMatch = /([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})/i.exec(mediaPath);
  if (!guidMatch || copy.length < 32) return copy;
  const hex = `${guidMatch[1]}${guidMatch[2]}${guidMatch[3]}${guidMatch[4]}${guidMatch[5]}`;
  const key = new Uint8Array(16);
  for (let i = 0; i < 16; i++) key[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  for (let i = 0; i < 16; i++) {
    copy[i] = copy[i]! ^ key[15 - i]!;
    copy[i + 16] = copy[i + 16]! ^ key[15 - i]!;
  }
  return copy;
}

async function loadEmbeddedFonts(
  files: Record<string, Uint8Array>,
  fonts: PptxEmbeddedFont[],
): Promise<FontFace[]> {
  if (typeof FontFace === "undefined" || typeof document === "undefined" || fonts.length === 0) return [];
  const loaded: FontFace[] = [];
  for (const f of fonts) {
    const raw = lookupFile(files, f.mediaPath);
    if (!raw || raw.byteLength < 32) continue;
    try {
      const data = deobfuscateFontBytes(f.mediaPath, raw);
      const buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
      const face = new FontFace(f.typeface, buf, {
        weight: f.bold ? "700" : "400",
        style: f.italic ? "italic" : "normal",
      });
      await face.load();
      document.fonts.add(face);
      loaded.push(face);
    } catch { /* Ignore incompatible embedded font formats (e.g. legacy EOT). */ }
  }
  return loaded;
}

interface LayoutLine {
  runs: { run: PptxTextRun; text: string; width: number }[];
  width: number;
  maxFont: number;
  lineHeight: number;
  align: "left" | "center" | "right";
  /** Left margin of text runs on this line (px). */
  indent: number;
  /** Optional hanging bullet drawn on the first line of a bulleted paragraph. */
  bullet?: { text: string; xOffset: number; run: PptxTextRun };
  extraBefore: number;
  hidden?: boolean;
}

function layoutTextBody(ctx: CanvasRenderingContext2D, body: PptxTextBody, boxW: number): LayoutLine[] {
  const lines: LayoutLine[] = [];
  const innerW = Math.max(24, boxW - body.insets.left - body.insets.right);

  body.paragraphs.forEach((p, pIdx) => {
    const textMargin = Math.max(0, p.marginLeft);
    const firstLineIndent = p.bullet ? textMargin : Math.max(0, textMargin + p.hangingIndent);
    const bulletX = Math.max(0, textMargin + p.hangingIndent);
    const availW = Math.max(24, innerW - textMargin);

    if (p.runs.length === 0) {
      lines.push({
        runs: [],
        width: 0,
        maxFont: 16,
        lineHeight: 16 * p.lineSpacing,
        align: p.align,
        indent: textMargin,
        extraBefore: pIdx > 0 ? p.spaceBefore : 0,
        ...(p.hidden ? { hidden: true } : {}),
      });
      return;
    }

    const firstVisibleRun = p.runs.find((r) => !r.isBreak) ?? p.runs[0];
    const bulletSpec =
      p.bullet && firstVisibleRun
        ? {
            text: p.bullet,
            xOffset: bulletX,
            run: {
              ...firstVisibleRun,
              underline: false,
              bold: false,
              italic: false,
              ...(p.bulletColor ? { color: p.bulletColor } : {}),
              ...(p.bulletFont ? { fontFamily: p.bulletFont } : {}),
              ...(p.bulletSizePct ? { fontSize: firstVisibleRun.fontSize * p.bulletSizePct } : {}),
            },
          }
        : undefined;

    // Flatten runs into wrappable tokens (words + whitespace) while preserving run styling
    const tokens: { run: PptxTextRun; text: string; isBreak?: boolean }[] = [];
    for (const run of p.runs) {
      if (run.isBreak) {
        tokens.push({ run, text: "", isBreak: true });
        continue;
      }
      const parts = run.text.match(/\S+|\s+/g) ?? [run.text];
      for (const part of parts) tokens.push({ run, text: part });
    }

    let cur: { run: PptxTextRun; text: string; width: number }[] = [];
    let curW = 0;
    let curMaxFont = firstVisibleRun?.fontSize ?? 20;
    let firstLineOfPara = true;

    const pushLine = () => {
      // Trim trailing whitespace token width for cleaner centering/right-alignment
      while (cur.length > 0 && /^\s+$/.test(cur[cur.length - 1]!.text)) {
        curW -= cur.pop()!.width;
      }
      const lineIndent = firstLineOfPara ? firstLineIndent : textMargin;
      lines.push({
        runs: cur,
        width: Math.max(0, curW),
        maxFont: curMaxFont,
        lineHeight: curMaxFont * p.lineSpacing,
        align: p.align,
        indent: lineIndent,
        ...(firstLineOfPara && bulletSpec ? { bullet: bulletSpec } : {}),
        extraBefore: firstLineOfPara && pIdx > 0 ? p.spaceBefore : 0,
        ...(p.hidden ? { hidden: true } : {}),
      });
      cur = [];
      curW = 0;
      curMaxFont = firstVisibleRun?.fontSize ?? 20;
      firstLineOfPara = false;
    };

    for (const tok of tokens) {
      if (tok.isBreak) {
        pushLine();
        continue;
      }
      setRunFont(ctx, tok.run);
      const w = ctx.measureText(tok.text).width;
      const isSpace = /^\s+$/.test(tok.text);
      if (cur.length === 0 && isSpace) continue;
      const lineAvailW = firstLineOfPara ? Math.max(24, innerW - firstLineIndent) : availW;
      if (body.wrap && cur.length > 0 && !isSpace && curW + w > lineAvailW) {
        pushLine();
      }
      cur.push({ run: tok.run, text: tok.text, width: w });
      curW += w;
      if (tok.run.fontSize > curMaxFont) curMaxFont = tok.run.fontSize;
    }
    if (cur.length > 0 || firstLineOfPara) pushLine();

    // Add paragraph spaceAfter on the next paragraph via synthetic spacing on last line
    const last = lines[lines.length - 1];
    if (last && pIdx < body.paragraphs.length - 1) {
      last.lineHeight += p.spaceAfter;
    }
  });

  return lines;
}

function drawTextBody(ctx: CanvasRenderingContext2D, body: PptxTextBody, x: number, y: number, w: number, h: number) {
  const lines = layoutTextBody(ctx, body, w);
  if (lines.length === 0) return;

  const totalH = lines.reduce((sum, l) => sum + l.extraBefore + l.lineHeight, 0);
  const innerW = Math.max(24, w - body.insets.left - body.insets.right);
  const innerH = Math.max(16, h - body.insets.top - body.insets.bottom);

  let cursorY = y + body.insets.top;
  if (body.anchor === "middle") cursorY += Math.max(0, (innerH - totalH) / 2);
  else if (body.anchor === "bottom") cursorY += Math.max(0, innerH - totalH);

  ctx.textBaseline = "alphabetic";
  for (const line of lines) {
    cursorY += line.extraBefore;
    if (!line.hidden) {
      const availW = Math.max(24, innerW - line.indent);
      let cursorX = x + body.insets.left + line.indent;
      if (line.align === "center") cursorX += (availW - line.width) / 2;
      else if (line.align === "right") cursorX += availW - line.width;

      const baselineY = cursorY + line.maxFont * 0.92;
      if (line.bullet) {
        setRunFont(ctx, line.bullet.run);
        ctx.fillStyle = line.bullet.run.color;
        const bx =
          line.align === "left"
            ? x + body.insets.left + line.bullet.xOffset
            : cursorX - Math.max(14, line.indent - line.bullet.xOffset);
        ctx.fillText(line.bullet.text, bx, baselineY);
      }
      for (const seg of line.runs) {
        setRunFont(ctx, seg.run);
        ctx.fillStyle = seg.run.color;
        ctx.fillText(seg.text, cursorX, baselineY);
        if (seg.run.underline) {
          ctx.fillRect(cursorX, baselineY + Math.max(1, seg.run.fontSize * 0.08), seg.width, Math.max(1, seg.run.fontSize * 0.06));
        }
        cursorX += seg.width;
      }
    }
    cursorY += line.lineHeight;
  }
}

async function drawShape(ctx: CanvasRenderingContext2D, el: PptxShapeElement, images: ImageLoader) {
  let fillDone = false;
  const fillImg = el.fill.type === "image" ? await images.get(el.fill.mediaPath, el.fill.mimeType, el.fill.effects) : null;

  withRectTransform(ctx, el, (lx, ly) => {
    const isLine = el.preset === "line" || el.preset === "straightConnector1";
    buildShapePath(ctx, el.preset, lx, ly, el.w, el.h, el.customPaths);

    if (!isLine) {
      if (el.fill.type === "solid") {
        ctx.fillStyle = el.fill.color;
        ctx.fill();
        fillDone = true;
      } else if (el.fill.type === "gradient" && el.fill.stops.length > 0) {
        ctx.fillStyle = makeGradient(ctx, lx, ly, el.w, el.h, el.fill.kind, el.fill.angle, el.fill.stops);
        ctx.fill();
        fillDone = true;
      } else if (fillImg && el.fill.type === "image") {
        drawFillImage(ctx, fillImg, lx, ly, el.w, el.h, el.fill.crop);
        fillDone = true;
      }
    }

    if (el.stroke) {
      ctx.strokeStyle = el.stroke.color;
      ctx.lineWidth = el.stroke.width;
      ctx.stroke();
    }

    if (el.text) {
      drawTextBody(ctx, el.text, lx, ly, el.w, el.h);
    }
  });
  void fillDone;
}

async function drawImage(ctx: CanvasRenderingContext2D, el: PptxImageElement, images: ImageLoader) {
  const img = await images.get(el.mediaPath, el.mimeType, el.effects);
  if (!img) return;
  withRectTransform(ctx, el, (lx, ly) => {
    ctx.save();
    if (el.alpha < 0.999) ctx.globalAlpha = el.alpha;
    const { nw, nh } = imageDims(img);
    const sx = (el.crop?.l ?? 0) * nw;
    const sy = (el.crop?.t ?? 0) * nh;
    const sw = Math.max(1, nw * (1 - (el.crop?.l ?? 0) - (el.crop?.r ?? 0)));
    const sh = Math.max(1, nh * (1 - (el.crop?.t ?? 0) - (el.crop?.b ?? 0)));
    ctx.drawImage(img, sx, sy, sw, sh, lx, ly, el.w, el.h);
    ctx.restore();
  });
}

async function drawTable(ctx: CanvasRenderingContext2D, el: PptxTableElement, images: ImageLoader) {
  const sumW = el.colWidths.reduce((a, b) => a + b, 0) || el.w;
  const colScale = el.w > 0 && sumW > 0 ? el.w / sumW : 1;
  const colX: number[] = [];
  let cx = el.x;
  for (const w of el.colWidths) {
    colX.push(cx);
    cx += w * colScale;
  }
  const rowY: number[] = [];
  let cy = el.y;
  for (const h of el.rowHeights) {
    rowY.push(cy);
    cy += h;
  }

  for (const cell of el.cells) {
    const x = colX[cell.col] ?? el.x;
    const y = rowY[cell.row] ?? el.y;
    let cw = 0;
    for (let c = cell.col; c < cell.col + cell.colSpan; c++) cw += (el.colWidths[c] ?? 0) * colScale;
    let ch = 0;
    for (let r = cell.row; r < cell.row + cell.rowSpan; r++) ch += el.rowHeights[r] ?? 0;

    ctx.beginPath();
    ctx.rect(x, y, cw, ch);
    if (await applyFill(ctx, cell.fill, x, y, cw, ch, images)) {
      ctx.fill();
    }
    if (cell.borderColor) {
      ctx.strokeStyle = cell.borderColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, cw, ch);
    }
    drawTextBody(ctx, cell.text, x, y, cw, ch);
  }
}

/**
 * Renders a .pptx presentation into 1920x1080 JPEG slides completely offline:
 * - Option B (primary on desktop when installed): expands `<p:timing>` click-reveal steps into
 *   individual slides, converts via locally installed Microsoft PowerPoint or LibreOffice to a
 *   pixel-exact PDF, and renders each page through our offline PDF renderer.
 * - Option C (automatic fallback & browser mode): built-in pure-TypeScript OOXML parser +
 *   Canvas renderer with hanging bullets, embedded fonts, and click-reveal step slides.
 */
export async function renderPptxPresentation(
  data: ArrayBuffer,
  onProgress?: (done: number, total: number) => void,
): Promise<PresentationPage[]> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(data));
  } catch {
    throw new Error("Could not unpack this .pptx file. Is it a valid PowerPoint presentation?");
  }

  // Option B: Try locally installed PowerPoint / LibreOffice when enabled and available.
  const mode = useLibrary.getState().settings.general.pptxImportMode ?? "auto";
  if (mode !== "builtin" && services.office?.native) {
    try {
      const converter = await services.office.detectConverter();
      if (converter) {
        let payload: ArrayBuffer = data;
        try {
          const expanded = expandPptxClickStepsFiles(files);
          if (expanded) {
            const zipped = zipSync(expanded, { level: 1 });
            payload = zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength) as ArrayBuffer;
          }
        } catch {
          // If step expansion fails on an unusual PPTX structure, still convert the original file.
          payload = data;
        }
        const pdfData = await services.office.convertPptxToPdf(payload);
        const { renderPdfPresentation } = await import("./pdfPresentation");
        const pdfPages = await renderPdfPresentation(pdfData, onProgress);
        if (pdfPages.length > 0) return pdfPages;
      }
    } catch {
      // Fall back transparently to the built-in offline PPTX Canvas renderer (Option C).
    }
  }

  // Option C: Built-in offline PPTX Canvas renderer (zero external dependencies).
  const deck = parsePptx(files);
  const images = new ImageLoader(files);
  const loadedFonts = await loadEmbeddedFonts(files, deck.embeddedFonts);
  const pages: PresentationPage[] = [];

  try {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not render this PowerPoint presentation on this computer.");

    const scale = Math.min(WIDTH / deck.width, HEIGHT / deck.height);
    const drawW = deck.width * scale;
    const drawH = deck.height * scale;
    const offsetX = (WIDTH - drawW) / 2;
    const offsetY = (HEIGHT - drawH) / 2;

    for (let i = 0; i < deck.slides.length; i++) {
      const slide = deck.slides[i]!;
      ctx.save();
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Clip to slide bounds & scale slide coordinate space into 1920x1080
      ctx.beginPath();
      ctx.rect(offsetX, offsetY, drawW, drawH);
      ctx.clip();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      // Slide background
      ctx.beginPath();
      ctx.rect(0, 0, deck.width, deck.height);
      if (await applyFill(ctx, slide.background, 0, 0, deck.width, deck.height, images)) {
        ctx.fill();
      }

      // Slide elements in painter's order
      for (const el of slide.elements) {
        if (el.kind === "shape") await drawShape(ctx, el, images);
        else if (el.kind === "image") await drawImage(ctx, el, images);
        else if (el.kind === "table") await drawTable(ctx, el, images);
      }

      ctx.restore();
      pages.push({ data: canvas.toDataURL("image/jpeg", 0.9), width: WIDTH, height: HEIGHT });
      onProgress?.(i + 1, deck.slides.length);
    }
  } finally {
    images.dispose();
    if (typeof document !== "undefined") {
      for (const face of loadedFonts) document.fonts.delete(face);
    }
  }

  return pages;
}
