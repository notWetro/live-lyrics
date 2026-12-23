import { useEffect, useMemo } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { uid } from "@/domain/id";
import {
  normalizeAutoAdvance,
  presentationDecodeWindow,
  presentationPreloadOrder,
  sortNamedFiles,
  type PreloadDeckHint,
} from "@/domain/presentations";
import type {
  PresentationAutoAdvance,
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

const DECODE_CACHE_LIMIT = 24;
const DEFAULT_DECODE_WINDOW = 20;
const BACKGROUND_CONCURRENCY = 2;
const SCHEDULE_BACKGROUND_PAGE_BUDGET = 150;

interface PresentationsState {
  metas: Record<string, PresentationMedia>;
  pages: Record<string, string>;
}

/** Cached metadata and rendered pages. Nothing here is persisted; the files live in StorageService. */
export const usePresentations = create<PresentationsState>()(() => ({ metas: {}, pages: {} }));

const metaLoads = new Map<string, Promise<PresentationMedia | null>>();
const pageLoads = new Map<string, Promise<string | null>>();
const blobUrls = new Map<string, { data: string; url: string }>();
const decodedImages = new Map<string, { url: string; img: HTMLImageElement }>();
const decodeLoads = new Map<string, Promise<void>>();
const deckPreloadGen = new Map<string, number>();
let schedulePreloadGen = 0;

function revokeBlobUrl(url: string) {
  if (url.startsWith("blob:") && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(url);
  }
}

function dataUrlToBlobUrl(dataUrl: string): string {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return dataUrl;
  if (!dataUrl.startsWith("data:")) return dataUrl;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return dataUrl;
  const header = dataUrl.slice(5, comma);
  if (!header.includes(";base64")) return dataUrl;
  const mime = header.split(";")[0] || "application/octet-stream";
  try {
    const binary = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch {
    return dataUrl;
  }
}

/**
 * Returns a fast display URL (`blob:` for base64 data URLs, cached per page) so WebViews
 * can share decoded bitmaps across `<img>` elements without re-parsing large base64 strings.
 */
export function getPresentationPageUrl(id: string, page: number, data: string): string {
  const key = pageCacheKey(id, page);
  const existing = blobUrls.get(key);
  if (existing && existing.data === data) return existing.url;
  if (existing) revokeBlobUrl(existing.url);
  const url = dataUrlToBlobUrl(data);
  blobUrls.set(key, { data, url });
  return url;
}

function touchDecodedLru(key: string, entry: { url: string; img: HTMLImageElement }) {
  decodedImages.delete(key);
  decodedImages.set(key, entry);
  while (decodedImages.size > DECODE_CACHE_LIMIT) {
    const oldest = decodedImages.keys().next().value;
    if (oldest === undefined) break;
    decodedImages.delete(oldest);
  }
}

/** Pre-decodes a cached presentation page into a warm bitmap in the browser's image cache. */
export async function decodePresentationPage(
  id: string,
  page: number,
  data?: string | null,
): Promise<void> {
  if (typeof Image === "undefined") return;
  const key = pageCacheKey(id, page);
  const raw = data ?? usePresentations.getState().pages[key];
  if (!raw) return;
  const url = getPresentationPageUrl(id, page, raw);
  const cached = decodedImages.get(key);
  if (cached && cached.url === url) {
    touchDecodedLru(key, cached);
    return;
  }
  const pending = decodeLoads.get(key);
  if (pending) return pending;
  const task = (async () => {
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      if (typeof img.decode === "function") {
        await img.decode();
      }
      touchDecodedLru(key, { url, img });
    } catch {
      // Ignore decode failures during speculative background preloading.
    } finally {
      decodeLoads.delete(key);
    }
  })();
  decodeLoads.set(key, task);
  return task;
}

/** Releases cached blob URLs and decoded bitmaps for one deck (or all decks when id is omitted). */
export function clearPresentationRenderCache(id?: string): void {
  const prefix = id ? `${id}:` : null;
  for (const [key, entry] of blobUrls.entries()) {
    if (!prefix || key.startsWith(prefix)) {
      revokeBlobUrl(entry.url);
      blobUrls.delete(key);
    }
  }
  for (const key of decodedImages.keys()) {
    if (!prefix || key.startsWith(prefix)) decodedImages.delete(key);
  }
  if (id) deckPreloadGen.delete(id);
  else {
    deckPreloadGen.clear();
    schedulePreloadGen++;
  }
}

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

/** Loads one rendered page and returns a cached display URL (`blob:` for base64 images). */
export function usePresentationPageUrl(
  ref: { id: string; page: number } | null | undefined,
): string | null {
  const id = ref?.id;
  const page = ref?.page;
  const data = usePresentationPage(ref);
  return useMemo(() => {
    if (id === undefined || page === undefined || !data) return null;
    return getPresentationPageUrl(id, page, data);
  }, [id, page, data]);
}

export interface PreloadPresentationOptions {
  pageCount?: number;
  decode?: boolean;
  decodeLimit?: number;
  /** Cap total pages fetched from storage in this call (defaults to full deck). */
  maxPages?: number;
}

/**
 * Preloads a presentation from local storage into memory (and pre-decodes nearby bitmaps)
 * prioritized from `currentPage` outward so advancing slides never waits on storage or JPEG decode.
 */
export async function preloadPresentation(
  id: string,
  currentPage = 0,
  options: PreloadPresentationOptions = {},
): Promise<void> {
  const gen = (deckPreloadGen.get(id) ?? 0) + 1;
  deckPreloadGen.set(id, gen);

  const knownCount =
    options.pageCount ??
    usePresentations.getState().metas[id]?.pageCount ??
    (await loadPresentationMeta(id))?.pageCount ??
    0;
  if (knownCount <= 0 || deckPreloadGen.get(id) !== gen) return;

  const fullOrder = presentationPreloadOrder(knownCount, currentPage);
  const order =
    options.maxPages !== undefined ? fullOrder.slice(0, Math.max(0, options.maxPages)) : fullOrder;
  const decodeSet =
    options.decode === false
      ? new Set<number>()
      : new Set(
          presentationDecodeWindow(knownCount, currentPage, options.decodeLimit ?? DEFAULT_DECODE_WINDOW),
        );

  const loadOne = async (page: number) => {
    if (deckPreloadGen.get(id) !== gen) return;
    const data = await loadPresentationPage(id, page);
    if (!data || deckPreloadGen.get(id) !== gen) return;
    getPresentationPageUrl(id, page, data);
    if (decodeSet.has(page)) {
      await decodePresentationPage(id, page, data);
    }
  };

  // Phase 1: warm current + immediate neighbors right away in parallel.
  const immediate = order.slice(0, 4);
  await Promise.all(immediate.map((p) => loadOne(p)));
  if (deckPreloadGen.get(id) !== gen) return;

  // Phase 2: load & decode the rest of the deck with bounded concurrency so UI/storage stay responsive.
  const rest = order.slice(4);
  let cursor = 0;
  const worker = async () => {
    while (cursor < rest.length && deckPreloadGen.get(id) === gen) {
      const page = rest[cursor++];
      if (page !== undefined) await loadOne(page);
    }
  };
  const workers = Array.from({ length: Math.min(BACKGROUND_CONCURRENCY, rest.length) }, () => worker());
  await Promise.all(workers);
}

/**
 * Preloads presentations referenced by the active schedule:
 * priority decks (live / next / selected) load & decode aggressively; other decks warm in the background.
 */
export async function preloadScheduleDecks(decks: PreloadDeckHint[]): Promise<void> {
  const gen = ++schedulePreloadGen;
  const priorityDecks = decks.filter((d) => d.priority);
  const backgroundDecks = decks.filter((d) => !d.priority);

  await Promise.all(
    priorityDecks.map((d) =>
      preloadPresentation(d.id, d.page, {
        pageCount: d.pageCount,
        decode: true,
        decodeLimit: DEFAULT_DECODE_WINDOW,
      }),
    ),
  );
  if (schedulePreloadGen !== gen) return;

  let remainingBudget = SCHEDULE_BACKGROUND_PAGE_BUDGET;
  for (const deck of backgroundDecks) {
    if (schedulePreloadGen !== gen || remainingBudget <= 0) break;
    const maxPages = Math.min(deck.pageCount, remainingBudget);
    remainingBudget -= maxPages;
    await preloadPresentation(deck.id, deck.page, {
      pageCount: deck.pageCount,
      decode: true,
      decodeLimit: 2,
      maxPages,
    });
  }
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

/** Renders a list of image files onto 1920x1080 pages in natural filename order. */
export async function renderImageFiles(
  files: { name: string; data: ArrayBuffer }[],
  onProgress?: (done: number, total: number) => void,
): Promise<PresentationPage[]> {
  const { renderImagePresentation } = await import("@/lib/imagePresentation");
  const sorted = sortNamedFiles(files);
  const pages: PresentationPage[] = [];
  for (const [index, file] of sorted.entries()) {
    const rendered = await renderImagePresentation(file.data, file.name);
    pages.push(...rendered);
    onProgress?.(index + 1, sorted.length);
  }
  return pages;
}

/** Saves an image slideshow entry and inserts it into the active schedule. */
export async function createImageSlideshowEntry(
  title: string,
  pages: PresentationPage[],
  autoAdvance?: Partial<PresentationAutoAdvance>,
): Promise<PresentationEntry> {
  if (pages.length === 0) throw new Error("Add at least one image to create a slideshow.");
  const cleanTitle = title.trim() || "Slideshow";
  const meta = await savePresentation(cleanTitle, pages);
  const entry: PresentationEntry = {
    id: uid("ent"),
    type: "presentation",
    kind: "slideshow",
    title: meta.name,
    presentationId: meta.id,
    pageCount: meta.pageCount,
    autoAdvance: normalizeAutoAdvance(autoAdvance),
  };
  useLibrary.getState().addEntry(entry, useLive.getState().selectedEntryId ?? undefined);
  useLive.getState().selectEntry(entry.id);
  return entry;
}

/** Updates an existing slideshow entry's title, images, and auto-advance settings. */
export async function updateImageSlideshowEntry(
  existing: PresentationEntry,
  title: string,
  pages: PresentationPage[],
  autoAdvance?: Partial<PresentationAutoAdvance>,
): Promise<PresentationEntry> {
  if (pages.length === 0) throw new Error("A slideshow needs at least one image.");
  const cleanTitle = title.trim() || "Slideshow";
  const meta = await savePresentation(cleanTitle, pages);
  const next: PresentationEntry = {
    ...existing,
    kind: "slideshow",
    title: meta.name,
    presentationId: meta.id,
    pageCount: meta.pageCount,
    autoAdvance: normalizeAutoAdvance(autoAdvance ?? existing.autoAdvance),
  };
  useLibrary.getState().updateEntry(next);
  const live = useLive.getState();
  if (live.liveEntryId === existing.id && live.liveSlideIndex >= next.pageCount) {
    live.goLive(existing.id, Math.max(0, next.pageCount - 1));
  } else if (live.selectedEntryId === existing.id && live.selectedSlideIndex >= next.pageCount) {
    live.selectSlide(Math.max(0, next.pageCount - 1));
  }
  await removePresentationIfUnused(existing.presentationId);
  return next;
}

/** Imports multiple dropped image files as a single image slideshow entry. */
export async function importImageSlideshowData(
  files: { name: string; data: ArrayBuffer }[],
  title = "Slideshow",
): Promise<PresentationEntry | null> {
  if (files.length === 0) return null;
  const toastId = toast.loading(`Adding slideshow (${files.length} images)…`);
  try {
    const pages = await renderImageFiles(files, (done, total) =>
      toast.loading(`Rendering slideshow… ${done}/${total}`, { id: toastId }),
    );
    const entry = await createImageSlideshowEntry(title, pages);
    toast.success(`Added “${entry.title}” · ${entry.pageCount} ${entry.pageCount === 1 ? "image" : "images"}`, { id: toastId });
    return entry;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not import slideshow images.", { id: toastId });
    return null;
  }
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

/** Removes a deck's images once no schedule entry or template references it any more. */
export async function removePresentationIfUnused(id: string): Promise<void> {
  const lib = useLibrary.getState();
  const usedInSchedule = Object.values(lib.schedules).some((schedule) =>
    schedule.entries.some((entry) => entry.type === "presentation" && entry.presentationId === id),
  );
  const usedInTemplate = Object.values(lib.templates ?? {}).some((template) =>
    template.items.some((item) => item.entry.type === "presentation" && item.entry.presentationId === id),
  );
  const usedInHistory = Object.values(lib.scheduleHistory ?? {}).some((hist) =>
    [...hist.past, ...hist.future].some((entries) =>
      entries.some((entry) => entry.type === "presentation" && entry.presentationId === id),
    ),
  );
  if (usedInSchedule || usedInTemplate || usedInHistory) return;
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
  clearPresentationRenderCache(id);
}
