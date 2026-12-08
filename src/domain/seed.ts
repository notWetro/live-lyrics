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
    ["verse", "Verse 1", ["Amazing grace! How sweet the sound\nThat saved a wretch like me!", "I once was lost, but now am found;\nWas blind, but now I see."], "G  G7  C  G | G  D"],
    ["verse", "Verse 2", ["'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;", "How precious did that grace appear\nThe hour I first believed."]],
    ["verse", "Verse 3", ["Through many dangers, toils and snares,\nI have already come;", "'Tis grace hath brought me safe thus far,\nAnd grace will lead me home."]],
    ["verse", "Verse 4", ["When we've been there ten thousand years,\nBright shining as the sun,", "We've no less days to sing God's praise\nThan when we'd first begun."]],
  ]),
  content("How Great Thou Art", "Carl Boberg / Stuart K. Hine", "Bb", ["hymn", "worship", "creation"], "Build into chorus. Drums enter on chorus 2.", [
    ["verse", "Verse 1", ["O Lord my God, when I in awesome wonder\nConsider all the worlds Thy hands have made,", "I see the stars, I hear the rolling thunder,\nThy power throughout the universe displayed."], "Bb  Eb  Bb | F  Bb"],
    ["chorus", "Chorus", ["Then sings my soul, my Saviour God, to Thee:\nHow great Thou art, how great Thou art!", "Then sings my soul, my Saviour God, to Thee:\nHow great Thou art, how great Thou art!"], "Bb  Eb  Bb | F  Bb"],
    ["verse", "Verse 2", ["When through the woods and forest glades I wander\nAnd hear the birds sing sweetly in the trees,", "When I look down from lofty mountain grandeur\nAnd hear the brook and feel the gentle breeze."]],
    ["verse", "Verse 3", ["When Christ shall come with shout of acclamation\nAnd take me home, what joy shall fill my heart!", "Then I shall bow in humble adoration\nAnd there proclaim, my God, how great Thou art!"]],
  ]),
  content("Holy, Holy, Holy", "Reginald Heber", "D", ["hymn", "trinity", "opening"], "", [
    ["verse", "Verse 1", ["Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;", "Holy, holy, holy! Merciful and mighty!\nGod in three persons, blessed Trinity!"], "D  Bm  G  D | A  D"],
    ["verse", "Verse 2", ["Holy, holy, holy! All the saints adore Thee,\nCasting down their golden crowns around the glassy sea;", "Cherubim and seraphim falling down before Thee,\nWhich wert, and art, and evermore shalt be."]],
    ["verse", "Verse 3", ["Holy, holy, holy! Lord God Almighty!\nAll Thy works shall praise Thy name, in earth and sky and sea;", "Holy, holy, holy! Merciful and mighty!\nGod in three persons, blessed Trinity!"]],
  ]),
  content("Be Thou My Vision", "Irish trad. / Mary Byrne", "D", ["hymn", "devotion", "celtic"], "Whistle intro, 4 bars.", [
    ["intro", "Intro", [""]],
    ["verse", "Verse 1", ["Be Thou my vision, O Lord of my heart;\nNaught be all else to me, save that Thou art.", "Thou my best thought, by day or by night,\nWaking or sleeping, Thy presence my light."], "D  G  D | Bm  E  A"],
    ["verse", "Verse 2", ["Be Thou my wisdom, and Thou my true word;\nI ever with Thee and Thou with me, Lord;", "Thou my great Father, I Thy true son;\nThou in me dwelling, and I with Thee one."]],
    ["verse", "Verse 3", ["High King of heaven, my victory won,\nMay I reach heaven's joys, O bright heaven's Sun!", "Heart of my own heart, whatever befall,\nStill be my vision, O Ruler of all."]],
  ]),
  content("Great Is Thy Faithfulness", "Thomas O. Chisholm", "Eb", ["hymn", "faithfulness"], "Key change optional before last chorus (to E).", [
    ["verse", "Verse 1", ["Great is Thy faithfulness, O God my Father;\nThere is no shadow of turning with Thee;", "Thou changest not, Thy compassions, they fail not;\nAs Thou hast been, Thou forever wilt be."], "Eb  Ab  Eb | Bb7  Eb"],
    ["chorus", "Chorus", ["Great is Thy faithfulness!\nGreat is Thy faithfulness!", "Morning by morning new mercies I see;\nAll I have needed Thy hand hath provided;", "Great is Thy faithfulness,\nLord, unto me!"], "Eb  Ab  Eb | Bb  Eb"],
    ["verse", "Verse 2", ["Summer and winter and springtime and harvest,\nSun, moon and stars in their courses above", "Join with all nature in manifold witness\nTo Thy great faithfulness, mercy and love."]],
    ["bridge", "Bridge", ["Pardon for sin and a peace that endureth,\nThine own dear presence to cheer and to guide;", "Strength for today and bright hope for tomorrow,\nBlessings all mine, with ten thousand beside!"]],
  ]),
];

export function buildSeed(now = Date.now()) {
  const songs: Record<string, Song> = {};
  const revisions: Record<string, SongRevision> = {};
  const ids: { songId: string; revisionId: string }[] = [];
  for (const c of SONGS) {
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
