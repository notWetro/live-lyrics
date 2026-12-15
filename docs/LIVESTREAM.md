# Livestream output

Live Lyrics has a third, independent **Livestream** output. It follows the current live slide, displaying lyrics or ordinary text only. It does not display chords, audience next-line text, PDF decks, media or countdowns. Those entries leave the overlay empty rather than covering the stream with a full-screen image.

## Set it up

1. Open **Settings → Livestream display**.
2. Choose a monitor and whether to open fullscreen. The default is a window, suitable for local capture.
3. Set the font, maximum font size, color, alignment, vertical position, text-box height and edge margin. Values are pixels on a 1920×1080 canvas. All lines of the live slide are preserved and shrink to fit the box; there is no independent line paging.
4. Choose **Transparent**, **Chroma green** or **Chroma blue**, optionally enabling text shadow, song title on the first slide, or section names.
5. Turn on **Livestream** in the toolbar, **Displays → Livestream output**, or the Live panel.

The Live panel and Settings show the same overlay renderer as the actual output. The preview has a neutral backdrop so transparent areas remain visible.

**Hide text** removes only livestream text without affecting Audience or Stage. **Clear** removes text from all outputs. Turning the output off closes its window.

## Capture on the same computer

Add the Livestream output window as a source in your streaming software. Transparent output needs a capture method that preserves alpha; some window-capture methods flatten transparency or include the desktop behind the window. If your method does not preserve alpha, use chroma green/blue and a chroma-key filter. Capture only the output content, not the window border.

Ordinary browser popup windows are not transparent desktop windows. The browser preview verifies page transparency and the local output bus; use the installed Tauri app for native transparent windows. macOS transparency support is enabled through Tauri's `macOSPrivateApi` compatibility setting (no-op on newer Tauri releases). Native alpha capture needs testing on your OS and capture software; chroma remains the practical fallback.

## Capture on a separate streaming PC

1. Connect a display output from the Live Lyrics computer to a capture card on the streaming PC.
2. Assign Livestream to that display, enable fullscreen, and select chroma green or blue.
3. Add the capture card to OBS/vMix and apply a chroma-key filter matching the chosen color.

Standard HDMI carries opaque video, **not alpha transparency**. A transparent window does not make HDMI transparent. No NDI, network video sender, HTTP server or remote browser-source URL is included. The `/output/livestream` page receives local same-computer output events, not data from another PC. Everything remains offline and requires no cloud account.

Windows/macOS installer builds and actual streaming capture must be tested on those systems.