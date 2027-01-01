import assert from "node:assert/strict";
import test from "node:test";
import { audibleTime, scheduledHit, playbackFrame } from "../src/lib/live.ts";

const hap = { whole: { begin: 0.75 }, duration: 0.5, value: { s: "triangle", note: "g3" }, context: {
  locations: [{ start: 12, end: 14 }, { start: 12, end: 14 }, { start: 1, end: 3 }, { start: 21, end: 40 }, { start: 17, end: 16 }],
} };
test("trigger locations exclude the prepended helper, duplicates and invalid spans", () => {
  const hit = scheduledHit(hap, 10, 0.5, 10, 16)!;
  assert.deepEqual(hit.ranges, [{ from: 2, to: 4 }]);
  assert.equal(hit.until, 11);
  assert.equal(hit.voice, "triangle");
  assert.equal(scheduledHit(hap, 10, 0, 10, 16), undefined);
});
test("a scheduled hit starts at the audible deadline and stays lit across a bar boundary", () => {
  const hits = [scheduledHit(hap, 10, 0.5, 10, 16)!];
  assert.deepEqual(playbackFrame(hits, 9.99, 0.745, 0.5)?.active, []);
  assert.deepEqual(playbackFrame(hits, 10, 0.75, 0.5)?.active, hits);
  const held = playbackFrame(hits, 10.5, 1, 0.5)!;
  assert.deepEqual([held.bar, held.step, held.bpm], [2, 0, 120]);
  assert.deepEqual(held.active, hits);
  assert.deepEqual(playbackFrame(hits, 11, 1.25, 0.5)?.active, []);
  assert.deepEqual(playbackFrame(hits, 11, 1.25, 0.5)?.history, hits);
  assert.deepEqual(playbackFrame(hits, 13, 2.25, 0.5)?.history, []);
});
test("rests advance the beat ruler independently of events and use the runtime tempo", () => {
  assert.equal(playbackFrame([], 0, -0.1, 0.5), null);
  const beat = playbackFrame([], 4.5, 3.5, 199 / 240)!;
  assert.deepEqual([beat.bar, beat.step, beat.bpm], [4, 8, 199]);
  assert.deepEqual(beat.active, []);
});

test("stale output timestamps cannot shift a linked take by a full audio buffer", () => {
  const device = (age: number) => ({
    currentTime: 1.06133, outputLatency: .04, baseLatency: .01,
    getOutputTimestamp: () => ({ performanceTime: 1000 - age, contextTime: 1.00779 }),
  } as AudioContext);
  const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8);
  close(audibleTime(device(4), 1000), 1.01179);
  close(audibleTime(device(73.3), 1000), 1.01633);
  close(audibleTime(device(1000), 1000), 1.01633);
  close(audibleTime({ currentTime: 7 } as AudioContext, 1000), 7);
});
