import test from "node:test";
import assert from "node:assert/strict";
import { Overdub, layerTake, type LayerPoint } from "../src/lib/overdub.ts";
import { attachTake, readTake, type Take, type TakeEvent } from "../src/lib/take.ts";

const pan = (at: number, value: number | null, id = "lead"): LayerPoint =>
  ({ type: "control", at, value, key: "pan", id });
const base: Take = {
  length: 4, events: [
    { type: "section", name: "One", at: 0, start: 8 },
    pan(0, .1), pan(.25, .6, "pad"),
    { at: .5, type: "mix", mute: ["lead"], solo: [] },
    pan(1, .2), pan(1.25, .7, "pad"),
    { at: 1.5, type: "mix", mute: ["pad"], solo: ["kick"] },
    { type: "section", name: "Two", at: 2, start: 15 },
    pan(2, .5), pan(3, null),
  ],
};
const controls = (take: Take, id = "lead") => take.events.filter(e => e.type === "control" && e.id === id);
const clock = (cycle: number, since = 0, offset = 0) => ({ cycle, offset, since });
const fits = () => true;

test("a synchronized take can follow project BPM and detach without changing an embedded tempo", () => {
  const song = "setcps(.75)\nsilence\n";
  const code = attachTake(song,base,true);
  assert.deepEqual(readTake(code),{ source:song,take:base,projectTempo:true });
  assert.deepEqual(readTake(attachTake(song,base)),{ source:song,take:base });
});

test("overdub holds a touched control, restores the moving original and preserves unrelated rows", () => {
  const song = structuredClone(base);
  const next = layerTake(song, [pan(.5, .4), pan(.5, .7), pan(1.75, null)]);
  assert.deepEqual(controls(next), [pan(0,.1),pan(.5,.7),pan(1.75,.2),pan(2,.5),pan(3,null)]);
  assert.deepEqual(controls(next, "pad"), controls(base, "pad"));
  assert.deepEqual(next.events.filter(e => e.type !== "control"), base.events.filter(e => e.type !== "control"));
  assert.deepEqual(song, base);
  assert.deepEqual(readTake(attachTake("silence", next))?.take, next);
  assert.deepEqual(controls(layerTake(base, [pan(.5,.9), pan(1,null)])),
    [pan(0,.1),pan(.5,.9),pan(1,.2),pan(2,.5),pan(3,null)]);
});

test("a mix override only owns touched parts and resumes changing mute and solo snapshots", () => {
  const next = layerTake(base, [
    { at: .625, type: "mix", touched: ["lead"], mute: [], solo: ["lead"] },
    { at: 2, type: "mix", touched: [], mute: [], solo: [] },
  ]);
  assert.deepEqual(next.events.filter(e => e.type === "mix"), [
    { at: .5, type: "mix", mute: ["lead"], solo: [] },
    { at: .625, type: "mix", mute: [], solo: ["lead"] },
    { at: 1.5, type: "mix", mute: ["pad"], solo: ["kick", "lead"] },
    { at: 2, type: "mix", mute: ["pad"], solo: ["kick"] },
  ]);
  const pass = new Overdub(base, clock(.75));
  assert.deepEqual(pass.mix({ mute: [], solo: [] }), base.events[3]);
  pass.touch("lead", { mute: [], solo: ["lead"] });
  pass.advance(clock(1.5));
  assert.deepEqual(pass.mix({ mute: [], solo: ["lead"] }), { mute: ["pad"], solo: ["kick", "lead"] });
});

test("later-lap punch keeps the original length and restores the previous lane after early Finish", () => {
  const pass = new Overdub(base, clock(8.25));
  assert.equal(pass.origin,8);
  pass.write(pan(8.5,.4));
  pass.write(pan(8.5,.8));
  pass.write(pan(10,.9));
  pass.advance(clock(9.25));
  assert.equal(pass.value("lead","pan"), .2);
  const next = pass.finish(fits);
  assert.equal(next.length,4);
  assert.deepEqual(controls(next), [pan(0,.1),pan(.5,.8),pan(1.265625,.2),pan(2,.5),pan(3,null)]);
  assert.equal(pass.done,false);
  pass.advance(clock(12.1));
  assert.equal(pass.done,true);
  assert.deepEqual(controls(pass.finish(fits)),[pan(0,.1),pan(.5,.8),pan(2,.9)]);
});

test("audible launches flatten prior source offsets, return and loop without touching other lanes", () => {
  const pass = new Overdub(base, clock(4));
  pass.advance(clock(4.5,4.5,-2.5));
  pass.advance(clock(6.5,6.5,-4.5));
  pass.advance(clock(7,7,0));
  pass.advance(clock(8,7,0));
  const next = pass.finish(fits);
  assert.deepEqual(next.events.filter(e => e.type === "section").map(e => [e.at,e.start]),[[0,8],[.5,15],[2.5,15],[3,16]]);
  assert.deepEqual(controls(next),controls(base));
});

test("empty, unheard and oversized passes never truncate a base take", () => {
  const pass = new Overdub(base);
  assert.equal(pass.finish(fits),base);
  pass.write(pan(1,.4));
  pass.advance(clock(.75));
  assert.equal(pass.finish(fits),base);
  pass.advance(clock(2));
  assert.deepEqual(pass.finish(() => false),base);
  assert.ok(pass.full);
  const dense = { length: 128, events: Array.from({length:4096},(_,i) => pan(i/64,.4)) as TakeEvent[] };
  const full = new Overdub(dense);
  full.write(pan(1,.3,"other"));
  full.advance(clock(2));
  assert.deepEqual(full.finish(fits),dense);
  assert.ok(full.full);
});

test("punch protects both edges, including queued moves, early finish and crossing a section", () => {
  const region = { from: 1.25, to: 2.5 };
  const pass = new Overdub(base, undefined, region);
  assert.equal(pass.elapsed, .25);
  pass.write(pan(1, .9));
  pass.write(pan(1.25, .75));
  pass.write(pan(2.5, .99));
  pass.write(pan(3.125, .33));
  assert.equal(pass.count, 1);
  assert.equal(pass.finish(fits), base);
  pass.advance(clock(1.5));
  const short = pass.finish(fits);
  assert.deepEqual(controls(short), [pan(0,.1), pan(1,.2), pan(1.25,.75), pan(1.5 + 1/64,.2), pan(2,.5), pan(3,null)]);
  pass.advance(clock(3, 1.75, -1.75));
  assert.equal(pass.done, true);
  const completed = pass.finish(fits);
  assert.deepEqual(controls(completed), [pan(0,.1), pan(1,.2), pan(1.25,.75), pan(2.5,.5), pan(3,null)]);
  assert.deepEqual(controls(completed, "pad"), controls(base, "pad"));
  assert.deepEqual(completed.events.find(e => e.type === "section" && e.at === region.to),
    { type: "section", name: "Two", at: 2.5, start: 15.5 });
});

test("a region can begin on the first beat and never writes an event at the take end", () => {
  const pass = new Overdub(base, undefined, { from: 0, to: base.length });
  pass.write(pan(0, .6));
  pass.advance(clock(4));
  const result = pass.finish(fits);
  assert.equal(result.length, 4);
  assert.deepEqual(controls(result), [pan(0,.6)]);
  assert.throws(() => new Overdub(base, undefined, { from: .1, to: 3 }));
});

test("the first beat can be cued during a silent lead-in and returns at a fractional Out", () => {
  const pass = new Overdub(base, undefined, { from: 0, to: 1/64 });
  assert.equal(pass.elapsed, -1);
  pass.write(pan(0, .34));
  pass.advance(clock(-.25));
  assert.equal(pass.finish(fits), base);
  pass.advance(clock(1/64, 0, 2));
  const result = pass.finish(fits);
  assert.deepEqual(controls(result).slice(0,2), [pan(0,.34),pan(1/64,.1)]);
  assert.deepEqual(result.events.filter(e => e.type === "section").slice(0,2), [
    { type: "section", name: "Two", at: 0, start: 15 },
    { type: "section", name: "One", at: 1/64, start: 8 + 1/64 },
  ]);
});
