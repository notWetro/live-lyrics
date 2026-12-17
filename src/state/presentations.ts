import { useEffect } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { uid } from "@/domain/id";
import type {
  PresentationBundle,
  PresentationEntry,
  PresentationMedia,
  PresentationPage,
} from "@/domain/types";
import { services } from "@/services";
import { useLibrary } from "./library";
import { useLive } from "./live";

const META_PREFIX = "live-lyrics-presentation:";
const metaKey = (id: string) => `${META_PREFIX}${id}`;
const pageKey = (id: string, page: number) => `${META_PREFIX}${id}:page:${page}`;
const pageCacheKey = (id: string, page: number) => `${id}:${page}`;

interface PresentationsState {
  metas: Record<string, PresentationMedia>;
  pages: Record<string, string>;
}

/** Cached metadata and rendered pages. Nothing here is persisted; the files live in StorageService. */
export const usePresentations = create<PresentationsState>()(() => ({ metas: {}, pages: {} }));

const metaLoads = new Map<string, Promise<PresentationMedia | null>>();
const pageLoads = new Map<string, Promise<string | null>>();

export async function loadPresentationMeta(id: string): Promise<PresentationMedia | null> {
  const cached = usePresentations.getState().metas[id];
  if (cached) return cached;
  const pending = metaLoads.get(id);
  if (pending) return pending;
  const load = (async () => {
    try {
      const raw = await services.storage.get(metaKey(id));
      if (!raw) return null;
      const meta = JSON.parse(raw) as PresentationMedia;
      if (!meta || meta.id !== id) return null;
      usePresentations.setState((s) => ({ metas: { ...s.metas, [id]: meta } }));
      return meta;
    } catch {
      return null;
    } finally {
      metaLoads.delete(id);
    }
  })();
  metaLoads.set(id, load);
  return load;
}

export async function loadPresentationPage(id: string, page: number): Promise<string | null> {
  const cached = usePresentations.getState().pages[pageCacheKey(id, page)];
  if (cached) return cached;
  const key = pageCacheKey(id, page);
  const pending = pageLoads.get(key);
  if (pending) return pending;
  const load = (async () => {
    try {
      const data = await services.storage.get(pageKey(id, page));
      if (!data) return null;
      usePresentations.setState((s) => ({ pages: { ...s.pages, [key]: data } }));
      return data;
    } catch {
      return null;
    } finally {
      pageLoads.delete(key);
    }
  })();
  pageLoads.set(key, load);
  return load;
}

/** Loads a presentation's metadata when a component needs it. */
export function usePresentationMeta(id: string | null | undefined): PresentationMedia | null {
  const meta = usePresentations((s) => (id ? (s.metas[id] ?? null) : null));
  useEffect(() => {
    if (id) void loadPresentationMeta(id);
  }, [id]);
  return meta;
}

/** Loads one rendered page; returns null until it is available. */
export function usePresentationPage(
  ref: { id: string; page: number } | null | undefined,
): string | null {
  const id = ref?.id;
  const page = ref?.page;
  const data = usePresentations((s) =>
    id !== undefined && page !== undefined ? (s.pages[pageCacheKey(id, page)] ?? null) : null,
  );
  useEffect(() => {
    if (id !== undefined && page !== undefined) void loadPresentationPage(id, page);
  }, [id, page]);
  return data;
}

export async function savePresentation(
  name: string,
  pages: PresentationPage[],
): Promise<PresentationMedia> {
  const meta: PresentationMedia = {
    id: uid("pres"),
    name,
    pageCount: pages.length,
    createdAt: Date.now(),
  };
  for (const [index, page] of pages.entries()) {
    await services.storage.set(pageKey(meta.id, index), page.data);
  }
  await services.storage.set(metaKey(meta.id), JSON.stringify(meta));
  usePresentations.setState((s) => ({
    metas: { ...s.metas, [meta.id]: meta },
    pages: {
      ...s.pages,
      ...Object.fromEntries(pages.map((p, i) => [pageCacheKey(meta.id, i), p.data])),
    },
  }));
  return meta;
}

/** Renders and saves a PDF, PowerPoint (.pptx), or image (PNG/JPG/WebP) buffer without modifying any schedule yet. */
export async function renderAndSavePresentation(
  fileName: string,
  data: ArrayBuffer,
  onProgress?: (done: number, total: number) => void,
): Promise<PresentationEntry> {
  const title = fileName.replace(/\.[^.]+$/, "") || "Presentation";
  const lower = fileName.toLowerCase();
  const isPptx = lower.endsWith(".pptx");
  const isImage = /\.(png|jpe?g|webp)$/.test(lower);
  const pages = isImage
    ? await (await import("@/lib/imagePresentation")).renderImagePresentation(data, fileName)
    : isPptx
      ? await (await import("@/lib/pptxPresentation")).renderPptxPresentation(data, onProgress)
      : await (await import("@/lib/pdfPresentation")).renderPdfPresentation(data, onProgress);
  if (pages.length === 0) throw new Error(`This ${isImage ? "image" : isPptx ? "PowerPoint" : "PDF"} file has no slides.`);
  const meta = await savePresentation(title, pages);
  return {
    id: uid("ent"),
    type: "presentation",
    title: meta.name,
    presentationId: meta.id,
    pageCount: meta.pageCount,
  };
}

/** Renders and adds a PDF, PowerPoint (.pptx), or image (PNG/JPG/WebP) buffer to the active schedule. */
export async function importPresentationData(
  fileName: string,
  data: ArrayBuffer,
): Promise<PresentationEntry | null> {
  const title = fileName.replace(/\.[^.]+$/, "") || "Presentation";
  const lower = fileName.toLowerCase();
  const isPptx = lower.endsWith(".pptx");
  const isImage = /\.(png|jpe?g|webp)$/.test(lower);
  const toastId = toast.loading(isImage ? `Adding “${title}”…` : `Rendering “${title}”…`);
  try {
    const entry = await renderAndSavePresentation(fileName, data, (done, total) =>
      toast.loading(`Rendering “${title}”… ${done}/${total}`, { id: toastId }),
    );
    useLibrary.getState().addEntry(entry, useLive.getState().selectedEntryId ?? undefined);
    useLive.getState().selectEntry(entry.id);
    toast.success(`Added “${entry.title}” · ${entry.pageCount} ${entry.pageCount === 1 ? "slide" : "slides"}`, { id: toastId });
    return entry;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : `Could not read this ${isImage ? "image" : isPptx ? "PowerPoint" : "PDF"} file.`, { id: toastId });
    return null;
  }
}

/** Adds a PDF, PowerPoint (.pptx), or image (PNG/JPG/WebP) to the active schedule. */
export async function importPresentationFile(): Promise<PresentationEntry | null> {
  const file = await services.files.pickBinaryFile([".pdf", ".pptx", ".png", ".jpg", ".jpeg", ".webp"]);
  if (!file) return null;
  return importPresentationData(file.name, file.data);
}

export async function exportPresentationBundles(ids: string[]): Promise<PresentationBundle[]> {
  const bundles: PresentationBundle[] = [];
  for (const id of [...new Set(ids)]) {
    const meta = await loadPresentationMeta(id);
    if (!meta) continue;
    const pages: PresentationPage[] = [];
    for (let i = 0; i < meta.pageCount; i++) {
      const data =
        (await loadPresentationPage(id, i)) ?? (await services.storage.get(pageKey(id, i)));
      if (data) pages.push({ data, width: 1920, height: 1080 });
    }
    bundles.push({ meta, pages });
  }
  return bundles;
}

/** Restores presentations from a schedule file before the schedule itself is imported. */
export async function importPresentationBundles(bundles: PresentationBundle[]): Promise<void> {
  for (const bundle of bundles) {
    const meta = bundle.meta;
    for (const [index, page] of bundle.pages.entries()) {
      await services.storage.set(pageKey(meta.id, index), page.data);
    }
    await services.storage.set(
      metaKey(meta.id),
      JSON.stringify({ ...meta, pageCount: bundle.pages.length }),
    );
    usePresentations.setState((s) => ({
      metas: { ...s.metas, [meta.id]: { ...meta, pageCount: bundle.pages.length } },
      pages: {
        ...s.pages,
        ...Object.fromEntries(bundle.pages.map((p, i) => [pageCacheKey(meta.id, i), p.data])),
      },
    }));
  }
}

/** Removes a deck's images once no schedule entry references it any more. */
export async function removePresentationIfUnused(id: string): Promise<void> {
  const used = Object.values(useLibrary.getState().schedules).some((schedule) =>
    schedule.entries.some((entry) => entry.type === "presentation" && entry.presentationId === id),
  );
  if (used) return;
  const meta = await loadPresentationMeta(id);
  await services.storage.remove(metaKey(id));
  if (meta) {
    for (let i = 0; i < meta.pageCount; i++) await services.storage.remove(pageKey(id, i));
  }
  usePresentations.setState((s) => {
    const metas = { ...s.metas };
    const pages = { ...s.pages };
    delete metas[id];
    for (const key of Object.keys(pages)) if (key.startsWith(`${id}:`)) delete pages[key];
    return { metas, pages };
  });
}
