import { uid } from "./id";
import { createSong } from "./songs";
import type { Schedule, ScheduleEntry, SectionType, Song, SongContent, SongRevision } from "./types";

type Sec = [SectionType, string, string[], string?];

function content(title: string, artist: string, key: string, tags: string[], notes: string, secs: Sec[]): SongContent {
  return {
    title,
    artist,
    key,
    language: "English",
    tags,
    notes,
    sections: secs.map(([type, label, slides, chords]) => ({
      id: uid("sec"),
      type,
      label,
      slides: slides.map((text, i) => ({ id: uid("sl"), text, ...(chords && i === 0 ? { chords } : {}) })),
    })),
  };
}

const SONGS: SongContent[] = [
  content("Amazing Grace", "John Newton", "G", ["hymn", "grace", "classic"], "Slow 3/4, ~76 bpm. Last verse a cappella.", [
    ["verse", "Verse 1", ["A[G]mazing [G7]grace! How [C]sweet the [G]sound\nThat saved a wretch like [D]me!", "I [G]once was lost, but [G7]now am [C]found;\nWas [G]blind, but [D7]now I [G]see."]],
    ["verse", "Verse 2", ["'Twas [G]grace that taught my [G7]heart to [C]fear,\nAnd grace my fears re[D]lieved;", "How [G]precious did that [G7]grace ap[C]pear\nThe [G]hour I [D7]first be[G]lieved."]],
    ["verse", "Verse 3", ["Through many dangers, toils and snares,\nI have already come;", "'Tis grace hath brought me safe thus far,\nAnd grace will lead me home."]],
    ["verse", "Verse 4", ["When we've been there ten thousand years,\nBright shining as the sun,", "We've no less days to sing God's praise\nThan when we'd first begun."]],
  ]),
  content("How Great Thou Art", "Carl Boberg / Stuart K. Hine", "Bb", ["hymn", "worship", "creation"], "Build into chorus. Drums enter on chorus 2.", [
    ["verse", "Verse 1", ["O Lord my [Bb]God, when I in awesome [Eb]wonder\nConsider [Bb]all the worlds Thy [F]hands have [Bb]made,", "I see the stars, I hear the rolling thunder,\nThy power throughout the universe displayed."]],
    ["chorus", "Chorus", ["Then sings my [Bb]soul, my [Eb]Saviour God, to [Bb]Thee:\nHow great Thou [F]art, how great Thou [Bb]art!", "Then sings my [Bb]soul, my [Eb]Saviour God, to [Bb]Thee:\nHow [Eb]great Thou [Bb]art, how [F/A]great Thou [Bb]art!"]],
    ["verse", "Verse 2", ["When through the woods and forest glades I wander\nAnd hear the birds sing sweetly in the trees,", "When I look down from lofty mountain grandeur\nAnd hear the brook and feel the gentle breeze."]],
    ["verse", "Verse 3", ["When Christ shall come with shout of acclamation\nAnd take me home, what joy shall fill my heart!", "Then I shall bow in humble adoration\nAnd there proclaim, my God, how great Thou art!"]],
  ]),
  content("Holy, Holy, Holy", "Reginald Heber", "D", ["hymn", "trinity", "opening"], "", [
    ["verse", "Verse 1", ["Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;", "Holy, holy, holy! Merciful and mighty!\nGod in three persons, blessed Trinity!"]],
    ["verse", "Verse 2", ["Holy, holy, holy! All the saints adore Thee,\nCasting down their golden crowns around the glassy sea;", "Cherubim and seraphim falling down before Thee,\nWhich wert, and art, and evermore shalt be."]],
    ["verse", "Verse 3", ["Holy, holy, holy! Lord God Almighty!\nAll Thy works shall praise Thy name, in earth and sky and sea;", "Holy, holy, holy! Merciful and mighty!\nGod in three persons, blessed Trinity!"]],
  ]),
  content("Be Thou My Vision", "Irish trad. / Mary Byrne", "D", ["hymn", "devotion", "celtic"], "Whistle intro, 4 bars.", [
    ["intro", "Intro", [""]],
    ["verse", "Verse 1", ["[D]Be Thou my [G]vision, O [D]Lord of my heart;\n[Bm]Naught be all [G]else to me, [A]save that Thou art.", "Thou my best thought, by day or by night,\nWaking or sleeping, Thy presence my light."]],
    ["verse", "Verse 2", ["Be Thou my wisdom, and Thou my true word;\nI ever with Thee and Thou with me, Lord;", "Thou my great Father, I Thy true son;\nThou in me dwelling, and I with Thee one."]],
    ["verse", "Verse 3", ["High King of heaven, my victory won,\nMay I reach heaven's joys, O bright heaven's Sun!", "Heart of my own heart, whatever befall,\nStill be my vision, O Ruler of all."]],
  ]),
  content("Great Is Thy Faithfulness", "Thomas O. Chisholm", "Eb", ["hymn", "faithfulness"], "Key change optional before last chorus (to E).", [
    ["verse", "Verse 1", ["[Eb]Great is Thy [Cm]faithfulness, [Fm7]O God my [Bb7]Father;\n[Eb]There is no [Cm]shadow of [F7]turning with [Bb]Thee;", "Thou changest not, Thy compassions, they fail not;\nAs Thou hast been, Thou forever wilt be."]],
    ["chorus", "Chorus", ["[Bb7]Great is Thy [Eb]faithfulness!\n[Ab]Great is Thy [Eb]faithfulness!", "Morning by morning new mercies I see;\nAll I have needed Thy hand hath provided;", "Great is Thy faithfulness,\nLord, unto me!"]],
    ["verse", "Verse 2", ["Summer and winter and springtime and harvest,\nSun, moon and stars in their courses above", "Join with all nature in manifold witness\nTo Thy great faithfulness, mercy and love."]],
    ["bridge", "Bridge", ["Pardon for sin and a peace that endureth,\nThine own dear presence to cheer and to guide;", "Strength for today and bright hope for tomorrow,\nBlessings all mine, with ten thousand beside!"]],
  ]),
];

const BPM: Record<string, number> = { "Amazing Grace": 76, "How Great Thou Art": 68, "Holy, Holy, Holy": 92, "Be Thou My Vision": 84, "Great Is Thy Faithfulness": 72 };

/** Example BPM and two versions for "How Great Thou Art". */
function withMusic(c: SongContent): SongContent {
  const bpm = BPM[c.title];
  const out: SongContent = bpm ? { ...c, bpm } : c;
  if (c.title !== "How Great Thou Art") return out;
  const [v1, ch, v2, v3] = c.sections;
  if (!v1 || !ch || !v2 || !v3) return out;
  return {
    ...out,
    arrangements: [
      { id: uid("arr"), name: "Edu", description: "Full hymn, chorus after every verse", sectionIds: [v1.id, ch.id, v2.id, ch.id, v3.id, ch.id, ch.id] },
      { id: uid("arr"), name: "Manu", description: "Short version, faster", key: "Bb", bpm: 76, sectionIds: [v1.id, ch.id, v3.id, ch.id] },
    ],
  };
}

export function buildSeed(now = Date.now()) {
  const songs: Record<string, Song> = {};
  const revisions: Record<string, SongRevision> = {};
  const ids: { songId: string; revisionId: string }[] = [];
  for (const c of SONGS.map(withMusic)) {
    const { song, revision } = createSong(c, now);
    songs[song.id] = song;
    revisions[revision.id] = revision;
    ids.push({ songId: song.id, revisionId: revision.id });
  }
  const songEntry = (i: number): ScheduleEntry => {
    const ref = ids[i];
    if (!ref) throw new Error("seed index");
    return { id: uid("ent"), type: "song", ...ref };
  };
  const text = (title: string, slides: string[]): ScheduleEntry => ({
    id: uid("ent"),
    type: "text",
    title,
    slides: slides.map((t) => ({ id: uid("sl"), text: t })),
  });
  const sunday: Schedule = {
    id: uid("sch"),
    name: "Sunday Service – Morning",
    createdAt: now,
    updatedAt: now,
    entries: [
      text("Welcome", ["Welcome to\nGrace Community Church", "Service begins at 10:00"]),
      songEntry(2),
      songEntry(0),
      text("Scripture – Psalm 23", ["The Lord is my shepherd;\nI shall not want.", "He maketh me to lie down in green pastures:\nhe leadeth me beside the still waters."]),
      songEntry(1),
      text("Announcements", ["Youth night – Friday 7 pm", "Prayer meeting – Wednesday 6:30 pm"]),
      songEntry(4),
    ],
  };
  const evening: Schedule = {
    id: uid("sch"),
    name: "Evening Worship",
    createdAt: now,
    updatedAt: now,
    entries: [songEntry(3), songEntry(4), songEntry(0)],
  };
  return { songs, revisions, schedules: { [sunday.id]: sunday, [evening.id]: evening }, activeScheduleId: sunday.id };
}
