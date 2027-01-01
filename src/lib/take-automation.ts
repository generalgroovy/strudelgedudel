import { PLAY_LIMIT } from "./audio";
import { knobs } from "./part-controls";
import { attachTake, MAX_POINTS, normalizeTake, tick, type Take, type TakeEvent } from "./take";

export type AutomationRange = { from: number; to: number };
export type TakeShape = "linear" | "ease" | "smooth" | "thin";
type Point = Extract<TakeEvent, { type: "control" }> & { value: number };
type Edit = AutomationRange & { type: TakeShape; step: number };
const unit = 1 / 64;
const numeric = (e?: TakeEvent): e is Point => e?.type === "control" && e.value !== null;

/** A reset hands this control back to the source. Never join gestures across it. */
export function takeGesture(take: Take, selected?: TakeEvent) {
  if (!numeric(selected)) return;
  const points: Point[] = [];
  let index = -1, stop = take.length;
  for (const e of take.events) {
    if (e.type !== "control" || e.id !== selected.id || e.key !== selected.key) continue;
    if (!numeric(e)) {
      if (index >= 0) { stop = e.at; break; }
      points.length = 0;
      continue;
    }
    if (e.at === selected.at) index = points.length;
    points.push(e);
  }
  if (index < 0) return;
  const start = Math.min(index, points.length - 2);
  const range = start < 0 ? undefined : { from: points[start].at, to: points[start + 1].at };
  const end = Math.min(selected.at + 1, stop - unit);
  const endpoint = !range && end - selected.at >= 2 * unit ? { ...points[index], at: end } : undefined;
  return { points, range, endpoint };
}

function interpolate(a: Point, b: Point, at: number, ease = false) {
  const x = (at - a.at) / (b.at - a.at);
  const f = ease ? x * x * (3 - 2 * x) : x;
  return a.value + (b.value - a.value) * f;
}

function ramp(points: Point[], step: number, ease: boolean, available: number) {
  const a = points[0], b = points.at(-1)!;
  const duration = b.at - a.at;
  if (duration < 2 * unit) throw Error("Choose points at least ⅛ beat apart.");
  if (!Number.isFinite(step) || tick(step) !== step || step < unit || step > 1)
    throw Error("Choose a step from 1/16 beat to one bar.");
  if (a.value === b.value) return [a, b];
  // A single midpoint would make Ease and Linear identical. Subdivide short
  // spans into quarters when possible, staying on whole take ticks.
  const interval = step * 2 < duration ? step : Math.max(unit, Math.floor(duration / (4 * unit)) * unit);
  if (Math.ceil(duration / interval) + 1 > available)
    throw Error("Too many points. Choose a larger Step or a shorter range.");
  const output = [a];
  for (let at = a.at + interval; at < b.at; at += interval) {
    const value = Number(interpolate(a, b, at, ease).toFixed(6));
    output.push({ ...a, at, value });
  }
  output.push(b);
  return output;
}

/** One time-weighted pass. An unevenly sampled straight line stays straight. */
function smooth(points: Point[]) {
  return points.map((point, i) => {
    if (!i || i === points.length - 1) return point;
    const center = interpolate(points[i - 1], points[i + 1], point.at);
    if (Math.abs(center - point.value) < 1e-10) return point;
    const value = Number(((point.value + center) / 2).toFixed(6));
    return { ...point, value };
  });
}

/** Playback holds each value until the next point. Thin only alternate samples
 * on slopes, keeping peaks, dips, plateau edges and sharp changes of slope. */
function thin(points: Point[]) {
  const [, min, max] = knobs[points[0].key];
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], p = points[i], b = points[i + 1];
    const turn = Math.sign(p.value - a.value) !== Math.sign(b.value - p.value);
    const corner = Math.abs(p.value - interpolate(a, b, p.at)) > (max - min) * .025;
    if (turn || corner || (p.value !== a.value && result.at(-1) !== a)) result.push(p);
  }
  return [...result, points.at(-1)!];
}

/** Bake a single lane into ordinary take events. Callers commit only changed results. */
export function editTakeAutomation(source: Take, selected: TakeEvent, edit: Edit) {
  const take = normalizeTake(source);
  const run = takeGesture(take, selected);
  const { from, to, type } = edit;
  if (!run) throw Error("Choose a numeric control point.");
  const points = run.points.filter(p => p.at >= from && p.at <= to);
  if (points.length < 2 || points[0].at !== from || points.at(-1)!.at !== to)
    throw Error("Choose two points on this control without crossing Original.");
  if ((type === "smooth" || type === "thin") && points.length < 3)
    return { take: source, message: run.points.length > 2 ? "Choose All points or select at least three." : "Add a third point first." };
  const available = MAX_POINTS - take.events.length + points.length;
  const output = type === "thin" ? thin(points) : type === "smooth" ? smooth(points) :
    ramp(points, edit.step, type === "ease", available);
  const unchanged = points.length === output.length &&
    points.every((p, i) => p.at === output[i].at && p.value === output[i].value);
  if (unchanged) {
    const message = type === "thin" ? "No redundant points." :
      type === "smooth" ? "Already smooth." :
      points[0].value === points.at(-1)!.value ? "Both ends have the same value." : "This ramp is already set.";
    return { take: source, message };
  }

  // Preserve the order of simultaneous controls, mix snapshots and section launches.
  const touched = new Set<TakeEvent>(points);
  const replacements = new Map(output.map(p => [p.at, p]));
  const events: TakeEvent[] = [];
  for (const event of take.events) {
    if (!touched.has(event)) events.push(event);
    else {
      const replacement = replacements.get(event.at);
      if (replacement) events.push(replacement);
      replacements.delete(event.at);
    }
  }
  events.push(...replacements.values());
  const next = normalizeTake({ length: take.length, events });
  if (output.length > points.length && attachTake("", next).length > PLAY_LIMIT)
    throw Error("Too much Code. Choose a larger Step or a shorter range.");
  const labels = { linear: "Linear ramp", ease: "Eased ramp", smooth: "Smoothed", thin: "Thinned" };
  const count = (points.length === output.length ? "" : points.length + " → ") + output.length;
  return { take: next, message: labels[type] + " · " + count + " points" };
}
