import { beforeEach, describe, expect, it, vi } from "vitest";
import tauriConfig from "../../src-tauri/tauri.conf.json";
import { APP_VERSION } from "@/domain/appVersion";
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  backupFileName,
  parseSettingsBackup,
  serializeSettingsBackup,
} from "@/domain/backup";
import { DE, EN, translate, type I18nKey } from "@/domain/i18n";
import { DEFAULT_SETTINGS, mergeSettings } from "@/domain/settings";
import type { PresentationBundle, ScheduleTemplate } from "@/domain/types";
import { services } from "@/services";
import { exportSettingsBackup, importSettingsBackupText } from "@/state/backup";
import { useChurchTools } from "@/state/churchtools";
import { useLibrary } from "@/state/library";
import { loadPresentationPage, savePresentation, usePresentations } from "@/state/presentations";

describe("single-source app version", () => {
  it("reads APP_VERSION directly from src-tauri/tauri.conf.json", () => {
    expect(APP_VERSION).toBe(tauriConfig.version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe("DE/EN i18n dictionary & settings", () => {
  it("has complete non-empty German translations with matching placeholders for every English key", () => {
    const enKeys = Object.keys(EN) as I18nKey[];
    const deKeys = Object.keys(DE) as I18nKey[];
    expect(deKeys.sort()).toEqual([...enKeys].sort());

    const placeholderRegex = /\{(\w+)\}/g;
    for (const key of enKeys) {
      expect(EN[key].trim().length, `EN[${key}]`).toBeGreaterThan(0);
      expect(DE[key].trim().length, `DE[${key}]`).toBeGreaterThan(0);
      const enVars = [...EN[key].matchAll(placeholderRegex)].map((m) => m[1]).sort();
      const deVars = [...DE[key].matchAll(placeholderRegex)].map((m) => m[1]).sort();
      expect(deVars, `placeholders for ${key}`).toEqual(enVars);
    }
  });

  it("translates and interpolates variables for both EN and DE", () => {
    expect(translate("en", "status.onAir", { title: "Grace", num: 2, total: 5 })).toBe(
      "On air: Grace · 2/5",
    );
    expect(translate("de", "status.onAir", { title: "Grace", num: 2, total: 5 })).toBe(
      "Live: Grace · 2/5",
    );
    expect(translate("de", "dialog.aboutTagline", { version: APP_VERSION })).toContain(
      `Version ${APP_VERSION}`,
    );
  });

  it("defaults general.language to en and preserves de in mergeSettings", () => {
    expect(DEFAULT_SETTINGS.general.language).toBe("en");
    expect(mergeSettings({}).general.language).toBe("en");
    expect(mergeSettings({ general: { language: "de" } }).general.language).toBe("de");
    expect(mergeSettings({ general: { language: "fr" } }).general.language).toBe("en");
  });
});

describe("settings & templates backup codec", () => {
  const sampleTemplate: ScheduleTemplate = {
    id: "tpl_sunday",
    name: "Sonntagsgottesdienst",
    createdAt: 1000,
    updatedAt: 2000,
    items: [
      {
        id: "titem_1",
        position: "before",
        entry: {
          id: "ent_slide",
          type: "presentation",
          kind: "slideshow",
          title: "Infos",
          presentationId: "pres_infos",
          pageCount: 1,
          autoAdvance: { enabled: true, intervalSeconds: 6, loop: true },
        },
      },
    ],
  };

  const sampleBundle: PresentationBundle = {
    meta: { id: "pres_infos", name: "Infos", pageCount: 1, createdAt: 1000 },
    pages: [{ data: "data:image/jpeg;base64,AAA", width: 1920, height: 1080 }],
  };

  it("round-trips settings, templates, revisions, and presentations", () => {
    const customSettings = mergeSettings({
      general: { language: "de", quickJumpEnabled: true, timeFormat: "12h" },
      audience: { fontSize: 64, fadeEnabled: false, bgDim: 40 },
      stage: { alertColor: "#ff5500" },
      livestream: { background: "green", showSongTitle: false },
    });

    const json = serializeSettingsBackup({
      settings: customSettings,
      templates: [sampleTemplate],
      presentations: [sampleBundle],
      now: new Date("2026-04-12T08:00:00Z"),
    });

    const parsed = parseSettingsBackup(json);
    expect(parsed.appVersion).toBe(APP_VERSION);
    expect(parsed.settings.general.language).toBe("de");
    expect(parsed.settings.general.quickJumpEnabled).toBe(true);
    expect(parsed.settings.audience.fontSize).toBe(64);
    expect(parsed.settings.audience.fadeEnabled).toBe(false);
    expect(parsed.settings.stage.alertColor).toBe("#ff5500");
    expect(parsed.settings.livestream.background).toBe("green");
    expect(parsed.settings.livestream.showSongTitle).toBe(false);
    expect(parsed.templates).toEqual([sampleTemplate]);
    expect(parsed.presentations).toEqual([sampleBundle]);

    const raw = JSON.parse(json) as Record<string, unknown>;
    expect(raw["format"]).toBe(BACKUP_FORMAT);
    expect(raw["version"]).toBe(BACKUP_VERSION);
  });

  it("rejects malformed or unrelated JSON files", () => {
    expect(() => parseSettingsBackup("not-json")).toThrow(/Invalid JSON/i);
    expect(() => parseSettingsBackup(JSON.stringify({ format: "other", settings: {} }))).toThrow(
      /not a Live Lyrics settings backup/i,
    );
    expect(() => parseSettingsBackup(JSON.stringify({ format: BACKUP_FORMAT }))).toThrow(
      /not a Live Lyrics settings backup/i,
    );
  });

  it("generates a dated backup filename", () => {
    expect(backupFileName(new Date(2026, 3, 5))).toBe("live-lyrics-settings-2026-04-05.json");
  });
});

describe("settings backup state export/import", () => {
  const mem = new Map<string, string>();
  const savedFiles: { name: string; content: string }[] = [];

  beforeEach(() => {
    mem.clear();
    savedFiles.length = 0;

    vi.spyOn(services.storage, "get").mockImplementation(async (k) => mem.get(k) ?? null);
    vi.spyOn(services.storage, "set").mockImplementation(async (k, v) => {
      mem.set(k, v);
    });
    vi.spyOn(services.storage, "remove").mockImplementation(async (k) => {
      mem.delete(k);
    });
    vi.spyOn(services.files, "saveTextFile").mockImplementation(async (name, content) => {
      savedFiles.push({ name, content });
    });

    useLibrary.setState({
      settings: DEFAULT_SETTINGS,
      templates: {},
      revisions: {},
      songFolder: { id: "fld_local", label: "/Users/me/Songs" },
      songFolders: [{ id: "fld_local", label: "/Users/me/Songs" }],
    });
    useChurchTools.setState({
      baseUrl: "https://secret.church.tools",
      token: "super-secret-ct-token-123",
      loaded: true,
    });
  });

  it("exports settings & templates without leaking ChurchTools credentials or local folders, then restores cleanly", async () => {
    // Store a template slideshow via savePresentation so real storage keys are exercised
    const meta = await savePresentation("Welcome", [
      { data: "data:image/jpeg;base64,XYZ", width: 1920, height: 1080 },
    ]);

    const tpl: ScheduleTemplate = {
      id: "tpl_1",
      name: "Sunday",
      createdAt: 10,
      updatedAt: 20,
      items: [
        {
          id: "ti_1",
          position: "before",
          entry: {
            id: "e_1",
            type: "presentation",
            kind: "slideshow",
            title: "Welcome",
            presentationId: meta.id,
            pageCount: 1,
          },
        },
      ],
    };

    useLibrary.setState({
      settings: mergeSettings({
        general: { language: "de", quickJumpEnabled: true },
        audience: { fontSize: 58 },
        stage: { alertColor: "#22cc88" },
      }),
      templates: { [tpl.id]: tpl },
    });

    const ok = await exportSettingsBackup();
    expect(ok).toBe(true);
    expect(savedFiles).toHaveLength(1);
    const exportedText = savedFiles[0]!.content;

    // Must never contain ChurchTools secrets or local folder paths
    expect(exportedText).not.toContain("super-secret-ct-token-123");
    expect(exportedText).not.toContain("secret.church.tools");
    expect(exportedText).not.toContain("/Users/me/Songs");

    // Simulate a fresh machine with its own ChurchTools token
    mem.clear();
    usePresentations.setState({ metas: {}, pages: {} });
    useLibrary.setState({
      settings: DEFAULT_SETTINGS,
      templates: {},
      revisions: {},
    });
    useChurchTools.setState({
      baseUrl: "https://other.church.tools",
      token: "keep-this-token",
      loaded: true,
    });

    const { templateCount } = await importSettingsBackupText(exportedText);
    expect(templateCount).toBe(1);

    const lib = useLibrary.getState();
    expect(lib.settings.general.language).toBe("de");
    expect(lib.settings.general.quickJumpEnabled).toBe(true);
    expect(lib.settings.audience.fontSize).toBe(58);
    expect(lib.settings.stage.alertColor).toBe("#22cc88");
    expect(lib.templates["tpl_1"]?.name).toBe("Sunday");

    // Template slideshow pages were restored into presentation storage
    const restoredPage = await loadPresentationPage(meta.id, 0);
    expect(restoredPage).toBe("data:image/jpeg;base64,XYZ");

    // ChurchTools credentials on the receiving PC remain completely untouched
    const ct = useChurchTools.getState();
    expect(ct.baseUrl).toBe("https://other.church.tools");
    expect(ct.token).toBe("keep-this-token");
  });
});
