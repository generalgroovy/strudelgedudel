import type { Expression, SpreadElement } from "acorn";

export const waves = {
  sine: "Sine", cosine: "Cosine", tri: "Triangle", saw: "Rise", isaw: "Fall", square: "Square",
};
export type Wave = keyof typeof waves;
export type Automation = {
  shape: Wave | "steps";
  steps: number[];
  low: number;
  high: number;
  cycles: number;
};
export const minCycles = 1 / 64;
export const maxCycles = 64;
export const maxSteps = 32;
const unit = (value: number) => Number.isFinite(value) && value >= 0 && value <= 1;
const snap = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;

/** The pinned Strudel signals are unipolar. A square starts low, a triangle rises first. */
export function waveAt(shape: Wave, t: number) {
  switch (shape) {
    case "sine": return (1 + Math.sin(2 * Math.PI * t)) / 2;
    case "cosine": return (1 + Math.cos(2 * Math.PI * t)) / 2;
    case "tri": return 1 - Math.abs(2 * t - 1);
    case "saw": return t;
    case "isaw": return 1 - t;
    case "square": return t < .5 ? 0 : 1;
  }
}

export function sampleSteps(shape: Automation["shape"], steps: number[], count: number) {
  return Array.from({ length: count }, (_, i) => shape === "steps"
    ? steps[Math.floor(i * steps.length / count)]
    : snap(waveAt(shape, i / count)));
}

/** Interpolate through skipped columns when a fast pointer crosses the graph. */
export function drawSteps(steps: number[], from: number, to: number, value: number) {
  const start = steps[from];
  for (let i = from; i !== to; i += Math.sign(to - from)) {
    steps[i] = snap(start + (value - start) * (i - from) / (to - from));
  }
  steps[to] = snap(value);
}

function validate(a: Automation, min: number, max: number) {
  if (!Number.isFinite(a.low) || !Number.isFinite(a.high) || a.low < min || a.high > max || a.low >= a.high)
    throw Error("Use " + min + "–" + max + " with Low below High.");
  if (!Number.isFinite(a.cycles) || a.cycles < minCycles || a.cycles > maxCycles) throw Error("Use 1/64 to 64 cycles per repeat.");
  if (a.shape === "steps") {
    if (a.steps.length < 2 || a.steps.length > maxSteps || !a.steps.every(unit))
      throw Error("Use 2–32 steps between 0 and 1.");
  } else if (!Object.hasOwn(waves, a.shape)) throw Error("Choose a wave.");
}

export function automationCode(a: Automation, min: number, max: number) {
  validate(a, min, max);
  const signal = a.shape === "steps" ? "sequence(" + a.steps.join(", ") + ")" : a.shape;
  const range = a.low === 0 && a.high === 1 ? "" : ".range(" + a.low + ", " + a.high + ")";
  const speed = a.cycles === 1 ? "" : a.cycles < 1 && Number.isInteger(1 / a.cycles)
    ? ".fast(" + (1 / a.cycles) + ")" : ".slow(" + a.cycles + ")";
  return signal + range + speed;
}

const numeric = (arg: Expression | SpreadElement) => arg.type === "Literal" && typeof arg.value === "number" ? arg.value : NaN;

/** Whitelist complete AST shapes. Never evaluate code or discard a comment, callback or extra argument. */
export function parseAutomation(arg: Expression, source: string, min: number, max: number): Automation | undefined {
  if (source.slice(arg.start, arg.end).includes("/")) return;
  let low = 0, high = 1, cycles = 1, ranged = false, timed = false;
  while (arg.type === "CallExpression" && arg.callee.type === "MemberExpression") {
    const { callee, arguments: args } = arg;
    if (callee.computed || callee.object.type === "Super" || callee.property.type !== "Identifier") return;
    const method = callee.property.name;
    if (method === "range" && !ranged && args.length === 2) {
      [low, high] = args.map(numeric);
      ranged = true;
    } else if ((method === "fast" || method === "slow") && !timed && args.length === 1) {
      const rate = numeric(args[0]);
      cycles = method === "fast" ? 1 / rate : rate;
      timed = true;
    } else return;
    arg = callee.object;
  }
  let shape: Automation["shape"], steps: number[] = [];
  if (arg.type === "Identifier" && Object.hasOwn(waves, arg.name)) {
    shape = arg.name as Wave;
  } else if (arg.type === "CallExpression" && arg.callee.type === "Identifier" && arg.callee.name === "sequence") {
    steps = arg.arguments.map(numeric);
    shape = "steps";
  } else return;
  const value = { shape, steps, low, high, cycles };
  try { validate(value, min, max); return value; }
  catch { return; }
}
