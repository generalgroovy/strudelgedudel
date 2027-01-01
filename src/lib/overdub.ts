import { checkPunch, type Punch } from "./take-comp";
import { leadStart } from "./punch-playback";
import type { LiveFrame } from "./live";
import {
  MAX_POINTS, pointKey, tick, type Gesture, type Take, type TakeChange, type TakeControl,
  type TakeEvent, type TakeMix,
} from "./take";

type Clock = NonNullable<LiveFrame["clock"]>;
type Marker = Extract<TakeEvent, { type: "section" }>;
type Control = Extract<TakeEvent, { type: "control" }>;
type Route = { at: number; offset: number };
export type LayerChange = TakeChange & { touched?: string[] };
export type LayerPoint = LayerChange & { at: number };
export type PunchedMix = TakeMix & { touched: string[] };
const clear = (): TakeMix => ({ mute: [], solo: [] });

/** A mix gesture owns only the voices touched since the last Resume mix. */
export function combineMix(original: TakeMix, layer?: PunchedMix): TakeMix {
  if (!layer?.touched.length) return original;
  const ids = new Set(layer.touched);
  return {
    mute: original.mute.filter(id => !ids.has(id)).concat(layer.mute.filter(id => ids.has(id))),
    solo: original.solo.filter(id => !ids.has(id)).concat(layer.solo.filter(id => ids.has(id))),
  };
}

// A jump selects a passage of the previous performance. Flatten that passage
// back to source beats so one ordinary take can represent any number of passes.
function routeSections(base: Take, routes: Route[], end: number): Marker[] {
  const sections = base.events.filter(e => e.type === "section");
  if (!routes.length) return sections;
  if (!sections.length || sections[0].at !== 0)
    sections.unshift({ type: "section", name: "Start", at: 0, start: 0 });
  const result = sections.filter(e => e.at < routes[0].at);
  const changes = end < base.length ? [...routes, { at: end, offset: 0 }] : routes;
  for (const [i, { at, offset }] of changes.entries()) {
    const until = changes[i + 1]?.at ?? base.length;
    let pos = at;
    while (pos < until) {
      const phase = ((pos + offset) % base.length + base.length) % base.length;
      const next = sections.findIndex(e => e.at > phase);
      const section = sections[next < 0 ? sections.length - 1 : next - 1];
      result.push({ ...section, at: pos, start: section.start + (phase - section.at) });
      pos += (sections[next]?.at ?? base.length) - phase;
    }
  }
  return result;
}

/** Merge in chronological order. Each original lane keeps evolving in the
 * background, even while a hand is holding a different value. Releasing at a
 * tick restores the value that would have been playing at that exact tick. */
export function layerTake(base: Take, points: LayerPoint[], end = base.length, routes: Route[] = []): Take {
  const output: TakeEvent[] = routeSections(base, routes, end);
  const original = new Map<string, Control>();
  const held = new Map<string, Control>();
  let mix: TakeMix = clear(), manual: PunchedMix | undefined;
  const incoming = points.filter(e => e.at >= 0 && e.at < end);
  const pointsSet = new Set(incoming);
  // Stable sort keeps original rows first at a shared tick.
  const changes: LayerPoint[] = [...base.events.filter(e => e.type !== "section"), ...incoming];
  changes.sort((a, b) => a.at - b.at);
  const write = (event: TakeEvent) => output.push(event);
  function resume(event: Control, at: number) {
    const key = pointKey(event);
    held.delete(key);
    write({ ...event, at, value: original.get(key)?.value ?? null });
  }
  let restored = false;
  function restore(at: number) {
    if (restored || at >= base.length) return;
    restored = true;
    if (manual?.touched.length) write({ type: "mix", at, mute: mix.mute, solo: mix.solo });
    manual = undefined;
    for (const e of held.values()) resume(e, at);
  }
  for (const e of changes) {
    if (e.at >= end) restore(end);
    const fresh = pointsSet.has(e);
    if (e.type === "mix") {
      if (fresh) manual = { ...e, touched: e.touched ?? [] };
      else mix = e;
      const { mute, solo } = combineMix(mix, manual);
      write({ type: "mix", at: e.at, mute, solo });
    } else {
      const key = pointKey(e);
      if (!fresh) {
        original.set(key, e);
        if (!held.has(key)) write(e);
      } else if (e.value === null) resume(e, e.at);
      else { held.set(key, e); write(e); }
    }
  }
  restore(end);
  const unique = new Map<string, TakeEvent>();
  for (const e of output) unique.set(e.at + "/" + pointKey(e), e);
  return { length: base.length, events: [...unique.values()].sort((a, b) => a.at - b.at) };
}

/** A pass runs from the current playhead to the end of this lap. */
export class Overdub {
  readonly origin: number;
  private since = 0;
  private offset = 0;
  private points = new Map<string, LayerPoint>();
  private routes: Route[] = [];
  private controls = new Map<string, Gesture>();
  private original: TakeMix = clear();
  private cursor = 0;
  private touched = new Set<string>();
  elapsed = 0;
  full = false;
  revision = 0;

  constructor(readonly base: Take, clock?: Clock, readonly punch?: Punch) {
    if (punch) checkPunch(punch, base.length);
    this.origin = clock ? Math.floor(clock.cycle / base.length) * base.length : 0;
    this.since = clock?.since ?? 0;
    this.offset = clock?.offset ?? 0;
    if (punch) this.elapsed = leadStart(punch);
    this.advance(clock ?? { cycle: this.elapsed, offset: 0, since: 0 });
  }
  get count() { return this.points.size + this.routes.length; }
  get limit() { return this.punch?.to ?? this.base.length; }
  get done() { return this.elapsed >= this.limit; }
  get overridingMix() { return !!this.touched.size; }
  value(id: string, key: TakeControl) { return this.controls.get(id + ":" + key)?.value; }
  mix(current: TakeMix) { return combineMix(this.original, { ...current, touched: [...this.touched] }); }
  touch(id: string | undefined, current: TakeMix): LayerChange {
    if (id) this.touched.add(id);
    else this.touched.clear();
    return { type: "mix", ...current, touched: [...this.touched] };
  }
  advance(clock: Clock) {
    this.elapsed = Math.min(this.limit, Math.max(this.elapsed, clock.cycle - this.origin));
    if (clock.cycle >= clock.since && (this.since !== clock.since || this.offset !== clock.offset)) {
      this.since = clock.since;
      this.offset = clock.offset;
      const at = tick(this.since - this.origin);
      if (at >= (this.punch?.from ?? 0) && at < this.limit) this.routes.push({ at, offset: tick(clock.offset) });
    }
    const rows = this.base.events;
    while (this.cursor < rows.length && rows[this.cursor].at <= Math.max(0, this.elapsed)) {
      const e = rows[this.cursor++];
      if (e.type === "mix") this.original = e;
      else if (e.type === "control") { this.controls.set(pointKey(e), e); this.revision++; }
    }
    this.full ||= this.count >= MAX_POINTS;
  }
  write(point: LayerPoint) {
    const at = tick(point.at - this.origin);
    if (this.full || at < (this.punch?.from ?? 0) || at >= this.limit) return;
    this.points.set(at + "/" + pointKey(point), { ...point, at });
    this.full = this.count >= MAX_POINTS;
  }

  finish(fits: (take: Take) => boolean) {
    // Keep an audible final gesture even on a grid edge. Ignore queued writes.
    const end = Math.min(this.limit, (Math.floor(this.elapsed * 64) + 1) / 64);
    const points = [...this.points.values()].filter(e => e.at < end);
    const rows = [...new Set([...points, ...this.routes].map(e => e.at))].sort((a, b) => a - b);
    if (!rows.length) return this.base;
    const pass = (limit: number) => layerTake(this.base, points, limit, this.routes.filter(e => e.at < limit));
    const result = pass(end);
    if (result.events.length <= MAX_POINTS && fits(result)) return result;
    // The source is always recoverable. Keep the longest fitting prefix we
    // find without ever truncating or deleting unrelated original lanes.
    this.full = true;
    let lo = 0, hi = rows.length, best = this.base;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const next = pass(rows[mid]);
      if (next.events.length <= MAX_POINTS && fits(next)) { best = next; lo = mid + 1; }
      else hi = mid;
    }
    return best;
  }
}
