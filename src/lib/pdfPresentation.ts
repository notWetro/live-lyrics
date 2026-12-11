import type { PresentationPage } from "@/domain/types";
import { openPdf } from "./pdfDocument";

const WIDTH = 1920;
const HEIGHT = 1080;

/**
 * Renders every PDF page onto a 1920x1080 canvas (page fitted, black letterbox).
 * The result is ready to store as images, so presenting never depends on PDF.js or a PDF file.
 */
export async function renderPdfPresentation(
  data: ArrayBuffer,
  onProgress?: (done: number, total: number) => void,
): Promise<PresentationPage[]> {
  const doc = await openPdf(data);
  const pages: PresentationPage[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(WIDTH / base.width, HEIGHT / base.height);
      const viewport = page.getViewport({ scale });
      const pageCanvas = document.createElement("canvas");
      pageCanvas.width = Math.max(1, Math.round(viewport.width));
      pageCanvas.height = Math.max(1, Math.round(viewport.height));
      await page.render({ canvas: pageCanvas, viewport }).promise;

      const canvas = document.createElement("canvas");
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not render the PDF on this computer.");
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.drawImage(
        pageCanvas,
        Math.round((WIDTH - pageCanvas.width) / 2),
        Math.round((HEIGHT - pageCanvas.height) / 2),
      );
      pages.push({ data: canvas.toDataURL("image/jpeg", 0.9), width: WIDTH, height: HEIGHT });
      page.cleanup();
      onProgress?.(p, doc.numPages);
    }
  } finally {
    await doc.cleanup();
  }
  return pages;
}
