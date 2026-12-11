import type { PdfPage } from "@/domain/import/pdfChords";
import { openPdf } from "./pdfDocument";

/** Reads positioned text from a PDF in the browser, fully offline (bundled pdf.js worker). */
export async function readPdfPages(data: ArrayBuffer): Promise<PdfPage[]> {
  const doc = await openPdf(data);
  const pages: PdfPage[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const view = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items.flatMap((it) =>
      "str" in it && it.str.trim()
        ? [{ x: it.transform[4] as number, y: it.transform[5] as number, size: Math.hypot(it.transform[2] as number, it.transform[3] as number), text: it.str, width: it.width }]
        : [],
    );
    pages.push({ width: view.width, items });
  }
  return pages;
}
