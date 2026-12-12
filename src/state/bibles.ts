import { create } from "zustand";
import { parseBibleXml, type Bible, type BibleMeta } from "@/domain/bible";
import { uid } from "@/domain/id";
import { services } from "@/services";

const INDEX_KEY = "live-lyrics-bibles";
const bibleKey = (id: string) => `live-lyrics-bible:${id}`;

interface BiblesState {
  metas: BibleMeta[];
  loaded: boolean;
  cache: Record<string, Bible>;
}

/** Imported Bibles, stored locally through StorageService (IndexedDB / SQLite). */
export const useBibles = create<BiblesState>()(() => ({ metas: [], loaded: false, cache: {} }));

export async function loadBibleIndex(): Promise<void> {
  if (useBibles.getState().loaded) return;
  const raw = await services.storage.get(INDEX_KEY);
  useBibles.setState({ metas: raw ? (JSON.parse(raw) as BibleMeta[]) : [], loaded: true });
}

export async function getBible(id: string): Promise<Bible | null> {
  const cached = useBibles.getState().cache[id];
  if (cached) return cached;
  const raw = await services.storage.get(bibleKey(id));
  if (!raw) return null;
  const bible = JSON.parse(raw) as Bible;
  useBibles.setState((s) => ({ cache: { ...s.cache, [id]: bible } }));
  return bible;
}

/** Decode a Bible file: UTF-8 (or UTF-16 with BOM), falling back to Windows-1252 for older files. */
export function decodeBibleFile(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export async function importBibleFile(): Promise<BibleMeta | null> {
  const file = await services.files.pickBinaryFile([".xml"]);
  if (!file) return null;
  const bible = parseBibleXml(decodeBibleFile(file.data), file.name);
  const meta: BibleMeta = { id: uid("bible"), name: bible.name, language: bible.language, bookCount: bible.books.length, importedAt: Date.now() };
  await services.storage.set(bibleKey(meta.id), JSON.stringify(bible));
  await loadBibleIndex();
  const metas = [...useBibles.getState().metas, meta];
  await services.storage.set(INDEX_KEY, JSON.stringify(metas));
  useBibles.setState((s) => ({ metas, cache: { ...s.cache, [meta.id]: bible } }));
  return meta;
}

export async function removeBible(id: string): Promise<void> {
  const metas = useBibles.getState().metas.filter((m) => m.id !== id);
  await services.storage.set(INDEX_KEY, JSON.stringify(metas));
  await services.storage.remove(bibleKey(id));
  useBibles.setState((s) => {
    const cache = { ...s.cache };
    delete cache[id];
    return { metas, cache };
  });
}
