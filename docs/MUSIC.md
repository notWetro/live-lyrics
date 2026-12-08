# Musical logic: chords, keys, versions, printing

Code: `src/domain/music/` (pure TypeScript), print rules in `src/domain/print.ts`, tests in `src/test/music.test.ts`.

## Chords (ChordPro)
- Slide text is stored in ChordPro form: `[C]Amazing [G]Grace`. A chord stands right before the syllable it belongs to.
- `stripChords` gives the lyrics; `parseChordLine` splits a line into `{ chord, text }` segments. `ChordLyrics` renders each
  segment as a column with the chord above, sized in `em`, so chords stay over their syllable at any font size.
- The bracketed source is saved unchanged, so export and re-import keep the notation.
- Older songs may still have a separate `chords` line per slide; it is shown (and transposed) on the stage display.

## Keys and transposition
- International notation only: `B` is German H, `Bb` is German B.
- The song's `key` (or an arrangement's `key`) is the **original key** the chords are written in. Transposing never changes it.
- A schedule entry stores the chosen `key`; slides are computed as `transpose(original chords, semitones(original → chosen))`.
  Chords are never transposed from already-transposed chords, so repeated +1/−1 can't drift.
- Spelling of the result follows the target key: flat keys (F, Bb, Eb, Ab, Db; Dm, Gm, Cm, Fm, Bbm, Ebm) use flats, others sharps.
- Supported: major, minor, dim, aug, sus, 7ths, extensions (add9, maj7, b9, #11…), slash chords (`C/E` → `D/F#`). Tokens that
  are not chords (`N.C.`, `x2`) are left alone.

## Versions (arrangements)
- A song has sections; an arrangement is a named play order of section ids (repeats allowed) with optional own key, BPM and
  description. Version-specific parts (e.g. a different intro) are extra sections used only in that version's order.
- No arrangement selected = "Standard": all sections in order.
- Switching version on an entry keeps the chosen key, unless the new version has its own key.
- Each schedule entry stores `arrangementId`, `key`, `bpm`; the same song can appear twice with different settings.
  The song in the library is never changed by these choices. Entries still pin a song revision.

## Displays
- Audience: chords off by default (`audience.showChords`), key/BPM corner off by default.
- Stage: chords on by default, key/BPM shown in the header.
- Key and BPM are always shown together: `Key: G | BPM: 120`.

## Printing
- Print options (`PrintOptions`) are separate from display settings and never touch song data.
- Chords print for a section only when chords are on globally **and** for that section.
- Layout: A4, 12 mm margins. One column at up to 14 pt if it fits one page, otherwise two columns, otherwise more pages at
  10 pt minimum. The system print dialog offers "Save as PDF" (desktop: `print_page` command in `src-tauri/src/lib.rs`).
