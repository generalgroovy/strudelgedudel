import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { checkPunch, compTake, sliceTake } from "../src/lib/take-comp.ts";
import { attachTake, MAX_POINTS, normalizeTake, pointKey, readTake, type Take, type TakeControl, type TakeEvent } from "../src/lib/take.ts";
import { takePattern } from "../src/lib/take-pattern.ts";

const unit = 1 / 64;
const point = (at: number, value: number | null, id = "lead", key: TakeControl = "gain"): TakeEvent =>
  ({ type: "control", at, id, key, value });
const section = (at: number, start: number, name = "Start"): TakeEvent => ({ type: "section", at, start, name });
const mix = (at: number, mute: string[] = [], solo: string[] = []): TakeEvent => ({ type: "mix", at, mute, solo });
const take = (...events: TakeEvent[]): Take => normalizeTake({ length: 4, events });
const range = { from: 1.25, to: 2.5 };

test("Punch bounds use whole ticks inside one lap and durations must match", () => {
  assert.deepEqual(checkPunch(range, 4), range);
  assert.deepEqual(checkPunch({ from: 512 - unit, to: 512 }, 512), { from: 512 - unit, to: 512 });
  for (const [from, to] of [[-unit, 1], [1, 1], [2, 1], [0, 4 + unit], [NaN, 1], [0, Infinity], [.1, 2], [1, 1 + unit / 2]]) {
    assert.throws(() => compTake(take(), take(), { from, to }));
    assert.throws(() => sliceTake(take(), { from, to }));
  }
  for (const length of [0, NaN, Infinity, 4.1, 513]) assert.throws(() => checkPunch(range, length), /length/);
  assert.throws(() => compTake(take(), { length: 5, events: [] }, range), /same length/);
  assert.throws(() => compTake(take(), { length: 4, events: [point(0, -1)] }, range));
});

test("Replacing a single control starts at its held value and restores where the base would be at the out point", () => {
  const base = take(point(0, .1), section(.5, 6), point(1.25, .6), point(1.5, .2, "lead", "pan"),
    mix(1.5, ["bass"]), point(2, 0), point(3, null));
  const donor = take(point(1, .7), section(1.25, 4), point(1.5, null), point(1.875, .9),
    point(2, .9), point(2.5, .4), point(2, .3, "bass"), mix(2, ["lead"]));
  const saved = structuredClone([base, donor]);
  const result = compTake(base, donor, range, "lead:gain");
  assert.deepEqual(result, take(point(0, .1), section(.5, 6), point(1.25, .7),
    point(1.5, .2, "lead", "pan"), mix(1.5, ["bass"]), point(1.5, null),
    point(1.875, .9), point(2.5, 0), point(3, null)));
  assert.equal(compTake(result, donor, range, "lead:gain"), result, "No extra undo entry");
  assert.deepEqual([base, donor], saved);
});

test("A missing lane releases to Code. A donor-only lane returns to Code without carrying into the next lap", () => {
  const held = take(point(.25, .2));
  assert.deepEqual(compTake(held, take(), range), take(point(.25, .2), point(1.25, null), point(2.5, .2)));
  assert.deepEqual(compTake(take(), held, range), take(point(1.25, .2), point(2.5, null)));
  assert.deepEqual(compTake(take(), held, { from: 2, to: 4 }), take(point(2, .2)));
  assert.deepEqual(compTake(held, take(), { from: 0, to: 4 }), take());
  assert.deepEqual(compTake(held, take(point(1, .7)), { from: 1, to: 1 + unit }),
    take(point(.25, .2), point(1, .7), point(1 + unit, .2)));
});

test("Mix snapshots reset together, preserve explicit boundary events and ignore ordering within a mute set", () => {
  const base = take(mix(0, ["a", "b"], ["c"]), mix(1.75, [], ["lead"]), mix(2.5, ["d"]), point(2, .2));
  const donor = take(point(0, .8), mix(1.5, ["x"]), mix(2.5, [], ["x"]));
  const result = compTake(base, donor, range, "mix");
  assert.deepEqual(result, take(mix(0, ["a", "b"], ["c"]), mix(1.25), mix(1.5, ["x"]), point(2, .2), mix(2.5, ["d"])));
  const same = take(mix(0, ["b", "a"], ["c"]), mix(1.75, [], ["lead"]));
  assert.equal(compTake(base, same, range, "mix"), base);
  assert.deepEqual(compTake(take(), same, range, "mix"),
    take(mix(1.25, ["b", "a"], ["c"]), mix(1.75, [], ["lead"]), mix(2.5)));
});

test("Section cuts carry the absolute source phase, including jumps under the replacement and implicit routes", () => {
  const base = take(section(.25, 3, "A"), point(1.75, .2), section(1.75, 8, "B"));
  const donor = take(section(.5, 11, "C"), section(2, 7, "D"), section(2.5, 25, "E"));
  assert.deepEqual(compTake(base, donor, range, "section"), take(section(.25, 3, "A"),
    section(1.25, 11.75, "C"), point(1.75, .2), section(2, 7, "D"), section(2.5, 8.75, "B")));
  assert.deepEqual(compTake(take(), donor, range), take(section(1.25, 11.75, "C"),
    section(2, 7, "D"), section(2.5, 2.5)));
  assert.deepEqual(compTake(base, take(), range, "section"),
    take(section(.25, 3, "A"), section(1.25, 1.25), point(1.75, .2), section(2.5, 8.75, "B")));
  assert.deepEqual(compTake(take(section(.25, 3, "A")), take(section(.5, 3.25, "A")), range, "section"),
    take(section(.25, 3, "A")));
});

test("Slicing carries active controls, silence and source phase and excludes both released values and the out point", () => {
  const base = take(section(.5, 3, "B"), point(.5, .3), point(.75, .2, "bass"), point(1, null, "bass"),
    mix(1, ["bass"]), point(1.25, 0), point(1.5, null), section(2, 5, "C"), mix(2.5), point(2.5, .7));
  const sliced = sliceTake(base, range);
  assert.deepEqual(sliced, { length: 1.25, events: [
    section(0, 3.75, "B"), point(0, 0), mix(0, ["bass"]), point(.25, null), section(.75, 5, "C"),
  ] });
  assert.deepEqual(sliceTake(take(), range), { length: 1.25, events: [section(0, 1.25)] });
  assert.deepEqual(sliceTake(take(), { from: 0, to: unit }), { length: unit, events: [] });
  assert.deepEqual(readTake(attachTake("silence", sliced))?.take, sliced);
});

test("Only changed lanes are replaced. Matching states and unrelated edits preserve the original take object", () => {
  const base = take(point(.25, .8), point(1.5, .8), point(2.5, 0), section(3, 5));
  const donor = take(point(.5, .8), point(2.5, null), mix(3, ["lead"]));
  assert.equal(compTake(base, donor, range), base);
  assert.equal(compTake(base, donor, range, "lead:pan"), base);
  const added = compTake(base, take(...donor.events, point(1.5, .4, "bass")), range);
  assert.deepEqual(added.events.filter(e => pointKey(e) !== "bass:gain"), base.events);
  assert.deepEqual(added.events.filter(e => pointKey(e) === "bass:gain"), [point(1.5, .4, "bass"), point(2.5, null, "bass")]);
});

test("Output caps include carry and restoration events", () => {
  const dense = { length: 65, events: Array.from({ length: MAX_POINTS }, (_, i) => point(i * unit, i % 2)) };
  assert.throws(() => compTake(dense, { length: 65, events: [point(64, .5, "bass")] }, { from: 64, to: 64.5 }), /Too many/);
  const long = take(...Array.from({ length: 128 }, (_, i) => point(i * unit, i % 2, "x".repeat(500))));
  assert.throws(() => compTake(take(), long, { from: 0, to: 4 }), /Too much Code/);
  assert.throws(() => sliceTake(take(section(0, 10_000_000)), range), /10000000/);
});

test("Pinned Strudel onsets match absolute donor and base windows, including repeated audition boundaries", async () => {
  const esm = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
  const hooks = registerHooks({ resolve: (name, context, next) => next(name === "@kabelsalat/web" ? esm : name, context) });
  const core = await import("@strudel/core");
  hooks.deregister();
  const voice = (id: string) => core.pure(1).fast(8).withHaps((hits: any[]) => hits.map(h => {
    const source = Number(h.whole.begin);
    return h.withValue(() => ({ id, source, gain: source % 1 })).setContext({ sgVoice: id });
  }));
  const pattern = core.stack(voice("lead"), voice("bass"));
  const base = take(section(.25, 5), mix(.5, ["bass"]), point(.75, .4), point(2, null),
    section(2.125, 3), mix(2.25, ["lead"]), mix(3));
  const donor = take(section(.125, 8), point(.25, .1, "bass"), mix(.5, ["lead"]),
    point(1.375, null, "bass"), mix(1.5), section(1.75, 0), point(2, 0), mix(2.5, ["bass"]));
  const rows = (t: Take, from: number, to: number, offset = 0) => takePattern(pattern, t).queryArc(from, to)
    .filter((h: any) => h.hasOnset()).map((h: any) => [Number(h.whole.begin) + offset, h.value])
    .sort(([a]: number[], [b]: number[]) => a - b);
  const { from, to } = range;
  const comp = compTake(base, donor, range);
  assert.deepEqual(rows(comp, 0, 4), [...rows(base, 0, from), ...rows(donor, from, to), ...rows(base, to, 4)]);
  const slice = sliceTake(comp, range);
  assert.deepEqual(rows(slice, 0, 2 * slice.length),
    [...rows(donor, from, to, -from), ...rows(donor, from, to, -from + slice.length)]);
  const sustained = takePattern(core.pure(1), sliceTake(take(), { from: .5, to: .75 }));
  assert.ok(sustained.queryArc(0, .25).every((h: any) => !h.hasOnset()), "A held note does not restart at a cut");
});
