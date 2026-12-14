export const DRUMS = {
  kick: { label: "Kick", token: "c2" },
  snare: { label: "Snare", token: "white" },
  hat: { label: "Hi-hat", token: "pink" },
} as const;
export type Drum = keyof typeof DRUMS;
export const drumNames = Object.keys(DRUMS) as Drum[];
export const pitches = ["~", ...Array.from({ length: 7 }, (_, octave) =>
  ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"].map(note => note + (octave + 1))).flat()];
export const timbres = { triangle: "Triangle · soft", sine: "Sine · round", sawtooth: "Sawtooth · bright", square: "Square · hollow" } as const;
export const MAX_BEATS = 512;
export type Voice = Drum | "melody";
export type Loop = {
  beats: number;
  storedBeats: number;
  stepsPerBeat: 1 | 2 | 4;
  drums: Record<Drum, boolean[]>;
  notes: string[];
  sound: keyof typeof timbres;
  reverb: boolean;
  echo: boolean;
  muted: Record<Voice, boolean>;
  levels: Record<Voice, number>;
  bpm: number;
  title: string;
};
const bounded = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
export type LoopView = { start: number; zoom: number; follow: boolean; extend: "repeat" | "empty" };
export function normalizeLoopView(value?: Partial<LoopView>): LoopView {
  return { start: bounded(value?.start, 0, MAX_BEATS - 1, 0), zoom: [4, 8, 16].includes(value?.zoom ?? 0) ? value!.zoom! : 0,
    follow: value?.follow !== false, extend: value?.extend === "empty" ? "empty" : "repeat" };
}
export function loopWindow(loop: Loop, view: LoopView, width: number) {
  const auto = Math.max(4, Math.min(16, Math.floor((width - 80) / (loop.stepsPerBeat * 30) / 4) * 4));
  const span = Math.min(loop.beats, view.zoom || auto);
  const start = Math.floor(Math.min(loop.beats - 1, view.start) / span) * span;
  return { start, end: Math.min(loop.beats, start + span), span };
}

export function normalizeLoop(value?: unknown): Loop {
  const data = value && typeof value === "object" ? value as Partial<Loop> : {};
  const beats = bounded(data.beats, 4, MAX_BEATS, 4);
  const storedBeats = bounded(data.storedBeats, beats, MAX_BEATS, beats);
  const stepsPerBeat = [1, 2, 4].includes(data.stepsPerBeat ?? 0) ? data.stepsPerBeat! : 2;
  function row(drum: Drum) {
    const steps = data.drums?.[drum];
    return Array.from({ length: storedBeats * stepsPerBeat }, (_, i) => Array.isArray(steps) ? steps[i] === true : drum === "kick" && i % (2 * stepsPerBeat) === 0);
  }
  return {
    beats, storedBeats, stepsPerBeat,
    drums: { kick: row("kick"), snare: row("snare"), hat: row("hat") },
    notes: Array.from({ length: storedBeats }, (_, i) => pitches.find(note => note === data.notes?.[i]) ?? "~"),
    sound: typeof data.sound === "string" && Object.hasOwn(timbres, data.sound) ? data.sound : "triangle",
    reverb: data.reverb === true,
    echo: data.echo === true,
    muted: Object.fromEntries([...drumNames, "melody"].map(key => [key, data.muted?.[key as Drum | "melody"] === true])) as Loop["muted"],
    levels: Object.fromEntries([...drumNames, "melody"].map(key => [key, bounded(data.levels?.[key as Voice], 0, 100, 100)])) as Loop["levels"],
    bpm: typeof data.bpm === "number" && Number.isFinite(data.bpm) ? Math.min(240, Math.max(30, Math.round(data.bpm))) : 120,
    title: typeof data.title === "string" ? data.title.slice(0, 80) : "My loop",
  };
}

export function drumPhrase(loop: Loop, drum: Drum): string {
  const rhythm = loop.drums[drum].slice(0, loop.beats * loop.stepsPerBeat).map(on => on ? DRUMS[drum].token : "~").join(" ");
  return `${drum === "kick" ? "note" : "s"}("${rhythm}")`;
}

export function notePhrase(loop: Loop): string {
  return `note("${loop.notes.slice(0, loop.beats).join(" ")}")`;
}

function activeVoices(loop: Loop): Voice[] {
  const voices: Voice[] = drumNames.filter(drum =>
    !loop.muted[drum] && loop.drums[drum].slice(0, loop.beats * loop.stepsPerBeat).some(Boolean));
  if (!loop.muted.melody && loop.notes.slice(0, loop.beats).some(note => note !== "~")) voices.push("melody");
  return voices;
}

function loopLayers(loop: Loop) {
  const gain = (voice: Voice, base: number) => Math.round(base * loop.levels[voice] * 100) / 10000;
  const tails: Record<Drum, string> = {
    kick: `.s('sine').decay(0.14).sustain(0).gain(${gain("kick", .7)})`,
    snare: `.hpf(850).decay(0.09).sustain(0).gain(${gain("snare", .28)})`,
    hat: `.hpf(6400).decay(0.035).sustain(0).gain(${gain("hat", .18)})`,
  };
  return activeVoices(loop).map(voice => ({
    voice,
    label: voice === "melody" ? "Melody" : DRUMS[voice].label,
    source: voice === "melody"
      ? `${notePhrase(loop)}\n  .s('${loop.sound}').gain(${gain("melody", .28)})`
      : `${drumPhrase(loop, voice)}\n  ${tails[voice]}`,
  }));
}

const loopRate = (beats: number) => beats === 4 ? "" : `.slow(${beats / 4})`;
const loopEffects = ({ reverb, echo }: Loop) =>
  (reverb ? ".room(0.35)" : "") + (echo ? ".delay(0.25).delaytime(0.25).delayfeedback(0.3)" : "");

/** Tempo travels with the draft and is added to portable Strudel exports. */
export function compileLoop(loop: Loop): string {
  const lines = loopLayers(loop).map(({ label, source }) => `// ${label}\n${source}`);
  if (!lines.length) return "silence";
  const source = lines.length === 1 ? lines[0] : "stack(\n" + lines.map(line => line.replace(/^/gm, "  ")).join(",\n\n") + "\n)";
  return source + loopRate(loop.beats) + loopEffects(loop);
}

export function canArrangeLoop(loop: Loop) {
  return activeVoices(loop).length >= 2;
}

/** Each section spans whole repetitions of the original loop, including odd beat counts. */
export function arrangeLoop(loop: Loop): string | undefined {
  const layers = loopLayers(loop);
  if (layers.length < 2) return;
  const span = loop.beats / 4;
  const definitions = layers.map(({ voice, source }) =>
    `const ${voice} = ${source}${loopRate(loop.beats)};`);
  const full = `stack(${layers.map(({ voice }) => voice).join(", ")})`;
  const intro = layers[0].voice;
  const breakdown = layers.find(({ voice }) => voice === "melody")?.voice ?? layers.at(-1)!.voice;
  return [...definitions, "", `const full = ${full};`, "",
    "// Each number is the section length in cycles.",
    "arrange(",
    `  [${span}, ${intro}], // Intro`,
    `  [${2 * span}, full], // Full track`,
    `  [${span}, ${breakdown}], // Breakdown`,
    `  [${2 * span}, full] // Return`,
    `)${loopEffects(loop)}`,
  ].join("\n");
}

/** Shortening changes the playback range, not the stored music. */
export function resizeLoop(loop: Loop, beats: number, fill: LoopView["extend"] = "repeat") {
  const next = bounded(beats, 4, MAX_BEATS, loop.beats), old = loop.beats, stored = loop.storedBeats;
  for (let beat = stored; beat < next; beat++) {
    loop.notes[beat] = fill === "repeat" ? loop.notes[beat % old] : "~";
    for (const drum of drumNames) for (let part = 0; part < loop.stepsPerBeat; part++)
      loop.drums[drum][beat * loop.stepsPerBeat + part] = fill === "repeat" && loop.drums[drum][(beat % old) * loop.stepsPerBeat + part];
  }
  loop.beats = next;
  loop.storedBeats = Math.max(stored, next);
}
export function setLoopGrid(loop: Loop, steps: number) {
  if (![1, 2, 4].includes(steps) || steps === loop.stepsPerBeat) return;
  for (const drum of drumNames) {
    const row = Array<boolean>(loop.storedBeats * steps).fill(false);
    loop.drums[drum].forEach((on, i) => {
      const end = i < loop.beats * loop.stepsPerBeat ? loop.beats * steps : row.length;
      if (on) row[Math.min(end - 1, Math.round(i * steps / loop.stepsPerBeat))] = true;
    });
    loop.drums[drum] = row;
  }
  loop.stepsPerBeat = steps as Loop["stepsPerBeat"];
}
export type LoopClip = { beats: number; stepsPerBeat: number; drums: Loop["drums"]; notes: string[] };
export function copyLoopRange(loop: Loop, start: number, end: number): LoopClip {
  return { beats: end - start, stepsPerBeat: loop.stepsPerBeat,
    drums: Object.fromEntries(drumNames.map(d => [d, loop.drums[d].slice(start * loop.stepsPerBeat, end * loop.stepsPerBeat)])) as Loop["drums"],
    notes: loop.notes.slice(start, end) };
}
export function clearLoopRange(loop: Loop, start: number, end: number) {
  loop.notes.fill("~", start, end);
  for (const drum of drumNames) loop.drums[drum].fill(false, start * loop.stepsPerBeat, end * loop.stepsPerBeat);
}
export function pasteLoopRange(loop: Loop, clip: LoopClip, start: number) {
  const end = Math.min(loop.beats, start + clip.beats);
  clearLoopRange(loop, start, end);
  loop.notes.splice(start, end - start, ...clip.notes.slice(0, end - start));
  for (const drum of drumNames) clip.drums[drum].forEach((on, i) => {
    const at = start * loop.stepsPerBeat + Math.round(i * loop.stepsPerBeat / clip.stepsPerBeat);
    if (on && at < end * loop.stepsPerBeat) loop.drums[drum][at] = true;
  });
}

export const grooves = {
  straight: { label: "Straight", kick: [0, 4], snare: [2, 6], hat: [0, 2, 4, 6] },
  break: { label: "Breakbeat", kick: [0, 3, 4], snare: [2, 6, 7], hat: [0, 1, 3, 4, 5, 7] },
  house: { label: "Four on the floor", kick: [0, 2, 4, 6], snare: [2, 6], hat: [1, 3, 5, 7] },
} as const;
export function applyGroove(loop: Loop, name: keyof typeof grooves) {
  for (const drum of drumNames) {
    const hits = new Set((grooves[name][drum] as readonly number[]).map(i => Math.round(i * loop.stepsPerBeat / 2) % (4 * loop.stepsPerBeat)));
    for (let i = 0; i < loop.beats * loop.stepsPerBeat; i++) loop.drums[drum][i] = hits.has(i % (4 * loop.stepsPerBeat));
    loop.muted[drum] = false;
  }
}
/** Move off-beat hits by one slot; downbeats and the melody stay intact. */
export function varyGroove(loop: Loop) {
  const resolution = loop.stepsPerBeat, count = loop.beats * resolution;
  for (let begin = 0; begin < count; begin += 4 * resolution) {
    const end = Math.min(count, begin + 4 * resolution);
    for (const drum of drumNames) {
      const row = loop.drums[drum], off = Array.from({ length: end - begin }, (_, i) => i + begin).filter(i => i % resolution);
      const values = off.map(i => row[i]);
      off.forEach((at, i) => { row[at] = values[(i + values.length - 1) % values.length]; });
    }
    const offbeat = begin + (resolution === 1 ? 1 : resolution + 1);
    if (offbeat < end && !loop.drums.hat.slice(begin, end).some((on, i) => on && i % resolution))
      loop.drums.hat[offbeat] = !loop.drums.hat[offbeat];
  }
}
