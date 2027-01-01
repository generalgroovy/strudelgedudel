/** A deliberately small, portable song document. Tracks contain note mini-notation, never JavaScript. */
export const ROLE_OPTIONS = ["Drums", "Bass", "Chords", "Melody"] as const;
export const SOUND_OPTIONS = [
  "sine",
  "triangle",
  "sawtooth",
  "square",
  "white",
  "pink",
  "brown",
] as const;
export const KEY_OPTIONS = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;
export const SCALE_OPTIONS = [
  "major",
  "minor",
  "dorian",
  "mixolydian",
  "pentatonic",
  "chromatic",
] as const;

export interface Track {
  id: string;
  name: string;
  role: (typeof ROLE_OPTIONS)[number];
  pattern: string;
  sound: string;
  gain: number;
  muted: boolean;
  solo: boolean;
  pan: number;
}

export interface Section {
  id: string;
  name: string;
  cycles: number;
  tracks: string[];
}

export interface Song {
  title: string;
  bpm: number;
  /** Musical reference only: explicit pitches in track patterns remain authoritative. */
  key: string;
  scale: string;
  tracks: Track[];
  sections: Section[];
  reference: { title: string; url: string; notes: string };
}

export const SONG_LIMITS = Object.freeze({
  tracks: 12,
  sections: 32,
  pattern: 2048,
  cycles: 64,
  title: 120,
  notes: 4000,
});

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, fallback: string, limit: number): string {
  return typeof value === "string"
    ? value
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
        .slice(0, limit)
    : fallback;
}

function number(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

function member<T extends string>(
  value: unknown,
  options: readonly T[],
  fallback: T,
): T {
  return typeof value === "string" && options.includes(value as T)
    ? (value as T)
    : fallback;
}

function identifier(
  value: unknown,
  fallback: string,
  used: Set<string>,
): string {
  const base =
    typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(value)
      ? value
      : fallback;
  let id = base;
  let suffix = 2;
  while (used.has(id)) id = `${base.slice(0, 40)}-${suffix++}`;
  used.add(id);
  return id;
}

function referenceUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

/** Normalize imported JSON, persisted drafts, and UI edits into a bounded document. */
export function normalizeSong(value: unknown): Song {
  const input = record(value);
  const usedTracks = new Set<string>();
  const tracks: Track[] = (Array.isArray(input.tracks) ? input.tracks : [])
    .slice(0, SONG_LIMITS.tracks)
    .map((raw, index) => {
      const track = record(raw);
      return {
        id: identifier(track.id, `track-${index + 1}`, usedTracks),
        name: text(track.name, `Track ${index + 1}`, 80),
        role: member(track.role, ROLE_OPTIONS, "Melody"),
        pattern: text(track.pattern, "~", SONG_LIMITS.pattern).trim() || "~",
        sound: member(track.sound, SOUND_OPTIONS, "sine"),
        gain: Math.round(number(track.gain, 0.25, 0, 1) * 1000) / 1000,
        muted: track.muted === true,
        solo: track.solo === true && track.muted !== true,
        pan: Math.round(number(track.pan, 0.5, 0, 1) * 1000) / 1000,
      };
    });
  const usedSections = new Set<string>();
  const sections: Section[] = (
    Array.isArray(input.sections) ? input.sections : []
  )
    .slice(0, SONG_LIMITS.sections)
    .map((raw, index) => {
      const section = record(raw);
      return {
        id: identifier(section.id, `section-${index + 1}`, usedSections),
        name: text(section.name, `Scene ${index + 1}`, 80),
        cycles: Math.round(number(section.cycles, 4, 1, SONG_LIMITS.cycles)),
        tracks: Array.isArray(section.tracks)
          ? [
              ...new Set(
                section.tracks.filter(
                  (id): id is string =>
                    typeof id === "string" && usedTracks.has(id),
                ),
              ),
            ]
          : tracks.map((track) => track.id),
      };
    });
  const reference = record(input.reference);
  return {
    title:
      text(input.title, "Untitled study", SONG_LIMITS.title).trim() ||
      "Untitled study",
    bpm: Math.round(number(input.bpm, 110, 30, 240)),
    key: member(input.key, KEY_OPTIONS, "C"),
    scale: member(input.scale, SCALE_OPTIONS, "minor"),
    tracks,
    sections,
    reference: {
      title: text(reference.title, "", SONG_LIMITS.title),
      url: referenceUrl(reference.url),
      notes: text(reference.notes, "", SONG_LIMITS.notes),
    },
  };
}

/** New independent document on every call; no starter or local draft shares mutable arrays. */
export function defaultSong(): Song {
  return normalizeSong({
    title: "After the rain",
    bpm: 108,
    key: "C",
    scale: "minor",
    tracks: [
      {
        id: "kick",
        name: "Soft pulse",
        role: "Drums",
        pattern: "c1*4",
        sound: "sine",
        gain: 0.48,
      },
      {
        id: "hats",
        name: "Paper hats",
        role: "Drums",
        pattern: "~ c5 ~ c5 ~ c5 [c5 c5] c5",
        sound: "pink",
        gain: 0.12,
      },
      {
        id: "bass",
        name: "Root motion",
        role: "Bass",
        pattern:
          "<[c2 ~ c2 g2] [ab1 ~ ab1 eb2] [eb2 ~ eb2 bb2] [bb1 ~ bb1 f2]>",
        sound: "triangle",
        gain: 0.32,
      },
      {
        id: "chords",
        name: "Window light",
        role: "Chords",
        pattern: "<[c4,eb4,g4] [ab3,c4,eb4] [eb4,g4,bb4] [bb3,d4,f4]>",
        sound: "triangle",
        gain: 0.14,
      },
      {
        id: "melody",
        name: "Little answer",
        role: "Melody",
        pattern: "<[g5 ~ eb5 ~] [c5 ~ eb5 g5] [bb5 ~ g5 ~] [f5 ~ d5 ~]>",
        sound: "sine",
        gain: 0.19,
      },
    ],
    sections: [
      {
        id: "intro",
        name: "Open the window",
        cycles: 4,
        tracks: ["chords", "hats"],
      },
      {
        id: "groove",
        name: "Find the pulse",
        cycles: 8,
        tracks: ["kick", "hats", "bass", "chords"],
      },
      {
        id: "lift",
        name: "Let it bloom",
        cycles: 8,
        tracks: ["kick", "hats", "bass", "chords", "melody"],
      },
      {
        id: "outro",
        name: "Leave a trace",
        cycles: 4,
        tracks: ["chords", "melody"],
      },
    ],
    reference: {
      title: "",
      url: "",
      notes:
        "Original study. Listen for how adding one voice changes a scene. One cycle is four quarter-note beats at the selected BPM.",
    },
  });
}

function comment(value: string): string {
  return value.replace(/[\r\n\u2028\u2029]/g, " ");
}

function compileTrack(track: Track): string {
  // JSON quoting keeps imported mini-notation inside a string; never interpolate raw code.
  const base = `note(${JSON.stringify(track.pattern)}).s(${JSON.stringify(track.sound)}).gain(${track.gain}).pan(${track.pan})`;
  if (track.role === "Drums") {
    const noise = ["white", "pink", "brown"].includes(track.sound);
    return `${base}.attack(0.001).decay(${noise ? "0.04" : "0.12"}).sustain(0).release(0.03)${noise ? ".hpf(3500)" : ".lpf(500)"}`;
  }
  if (track.role === "Bass")
    return `${base}.attack(0.005).decay(0.15).sustain(0.3).release(0.08).lpf(800)`;
  if (track.role === "Chords")
    return `${base}.attack(0.04).decay(0.2).sustain(0.5).release(0.3).lpf(1800)`;
  return `${base}.attack(0.01).decay(0.12).sustain(0.25).release(0.15)`;
}

export type SongSelection = { kind: "track" | "section"; id: string };

/** A recording-independent timeline in bars. With no sections the voices free-run. */
export function arrangementTimeline(song: Song) {
  let total = 0;
  const rows = song.sections.map(section => {
    const start = total;
    total += section.cycles;
    return { ...section, start, end: total };
  });
  return { rows, bars: total, seconds: total * 240 / song.bpm };
}

/** A track audition ignores the mix. A section audition keeps exactly the current mix. */
export function arrangementVoices(song: Song, selection?: SongSelection) {
  if (selection?.kind === "track") return song.tracks.filter(t => t.id === selection.id);
  const section = selection && song.sections.find(s => s.id === selection.id);
  const solo = song.tracks.some(t => t.solo && !t.muted);
  return song.tracks.filter(t => !t.muted && (!solo || t.solo) && (!selection || section?.tracks.includes(t.id)));
}

/** Always prefix identifiers so names cannot shadow Strudel functions or become reserved words. */
function voiceNames(tracks: Track[]) {
  const used = new Set<string>();
  const names = new Map<string, string>();
  for (const track of tracks) {
    const suffix = track.name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .match(/[a-z0-9]+/gi)?.map(word => word[0].toUpperCase() + word.slice(1)).join("").slice(0, 32);
    const base = "voice" + (suffix || "Part");
    let name = base;
    for (let i = 2; used.has(name); i++) name = base + i;
    used.add(name);
    names.set(track.id, name);
  }
  return names;
}

/** Native Strudel source, with named-track routing, mutes, solos and scene durations preserved. */
export function compileSong(value: Song, selection?: SongSelection): string {
  const song = normalizeSong(value);
  const active = arrangementVoices(song, selection);
  const namesById = voiceNames(song.tracks);
  // Keep the label inside the declaration so removing or copying it in Code never
  // leaves an orphan label attached to a different voice.
  const declarations = active.map(track =>
    `const ${namesById.get(track.id)} = // ${comment(track.name)} · ${track.role}\n  ${compileTrack(track)};`);
  const stackFor = (ids: string[]) => {
    const names = active.filter(t => ids.includes(t.id)).map(t => namesById.get(t.id));
    return names.length ? `stack(${names.join(", ")})` : "silence";
  };
  const sections = selection ? song.sections.filter(s => selection.kind === "section" && s.id === selection.id) : song.sections;
  const body = sections.length
    ? `arrange(\n${sections.map((section, index) => `  [${section.cycles}, ${stackFor(section.tracks)}]${index < sections.length - 1 ? "," : ""} // ${comment(section.name)}`).join("\n")}\n)`
    : stackFor(active.map(track => track.id));
  return [
    `// ${comment(song.title)} · strudelgedudel`,
    `// ${song.bpm} BPM · 4 beats per cycle`,
    `// Pitch reference ${song.key} ${song.scale}. Track notes are explicit pitches.`,
    `setcps(${song.bpm} / 60 / 4);`,
    ...declarations,
    body,
  ].join("\n\n");
}

export const voiceStarters = {
  kick: "Kick", snare: "Snare", hats: "Hats", bass: "Bass", chords: "Chords", melody: "Melody", blank: "Blank voice",
};

export type ArrangementEdit =
  | { action: "add-track"; starter: keyof typeof voiceStarters; section?: string }
  | { action: "add-section"; after?: string }
  | { action: "duplicate" | "split" | "remove" | "earlier" | "later"; target: SongSelection };

/** Plan structural edits on an independent copy. Callers checkpoint the original before replacing it. */
export function editArrangement(value: Song, edit: ArrangementEdit) {
  const song = structuredClone(value);
  const { tracks, sections } = song;
  const kind = edit.action === "add-track" ? "track" : edit.action === "add-section" ? "section" : edit.target.kind;
  const list = kind === "track" ? tracks : sections;
  const limit = kind === "track" ? SONG_LIMITS.tracks : SONG_LIMITS.sections;
  if (["add-track", "add-section", "duplicate", "split"].includes(edit.action) && list.length >= limit)
    throw Error(`The arrangement can contain up to ${limit} ${kind === "track" ? "voices" : "sections"}.`);
  const id = () => kind + "-" + crypto.randomUUID();
  let selected: SongSelection | undefined;
  if (edit.action === "add-track") {
    const example = defaultSong().tracks.find(t => t.id === edit.starter);
    const snare = edit.starter === "snare";
    const track: Track = {
      role: snare ? "Drums" : "Melody", pattern: snare ? "~ c5 ~ c5" : "~",
      sound: snare ? "white" : "triangle", gain: snare ? .16 : .25, pan: .5, muted: false, solo: false,
      ...example, id: id(), name: voiceStarters[edit.starter],
    };
    tracks.push(track);
    for (const section of sections) if (!edit.section || section.id === edit.section) section.tracks.push(track.id);
    selected = { kind, id: track.id };
  } else if (edit.action === "add-section") {
    const section: Section = { id: id(), name: "Section " + (sections.length + 1), cycles: 4, tracks: tracks.map(t => t.id) };
    const position = sections.findIndex(s => s.id === edit.after);
    sections.splice(position < 0 ? sections.length : position + 1, 0, section);
    selected = { kind, id: section.id };
  } else {
    const index = list.findIndex(item => item.id === edit.target.id);
    if (index < 0) throw Error("Select an existing voice or section.");
    selected = edit.target;
    if (edit.action === "split") {
      if (kind !== "section" || sections[index].cycles < 2) throw Error("Select at least two bars to split.");
      const current = sections[index], cycles = Math.floor(current.cycles / 2);
      const tail = { ...current, id: id(), name: current.name.slice(0, 78) + " B", tracks: [...current.tracks], cycles };
      current.cycles -= cycles;
      sections.splice(index + 1, 0, tail);
      selected = { kind, id: tail.id };
    } else if (edit.action === "duplicate") {
      const copy = { id: id(), name: list[index].name.slice(0, 75) + " copy" };
      if (kind === "track") {
        tracks.splice(index + 1, 0, { ...tracks[index], ...copy });
        for (const section of sections) {
          const at = section.tracks.indexOf(edit.target.id);
          if (at >= 0) section.tracks.splice(at + 1, 0, copy.id);
        }
      } else {
        const original = sections[index];
        sections.splice(index + 1, 0, { ...original, ...copy, tracks: [...original.tracks] });
      }
      selected = { kind, id: copy.id };
    } else if (edit.action === "remove") {
      list.splice(index, 1);
      if (kind === "track") for (const section of sections)
        section.tracks = section.tracks.filter(id => id !== edit.target.id);
      const next = list[index] ?? list[index - 1];
      selected = next && { kind, id: next.id };
    } else {
      const next = index + (edit.action === "earlier" ? -1 : 1);
      if (list[next]) [list[index], list[next]] = [list[next], list[index]];
    }
  }
  return { song, selected };
}

export interface SongPreset {
  id: string;
  name: string;
  description: string;
  song: Song;
}

const nightDrive = normalizeSong({
  title: "Night bus",
  bpm: 124,
  key: "A",
  scale: "minor",
  tracks: [
    {
      id: "kick",
      name: "Four on the floor",
      role: "Drums",
      pattern: "a1*4",
      sound: "sine",
      gain: 0.48,
    },
    {
      id: "hats",
      name: "Offbeat air",
      role: "Drums",
      pattern: "~ c5 ~ c5 ~ c5 ~ c5",
      sound: "white",
      gain: 0.1,
    },
    {
      id: "bass",
      name: "Neon bass",
      role: "Bass",
      pattern: "<[a1 ~ a2 a1] [f1 ~ f2 f1] [c2 ~ c3 c2] [g1 ~ g2 g1]>",
      sound: "sawtooth",
      gain: 0.22,
    },
    {
      id: "arp",
      name: "Passing lights",
      role: "Melody",
      pattern:
        "<[a4 c5 e5 c5]*2 [f4 a4 c5 a4]*2 [c5 e5 g5 e5]*2 [g4 b4 d5 b4]*2>",
      sound: "triangle",
      gain: 0.18,
    },
  ],
  sections: [
    { id: "a", name: "Pull away", cycles: 4, tracks: ["kick", "hats"] },
    {
      id: "b",
      name: "Moving",
      cycles: 8,
      tracks: ["kick", "hats", "bass", "arp"],
    },
    { id: "c", name: "Empty streets", cycles: 4, tracks: ["bass", "arp"] },
  ],
});

const oddGarden = normalizeSong({
  title: "Clockwork garden",
  bpm: 92,
  key: "D",
  scale: "dorian",
  tracks: [
    {
      id: "pulse",
      name: "Five petals",
      role: "Drums",
      pattern: "d2(5,8)",
      sound: "sine",
      gain: 0.33,
    },
    {
      id: "hats",
      name: "Three drops",
      role: "Drums",
      pattern: "d5(3,8,1)",
      sound: "brown",
      gain: 0.15,
    },
    {
      id: "bass",
      name: "Roots",
      role: "Bass",
      pattern: "<d2 g2 d2 c2>",
      sound: "triangle",
      gain: 0.27,
    },
    {
      id: "melody",
      name: "Seven leaves",
      role: "Melody",
      pattern: "d4 f4 a4 b4 c5 a4 f4",
      sound: "sine",
      gain: 0.2,
    },
  ],
  sections: [
    { id: "a", name: "Seeds", cycles: 4, tracks: ["pulse", "melody"] },
    {
      id: "b",
      name: "Branches",
      cycles: 8,
      tracks: ["pulse", "hats", "bass", "melody"],
    },
    { id: "c", name: "Stillness", cycles: 4, tracks: ["melody"] },
  ],
});

const ode = normalizeSong({
  title: "Ode to Joy · melody study",
  bpm: 100,
  key: "C",
  scale: "major",
  tracks: [
    {
      id: "melody",
      name: "Beethoven theme",
      role: "Melody",
      pattern:
        "<[e4 e4 f4 g4] [g4 f4 e4 d4] [c4 c4 d4 e4] [e4@1.5 d4@0.5 d4@2] [e4 e4 f4 g4] [g4 f4 e4 d4] [c4 c4 d4 e4] [d4@1.5 c4@0.5 c4@2]>",
      sound: "triangle",
      gain: 0.3,
    },
    {
      id: "bass",
      name: "Simple root study",
      role: "Bass",
      pattern: "<c2 g2 c2 g2 c2 g2 c2 c2>",
      sound: "sine",
      gain: 0.18,
    },
  ],
  sections: [
    { id: "a", name: "Hear the melody", cycles: 8, tracks: ["melody"] },
    {
      id: "b",
      name: "Add a foundation",
      cycles: 8,
      tracks: ["melody", "bass"],
    },
  ],
  reference: {
    title: "Beethoven, Symphony No. 9, Op. 125 (1824), fourth-movement theme",
    url: "https://imslp.org/wiki/Symphony_No.9,_Op.125_(Beethoven,_Ludwig_van)",
    notes:
      "A short public-domain composition excerpt, newly entered as note data in C major. The bass is a simple teaching accompaniment, not a transcription of the orchestral score. No recording or modern score edition is included.",
  },
});

export const presets: SongPreset[] = [
  {
    id: "after-rain",
    name: "After the rain",
    description: "Original · a soft groove that grows one voice at a time.",
    song: defaultSong(),
  },
  {
    id: "night-bus",
    name: "Night bus",
    description: "Original · offbeat hats, a bass line, and a moving arpeggio.",
    song: nightDrive,
  },
  {
    id: "clockwork-garden",
    name: "Clockwork garden",
    description: "Original · Euclidean rhythms against a seven-note phrase.",
    song: oddGarden,
  },
  {
    id: "ode-to-joy",
    name: "Ode to Joy",
    description:
      "Public-domain composition · transcribe a familiar melody, then add bass.",
    song: ode,
  },
];
