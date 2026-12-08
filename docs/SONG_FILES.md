# Local song folders and .ll files

Connect a folder from **Library → Connect folder**. The library reads `.ll` files directly in that folder (not subfolders), including each file's modification date. New songs, reviewed imports and editor saves write `.ll` files there. Song deletion deletes the file after confirmation. Refresh reads additions, edits and deletions; selecting a scheduled song also checks its file. A changed file creates a new revision and shows **Update** on older schedule entries; pinned schedules never change automatically. Existing cached song revisions remain available to saved schedules but are not listed as folder songs. No examples are inserted on first launch.

The desktop app uses native folder access. The browser preview supports writable folders in Chrome/Edge through the system folder picker; other browsers require the desktop app. Folder permission may need to be granted again after restarting, especially for removable drives. Reconnect the folder if access is denied. A folder read/parse error keeps the last cached revision and reports the problem instead of replacing data. Saving refuses to overwrite a file changed since it was loaded.

## Format (version 1)

`.ll` is a UTF-8 plain-text file, editable in any text/Markdown editor. Lyrics come first. A line containing only `---` separates slides; blank lines within a slide do not create another slide. ChordPro chords remain inline, such as `[G]Amazing [C]grace`.

All additional information lives at the bottom after the reserved marker `<!-- live-lyrics -->`, as readable JSON:

```text
[G]Amazing grace
How sweet the sound
---
I once was lost
But now am found

<!-- live-lyrics -->
{
  "format": 1,
  "songId": "song_amazing_grace",
  "title": "Amazing Grace",
  "artist": "John Newton",
  "key": "G",
  "bpm": 80,
  "language": "English",
  "tags": ["Hymn"],
  "notes": "Quiet first verse",
  "sections": [
    {
      "id": "sec_verse1",
      "type": "verse",
      "label": "Verse 1",
      "slides": [
        { "id": "sl_1", "stageNotes": "Solo" },
        { "id": "sl_2" }
      ]
    }
  ],
  "arrangements": []
}
```

Slide metadata corresponds to lyrics in order. Versions/arrangements reference section IDs and can include their own key/BPM. Keep song, section and slide IDs when editing an existing song. Give a copied song a different `songId`. Duplicate song IDs are rejected during folder refresh. Filenames stay unchanged when renaming a song in the editor.

A lyrics-only `.ll` file is also accepted: its filename supplies the title, `---` supplies slide breaks, and each slide initially becomes a verse. Saving adds the complete footer. Do not use the separator or footer marker as a literal lyric line. Files with invalid JSON or unsupported metadata are reported, not overwritten.

**Next line** on the workspace now adds the next slide's first lyric line to the audience canvas, including thumbnails and the separate audience window. It is hidden on the last slide when there is no following entry, and when output is cleared, black or disabled. Stage settings remain independent.

## Schedule placeholders

Use **Placeholder** in the schedule sidebar to add a label such as “Opening worship” or “Closing songs”. Placeholders can be dragged, renamed from their actions menu, duplicated and removed, just like other entries. They persist with the schedule and in schedule exports. They have no slides: selecting one does not change the current output, Go live ignores it, and next/previous navigation skips it.