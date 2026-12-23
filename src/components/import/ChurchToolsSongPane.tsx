import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  CloudDownload,
  FilePlus2,
  FileText,
  FolderDown,
  Info,
  Loader2,
  Music,
  Paperclip,
  RefreshCw,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  classifySongFile,
  createEmptySongFromChurchTools,
  listSongCandidateFiles,
  matchLocalSong,
  mergeChurchToolsSongMetadata,
  type CtFile,
  type CtSong,
  type CtSongArrangement,
  type CtSongFileInfo,
} from "@/domain/churchtools";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { services } from "@/services";
import {
  downloadChurchToolsFile,
  fetchChurchToolsSongArrangements,
  fetchChurchToolsSongs,
  isChurchToolsConfigured,
  loadChurchToolsConfig,
  saveChurchToolsConfig,
  testChurchToolsConnection,
  useChurchTools,
} from "@/state/churchtools";
import { useLibrary } from "@/state/library";
import { connectSongFolder, saveSongFile } from "@/state/songFiles";
import {
  parseLoadedSongSource,
  readSongFileBuffer,
  type ImportPreviewState,
  type LoadedFileSource,
} from "./types";

type LibraryFilter = "all" | "missing" | "in-library";

function ctFileKey(file: CtFile): string {
  return file.id > 0 ? `id:${file.id}` : `url:${file.fileUrl}`;
}

const FILE_BADGE_CLASS: Record<CtSongFileInfo["kind"], string> = {
  ll: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "chord-pdf": "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  chordpro: "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  openlyrics: "border-teal-500/40 bg-teal-500/15 text-teal-700 dark:text-teal-300",
  sng: "border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300",
  pdf: "border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  txt: "border-border bg-panel text-muted-foreground",
  unsupported: "border-border bg-muted/40 text-muted-foreground",
};

export function ChurchToolsSongPane({
  active,
  targetFolderId,
  onPreviewChange,
}: {
  active: boolean;
  targetFolderId?: string | undefined;
  onPreviewChange: (state: ImportPreviewState) => void;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const cfg = useChurchTools();
  const songsMap = useLibrary((s) => s.songs);
  const revisions = useLibrary((s) => s.revisions);

  // Quick setup state when ChurchTools is not configured yet
  const [setupUrl, setSetupUrl] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [connecting, setConnecting] = useState(false);

  // Song catalog state
  const [ctSongs, setCtSongs] = useState<CtSong[]>([]);
  const [hasLoadedCatalog, setHasLoadedCatalog] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");

  // Selection, arrangement files cache, and downloaded file cache
  const [selectedSongId, setSelectedSongId] = useState<number | null>(null);
  const [arrangementsCache, setArrangementsCache] = useState<Record<number, CtSongArrangement[]>>({});
  const [loadingArrangementsFor, setLoadingArrangementsFor] = useState<number | null>(null);
  const [selectedArrId, setSelectedArrId] = useState<number | null>(null);

  const [fileCache, setFileCache] = useState<Record<string, LoadedFileSource>>({});
  const [selectedFileKey, setSelectedFileKey] = useState<string | null>(null);
  const [metadataOnly, setMetadataOnly] = useState(false);
  const [downloadingFileKey, setDownloadingFileKey] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [savedSongIds, setSavedSongIds] = useState<Record<number, boolean>>({});

  // Live parse options
  const [titleOverride, setTitleOverride] = useState("");
  const [maxLines, setMaxLines] = useState(4);

  // Batch multi-select import state
  const [batchMode, setBatchMode] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<number>>(() => new Set());
  const [skipNoFiles, setSkipNoFiles] = useState(true);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [batchSummary, setBatchSummary] = useState<{
    imported: number;
    skipped: string[];
    failed: { name: string; reason: string }[];
  } | null>(null);
  const batchCancelRef = useRef(false);

  const songReqSeq = useRef(0);
  const fileReqSeq = useRef(0);

  const configured = isChurchToolsConfigured(cfg);

  useEffect(() => {
    void loadChurchToolsConfig().then((loaded) => {
      setSetupUrl(loaded.baseUrl);
      setSetupToken(loaded.token);
    });
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const list = await fetchChurchToolsSongs();
      setCtSongs(list);
      setHasLoadedCatalog(true);
    } catch (e) {
      setCatalogError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  // Load song catalog lazily the first time the ChurchTools tab is opened
  useEffect(() => {
    if (!active || !cfg.loaded || !configured || hasLoadedCatalog || loadingCatalog) return;
    void loadCatalog();
  }, [active, cfg.loaded, configured, hasLoadedCatalog, loadingCatalog, loadCatalog]);

  const handleQuickConnect = async () => {
    setConnecting(true);
    setCatalogError(null);
    try {
      await testChurchToolsConnection(setupUrl, setupToken);
      await saveChurchToolsConfig({ baseUrl: setupUrl, token: setupToken });
      await loadCatalog();
    } catch (e) {
      setCatalogError(e instanceof Error ? e.message : String(e));
    } finally {
      setConnecting(false);
    }
  };

  // Precompute local library matches so filtering & badges stay fast
  const localSongsList = useMemo(() => Object.values(songsMap), [songsMap]);
  const matchByCtSongId = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of ctSongs) {
      const m = matchLocalSong({ title: s.name, author: s.author }, localSongsList, revisions);
      if (m) map.set(s.id, m.revision.content.title);
    }
    return map;
  }, [ctSongs, localSongsList, revisions]);

  const filteredSongs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ctSongs.filter((s) => {
      const inLib = matchByCtSongId.has(s.id) || Boolean(savedSongIds[s.id]);
      if (filter === "in-library" && !inLib) return false;
      if (filter === "missing" && inLib) return false;
      if (!q) return true;
      const hay = [
        s.name,
        s.author ?? "",
        s.category ?? "",
        s.ccli ?? "",
        ...s.arrangements.map((a) => `${a.name} ${a.key ?? ""}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [ctSongs, query, filter, matchByCtSongId, savedSongIds]);

  const selectedSong = useMemo(
    () => ctSongs.find((s) => s.id === selectedSongId) ?? null,
    [ctSongs, selectedSongId],
  );

  const activeArrangements = useMemo(() => {
    if (!selectedSong) return [];
    return arrangementsCache[selectedSong.id] ?? selectedSong.arrangements;
  }, [selectedSong, arrangementsCache]);

  const activeArrangement = useMemo(() => {
    if (activeArrangements.length === 0) return null;
    return (
      activeArrangements.find((a) => a.id === selectedArrId) ??
      activeArrangements.find((a) => a.isDefault) ??
      activeArrangements[0] ??
      null
    );
  }, [activeArrangements, selectedArrId]);

  const classifiedFiles = useMemo(() => {
    if (!activeArrangement) return { importable: [] as CtSongFileInfo[], unsupported: [] as CtSongFileInfo[] };
    const orderedCandidates = listSongCandidateFiles(activeArrangement.files, activeArrangement.key);
    const importableKeys = new Set(orderedCandidates.map(ctFileKey));
    const importable = orderedCandidates.map(classifySongFile);
    const unsupported = activeArrangement.files
      .filter((f) => !importableKeys.has(ctFileKey(f)))
      .map(classifySongFile);
    return { importable, unsupported };
  }, [activeArrangement]);

  const selectedFileInfo = useMemo(() => {
    if (!selectedFileKey) return null;
    return classifiedFiles.importable.find((f) => ctFileKey(f.file) === selectedFileKey) ?? null;
  }, [classifiedFiles.importable, selectedFileKey]);

  const loadFileIntoCache = useCallback(
    async (file: CtFile) => {
      const key = ctFileKey(file);
      setSelectedFileKey(key);
      setMetadataOnly(false);
      setDownloadError(null);
      if (fileCache[key]) return;

      const reqId = ++fileReqSeq.current;
      setDownloadingFileKey(key);
      try {
        const downloaded = await downloadChurchToolsFile(file);
        const parsedSource = await readSongFileBuffer(downloaded.fileName, downloaded.data);
        if (fileReqSeq.current !== reqId) return;
        setFileCache((prev) => ({ ...prev, [key]: parsedSource }));
      } catch (e) {
        if (fileReqSeq.current !== reqId) return;
        setDownloadError(e instanceof Error ? e.message : String(e));
      } finally {
        if (fileReqSeq.current === reqId) setDownloadingFileKey(null);
      }
    },
    [fileCache],
  );

  const pickBestFileForArrangement = useCallback(
    (arr: CtSongArrangement | null) => {
      if (!arr) {
        setSelectedFileKey(null);
        setMetadataOnly(false);
        setDownloadError(null);
        return;
      }
      const best = listSongCandidateFiles(arr.files, arr.key)[0] ?? null;
      if (best) {
        void loadFileIntoCache(best);
      } else {
        setSelectedFileKey(null);
        setMetadataOnly(false);
        setDownloadError(null);
      }
    },
    [loadFileIntoCache],
  );

  const selectSong = useCallback(
    async (song: CtSong) => {
      const reqId = ++songReqSeq.current;
      fileReqSeq.current += 1;
      setSelectedSongId(song.id);
      setTitleOverride("");
      setDownloadError(null);
      setDownloadingFileKey(null);
      setMetadataOnly(false);

      let arrs = arrangementsCache[song.id];
      if (!arrs) {
        setLoadingArrangementsFor(song.id);
        setSelectedFileKey(null);
        try {
          arrs = await fetchChurchToolsSongArrangements(song);
          if (songReqSeq.current !== reqId) return;
          setArrangementsCache((prev) => ({ ...prev, [song.id]: arrs! }));
        } catch (e) {
          if (songReqSeq.current !== reqId) return;
          setDownloadError(e instanceof Error ? e.message : String(e));
          arrs = song.arrangements;
        } finally {
          if (songReqSeq.current === reqId) setLoadingArrangementsFor(null);
        }
      }

      // Prefer default arrangement if it has importable files, else first arrangement with importable files, else default/first.
      const defaultArr = arrs.find((a) => a.isDefault) ?? arrs[0] ?? null;
      const defaultHasFiles =
        defaultArr && listSongCandidateFiles(defaultArr.files, defaultArr.key).length > 0;
      const firstWithFiles =
        arrs.find((a) => listSongCandidateFiles(a.files, a.key).length > 0) ?? null;
      const chosenArr = defaultHasFiles ? defaultArr : (firstWithFiles ?? defaultArr);

      setSelectedArrId(chosenArr?.id ?? null);
      pickBestFileForArrangement(chosenArr);
    },
    [arrangementsCache, pickBestFileForArrangement],
  );

  const handleSelectArrangement = (arr: CtSongArrangement) => {
    setSelectedArrId(arr.id);
    pickBestFileForArrangement(arr);
  };

  const toggleCheckedSong = (songId: number) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(songId)) next.delete(songId);
      else next.add(songId);
      return next;
    });
  };

  const selectAllMissingFiltered = () => {
    setBatchMode(true);
    setBatchSummary(null);
    const next = new Set<number>();
    for (const song of filteredSongs) {
      const inLib = matchByCtSongId.has(song.id) || Boolean(savedSongIds[song.id]);
      if (!inLib) next.add(song.id);
    }
    setCheckedIds(next);
  };

  const runBatchImport = async () => {
    const targets = ctSongs.filter((s) => checkedIds.has(s.id));
    if (targets.length === 0 || batchProgress) return;

    let folderId = targetFolderId || useLibrary.getState().songFolder?.id;
    if (!folderId) {
      await connectSongFolder();
      folderId = useLibrary.getState().songFolder?.id;
    }
    if (!folderId) return;

    batchCancelRef.current = false;
    setBatchSummary(null);
    let imported = 0;
    const skipped: string[] = [];
    const failed: { name: string; reason: string }[] = [];

    for (let i = 0; i < targets.length; i++) {
      if (batchCancelRef.current) break;
      const song = targets[i]!;
      setBatchProgress({ done: i, total: targets.length, name: song.name });
      try {
        let arrs = arrangementsCache[song.id];
        if (!arrs) {
          arrs = await fetchChurchToolsSongArrangements(song);
          setArrangementsCache((prev) => ({ ...prev, [song.id]: arrs! }));
        }
        const defaultArr = arrs.find((a) => a.isDefault) ?? arrs[0] ?? null;
        const defaultHasFiles =
          defaultArr && listSongCandidateFiles(defaultArr.files, defaultArr.key).length > 0;
        const firstWithFiles =
          arrs.find((a) => listSongCandidateFiles(a.files, a.key).length > 0) ?? null;
        const chosenArr = defaultHasFiles ? defaultArr : (firstWithFiles ?? defaultArr);
        const bestFile = chosenArr
          ? (listSongCandidateFiles(chosenArr.files, chosenArr.key)[0] ?? null)
          : null;

        if (!bestFile) {
          if (skipNoFiles) {
            skipped.push(song.name);
            continue;
          }
          const emptySong = createEmptySongFromChurchTools(song, chosenArr);
          await saveSongFile(null, emptySong, folderId);
          imported += 1;
          setSavedSongIds((prev) => ({ ...prev, [song.id]: true }));
          setCheckedIds((prev) => {
            const next = new Set(prev);
            next.delete(song.id);
            return next;
          });
          continue;
        }

        const fKey = ctFileKey(bestFile);
        let loaded = fileCache[fKey];
        if (!loaded) {
          const downloaded = await downloadChurchToolsFile(bestFile);
          loaded = await readSongFileBuffer(downloaded.fileName, downloaded.data);
          setFileCache((prev) => ({ ...prev, [fKey]: loaded! }));
        }
        const parsed = parseLoadedSongSource(loaded, { maxLinesPerSlide: maxLines });
        const merged = mergeChurchToolsSongMetadata(parsed.content, song, chosenArr, bestFile);
        await saveSongFile(null, merged, folderId);
        imported += 1;
        setSavedSongIds((prev) => ({ ...prev, [song.id]: true }));
        setCheckedIds((prev) => {
          const next = new Set(prev);
          next.delete(song.id);
          return next;
        });
      } catch (e) {
        failed.push({
          name: song.name,
          reason: e instanceof Error ? e.message : String(e),
        });
      }
    }

    setBatchProgress(null);
    const summary = { imported, skipped, failed };
    setBatchSummary(summary);
    if (imported > 0) {
      toast.success(
        t("import.ctBatchDone", {
          imported,
          skipped: skipped.length,
          failed: failed.length,
        }),
      );
    }
  };

  // Compute live preview state for the selected ChurchTools song + file
  const previewState = useMemo<ImportPreviewState>(() => {
    if (!selectedSong) {
      return { content: null, formatLabel: "" };
    }
    if (loadingArrangementsFor === selectedSong.id) {
      return {
        content: null,
        formatLabel: "",
        loading: true,
        loadingText: `Loading arrangements & files for “${selectedSong.name}”…`,
      };
    }
    if (downloadingFileKey && downloadingFileKey === selectedFileKey) {
      return {
        content: null,
        formatLabel: "",
        loading: true,
        loadingText: `Downloading ${selectedFileInfo?.fileName ?? "file"}…`,
      };
    }
    if (downloadError) {
      return {
        content: null,
        formatLabel: selectedFileInfo?.label ?? "",
        sourceLabel: selectedFileInfo?.fileName,
        error: downloadError,
      };
    }

    const markSongSaved = () => {
      setSavedSongIds((prev) => ({ ...prev, [selectedSong.id]: true }));
    };

    if (metadataOnly) {
      const base = createEmptySongFromChurchTools(selectedSong, activeArrangement);
      const override = titleOverride.trim();
      return {
        content: override ? { ...base, title: override } : base,
        formatLabel: "ChurchTools metadata",
        sourceLabel: activeArrangement ? `${selectedSong.name} · ${activeArrangement.name}` : selectedSong.name,
        onDirectSaved: markSongSaved,
      };
    }

    if (!selectedFileKey || !selectedFileInfo) {
      return { content: null, formatLabel: "" };
    }

    const loaded = fileCache[selectedFileKey];
    if (!loaded) {
      return { content: null, formatLabel: "" };
    }

    try {
      const parsed = parseLoadedSongSource(loaded, {
        maxLinesPerSlide: maxLines,
      });
      const merged = mergeChurchToolsSongMetadata(
        parsed.content,
        selectedSong,
        activeArrangement,
        selectedFileInfo.file,
      );
      const override = titleOverride.trim();
      const content = override ? { ...merged, title: override } : merged;
      const sourceBits = [
        activeArrangement?.name && activeArrangement.name !== "Default" ? activeArrangement.name : "",
        selectedFileInfo.fileName,
      ].filter(Boolean);
      return {
        content,
        formatLabel: parsed.formatLabel,
        sourceLabel: sourceBits.join(" · "),
        onDirectSaved: markSongSaved,
      };
    } catch (e) {
      return {
        content: null,
        formatLabel: selectedFileInfo.label,
        sourceLabel: selectedFileInfo.fileName,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }, [
    selectedSong,
    loadingArrangementsFor,
    downloadingFileKey,
    selectedFileKey,
    selectedFileInfo,
    downloadError,
    metadataOnly,
    activeArrangement,
    titleOverride,
    fileCache,
    maxLines,
  ]);

  useEffect(() => {
    if (active) onPreviewChange(previewState);
  }, [active, previewState, onPreviewChange]);

  // --- Unconfigured Quick Setup ---
  if (cfg.loaded && !configured) {
    return (
      <div className="flex h-full flex-col justify-center overflow-y-auto p-6">
        <div className="mx-auto w-full max-w-md space-y-4 border border-border bg-well/50 p-5 text-xs">
          <div className="flex items-start gap-2.5">
            <CloudDownload className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-foreground">Connect ChurchTools</div>
              <p className="leading-relaxed text-muted-foreground">
                Browse your ChurchTools song database and import songs, chord PDFs, SongBeamer files, or lyrics directly into your local library.
              </p>
            </div>
          </div>

          {!services.churchTools.native && (
            <div className="flex items-start gap-2 border border-border bg-panel p-2.5 text-[11px] text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                In browser preview, most ChurchTools servers block direct requests via CORS. Use the installed desktop app for direct ChurchTools syncing.
              </span>
            </div>
          )}

          {catalogError && (
            <div role="alert" className="border border-destructive/40 bg-destructive/10 p-2.5 text-[11px] text-destructive">
              {catalogError}
            </div>
          )}

          <div className="space-y-2.5">
            <div className="space-y-1">
              <Label htmlFor="imp-ct-url" className="text-xs text-muted-foreground">
                ChurchTools URL
              </Label>
              <Input
                id="imp-ct-url"
                value={setupUrl}
                onChange={(e) => setSetupUrl(e.target.value)}
                placeholder="https://mychurch.church.tools"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="imp-ct-token" className="text-xs text-muted-foreground">
                Personal Login Token
              </Label>
              <Input
                id="imp-ct-token"
                type="password"
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value)}
                placeholder="Profile → Permissions / Login Token in ChurchTools"
                className="h-8 font-mono text-xs"
                onKeyDown={(e) =>
                  e.key === "Enter" && setupUrl.trim() && setupToken.trim() && void handleQuickConnect()
                }
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs text-muted-foreground"
              onClick={() => void navigate({ to: "/settings", search: { tab: "integrations" } })}
            >
              <Settings2 className="h-3.5 w-3.5" /> Settings
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              disabled={!setupUrl.trim() || !setupToken.trim() || connecting}
              onClick={() => void handleQuickConnect()}
            >
              {connecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudDownload className="h-3.5 w-3.5" />}
              Connect & load songs
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // --- Configured Song & Chord PDF Browser ---
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Search & filter bar */}
      <div className="shrink-0 space-y-2 border-b border-border bg-panel p-2.5">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              aria-label="Search ChurchTools songs"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("import.ctSearchPlaceholder")}
              className="h-7 pl-7 pr-7 text-xs"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-1.5 top-1.5 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-7 w-7 shrink-0"
            title="Refresh ChurchTools song list"
            aria-label="Refresh ChurchTools songs"
            disabled={loadingCatalog}
            onClick={() => {
              setArrangementsCache({});
              setFileCache({});
              void loadCatalog();
            }}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loadingCatalog && "animate-spin")} />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7 shrink-0"
            title="ChurchTools settings"
            aria-label="ChurchTools settings"
            onClick={() => void navigate({ to: "/settings", search: { tab: "integrations" } })}
          >
            <Settings2 className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1">
            {(
              [
                { id: "all", label: t("import.ctAllSongs") },
                { id: "missing", label: t("import.ctMissing") },
                { id: "in-library", label: t("import.ctInLibrary") },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={cn(
                  "rounded-sm border px-2 py-0.5 text-[11px] transition-colors",
                  filter === opt.id
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={batchMode ? "secondary" : "ghost"}
              aria-pressed={batchMode}
              className="h-6 gap-1 px-2 text-[11px]"
              disabled={loadingCatalog || ctSongs.length === 0 || Boolean(batchProgress)}
              onClick={() => {
                setBatchMode((v) => {
                  if (v) setCheckedIds(new Set());
                  return !v;
                });
              }}
            >
              <CheckSquare className="h-3 w-3" /> {t("import.ctBatchToggle")}
            </Button>
            <span className="tabular-nums text-muted-foreground">
              {loadingCatalog
                ? "Loading…"
                : `${filteredSongs.length} ${filteredSongs.length === 1 ? "song" : "songs"}`}
            </span>
          </div>
        </div>

        {batchMode && (
          <div className="space-y-1.5 rounded-sm border border-border bg-well/60 p-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  disabled={Boolean(batchProgress)}
                  onClick={selectAllMissingFiltered}
                >
                  {t("import.ctSelectMissing")}
                </Button>
                {checkedIds.size > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px] text-muted-foreground"
                    disabled={Boolean(batchProgress)}
                    onClick={() => setCheckedIds(new Set())}
                  >
                    {t("import.ctClearSelection")}
                  </Button>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                className="h-6 gap-1 px-2 text-[11px]"
                disabled={checkedIds.size === 0 || Boolean(batchProgress)}
                onClick={() => void runBatchImport()}
              >
                {batchProgress ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <FolderDown className="h-3 w-3" />
                )}
                {t("import.ctImportSelected", { count: checkedIds.size })}
              </Button>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
              <Checkbox
                checked={skipNoFiles}
                onCheckedChange={(v) => setSkipNoFiles(Boolean(v))}
                disabled={Boolean(batchProgress)}
                aria-label={t("import.ctSkipNoFiles")}
              />
              <span>{t("import.ctSkipNoFiles")}</span>
            </label>
            {batchProgress && (
              <div className="space-y-1 pt-0.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-foreground">
                    {t("import.ctImporting", {
                      done: batchProgress.done + 1,
                      total: batchProgress.total,
                      name: batchProgress.name,
                    })}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-5 px-1.5 text-[10px]"
                    onClick={() => {
                      batchCancelRef.current = true;
                    }}
                  >
                    {t("common.cancel")}
                  </Button>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{
                      width: `${Math.round(((batchProgress.done + 1) / Math.max(1, batchProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {batchSummary && (
          <div className="space-y-1 rounded-sm border border-border bg-well/60 px-2.5 py-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-foreground">
                {t("import.ctBatchDone", {
                  imported: batchSummary.imported,
                  skipped: batchSummary.skipped.length,
                  failed: batchSummary.failed.length,
                })}
              </span>
              <button
                type="button"
                aria-label={t("common.close")}
                onClick={() => setBatchSummary(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {batchSummary.skipped.length > 0 && (
              <div className="truncate text-[10px] text-muted-foreground" title={batchSummary.skipped.join(", ")}>
                Skipped (no files): {batchSummary.skipped.join(", ")}
              </div>
            )}
            {batchSummary.failed.length > 0 && (
              <div className="space-y-0.5 text-[10px] text-destructive">
                {batchSummary.failed.slice(0, 4).map((f, i) => (
                  <div key={i} className="truncate">
                    • {f.name}: {f.reason}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {catalogError && (
          <div role="alert" className="flex items-center justify-between gap-2 border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {catalogError}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-[11px]"
              onClick={() => void loadCatalog()}
            >
              Retry
            </Button>
          </div>
        )}
      </div>

      {/* Song list */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-well/40">
        {loadingCatalog && ctSongs.length === 0 ? (
          <div className="flex h-40 items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading songs from ChurchTools…
          </div>
        ) : filteredSongs.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-1.5 p-6 text-center text-xs text-muted-foreground">
            <Music className="h-5 w-5 opacity-50" />
            <div>
              {ctSongs.length === 0
                ? "No songs found in ChurchTools."
                : "No ChurchTools songs match your filter."}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-border/70">
            {filteredSongs.map((song) => {
              const isSelected = song.id === selectedSongId;
              const isChecked = checkedIds.has(song.id);
              const defaultArr = song.arrangements.find((a) => a.isDefault) ?? song.arrangements[0];
              const localMatchTitle = matchByCtSongId.get(song.id);
              const justSaved = Boolean(savedSongIds[song.id]);
              return (
                <div
                  key={song.id}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors",
                    isSelected
                      ? "border-l-2 border-l-primary bg-accent/80 text-foreground"
                      : "hover:bg-accent/35",
                  )}
                >
                  {batchMode && (
                    <Checkbox
                      checked={isChecked}
                      disabled={Boolean(batchProgress)}
                      aria-label={`Select ${song.name}`}
                      onCheckedChange={() => toggleCheckedSong(song.id)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (batchMode) toggleCheckedSong(song.id);
                      else void selectSong(song);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <Music className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{song.name}</div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
                        {song.author && <span className="truncate">{song.author}</span>}
                        {song.category && <span>· {song.category}</span>}
                        {song.ccli && <span className="font-mono">CCLI {song.ccli}</span>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {defaultArr?.key && (
                        <span className="rounded-sm border border-border bg-panel px-1.5 py-0.5 font-mono text-[10px] text-foreground/80">
                          {defaultArr.key}
                        </span>
                      )}
                      {justSaved ? (
                        <span className="flex items-center gap-0.5 rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-2.5 w-2.5" /> Saved
                        </span>
                      ) : localMatchTitle ? (
                        <span
                          title={`Matched locally: ${localMatchTitle}`}
                          className="rounded-sm border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300"
                        >
                          In library
                        </span>
                      ) : null}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected song arrangements & files (Chord PDFs, .sng, .ll, .txt) */}
      {selectedSong && (
        <div className="max-h-[52%] shrink-0 overflow-y-auto border-t border-border bg-panel p-3 text-xs">
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-semibold text-foreground">{selectedSong.name}</div>
                <div className="text-[11px] text-muted-foreground">
                  {[selectedSong.author, selectedSong.category, selectedSong.ccli ? `CCLI ${selectedSong.ccli}` : ""]
                    .filter(Boolean)
                    .join(" · ") || "ChurchTools song"}
                </div>
              </div>
              {loadingArrangementsFor === selectedSong.id && (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
              )}
            </div>

            {/* Arrangements */}
            {activeArrangements.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Arrangement
                </div>
                <div className="flex flex-wrap gap-1">
                  {activeArrangements.map((arr) => {
                    const isActive = activeArrangement?.id === arr.id;
                    const count = listSongCandidateFiles(arr.files, arr.key).length;
                    return (
                      <button
                        key={arr.id}
                        type="button"
                        onClick={() => handleSelectArrangement(arr)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-[11px] transition-colors",
                          isActive
                            ? "border-primary bg-primary/15 font-medium text-foreground"
                            : "border-border bg-well/50 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <span>{arr.name}</span>
                        {arr.key && <span className="font-mono text-[10px] opacity-80">{arr.key}</span>}
                        {arr.bpm && <span className="tabular-nums text-[10px] opacity-70">{arr.bpm}</span>}
                        {count > 0 && (
                          <span className="rounded-sm bg-panel px-1 text-[10px] tabular-nums opacity-80">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Attached files */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Paperclip className="h-3 w-3" /> {t("import.ctAttachedFiles")}
                </span>
                {classifiedFiles.importable.length > 0 && (
                  <span className="font-normal tabular-nums">
                    {classifiedFiles.importable.length} importable
                  </span>
                )}
              </div>

              {loadingArrangementsFor === selectedSong.id ? (
                <div className="flex items-center gap-1.5 py-2 text-[11px] text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking arrangement files…
                </div>
              ) : classifiedFiles.importable.length === 0 ? (
                <div className="flex items-center justify-between gap-2 border border-border bg-well/50 p-2 text-[11px] text-muted-foreground">
                  <span>No chord PDF, .sng, .ll, or .txt files attached to this arrangement.</span>
                  <Button
                    type="button"
                    size="sm"
                    variant={metadataOnly ? "secondary" : "outline"}
                    className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                    onClick={() => {
                      setSelectedFileKey(null);
                      setDownloadError(null);
                      setMetadataOnly(true);
                    }}
                  >
                    <FilePlus2 className="h-3 w-3" /> Use metadata
                  </Button>
                </div>
              ) : (
                <div className="space-y-1">
                  {classifiedFiles.importable.map((info) => {
                    const fKey = ctFileKey(info.file);
                    const isPicked = selectedFileKey === fKey && !metadataOnly;
                    const isDownloading = downloadingFileKey === fKey;
                    const isPdf = info.kind === "chord-pdf" || info.kind === "pdf";
                    return (
                      <button
                        key={fKey}
                        type="button"
                        onClick={() => void loadFileIntoCache(info.file)}
                        className={cn(
                          "flex w-full items-center gap-2 border px-2 py-1.5 text-left text-xs transition-colors",
                          isPicked
                            ? "border-primary bg-primary/10 text-foreground"
                            : "border-border bg-well/40 text-foreground/90 hover:border-primary/40 hover:bg-accent/40",
                        )}
                      >
                        {isDownloading ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                        ) : isPdf ? (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                        ) : (
                          <Music className="h-3.5 w-3.5 shrink-0 text-primary" />
                        )}
                        <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
                          {info.fileName}
                        </span>
                        {info.key && (
                          <span className="shrink-0 rounded-sm border border-border bg-panel px-1.5 py-0.5 font-mono text-[10px]">
                            Key {info.key}
                          </span>
                        )}
                        <span
                          className={cn(
                            "shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] font-medium",
                            FILE_BADGE_CLASS[info.kind],
                          )}
                        >
                          {info.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {classifiedFiles.unsupported.length > 0 && (
                <div className="truncate text-[10px] text-muted-foreground">
                  Other attachments (not importable):{" "}
                  {classifiedFiles.unsupported.map((u) => u.fileName).join(", ")}
                </div>
              )}
            </div>

            {/* Live parse options */}
            <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-2 border-t border-border pt-2">
              <div className="space-y-1">
                <Label htmlFor="imp-ct-title" className="text-[11px] text-muted-foreground">
                  {t("import.titleOverride")}
                </Label>
                <Input
                  id="imp-ct-title"
                  value={titleOverride}
                  onChange={(e) => setTitleOverride(e.target.value)}
                  placeholder={selectedSong.name}
                  className="h-7 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="imp-ct-lines" className="text-[11px] text-muted-foreground">
                  {t("import.maxLinesSlide")}
                </Label>
                <Input
                  id="imp-ct-lines"
                  type="number"
                  min={1}
                  max={12}
                  value={maxLines}
                  onChange={(e) =>
                    setMaxLines(Math.min(12, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
