export const DRUMS = {
  kick: { label: "Kick", token: "c2" },
  snare: { label: "Snare", token: "white" },
  hat: { label: "Hi-hat", token: "pink" },
} as const;
export type Drum = keyof typeof DRUMS;
export const drumNames = Object.keys(DRUMS) as Drum[];
export const pitches = ["~", "c4", "d4", "e4", "g4", "a4", "c5"] as const;
export const timbres = { triangle: "Triangle · soft", sine: "Sine · round", sawtooth: "Sawtooth · bright" } as const;
export type Loop = {
  drums: Record<Drum, boolean[]>;
  notes: string[];
  sound: keyof typeof timbres;
  reverb: boolean;
  bpm: number;
  title: string;
};

export function normalizeLoop(value?: unknown): Loop {
  const data = value && typeof value === "object" ? value as Partial<Loop> : {};
  function row(drum: Drum) {
    const steps = data.drums?.[drum];
    return Array.from({ length: 8 }, (_, i) => Array.isArray(steps) ? steps[i] === true : drum === "kick" && (i === 0 || i === 4));
  }
  return {
    drums: { kick: row("kick"), snare: row("snare"), hat: row("hat") },
    notes: Array.from({ length: 4 }, (_, i) => pitches.find(note => note === data.notes?.[i]) ?? "~"),
    sound: typeof data.sound === "string" && Object.hasOwn(timbres, data.sound) ? data.sound : "triangle",
    reverb: data.reverb === true,
    bpm: typeof data.bpm === "number" && Number.isFinite(data.bpm) ? Math.min(240, Math.max(30, Math.round(data.bpm))) : 120,
    title: typeof data.title === "string" ? data.title.slice(0, 80) : "My loop",
  };
}

export function drumPhrase(loop: Loop, drum: Drum): string {
  const rhythm = loop.drums[drum].map(on => on ? DRUMS[drum].token : "~").join(" ");
  return `${drum === "kick" ? "note" : "s"}("${rhythm}")`;
}

export function notePhrase(loop: Loop): string {
  return `note("${loop.notes.join(" ")}")`;
}

/** Tempo travels with the draft and is added to portable Strudel exports. */
export function compileLoop(loop: Loop): string {
  const tails: Record<Drum, string> = {
    kick: ".s('sine').decay(0.14).sustain(0).gain(0.7)",
    snare: ".hpf(850).decay(0.09).sustain(0).gain(0.28)",
    hat: ".hpf(6400).decay(0.035).sustain(0).gain(0.18)",
  };
  const lines: string[] = [];
  for (const drum of drumNames) {
    if (loop.drums[drum].some(Boolean)) lines.push(`// ${DRUMS[drum].label}\n${drumPhrase(loop, drum)}\n  ${tails[drum]}`);
  }
  if (loop.notes.some(note => note !== "~")) {
    lines.push(`// Melody\n${notePhrase(loop)}\n  .s('${loop.sound}').gain(0.28)`);
  }
  if (!lines.length) return "silence";
  const source = lines.length === 1 ? lines[0] : "stack(\n" + lines.map(line => line.replace(/^/gm, "  ")).join(",\n\n") + "\n)";
  return source + (loop.reverb ? ".room(0.35)" : "");
}
