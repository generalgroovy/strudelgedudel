import test from "node:test";
import assert from "node:assert/strict";
import { PlaybackCalibration } from "../src/lib/clock-follow.ts";
import { createSyncLink, syncStart } from "../src/lib/reference-sync.ts";

function fixture() {
  const events: { at: number; value: number }[] = [];
  const ctx = { currentTime: 0, state: "running" };
  const rate = {
    value: .65,
    setValueAtTime(value: number, at: number) { events.push({ value, at }); },
    cancelScheduledValues(at: number) { while (events.length && events.at(-1)!.at >= at) events.pop(); },
  };
  const tracker = new PlaybackCalibration({ context: ctx, playbackRate: rate } as unknown as AudioBufferSourceNode, 1, 1);
  function sample(t: number, difference: number) {
    ctx.currentTime = t;
    tracker.sample(1000 - difference * 1000, t * 1000);
  }
  return { ctx, tracker, events, rate, sample };
}

test("automatic timing rejects jitter and outliers and never starts before the scheduled beat", () => {
  const { ctx, tracker, events, sample } = fixture();
  for (let i = 0; i < 10; i++) sample(i / 10, .02);
  for (let i = 10; i < 50; i++) sample(i / 10, i % 4 === 3 ? .08 : (i % 3 - 1) / 1000);
  for (const delay of [NaN, Infinity, -.6, .9]) sample(6, delay);
  ctx.state = "suspended";
  for (let i = 60; i < 80; i++) sample(i / 10, .04);
  assert.deepEqual(events, []);
  assert.equal(tracker.elapsed(8), 7);
});

test("both directions converge at one half percent or less and fall back to nominal rate without more UI updates", () => {
  for (const sign of [-1, 1]) {
    const { tracker, events, sample, rate } = fixture();
    for (let i = 10; i < 110; i++) sample(i / 10, sign * .019);
    assert.ok(events.length > 10);
    assert.ok(events.every(e => Math.abs(e.value / rate.value - 1) <= .005001));
    assert.equal(events.at(-1)?.value, rate.value);
    assert.ok(Math.abs(tracker.elapsed(12) - (11 + .019 * sign)) < .0016);
    assert.equal(Math.round((tracker.elapsed(112) - tracker.elapsed(12)) * 1000), 100000);
  }
});

test("steady drift correction tracks a clock moving 300 ppm over three minutes", () => {
  const { tracker, sample } = fixture();
  for (let i = 10; i <= 1810; i++) {
    const time = i / 10;
    sample(time, (time - 1) * .0003 + Math.sin(i) * .0004);
  }
  assert.ok(Math.abs(tracker.elapsed(181) - 180.054) < .002);
});

test("region cue preserves signed offset and exact phase through calibration, pause and invalidation", () => {
  const calls: number[][] = [];
  const deck = {
    startSynced: (at: number, phase = 0) => calls.push([at, phase]),
    correctSync: (at: number) => calls.push([at]), pause() {},
  };
  const link = createSyncLink();
  const sync = link.read({ beats: 8, bpm: 120, cps: .25 }, -35, deck);
  sync.sample(500);
  sync.start(1000, 4.5);
  sync.sample(1002);
  link.interrupt(true);
  sync.sample(1003);
  assert.deepEqual(calls, [[965, 2], [-1033]]);
  const p = { a: 2, b: 6, loop: true, rate: .5, pitch: false };
  const point = syncStart(p, 2000, 1500, 12, 12.02, 48000, undefined, 2);
  assert.deepEqual([point.when, point.target, point.start], [12.5, 10.5, 3]);
  const stretched = syncStart(p, 2000, 1500, 12, 12.02, 48000, 8, 2);
  assert.deepEqual([stretched.when, stretched.start, stretched.rate], [12.5, 2, 1]);
});
