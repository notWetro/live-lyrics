# Presentations & PowerPoint Import

Live Lyrics imports **PowerPoint (`.pptx`)**, **PDF (`.pdf`)**, and **image (`.png`, `.jpg`, `.webp`)** files as local 1920×1080 slides. Once imported, every deck is stored locally (SQLite / IndexedDB) and runs **100 % offline** during the service — with full preview thumbnails, Stage display, and Stage Wi-Fi support.

## Hybrid PowerPoint Pipeline (Option B + Option C)

Because churches use both **macOS** and **Windows** machines (some with Office installed, some without), `.pptx` import uses a two-stage hybrid architecture controlled under **Settings → General → PowerPoint import**:

### 1. Native Office Export — Option B (Primary on Desktop when installed)
When **PowerPoint import** is set to **Automatic** (default) on the desktop app, `src-tauri/src/office.rs` detects locally installed Office software without requiring internet:
- **Windows:** Prefers **Microsoft PowerPoint** via silent PowerShell COM automation (`WithWindow = $false`, `SaveAs` PDF, `CREATE_NO_WINDOW`) → falls back to **LibreOffice** (`soffice --headless --convert-to pdf`).
- **macOS:** Prefers **LibreOffice** (`soffice --headless --convert-to pdf`, completely silent with zero permission popups) → falls back to **Microsoft PowerPoint for Mac** (AppleScript `save as PDF`, using Microsoft's official Office sandbox container `~/Library/Group Containers/UBF8T346G9.Office/LiveLyricsTemp/` to avoid per-file macOS access prompts).
- **Linux:** Uses **LibreOffice** (`soffice --headless --convert-to pdf`).

Before invoking PowerPoint or LibreOffice, `src/domain/import/pptxSteps.ts` inspects `<p:timing>` entrance click animations (`clickEffect` / `withEffect`). When a slide reveals bullets or shapes step-by-step on click, Live Lyrics pre-expands those click steps into separate static slides inside a temporary `.pptx` archive (hiding unrevealed text via `<a:noFill/>` + `<a:buNone/>` and unrevealed shapes via `hidden="1"` so layout height never jumps). PowerPoint / LibreOffice then exports a **pixel-exact PDF** where every click step is its own clickable slide.

The `detect_office_converter` and `convert_pptx_to_pdf` Tauri commands are restricted to the `main` window via `src-tauri/capabilities/office.json`.

### 2. Built-in Offline PPTX Renderer — Option C (Automatic Fallback & Browser Mode)
If neither PowerPoint nor LibreOffice is installed — or if native conversion fails, times out, is declined by macOS Automation permissions, or **Built-in offline renderer** is selected in Settings — Live Lyrics transparently falls back to its zero-dependency OOXML renderer (`src/domain/import/pptx.ts` + `src/lib/pptxPresentation.ts`):
- Theme color schemes, `clrMap` / `clrMapOvr`, master/layout inheritance, `bgRef` / `bgFillStyleLst`, `custGeom` vector paths, `mc:AlternateContent`
- Hanging bullet margins & indents (`marL`, `indent`, `buChar`, `buAutoNum`, `buClr`, `buSzPct`, `buNone`, `lstStyle`)
- Embedded `.fntdata` / ODTTF fonts and cross-platform font fallbacks
- Image cropping, luminance/washout (`<a:lum>`) & grayscale (`<a:grayscl/>`) effects
- `<p:timing>` click-reveal animations expanded into progressive step slides with locked layout height

---

## Documented Fallback Architecture — Option A (Direct Live PowerPoint Remote Control)

If Option B + Option C ever prove insufficient for specific events (for example, heavy **Morph transitions**, complex motion paths, or **embedded videos inside `.pptx` files** that cannot be captured as static step slides), **Option A** is documented here as a future optional fallback mode:

### How Option A works
1. Instead of rendering `.pptx` slides to images, Live Lyrics keeps a reference to the local `.pptx` file path on a `PresentationEntry` (desktop only).
2. When the operator selects/goes live on that entry in **Live PowerPoint mode**:
   - Live Lyrics temporarily hides (or lowers) its own Audience output window on the projector monitor.
   - A Rust controller (`src-tauri/src/office.rs`) starts Microsoft PowerPoint's native Slide Show directly on the configured Audience monitor.
   - Live Lyrics' Next (`→` / Space) and Previous (`←`) actions forward directly to PowerPoint (`Next()` / `Previous()` / `GotoSlide()`), and switching to another schedule entry closes the Slide Show and immediately restores the Audience window.
   - Preview thumbnails in Live Lyrics can still be generated once at import time via Option B/C.

### Platform trade-offs to keep in mind before implementing Option A
- **Windows (COM Automation):** Mature and reliable (`SlideShowSettings.Run()`, `SlideShowWindow.View.Next()`, `Previous()`, `Exit()`, monitor placement via `SlideShowWindow.Left`/`Top`). Requires licensed PowerPoint installed on the presentation PC.
- **macOS (AppleScript):** Noticeably more fragile than Windows COM — requires macOS Automation permission, PowerPoint tends to steal window focus (intercepting Live Lyrics' keyboard shortcuts unless focus is actively reclaimed), monitor targeting is less deterministic across Spaces, and switching between songs and PPTX can briefly flash the desktop/PowerPoint chrome.
- **Stage Display & Stage Wi-Fi:** Live PowerPoint animations only render on the projector display; Stage monitors and iPads would only see static thumbnails (or require live screen capture).
- **Schedule Portability:** Because Option A relies on a local PowerPoint installation and original `.pptx` file, exported `.livelyrics.json` schedules still need Option B/C rendered pages as fallback on machines without PowerPoint.
