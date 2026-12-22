// The generated draft uses only built-in sounds and ordinary Strudel expressions.
// Keep rhythm data separate from sound design so each lane works on its own.
const percussion = {
  kick:     { label: "Kick",       source: 's("sbd")',         tone: ".decay(.13).sustain(0).release(.03).gain(.44)", slots: [0, 14, 16, 28], compact: "x ~ x [~ x]", euclid: "x(3,8)" },
  snare:    { label: "Snare",      source: 's("white")',       tone: ".hpf(1450).decay(.07).sustain(0).release(.03).gain(.21)", slots: [8, 24], compact: "~ x ~ x", euclid: "x(2,8,2)" },
  clap:     { label: "Clap",       source: 's("white")',       tone: ".hpf(850).lpf(5600).decay(.11).sustain(0).release(.04).room(.18).gain(.15)", slots: [8, 23, 24], compact: "~ x [~ ~ ~ x] x", euclid: "x(2,8,2)" },
  hat:      { label: "Closed hat", source: 's("pink")',        tone: ".hpf(6200).decay(.025).sustain(0).release(.02).gain(.095)", slots: [0, 4, 8, 11, 12, 16, 20, 24, 28, 30, 31], compact: "x*2 x*2 x*2 [x ~ x x]", euclid: "x(7,16,2)" },
  openHat:  { label: "Open hat",   source: 's("white")',       tone: ".hpf(7100).decay(.24).sustain(0).release(.15).gain(.07)", slots: [4, 20], compact: "[~ x] ~ [~ x] ~", euclid: "x(2,8,1)" },
  shaker:   { label: "Shaker",     source: 's("pink")',        tone: ".hpf(3800).attack(.012).decay(.045).sustain(0).pan(.68).gain(.085)", slots: [2, 6, 10, 14, 18, 22, 26, 30], compact: "[~ x]*8", euclid: "x(9,16,1)" },
  rim:      { label: "Rimshot",    source: 'note("a5").s("triangle")', tone: ".decay(.035).sustain(0).release(.01).pan(.34).gain(.12)", slots: [6, 18, 30], compact: "~ [~ x] ~ [~ ~ ~ x]", euclid: "x(3,16,2)" },
  tom:      { label: "Tom",        source: 'note("d3").s("sine")', tone: ".penv(7).pdecay(.05).decay(.18).sustain(0).gain(.21)", slots: [12, 26, 28], compact: "~ [~ x] ~ [~ x x ~]", euclid: "x(3,8,1)" },
  fill:     { label: "Drum fill",  source: 's("white")',       tone: ".hpf(1150).decay(.05).sustain(0).release(.03).gain(.12)", slots: [24, 28, 30, 31], compact: "~ ~ ~ [x ~ x [x x]]", euclid: "~ ~ ~ [x(5,8)]" },
};

const music = {
  bass:   { label: "Bassline", pattern: 'note("<[d2 ~ d2 a2] [bb1 ~ bb1 f2] [f2 ~ f2 c3] [c2 ~ c2 g2]>")',
    tone: '.s("triangle").lpf(760).decay(.16).sustain(.35).release(.1).gain(.22)' },
  chords: { label: "Chords", pattern: 'chord("<Dm7 Bb^7 F^7 C7>").anchor("a4").voicing()',
    tone: '.s("triangle").attack(.045).release(.24).lpf(1900).room(.16).gain(.13)' },
  melody: { label: "Melody", pattern: 'note("<[a4 ~ d5 f5] [f5 ~ d5 a4] [c5 ~ e5 [f5 a5]] [g5 ~ e5 d5]>")',
    tone: '.s("sine").attack(.01).release(.15).delay(.16).delaytime(.25).gain(.15)' },
  arp:    { label: "Arpeggio", pattern: 'n("0 1 2 1 0 2 3 2").chord("<Dm7 Bb^7 F^7 C7>").anchor("d5").voicing()',
    tone: '.s("triangle").clip(.5).pan(.65).gain(.09)' },
  pad:    { label: "Pad", pattern: 'note("<[d4,a4] [bb3,f4] [f3,c4] [c4,g4]>")',
    tone: '.s("sawtooth").lpf(740).attack(.3).release(.65).room(.3).gain(.07)' },
};

type Drum = keyof typeof percussion;
type Voice = keyof typeof music;
export type Part = Drum | Voice;
export const parts = { ...percussion, ...music };
export const drums = Object.keys(percussion) as Drum[];
export const voices = Object.keys(music) as Voice[];
export const allParts: Part[] = [...drums, ...voices];
export const starterParts: Part[] = ["kick", "snare", "hat", "bass", "chords", "melody"];
export const forms = { loop: "Loop", song: "Song · 28 bars", live: "Live layers · $:" };
export const rhythms = { grid: "32nd-note grid", steps: "Numbered steps", compact: "Compact", euclid: "Euclidean" };
export type SongSetup = {
  parts: Part[];
  bpm: number;
  form: keyof typeof forms;
  rhythm: keyof typeof rhythms;
};

export function songSetup(input?: unknown): SongSetup {
  const saved = input && typeof input === "object" ? input as Partial<SongSetup> : {};
  const { parts: picked, bpm, form, rhythm } = saved;
  const valid = Array.isArray(picked) ? allParts.filter(id => picked.includes(id)) : [];
  return {
    parts: valid.length || (Array.isArray(picked) && !picked.length) ? valid : [...starterParts],
    bpm: typeof bpm === "number" && Number.isInteger(bpm) && bpm >= 30 && bpm <= 240 ? bpm : 120,
    form: typeof form === "string" && Object.hasOwn(forms, form) ? form : "loop",
    rhythm: typeof rhythm === "string" && Object.hasOwn(rhythms, rhythm) ? rhythm : "grid",
  };
}

function drumCode(id: Drum, rhythm: SongSetup["rhythm"]) {
  const { source, tone, slots, compact, euclid } = percussion[id];
  let pattern: string;
  if (rhythm === "grid") {
    const beats = Array.from({ length: 4 }, (_, beat) => "[" +
      Array.from({ length: 8 }, (_, step) => slots.includes(beat * 8 + step) ? "x" : "~").join(" ") + "]");
    pattern = `.struct(\`\n    ${beats[0]} ${beats[1]}\n    ${beats[2]} ${beats[3]}\n  \`)`;
  } else if (rhythm === "steps") {
    pattern = `.beat("${slots.join(",")}", 32)`;
  } else {
    pattern = `.struct("${rhythm === "compact" ? compact : euclid}")`;
  }
  return `${source}\n  ${pattern}\n  ${tone}`;
}

export function partCode(id: Part, rhythm: SongSetup["rhythm"], name: string = id) {
  const voice = music[id as Voice];
  const expression = voice ? `${voice.pattern}\n  ${voice.tone}` : drumCode(id as Drum, rhythm);
  return `const ${name} = ${expression}`;
}

const stack = (ids: Part[]) => ids.length === 1 ? ids[0] : "stack(" + ids.join(", ") + ")";

function arrangement(ids: Part[]) {
  // A sparse selection must still be audible in every section.
  const core = ids.filter(id => id !== "fill");
  const section = (...wanted: Part[]) => {
    const selected = wanted.filter(id => ids.includes(id));
    return selected.length ? stack(selected) : core[0] ?? ids[0];
  };
  return [
    "// Each number sets the length in bars.",
    "const song = arrange(",
    `  [4, ${section("hat", "shaker", "chords", "pad")}], // intro`,
    `  [8, ${section(...drums.filter(id => id !== "fill"), "bass", "chords")}], // groove`,
    `  [4, ${section("chords", "pad", "arp", "melody")}], // breakdown`,
    `  [7, ${core.length && ids.includes("fill") ? stack(core) : "loop"}], // return`,
    "  [1, loop], // turnaround",
    `  [4, ${section("bass", "chords", "pad", "openHat")}] // outro`,
    ")",
  ].join("\n");
}

const hints = {
  grid: "// Each bracket is a beat with eight 32nd notes. x hits, ~ rests.",
  steps: "// Hit positions run from 0 to 31 in each bar.",
  compact: "// x hits, ~ rests. Brackets subdivide a beat. * repeats a sound.",
  euclid: "// x(hits, slots, rotation) spreads hits across the bar.",
};

export function buildNewSong(setup: SongSetup) {
  const { parts: ids, form, rhythm } = setup;
  if (!ids.length) return "";
  const kit = drums.filter(id => ids.includes(id)), pitched = voices.filter(id => ids.includes(id));
  const blocks = ["// New song in D minor"];
  const modes = form === "song" ? ["song", "loop"] : ["loop"];
  const solo = form === "song" || (form === "loop" && ids.length > 1);
  if (solo) blocks.push(`const PLAY = '${form}' // ${[...modes, ...ids].join(", ")}`);
  if (kit.length) blocks.push(hints[rhythm]);
  blocks.push(...[...kit, ...pitched].map(id => partCode(id, rhythm)));
  if (form === "live") {
    blocks.push("// Comment out a line to mute that part.\n" + ids.map(id => "$: " + id).join("\n"));
  } else if (solo) {
    blocks.push("const loop = " + stack(ids));
    if (form === "song") blocks.push(arrangement(ids));
    blocks.push(`const parts = { ${[...modes, ...ids].join(", ")} }\nparts[PLAY]`);
  } else blocks.push(ids[0]);
  return blocks.join("\n\n");
}
