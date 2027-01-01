import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { knobs } from "../src/lib/part-controls.ts";
import { attachTake, normalizeTake, readTake, takeKeys, type Take, type TakeControl, type TakeEvent } from "../src/lib/take.ts";
import { editTakeAutomation, takeGesture, type TakeShape } from "../src/lib/take-automation.ts";
import { takePattern } from "../src/lib/take-pattern.ts";
import { collectOnsets } from "../src/lib/wav.ts";

const unit = 1 / 64;
const point = (at: number, value: number | null, id = "lead", key: TakeControl = "gain"): TakeEvent =>
  ({ type: "control", at, key, value, id });
const shape = (take: Take, type: TakeShape, from = 0, to = 1, step = .25) =>
  editTakeAutomation(take, point(from, 0), { type, from, to, step });
const values = (take: Take) => take.events.flatMap(e =>
  e.type === "control" && e.id === "lead" && e.key === "gain" ? [e.value] : []);
const input: Take = {
  length: 2,
  events: [
    point(0, 0), point(.25, .6, "bass"), point(.375, .9),
    { type: "mix", at: .5, mute: ["bass"], solo: [] },
    { type: "section", name: "Repeat", at: .5, start: 0 },
    point(.5, null, "lead", "pan"), point(1, 1), point(1.25, null), point(1.5, .2),
  ],
};

test("selection follows one control up to the next Original, including single-point and last-point defaults", () => {
  assert.deepEqual(takeGesture(input, input.events[0])?.range, { from: 0, to: .375 });
  assert.deepEqual(takeGesture(input, input.events[6])?.range, { from: .375, to: 1 });
  assert.equal(takeGesture(input, input.events[7]), undefined);
  assert.deepEqual(takeGesture(input, input.events[8])?.endpoint, point(2 - unit, .2));
  const short = { length: 1, events: [point(0, .4), point(unit, null), point(.5, .1)] };
  assert.equal(takeGesture(short, short.events[0])?.endpoint, undefined);
  assert.throws(() => shape(input, "linear", 0, 1.5), /Original/);
  assert.throws(() => shape(input, "thin", 0, .5), /two points/);
  assert.throws(() => shape(input, "linear", .5, 1), /numeric control/);
  assert.equal(takeGesture({ length: 2 * unit, events: [short.events[0]] }, short.events[0])?.endpoint, undefined);
});

test("ramps replace only the chosen series and keep unrelated simultaneous events in order", () => {
  const saved = structuredClone(input);
  const linear = shape(input, "linear").take;
  assert.deepEqual(values(linear), [0, .25, .5, .75, 1, null, .2]);
  const eased = shape(input, "ease").take;
  assert.deepEqual(values(eased), [0, .15625, .5, .84375, 1, null, .2]);
  for (const result of [linear, eased]) {
    const unaffected = (e: TakeEvent) => e.type !== "control" || e.id !== "lead" || e.key !== "gain" || e.at >= 1;
    assert.deepEqual(result.events.filter(unaffected), input.events.filter(unaffected));
    assert.deepEqual(readTake(attachTake("silence", result))?.take, result);
    assert.deepEqual(normalizeTake(result), result);
  }
  assert.equal(shape(eased, "ease").take, eased, "No extra undo entry when reapplying a shape");
  assert.deepEqual(input, saved);
});

test("short ranges subdivide a coarse Step without emitting fractional ticks or crossing a release", () => {
  const take = { length: 1, events: [point(0, 1), point(.25, 0), point(.25 + unit, null)] };
  assert.deepEqual(values(shape(take, "linear", 0, .25, 1).take), [1, .75, .5, .25, 0, null]);
  const tiny = { length: 3 * unit, events: [point(0, 0), point(2 * unit, 1)] };
  assert.deepEqual(values(shape(tiny, "ease", 0, 2 * unit).take), [0, .5, 1]);
  assert.throws(() => shape({ length: 1, events: [point(0, 0), point(unit, 1)] }, "linear", 0, unit), /apart/);
  for (const step of [0, NaN, -.25, unit / 2, 1.5]) assert.throws(() => shape(input, "linear", 0, 1, step), /step/);
});

test("smoothing uses the original irregular spacing in one pass and preserves the exact endpoints", () => {
  const uneven = { length: 2, events: [point(0, 0), point(.125, .75), point(.5, .5), point(.75, 1), point(1, 0)] };
  assert.deepEqual(values(shape(uneven, "smooth", 0, .75).take), [0, .4375, .7, 1, 0]);
  const straight = { length: 2, events: [point(0, 0), point(.125, .125), point(1, 1)] };
  assert.equal(shape(straight, "smooth").take, straight);
  assert.equal(shape(straight, "smooth", 0, .125).take, straight);
});

test("thinning keeps peaks, dips, plateau boundaries and endpoints without flattening a ramp in one pass", () => {
  const data = [0, .25, .5, .75, 1, .75, .5, .25, 0, .25, .5, .5, .5, .25, 0];
  const take = { length: 1, events: data.map((v, i) => point(i * unit, v)) };
  const next = shape(take, "thin", 0, 14 * unit).take;
  assert.deepEqual(next.events.map(e => e.at / unit), [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.deepEqual(values(next), [0, .5, 1, .5, 0, .5, .5, 0]);
  const corners = { length: 2, events: [point(0, 0), point(.5, .99), point(1, 1)] };
  assert.equal(shape(corners, "thin").take, corners);
});

test("all parameter ranges are respected and oversized take tables are rejected before committing", () => {
  for (const key of takeKeys) {
    const [, min, max] = knobs[key];
    const take = { length: 2, events: [point(0, max, "a", key), point(1, min, "a", key)] };
    const next = editTakeAutomation(take, take.events[0], { type: "ease", from: 0, to: 1, step: unit }).take;
    assert.equal(next.events.length, 65);
    assert.ok(next.events.every(e => e.type === "control" && e.value !== null && e.value >= min && e.value <= max));
  }
  const large = { length: 512, events: [point(0, 0), point(511, 1)] };
  assert.throws(() => shape(large, "linear", 0, 511, unit), /Too many points/);
  const id = "x".repeat(500);
  const long = { length: 3, events: [point(0, 0, id), point(2, 1, id)] };
  assert.throws(() => editTakeAutomation(long, long.events[0], { type: "ease", from: 0, to: 2, step: unit }), /Too much Code/);
});

test("the pinned pattern runtime and WAV collection use the same baked onset values, including reset and wrap", async () => {
  const esm = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
  const hooks = registerHooks({ resolve: (name, context, next) => next(name === "@kabelsalat/web" ? esm : name, context) });
  const core = await import("@strudel/core");
  hooks.deregister();
  const events = [point(0, 0), point(1, 1), point(1.25, null)];
  const source = core.pure({ gain: .3 }).fast(4).withHaps((hits: any[]) =>
    hits.map(h => h.setContext({ ...h.context, sgVoice: "lead" })));
  const pattern = takePattern(source, shape({ length: 2, events }, "ease").take);
  const onsets = collectOnsets(0, 4, (from, to) => pattern.queryArc(from, to));
  const once = [0, .15625, .5, .84375, 1, .3, .3, .3];
  assert.deepEqual(onsets.map((h: any) => h.value.gain), [...once, ...once]);
});
