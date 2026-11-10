/** Portable source. Paste above a pattern in the official Strudel REPL to use these helpers. */
export const EXTENSION_PRELUDE = `// strudelgedudel extensions · AGPL-3.0-or-later
// Named voice routing. Missing names are silent.
const atlasScene = (voices, names = Object.keys(voices)) => {
  const parts = names.map(name => voices[name]).filter(Boolean);
  return parts.length ? stack(...parts) : silence;
};

// Sequence named scenes at their original speed; the arrangement loops.
const atlasArrange = (scenes, order) => order.length
  ? arrange(...order.map(([cycles, name]) => [cycles, scenes[name] || silence]))
  : silence;

// Actual Pattern methods registered through Strudel's public API.
const atlasEuclid = register('atlasEuclid', (pulses, steps, rotation, pat) =>
  pat.euclidRot(pulses, steps, rotation));

const atlasGhost = register('atlasGhost', (level, pat) =>
  pat.off(1 / 8, reply => reply.gain(level)));

const atlasDust = register('atlasDust', pat =>
  pat.s('pink').attack(0.001).decay(0.04).sustain(0).release(0.02).hpf(3500));
`;

export interface ExtensionCard {
  id: string;
  name: string;
  description: string;
  signature: string;
  code: string;
  source: string;
}

export const extensionCards: ExtensionCard[] = [
  {
    id: "scene",
    name: "atlasScene",
    signature: "atlasScene(voices, names?)",
    description:
      "Give your voices names, then reuse any selection as a scene. Omit the names to hear every voice; an empty list makes a silent scene.",
    code: `const voices = {
  pulse: note("c2*4").s('sine').decay(.08).sustain(0).gain(.3),
  melody: note("c4 eb4 g4 bb4").s('triangle').gain(.2)
};
atlasScene(voices, ['pulse', 'melody'])`,
    source: "https://strudel.cc/learn/factories/#stack",
  },
  {
    id: "arrange",
    name: "atlasArrange",
    signature: "atlasArrange(scenes, [[cycles, name], …])",
    description:
      "Sketch a song using named scenes and cycle counts. Four cycles really last four cycles; the native arrange function preserves pattern speed.",
    code: `const scenes = {
  intro: note("c4 ~ eb4 ~").s('sine').gain(.2),
  lift: note("c4 eb4 g4 bb4").s('triangle').gain(.2)
};
atlasArrange(scenes, [[2, 'intro'], [4, 'lift'], [2, 'intro']])`,
    source: "https://strudel.cc/learn/factories/#arrange",
  },
  {
    id: "euclid",
    name: ".atlasEuclid",
    signature: "pattern.atlasEuclid(pulses, steps, rotation)",
    description:
      "A registered Pattern method for rotated Euclidean rhythms. Its arguments can themselves be patterns, using Strudel’s native parameter patternification.",
    code: `note("c3").atlasEuclid(3, 8, 1)
  .s('sine').decay(.08).sustain(0).gain(.3)`,
    source: "https://strudel.cc/learn/time-modifiers/#euclidrot",
  },
  {
    id: "ghost",
    name: ".atlasGhost",
    signature: "pattern.atlasGhost(replyGain)",
    description:
      "Add a softer reply one eighth of a cycle later. The argument sets the reply’s gain; the original events keep their own gain.",
    code: `note("c4 ~ eb4 g4").s('triangle').gain(.3)
  .atlasGhost(.08)`,
    source: "https://strudel.cc/learn/accumulation/#off",
  },
  {
    id: "dust",
    name: ".atlasDust",
    signature: "pattern.atlasDust()",
    description:
      "Turn a note rhythm into short filtered pink-noise percussion. A reusable sound recipe implemented as a real chained method, with no downloaded samples.",
    code: `note("c5*8").atlasDust().gain(.16)`,
    source: "https://strudel.cc/learn/code/#write-your-own-chained-function",
  },
];
