import type { PresentationPage } from "@/domain/types";

const WIDTH = 1920;
const HEIGHT = 1080;

const IMAGE_EXT_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export function imageMimeForName(fileName: string): string | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_EXT_MIME[ext] ?? null;
}

export function isImageFileName(fileName: string): boolean {
  return imageMimeForName(fileName) !== null;
}

/**
 * Fits a PNG/JPG/WebP image onto a 1920x1080 canvas (black letterbox, aspect ratio preserved)
 * so it stores and projects identically to PDF and PPTX presentation slides.
 */
export async function renderImagePresentation(
  data: ArrayBuffer,
  fileName: string,
): Promise<PresentationPage[]> {
  const mime = imageMimeForName(fileName) ?? "image/png";
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read this image file."));
      el.src = url;
    });

    const nw = Math.max(1, img.naturalWidth);
    const nh = Math.max(1, img.naturalHeight);
    const scale = Math.min(WIDTH / nw, HEIGHT / nh);
    const dw = Math.max(1, Math.round(nw * scale));
    const dh = Math.max(1, Math.round(nh * scale));

    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not render this image on this computer.");
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(img, Math.round((WIDTH - dw) / 2), Math.round((HEIGHT - dh) / 2), dw, dh);

    return [{ data: canvas.toDataURL("image/jpeg", 0.92), width: WIDTH, height: HEIGHT }];
  } finally {
    URL.revokeObjectURL(url);
  }
}
