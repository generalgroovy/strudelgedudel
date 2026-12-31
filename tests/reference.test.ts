import assert from "node:assert/strict";
import test from "node:test";
import { loopDelay, loopIssue, markerTime, movePassage, passageTempo, tapTempo } from "../src/lib/reference.ts";

test("step by the exact frame count without drifting or shortening a region near either end", () => {
  const rate = 44100;
  let a = 0, b = 1219 / rate;
  for (let n = 0; n < 100; n++) ({ a, b } = movePassage(a, b, 1, 3, rate)!);
  assert.equal(b, 101 * 1219 / rate);
  for (let n = 0; n < 100; n++) ({ a, b } = movePassage(a, b, -1, 3, rate)!);
  assert.equal(a, 0);
  assert.equal(b, 1219 / rate);
  assert.equal(movePassage(a, b, -1, 3, rate), undefined);
  assert.deepEqual(movePassage(.1, .2, 1, .3), { a: .2, b: .3 });
  assert.equal(movePassage(.1, .2, 1, .299), undefined);
});

test("tempo from beat count uses the selected source duration and respects the Code range", () => {
  assert.equal(passageTempo(.5, 2.5, 4), 120);
  assert.equal(passageTempo(25, 28.5, 8), 137);
  for (const beats of [0, NaN, 1.5, 513, 15]) assert.equal(passageTempo(.5, 2.5, beats), undefined);
});

test("reference markers round to milliseconds without exceeding the recording", () => {
  assert.equal(markerTime(2.1379, 8), 2.138);
  assert.equal(markerTime(3.07091, 3.07091), 3.07);
  assert.equal(markerTime(-0.2, 1), 0);
  assert.equal(markerTime(2, 1), 1);
});

test("incomplete or reversed passages cannot loop", () => {
  assert.equal(loopIssue(0, 3, 3), "");
  assert.equal(loopIssue(1.256, 1.257, 3), "");
  for (const [a, b, d] of [[NaN, 2, 3], [0, NaN, 3], [0, 2, Infinity], [0, 0, 3],
    [1, 0, 3], [-.1, 1, 2], [1, 2.001, 2], [0, 2, NaN], [1, 2, 0]]) {
    assert.ok(loopIssue(a, b, d));
  }
});

test("loop deadlines scale with listening speed, skip out-of-range positions and tolerate sub-ms seek rounding", () => {
  assert.equal(loopDelay(1, 2, 1.5, 1), 500);
  assert.equal(loopDelay(1, 2, 1.5, .5), 1000);
  assert.equal(loopDelay(1, 2, 1.5, 1.25), 400);
  assert.equal(loopDelay(1, 2, .5, 1), 0);
  assert.equal(loopDelay(1, 2, 2, 1), 0);
  assert.equal(loopDelay(1, 2, 2.3, 1), 0);
  assert.ok(loopDelay(1, 2, .99999, 1) > 0);
});

test("tap tempo recovers the original BPM at half speed and resets after a speed change or long pause", () => {
  const tap = tapTempo();
  assert.deepEqual(tap(0, .5), { count: 1, bpm: undefined });
  tap(1000, .5);
  assert.equal(tap(2000, .5).bpm, undefined);
  assert.deepEqual(tap(3000, .5), { count: 4, bpm: 120 });
  assert.equal(tap(3500, 1).count, 1);
  tap(4000, 1);
  tap(4500, 1);
  assert.equal(tap(5000, 1).bpm, 120);
  assert.equal(tap(8000, 1).count, 1);
  for (let i = 1; i < 10; i++) tap(8000 + 625 * i, 1);
  assert.deepEqual(tap(14250, 1), { count: 8, bpm: 96 });
});
