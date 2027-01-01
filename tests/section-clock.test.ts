import test from "node:test";
import assert from "node:assert/strict";
import { SectionClock, type Cue } from "../src/lib/section-clock.ts";
import { registerHooks } from "node:module";

const kabel = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({ resolve: (name, context, next) => next(name === "@kabelsalat/web" ? kabel : name, context) });
const { Pattern, arrange, pure } = await import("@strudel/core");

const verse: Cue = { start: 4, bars: 2, loop: false };
const intro: Cue = { start: 0, bars: 4, loop: false };
const song = arrange([4, pure("A")], [2, pure("B")], [2, pure("C")]);

function play(clock: SectionClock, from: number, to: number, source = song, live = true) {
  const pat = new Pattern((state: any) => clock.query(source, state));
  return pat.queryArc(from, to, live ? { cyclist: "cyclist" } : {})
    .filter((h: any) => h.hasOnset()).map((h: any) => [Number(h.whole.begin), Number(h.duration), h.value]);
}
test("a beat launch cuts a single query into half-open arcs and translates exact onset times", () => {
  const clock = new SectionClock();
  assert.ok(clock.schedule({ grid: "beat", to: verse }, .301));
  assert.deepEqual(play(clock, 0, .5), [[0, 1, "A"]]);
  assert.deepEqual(play(clock, .48, .55), [[.5, 1, "B"]]);
  assert.deepEqual(play(clock, .5, 2.7), [[.5, 1, "B"], [1.5, 1, "B"], [2.5, 1, "C"]]);
  assert.equal(clock.display(.499, .55).cycle, .499);
  assert.equal(clock.display(.5, .6).cycle, 4);
  assert.deepEqual(play(clock, 0, 2, song, false), [[0, 1, "A"], [1, 1, "A"]]);
});

test("cancel, replacement, locked audio and a return to the uninterrupted clock", () => {
  const clock = new SectionClock();
  assert.ok(clock.schedule({ grid: "bar", to: verse }, .75));
  assert.deepEqual(clock.display(.61, .75).state.pending, { start: 4, loop: false, beats: 2, committed: false });
  assert.ok(clock.schedule({ grid: "bar", to: intro }, .8));
  assert.equal(clock.display(.7, .8).state.pending?.start, 0);
  assert.ok(clock.schedule({ cancel: true }, .82));
  assert.equal(clock.display(.7, .82).state.pending, undefined);
  assert.ok(clock.schedule({ grid: "bar", to: verse }, 1));
  assert.equal(clock.schedule({ cancel: true }, 1.01), false);
  assert.equal(clock.display(.95, 1.03).state.pending?.committed, true);
  assert.equal(clock.display(1, 1.13).cycle, 4);
  assert.ok(clock.schedule({ grid: "bar", to: null }, 1.2));
  assert.deepEqual(play(clock, 1.75, 2.2), [[2, 1, "A"]]);
  assert.equal(clock.display(2, 2.1).state.shifted, false);
});

test("a section loops across uneven queries until another section is launched", () => {
  const clock = new SectionClock({ ...verse, loop: true });
  assert.equal(clock.display(0, .15).state.looping, 4);
  assert.deepEqual(play(clock, 0, 5), [0,1,2,3,4].map(t => [t, 1, "B"]));
  assert.equal(clock.display(4, 4.12).cycle, 4);
  assert.ok(clock.schedule({ grid: "beat", to: intro }, 4.12));
  assert.deepEqual(play(clock, 4.12, 4.36), [[4.25, 1, "A"]]);
  assert.equal(clock.display(4.25, 4.35).cycle, 0);
  assert.ok(clock.schedule({ grid: "bar", to: verse }, 4.7));
  assert.deepEqual(play(clock, 5.2, 5.5), [[5.25, 1, "B"]]);
});

test("no missing or duplicate notes around rational boundaries at real scheduler query sizes", () => {
  const clock = new SectionClock();
  clock.schedule({ grid: "beat", to: { ...verse, loop: true } }, .39);
  const hits = [];
  for (let i = 0; i < 500; i++) {
    hits.push(...play(clock, i / 100, (i + 1) / 100, song.fast(4)));
    clock.display(Math.max(0, i / 100 - .18), (i + 1) / 100);
  }
  assert.deepEqual(hits.map(h => h[0]), Array.from({ length: 20 }, (_, i) => i / 4));
});

test("applying during queued audio preserves presentation time, return aligns to original bars", () => {
  const clock = new SectionClock();
  clock.schedule({ grid: "beat", to: { ...verse, loop: true } }, .301);
  clock.apply(.55);
  assert.equal(clock.display(.49, .55).cycle, .49);
  assert.equal(clock.display(.5, .61).cycle, 4);
  assert.equal(clock.schedule({ grid: "bar", to: null }, .72), true);
  assert.deepEqual(play(clock, .9, 1.1), [[1, 1, "A"]]);
  const looping = new SectionClock({ ...verse, loop: true });
  looping.apply(2.07);
  assert.equal(looping.display(1.95, 2.07).cycle, 5.95);
  assert.equal(looping.display(2, 2.1).cycle, 4);
});

test("invalid settings never install an empty loop, apply cancels pending switches", () => {
  const clock = new SectionClock();
  for (const bars of [NaN, -4, 0, 2.51, 1 / 128, Infinity]) assert.equal(clock.schedule({ grid: "bar", to: { ...verse, bars } }, .22), false);
  clock.schedule({ grid: "bar", to: verse }, .4);
  clock.apply(.6);
  assert.deepEqual(play(clock, .8, 1.2), [[1, 1, "A"]]);
  const loop = new SectionClock({ ...verse, loop: true });
  loop.apply(2.5);
  assert.equal(loop.display(2.5, 2.75).cycle, 4.5);
  assert.deepEqual(play(loop, 3.9, 4.3), [[4, 1, "C"]]);
});

test("beat-length and fractional take cues loop on exact recording ticks", () => {
  const clock = new SectionClock();
  assert.ok(clock.schedule({ grid: "beat", to: { start: 1.25, bars: .5, loop: true } }, .24));
  assert.equal(clock.display(.25, .6).cycle, 1.25);
  assert.equal(clock.display(.75, .9).cycle, 1.25);
  assert.deepEqual(play(clock, .75, 1.75, pure("p").fast(4)), [
    [.75,.25,"p"], [1,.25,"p"], [1.25,.25,"p"], [1.5,.25,"p"],
  ]);
  assert.equal(clock.schedule({ grid: "bar", to: { start: .1, bars: .5, loop: false } }, 1.8), false);
});
