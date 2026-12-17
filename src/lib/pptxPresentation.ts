import { unzipSync } from "fflate";
import {
  parsePptx,
  type PptxFill,
  type PptxImageElement,
  type PptxRect,
  type PptxShapeElement,
  type PptxTableElement,
  type PptxTextBody,
  type PptxTextRun,
} from "@/domain/import/pptx";
import type { PresentationPage } from "@/domain/types";

const WIDTH = 1920;
const HEIGHT = 1080;

function lookupFile(files: Record<string, Uint8Array>, path: string): Uint8Array | undefined {
  const norm = path.replace(/^\/+/, "").toLowerCase();
  for (const key of Object.keys(files)) {
    if (key.replace(/^\/+/, "").toLowerCase() === norm) return files[key];
  }
  return undefined;
}

class ImageLoader {
  private cache = new Map<string, HTMLImageElement | null>();
  private urls: string[] = [];

  constructor(private files: Record<string, Uint8Array>) {}

  async get(mediaPath: string, mimeType: string): Promise<HTMLImageElement | null> {
    const key = mediaPath.toLowerCase();
    if (this.cache.has(key)) return this.cache.get(key) ?? null;
    const bytes = lookupFile(this.files, mediaPath);
    if (!bytes) {
      this.cache.set(key, null);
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
    this.cache.set(key, img);
    return img;
  }

  dispose() {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls = [];
    this.cache.clear();
  }
}

function makeLinearGradient(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  angleDeg: number,
  stops: { pos: number; color: string }[],
): CanvasGradient {
  const rad = (angleDeg * Math.PI) / 180;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const halfLen = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2;
  const dx = Math.cos(rad) * halfLen;
  const dy = Math.sin(rad) * halfLen;
  const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  for (const s of stops) grad.addColorStop(s.pos, s.color);
  return grad;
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
    ctx.fillStyle = makeLinearGradient(ctx, x, y, w, h, fill.angle, fill.stops);
    return true;
  }
  if (fill.type === "image") {
    const img = await images.get(fill.mediaPath, fill.mimeType);
    if (!img) return false;
    ctx.save();
    ctx.clip();
    // Cover-fit image into shape/slide bounds
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
    return false; // Already drawn inside clip
  }
  return false;
}

function buildShapePath(ctx: CanvasRenderingContext2D, preset: string, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  if (preset === "ellipse" || preset === "oval") {
    ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2);
  } else if (preset === "roundRect") {
    const r = Math.min(Math.abs(w), Math.abs(h)) * 0.12;
    ctx.roundRect(x, y, w, h, r);
  } else if (preset === "triangle" || preset === "isoscelesTriangle") {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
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

function setRunFont(ctx: CanvasRenderingContext2D, run: PptxTextRun) {
  const style = run.italic ? "italic " : "";
  const weight = run.bold ? "700 " : "400 ";
  ctx.font = `${style}${weight}${Math.max(8, run.fontSize)}px "${run.fontFamily}", "Inter Variable", system-ui, sans-serif`;
}

interface LayoutLine {
  runs: { run: PptxTextRun; text: string; width: number }[];
  width: number;
  maxFont: number;
  lineHeight: number;
  align: "left" | "center" | "right";
  indent: number;
  extraBefore: number;
}

function layoutTextBody(ctx: CanvasRenderingContext2D, body: PptxTextBody, boxW: number): LayoutLine[] {
  const lines: LayoutLine[] = [];
  const innerW = Math.max(24, boxW - body.insets.left - body.insets.right);

  body.paragraphs.forEach((p, pIdx) => {
    const indent = p.level * 24;
    const availW = Math.max(24, innerW - indent);

    if (p.runs.length === 0) {
      lines.push({
        runs: [],
        width: 0,
        maxFont: 16,
        lineHeight: 16 * p.lineSpacing,
        align: p.align,
        indent,
        extraBefore: pIdx > 0 ? p.spaceBefore : 0,
      });
      return;
    }

    // Flatten runs into wrappable tokens (words + whitespace) while preserving run styling
    const tokens: { run: PptxTextRun; text: string; isBreak?: boolean }[] = [];
    if (p.bullet && p.runs[0]) {
      tokens.push({ run: { ...p.runs[0], underline: false }, text: `${p.bullet} ` });
    }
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
    let curMaxFont = p.runs[0]?.fontSize ?? 20;
    let firstLineOfPara = true;

    const pushLine = () => {
      // Trim trailing whitespace token width for cleaner centering/right-alignment
      while (cur.length > 0 && /^\s+$/.test(cur[cur.length - 1]!.text)) {
        curW -= cur.pop()!.width;
      }
      lines.push({
        runs: cur,
        width: Math.max(0, curW),
        maxFont: curMaxFont,
        lineHeight: curMaxFont * p.lineSpacing,
        align: p.align,
        indent,
        extraBefore: firstLineOfPara && pIdx > 0 ? p.spaceBefore : 0,
      });
      cur = [];
      curW = 0;
      curMaxFont = p.runs[0]?.fontSize ?? 20;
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
      if (cur.length > 0 && !isSpace && curW + w > availW) {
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
    const availW = Math.max(24, innerW - line.indent);
    let cursorX = x + body.insets.left + line.indent;
    if (line.align === "center") cursorX += (availW - line.width) / 2;
    else if (line.align === "right") cursorX += availW - line.width;

    const baselineY = cursorY + line.maxFont * 0.92;
    for (const seg of line.runs) {
      setRunFont(ctx, seg.run);
      ctx.fillStyle = seg.run.color;
      ctx.fillText(seg.text, cursorX, baselineY);
      if (seg.run.underline) {
        ctx.fillRect(cursorX, baselineY + Math.max(1, seg.run.fontSize * 0.08), seg.width, Math.max(1, seg.run.fontSize * 0.06));
      }
      cursorX += seg.width;
    }
    cursorY += line.lineHeight;
  }
}

async function drawShape(ctx: CanvasRenderingContext2D, el: PptxShapeElement, images: ImageLoader) {
  let fillDone = false;
  if (el.fill.type === "image") {
    // Pre-fetch image before entering synchronous canvas transform
    await images.get(el.fill.mediaPath, el.fill.mimeType);
  }
  const fillImg = el.fill.type === "image" ? await images.get(el.fill.mediaPath, el.fill.mimeType) : null;

  withRectTransform(ctx, el, (lx, ly) => {
    const isLine = el.preset === "line" || el.preset === "straightConnector1";
    buildShapePath(ctx, el.preset, lx, ly, el.w, el.h);

    if (!isLine) {
      if (el.fill.type === "solid") {
        ctx.fillStyle = el.fill.color;
        ctx.fill();
        fillDone = true;
      } else if (el.fill.type === "gradient" && el.fill.stops.length > 0) {
        ctx.fillStyle = makeLinearGradient(ctx, lx, ly, el.w, el.h, el.fill.angle, el.fill.stops);
        ctx.fill();
        fillDone = true;
      } else if (fillImg) {
        ctx.save();
        ctx.clip();
        const scale = Math.max(el.w / fillImg.naturalWidth, el.h / fillImg.naturalHeight);
        const dw = fillImg.naturalWidth * scale;
        const dh = fillImg.naturalHeight * scale;
        ctx.drawImage(fillImg, lx + (el.w - dw) / 2, ly + (el.h - dh) / 2, dw, dh);
        ctx.restore();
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
  const img = await images.get(el.mediaPath, el.mimeType);
  if (!img) return;
  withRectTransform(ctx, el, (lx, ly) => {
    ctx.save();
    if (el.alpha < 0.999) ctx.globalAlpha = el.alpha;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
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
 * Unpacks and renders every slide of a .pptx file onto a 1920x1080 JPEG canvas
 * (fitted & black-letterboxed), ready to store as PresentationPages completely offline.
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

  const deck = parsePptx(files);
  const images = new ImageLoader(files);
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
  }

  return pages;
}
