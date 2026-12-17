# Offline Bibles

Live Lyrics reads Bible files in **Zefania XML**, **OpenSong XML**, **OSIS XML**, and generic `<bible>` XML formats. Import once (**Schedule → `+ More` → Bible → *Import Bible (XML)…***); the translation is stored locally and works 100 % offline.

## Where to get Bibles
- Zefania XML project (SourceForge, "zefania-sharp" / "Zefania XML Bible Markup Language" downloads): many public-domain translations, e.g. Luther 1912, Schlachter 1951, Elberfelder 1905, KJV.
- OpenSong Bible downloads (opensong.org) – `.xmm`/`.xml` files in OpenSong format.
- OSIS XML Bible exports (e.g. CrossWire / ebible.org / bible4u.net).

Modern translations (Luther 2017, NGÜ, ESV, NIV…) are copyrighted; only import files you are licensed to use.

## Using it
- Type German or English references including ranges, cross-chapter passages, and `f`/`ff` notation — e.g. `Johannes 3,16-18`, `John 3:16-4:3`, `1. Kor 13, 4-8`, `Joh 3,16ff`, or `Psalm 23`.
- **Smart slide layout:** Clause- and sentence-aware line wrapping and slide splitting avoid awkward line breaks and orphan words.
- **Display options (remembered between sessions):**
  - Automatic or fixed verses per slide, max lines per slide, and line length
  - Verse numbers: **Superscript** (`¹⁶`), **Plain** (`16`), or **Hidden**, plus **Start each verse on a new line**
  - Reference placement (**Every slide**, **First slide**, **Last slide**, or **Off**; **Bottom** or **Top**) with a customizable **highlight color**
  - Independent **per-slide text alignment** (e.g. left-aligned Bible slides without changing centered Audience song alignment)
- Passages are added as ordinary text schedule entries, so they travel cleanly in schedule exports and work on Audience, Stage, Stage Wi-Fi, and Livestream outputs.
- **ChurchTools auto-detection:** When importing an event from ChurchTools (see [docs/CHURCHTOOLS.md](CHURCHTOOLS.md)), embedded Bible references in agenda titles and notes are automatically detected and formatted with your saved Bible settings.
