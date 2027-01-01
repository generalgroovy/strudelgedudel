import { parseExpressionAt, type Expression } from "acorn";
import { readSong, type Lane } from "./parts";
import { PLAY_LIMIT } from "./audio";
import { automationCode, parseAutomation, type Automation } from "./automation";

export const knobs = {
  gain: ["Gain", 0, 1, .01, .5],
  pan: ["Pan", 0, 1, .01, .5],
  lpf: ["Low pass", 20, 20000, 10, 1600],
  hpf: ["High pass", 20, 20000, 10, 120],
  room: ["Reverb", 0, 1, .01, .2],
  delay: ["Delay", 0, 1, .01, .25],
  delaytime: ["Delay time", 0, 1, .01, .25],
  attack: ["Attack", 0, 2, .001, .01],
  decay: ["Decay", 0, 4, .01, .15],
  sustain: ["Sustain", 0, 1, .01, .5],
  release: ["Release", 0, 4, .01, .4],
  fast: ["Faster", .25, 8, .25, 2],
  slow: ["Slower", .25, 8, .25, 2],
} as const;
export type Knob = keyof typeof knobs;
type Setting = {
  from: number; to: number; start: number; end: number;
  value?: number; automation?: Automation; removable: boolean;
};
const automatable: Knob[] = (Object.keys(knobs) as Knob[]).filter(key => key !== "fast" && key !== "slow");

/** A user can bind e.g. 'sine' to their own pattern. Leave those names to Code. */
function signalGuard(source: string) {
  let body: ReturnType<typeof readSong>["body"] | undefined;
  return (a: Automation) => {
    const name = a.shape === "steps" ? "sequence" : a.shape;
    if (!source.includes(name) && !source.includes("\\")) return false;
    body ??= readSong(source).body;
    return body.some(statement => {
      if (statement.type === "VariableDeclaration") return statement.declarations.some(({ id }) =>
        id.type === "Identifier" ? id.name === name : /\\/.test(source.slice(id.start, id.end)) || source.slice(id.start, id.end).includes(name));
      return (statement.type === "FunctionDeclaration" || statement.type === "ClassDeclaration") && statement.id?.name === name;
    });
  };
}

/** Read the outer method chain only. Expressions inside strings, callbacks and modulators stay intact. */
export function partControls(source: string, lane: Lane) {
  if (lane.disabled) return;
  const { from, to } = lane;
  const text = source.slice(from, to);
  let node: Expression;
  try { node = parseExpressionAt(text, 0, { ecmaVersion: 2022, preserveParens: true }); }
  catch { return; }
  if (node.end !== text.length || !["CallExpression", "Identifier", "ParenthesizedExpression"].includes(node.type)) return;
  const controls = new Map<Knob, Setting>();
  const shadowed = signalGuard(source);
  while (true) {
    if (node.type === "ParenthesizedExpression") { node = node.expression; continue; }
    if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression" ||
        node.callee.object.type === "Super" || node.callee.computed || node.callee.property.type !== "Identifier") break;
    const { property, object } = node.callee;
    const key = property.name as Knob;
    if (Object.hasOwn(knobs, key) && !controls.has(key)) {
      const arg = node.arguments[0];
      const raw = arg && text.slice(arg.start, arg.end);
      const value = node.arguments.length === 1 && arg.type === "Literal" && typeof arg.value === "number" &&
        /^(?:\d+\.?\d*|\.\d+)$/.test(raw) ? arg.value : undefined;
      const [, min, max] = knobs[key];
      let automation = node.arguments.length === 1 && arg.type !== "SpreadElement" && automatable.includes(key)
        ? parseAutomation(arg, text, min, max) : undefined;
      if (automation && shadowed(automation)) automation = undefined;
      // Retain comments between calls, even when removing the argument would be syntactically valid.
      controls.set(key, {
        from: from + (arg?.start ?? property.start), to: from + (arg?.end ?? property.end),
        start: from + object.end, end: from + node.end, value, automation,
        removable: (value !== undefined || !!automation) && !text.slice(object.end, node.end).includes("/"),
      });
    }
    node = object;
  }
  return controls;
}

/** Each operation produces one CodeMirror transaction and no implicit evaluation. */
export function editControl(source: string, lane: Lane, key: Knob, value: number | null) {
  const controls = partControls(source, lane);
  if (!controls || !Object.hasOwn(knobs, key)) throw Error("Edit this effect in Code.");
  const current = controls.get(key);
  if (current && current.value === undefined) throw Error("This value uses a pattern. Edit it in Code.");
  const [, min, max] = knobs[key];
  if (value !== null && (!Number.isFinite(value) || value < min || value > max)) throw Error("Choose " + min + "–" + max + ".");
  return plan(source, lane, key, current, value === null ? null : String(value));
}

export function automationTargets(controls: Map<Knob, Setting>) {
  return automatable.filter(key => {
    const current = controls.get(key);
    const [, min, max] = knobs[key];
    return !current || current.automation || (current.value !== undefined && current.value >= min && current.value <= max);
  });
}

export function editAutomation(source: string, lane: Lane, key: Knob, a: Automation | null) {
  const controls = partControls(source, lane);
  if (!controls || !automationTargets(controls).includes(key)) throw Error("Edit this effect in Code.");
  const current = controls.get(key);
  if (!a && !current?.automation) throw Error("No automation to remove.");
  if (a && signalGuard(source)(a)) throw Error("This song defines that signal. Choose another or edit in Code.");
  const [, min, max] = knobs[key];
  const expression = a && automationCode(a, min, max);
  // Opening a hand-written curve and accepting without changes must preserve its formatting.
  const same = current?.automation && expression === automationCode(current.automation, min, max);
  return plan(source, lane, key, current, same && current ? source.slice(current.from, current.to) : expression);
}

function plan(source: string, lane: Lane, key: Knob, current: Setting | undefined, value: string | null) {
  if (value === null && !current?.removable) throw Error("Remove this control in Code to preserve its comments.");
  const change = value === null
    ? { from: current!.start, to: current!.end, insert: "" }
    : current ? { from: current.from, to: current.to, insert: value }
      : { from: lane.to, to: lane.to, insert: "." + key + "(" + value + ")" };
  if (source.length + change.insert.length - (change.to - change.from) > PLAY_LIMIT)
    throw Error("This would exceed 60,000 characters.");
  return { changes: [change], position: change.from };
}

export function atCursor(source: string, lanes: Lane[], cursor: number) {
  const hit = lanes.filter(lane => lane.from <= cursor && cursor <= lane.to ||
    lane.spans.some(span => span.start <= cursor && cursor <= span.end));
  if (hit.length === 1) return hit[0];
  const line = source.lastIndexOf("\n", cursor - 1) + 1;
  const end = source.indexOf("\n", cursor);
  const same = lanes.filter(lane => lane.from >= line && (end < 0 || lane.from <= end));
  if (same.length === 1) return same[0];
}
