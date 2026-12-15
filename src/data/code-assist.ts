import { functions } from "./catalog";
import { extensionCards } from "../lib/extensions";

export interface CodeHelp {
  name: string;
  signature: string;
  summary: string;
  category?: string;
}

export const globals = new Map<string, CodeHelp>();
export const methods = new Map<string, CodeHelp>();

// Use the call forms taught in the atlas, plus the common forms usable both ways.
const bothForms = new Set(["s", "note", "freq", "n", "chord", "stack", "cat", "seq"]);
for (const entry of [...functions, ...extensionCards.map(card => ({ ...card, category: "Studio tools", summary: card.description }))]) {
  const name = entry.name.replace(/^\./, "");
  const method = /^(?:pattern)?\./.test(entry.signature);
  const help = { name, signature: entry.signature.replace(/^(?:pattern)?\./, ""), summary: entry.summary, category: entry.category };
  if (!method || bothForms.has(name)) globals.set(name, help);
  if (method || bothForms.has(name)) methods.set(name, help);
}
for (const [name, params, summary] of [
  ["setcpm", "cyclesPerMinute", "Set the loop speed. For a four-beat bar, divide the tempo in BPM by four."],
  ["setcps", "cyclesPerSecond", "Set the loop speed in cycles per second. A value of 0.5 makes one cycle last two seconds."],
]) globals.set(name, { name, signature: name + "(" + params + ")", summary, category: "Time" });
globals.set("silence", { name: "silence", signature: "silence", summary: "A pattern with no events. Use it for an empty section.", category: "Pattern building" });
for (const [alias, original] of [["sound", "s"], ["slowcat", "cat"], ["fastcat", "seq"], ["every", "firstOf"]]) {
  for (const scope of [globals, methods]) {
    const originalHelp = scope.get(original);
    if (originalHelp) scope.set(alias, { ...originalHelp, name: alias, signature: alias + originalHelp.signature.slice(original.length) });
  }
}

export const instruments = [
  { name: "sine", group: "Synths", detail: "Pure tone for bass or a soft lead" },
  { name: "triangle", group: "Synths", detail: "Soft, rounded tone" },
  { name: "sawtooth", group: "Synths", detail: "Bright tone for filters and bass" },
  { name: "square", group: "Synths", detail: "Hollow, buzzy tone" },
  { name: "pulse", group: "Synths", detail: "Pulse oscillator" },
  { name: "supersaw", group: "Synths", detail: "Spread stack of saw oscillators" },
  { name: "sbd", group: "Percussion & noise", detail: "Synthesized bass drum" },
  { name: "white", group: "Percussion & noise", detail: "Bright noise for snares" },
  { name: "pink", group: "Percussion & noise", detail: "Softer noise for hats and texture" },
  { name: "brown", group: "Percussion & noise", detail: "Dark, low noise" },
  { name: "crackle", group: "Percussion & noise", detail: "Sparse noise impulses" },
] as const;
const pitchClasses = ["c", "c#", "db", "d", "d#", "eb", "e", "f", "f#", "gb", "g", "g#", "ab", "a", "a#", "bb", "b"];
export const pitchValues = [4, 3, 5, 2, 6, 1, 7, 0, 8].flatMap(octave => pitchClasses.map(name => name + octave));

export interface TrackSnippet {
  label: string;
  detail: string;
  template: string;
  member?: boolean;
}

// Numbered fields are CodeMirror tab stops. The defaults form playable patterns.
export const trackSnippets: TrackSnippet[] = [
  { label: "bassline", detail: "Bass phrase with an editable sound and level",
    template: `note("#{1:c2 ~ g2 ~}").s('#{2:triangle}').gain(#{3:0.25})#{0}` },
  { label: "drumloop", detail: "Kick on 1 and 3, snare on 2 and 4",
    template: `stack(\n\tnote("#{1:c2 ~ c2 ~}").s('sine').decay(0.12).sustain(0).gain(0.5),\n\ts("#{2:~ white ~ white}").hpf(1000).decay(0.08).sustain(0).gain(0.18)\n)#{0}` },
  { label: "layers", detail: "Two voices playing together",
    template: `stack(\n\tnote("#{1:c2 ~ g2 ~}").s('sine').gain(0.25),\n\tnote("#{2:~ e4 ~ g4}").s('triangle').gain(0.18)\n)#{0}` },
  { label: "songform", detail: "Two sections with editable lengths",
    template: `arrange(\n\t[#{1:2}, note("#{2:c3 ~ g3 ~}").s('sine').gain(0.25)],\n\t[#{3:4}, note("#{4:c4 e4 g4 e4}").s('triangle').gain(0.2)]\n)#{0}` },
  { label: "filterSweep", detail: "Move a low-pass filter between two frequencies", member: true,
    template: "lpf(sine.range(#{1:350}, #{2:2400}).slow(#{3:4}))#{0}" },
  { label: "echoSend", detail: "Add repeats with adjustable level, time and feedback", member: true,
    template: "delay(#{1:0.3}).delaytime(#{2:0.25}).delayfeedback(#{3:0.4})#{0}" },
];
