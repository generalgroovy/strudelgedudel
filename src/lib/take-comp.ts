import { PLAY_LIMIT } from "./audio";
import { attachTake, MAX_BARS, MAX_POINTS, normalizeTake, pointKey, tick, type Take, type TakeEvent } from "./take";

/** Half-open interval on the take clock, in cycles. */
export type Punch = { from: number; to: number };

export function checkPunch(range: Punch, length: number): Punch {
  if (!Number.isFinite(length) || length < 1 / 64 || length > MAX_BARS || tick(length) !== length)
    throw Error("Check the take length.");
  if (!Number.isFinite(range?.from) || !Number.isFinite(range?.to) ||
      tick(range.from) !== range.from || tick(range.to) !== range.to)
    throw Error("Choose a range on the 1/16-beat grid.");
  if (range.from < 0 || range.to > length) throw Error("Keep the range inside the take.");
  if (range.from >= range.to) throw Error("Choose an end after the start.");
  return { from: range.from, to: range.to };
}

const start: TakeEvent = { type: "section", name: "Start", at: 0, start: 0 };

function original(point: TakeEvent): TakeEvent {
  if (point.type === "section") return start;
  if (point.type === "mix") return { type: "mix", at: 0, mute: [], solo: [] };
  return { ...point, at: 0, value: null };
}

function lanes(take: Take, selected?: string) {
  const groups = new Map<string, TakeEvent[]>();
  for (const event of take.events) {
    const key = pointKey(event);
    if (selected !== undefined && key !== selected) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(event);
  }
  return groups;
}

function sameMembers(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const ids = new Set(a);
  return b.every(id => ids.has(id));
}

/** Compare effective states of the same lane. A section advances while a control holds. */
function same(a: TakeEvent, b: TakeEvent) {
  if (a.type === "control") return b.type === "control" && a.value === b.value;
  if (a.type === "mix") return b.type === "mix" && sameMembers(a.mute, b.mute) && sameMembers(a.solo, b.solo);
  return b.type === "section" && a.name === b.name && a.start - a.at === b.start - b.at;
}

function carry(event: TakeEvent, at: number): TakeEvent {
  if (event.at === at) return event;
  return event.type === "section" ? { ...event, at, start: event.start + at - event.at } : { ...event, at };
}

/** Express this passage relative to the state immediately before the cut.
 * Keep explicit section markers, which also serve as named launch targets. */
function passage(rows: TakeEvent[], { from, to }: Punch, initial: TakeEvent, before: TakeEvent) {
  const points: TakeEvent[] = [];
  let i = 0, held = initial;
  while (i < rows.length && rows[i].at <= from) held = rows[i++];
  if (!same(held, before) || (held.type === "section" && i > 0 && held.at === from)) points.push(carry(held, from));
  while (i < rows.length && rows[i].at < to) {
    const event = rows[i++];
    if (event.type === "section" || !same(event, held)) points.push(event);
    held = event;
  }
  return { points, held, hasEnd: rows[i]?.at === to };
}

function finish(length: number, events: TakeEvent[]) {
  if (events.length > MAX_POINTS) throw Error("Too many changes. Choose a shorter range or one lane.");
  const result = normalizeTake({ length, events });
  if (attachTake("", result).length > PLAY_LIMIT) throw Error("Too much Code. Choose a shorter range or one lane.");
  return result;
}

/** Replace one lane or the full performance, without shifting any later events. */
export function compTake(base: Take, donor: Take, range: Punch, lane?: string): Take {
  const { from, to } = checkPunch(range, base.length);
  if (donor.length !== base.length) throw Error("Choose takes of the same length.");
  const source = normalizeTake(base), other = normalizeTake(donor);
  const a = lanes(source, lane), b = lanes(other, lane);
  const changed = new Set<string>(), incoming = new Set<TakeEvent>();
  const edges: TakeEvent[] = [];
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const left = a.get(key) ?? [], right = b.get(key) ?? [];
    const initial = original(left[0] ?? right[0]);
    let before = initial;
    for (const e of left) { if (e.at >= from) break; before = e; }
    const old = passage(left, range, initial, before);
    const next = passage(right, range, initial, before);
    if (old.points.length === next.points.length &&
        old.points.every((p, i) => p.at === next.points[i].at && same(p, next.points[i]))) continue;

    changed.add(key);
    for (const event of next.points) incoming.add(event);
    // An event exactly at the out point already supplies the correct state.
    if (to < source.length && !old.hasEnd && !same(old.held, next.held)) edges.push(carry(old.held, to));
  }
  if (!changed.size) return base;
  const events = source.events.filter(e => e.at < from || e.at >= to || !changed.has(pointKey(e)));
  // Keep the donor's order at simultaneous ticks, then add any synthesized boundary states.
  for (const e of other.events) if (incoming.delete(e)) events.push(e);
  return finish(source.length, [...events, ...incoming, ...edges]);
}

/** Loop an audition at time zero with the original absolute source position and held controls. */
export function sliceTake(base: Take, range: Punch): Take {
  const { from, to } = checkPunch(range, base.length);
  const groups = lanes(normalizeTake(base));
  if (!groups.has("section")) groups.set("section", []);
  const events: TakeEvent[] = [];
  for (const rows of groups.values()) {
    const initial = original(rows[0] ?? start);
    // At the cut, the preview clock starts from zero.
    const before = { ...initial, at: from };
    for (const e of passage(rows, range, initial, before).points) events.push({ ...e, at: e.at - from });
  }
  return finish(to - from, events);
}
