import type { EditorState } from "@codemirror/state";
import { syntaxTree, syntaxTreeAvailable } from "@codemirror/language";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { callHelp } from "./code-assist";

// Editing ranges, not hard limits on Strudel input.
const ranges: Record<string, [number, number, number, string]> = {
  gain: [0, 1, .01, ""], pan: [0, 1, .01, ""], room: [0, 1, .01, ""],
  lpf: [20, 16000, 10, "Hz"], hpf: [20, 16000, 10, "Hz"], lpq: [0, 20, .1, ""], hpq: [0, 20, .1, ""],
  attack: [0, 2, .001, "s"], decay: [0, 2, .001, "s"], release: [0, 4, .01, "s"],
  sustain: [0, 1, .01, ""], delay: [0, 1, .01, ""], delayfeedback: [0, .95, .01, ""],
  delaytime: [0, 1, .01, "s"], speed: [.25, 4, .05, "×"], fast: [.25, 8, .25, "×"],
  slow: [.25, 8, .25, "×"], clip: [0, 2, .01, ""], shape: [0, 1, .01, ""],
};

export function numericControl(state: EditorState, call = callHelp(state, state.selection.main.head)) {
  if (!call || call.argument !== 0 || !Object.hasOwn(ranges, call.help.name) ||
      !state.selection.main.empty || state.selection.ranges.length !== 1) return;
  const node = call.args.firstChild?.nextSibling;
  if (node?.name !== "Number" || node.nextSibling?.name !== ")") return;
  const raw = state.sliceDoc(node.from, node.to);
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(raw)) return;
  const [min, max, step, unit] = ranges[call.help.name];
  if (Number(raw) < min || Number(raw) > max) return;
  return { name: call.help.name, from: node.from, to: node.to, min, max, step, unit, raw };
}

export function songChoices(state: EditorState) {
  const { doc } = state;
  if (doc.line(1).text !== "// New song in D minor") return [];
  // The initial incremental parse can still be pending on a busy machine.
  // Only the header is eligible, so a bounded fallback is cheap and deterministic.
  const end = Math.min(4096, doc.line(Math.min(16, doc.lines)).to);
  const cached = syntaxTree(state);
  const tree = cached.length >= end && syntaxTreeAvailable(state, end)
    ? cached : javascriptLanguage.parser.parse(doc.sliceString(0, end));
  const choices = [];
  for (let i = 2; i <= Math.min(16, doc.lines); i++) {
    const line = doc.line(i);
    if (line.to > end) break;
    const match = /^const (PLAY|DRUMS|BASS|CHORDS|MELODY) = '(\w+)' \/\/ (\w+(?:, \w+)+)$/.exec(line.text);
    if (!match) continue;
    const [, name, value, options] = match, values = options.split(", ");
    const from = line.from + line.text.indexOf("'") + 1, to = from + value.length;
    const literal = tree.resolveInner(from, 1);
    if (values.includes(value) && values.length <= 128 && literal.name === "String" && literal.from === from - 1 &&
        literal.to === to + 1 && literal.parent?.parent?.name === "Script")
      choices.push({ name, value, values, from, to });
  }
  return choices;
}
