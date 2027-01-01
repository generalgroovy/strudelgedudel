import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { attachTake, normalizeTake, readTake, type Take, type TakeEvent } from "../src/lib/take.ts";

const hook = registerHooks({
  resolve(name, context, next) {
    if (name === "./take-editor.css") return { shortCircuit: true, url: "data:text/javascript," };
    return next(name, context);
  },
});
const { resizeTake, setTakePoint, splitRepeat } = await import("../src/ui/take-editor.ts");
hook.deregister();

const section: TakeEvent = { type: "section", at: 0, name: "Break", start: 8 };
const volume: TakeEvent = { type: "control", at: .125, id: "keys", key: "gain", value: .4 };
const mix: TakeEvent = { type: "mix", at: .25, mute: ["kick"], solo: ["keys"] };
const take: Take = {
  length: 1,
  events: [section, volume, mix, { ...volume, at: .5, value: null }, { ...section, at: .75 }],
};

test("Split & repeat uses the next section boundary, preserves the source start and respects minimum length", () => {
  const part = splitRepeat(take, section)!;
  assert.deepEqual(part, { ...section, at: .375 });
  const result = setTakePoint(take, -1, part);
  assert.deepEqual(result.events.map(point => point.at), [0, .125, .25, .375, .5, .75]);
  assert.deepEqual(readTake(attachTake("silence", result))?.take, result);
  assert.equal(splitRepeat({ length: 1 / 64, events: [section] }, section), undefined);
  assert.equal(splitRepeat({ length: 2 / 64, events: [section] }, section)?.at, 1 / 64);
  assert.equal(splitRepeat(take, mix), undefined);
});

test("point edits keep other lanes, snapshots and resets independent, rejecting collisions after rounding", () => {
  const moved = setTakePoint(take, 1, { ...volume, at: .25, value: .8 });
  assert.equal(moved.events.length, take.events.length);
  assert.deepEqual(moved.events[1], mix);
  assert.deepEqual(moved.events[2], { ...volume, at: .25, value: .8 });
  assert.deepEqual(moved.events[3], take.events[3]);
  assert.deepEqual(take.events[1], volume);
  assert.throws(() => setTakePoint(take, 1, { ...volume, at: .501 }), /already exists/);
  assert.throws(() => setTakePoint(take, 1, { ...volume, at: .999 }), /inside/);
  assert.throws(() => setTakePoint(take, 1, { ...volume, value: 3 }));
  assert.throws(() => setTakePoint(take, 2, { ...mix, solo: ["kick"] }));
});

test("trim and stretch preserve source offsets and honor 1/64-bar rounding through 512 bars", () => {
  const cut = resizeTake(take, .25, false);
  assert.deepEqual(cut.events, [section, volume]);
  const stretched = resizeTake(take, 512, true);
  assert.deepEqual(stretched.events.map(p => p.at), [0, 64, 128, 256, 384]);
  assert.deepEqual(stretched.events.at(-1), { ...section, at: 384 });
  assert.deepEqual(resizeTake(stretched, 1, true), take);
  const tiny = resizeTake(take, 1 / 64, true);
  assert.deepEqual(tiny.events, [section, { ...volume, at: 0, value: null }, { ...mix, at: 0 }]);
  assert.deepEqual(resizeTake({ length: 1, events: [] }, .1, false), { length: 6 / 64, events: [] });
  assert.deepEqual(take, normalizeTake(take));
  for (const invalid of [NaN, 0, .01, 512.1]) assert.throws(() => resizeTake(take, invalid, false));
});
