import assert from "node:assert/strict";
import test from "node:test";
import { createRecording, type Passage } from "../src/lib/recording.ts";
import { createSyncLink, referenceClock, syncStart } from "../src/lib/reference-sync.ts";

const loop: Passage = { a: .25, b: 2.25, rate: .75, pitch: false, loop: true };
const close = (a: number, b: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tolerance, a + " should equal " + b);

test("the stored original BPM and the speed-adjusted cycle rate use the exact selected frames", () => {
  const p = { ...loop, b: 2.25 + 1 / 48000 };
  const clock = referenceClock(p, 4, true, "direct");
  assert.deepEqual(clock, { beats: 4, bpm: 240 / (p.b - p.a), cps: .75 / (p.b - p.a) });
  assert.deepEqual(referenceClock({ ...loop, a: 0, b: .999 }, 4, true, "direct"),
    { beats: 4, bpm: 240, cps: .75 / .999 });
  assert.deepEqual(referenceClock({ ...loop, b: .5, rate: 1.25, pitch: true }, 1, true, "stretch"),
    { beats: 1, bpm: 240, cps: 1.25 });
  for (const beats of [0, 1.5, 15, 513, NaN]) assert.ok("reason" in referenceClock(loop, beats, true, "direct"));
  assert.ok("reason" in referenceClock({ ...loop, loop: false }, 4, true, "direct"));
  assert.ok("reason" in referenceClock(loop, 4, false, "stream"));
  assert.ok("reason" in referenceClock(loop, 4, true, "stream"));
});

test("a future anchor follows audible device time; a late anchor joins the current A–B phase", () => {
  const epoch = 1710000000000;
  const future = syncStart(loop, epoch + 500, epoch, 23.9, 24, 48000);
  close(future.when, 24.4);
  assert.deepEqual([future.offset, future.start, future.rate], [.25, .25, .75]);
  const late = syncStart(loop, epoch - 8400, epoch, 23.9, 24, 48000);
  close(late.when, 24 + 256 / 48000);
  const expected = loop.a + (late.when - (23.9 - 8.4)) * loop.rate - 3 * (loop.b - loop.a);
  close(late.start, expected);
  close(late.offset, expected);
  const boundary = syncStart({ ...loop, rate: 1 }, epoch - 2000, epoch, 4, 4 - 256 / 48000, 48000);
  close(boundary.start, loop.a);
});

test("read has no playback side effects, signed offsets apply once and obsolete sessions cannot stop new playback", () => {
  const calls: (number | string)[] = [];
  const deck = { startSynced: (at: number) => calls.push(at), pause: () => calls.push("pause") };
  const clock = { beats: 4, bpm: 120, cps: .375 };
  const link = createSyncLink(() => calls.push("stop Code"));
  const one = link.read(clock, 35, deck);
  assert.deepEqual(calls, []);
  one.start(2000);
  one.start(2000);
  const two = link.read(clock, -20, deck);
  two.start(4000);
  one.stop();
  one.start(6000);
  assert.equal(link.active, true);
  assert.deepEqual(calls, [2035, "pause", 3980]);
  two.stop();
  assert.equal(link.active, false);
  assert.deepEqual(calls, [2035, "pause", 3980, "pause"]);
});

test("disruptive edits retire pending anchors; host pause and stop never call back into Code", () => {
  let stops = 0, plays = 0, pauses = 0;
  const deck = { startSynced() { plays++; }, pause() { pauses++; } };
  const link = createSyncLink(() => { stops++; link.pause(); });
  const read = () => link.read({ beats: 4, bpm: 120, cps: .375 }, 0, deck);
  const previous = read();
  link.interrupt(true);
  previous.start(2000);
  const cancelled = read();
  cancelled.stop();
  cancelled.start(2000);
  assert.deepEqual([stops, plays, pauses], [1, 0, 0]);
  read().start(3000);
  link.interrupt(false);
  assert.deepEqual([stops, plays, pauses], [2, 1, 1]);
  read().start(4000);
  link.pause();
  assert.deepEqual([stops, plays, pauses], [2, 2, 2]);
});

function buffer(numberOfChannels: number, length: number, sampleRate: number): AudioBuffer {
  const channel = new Float32Array(length);
  return { numberOfChannels, length, sampleRate, duration: length / sampleRate, getChannelData: () => channel } as unknown as AudioBuffer;
}

function fixture(decoded = true) {
  let failures = 0, streams = 0, stopped = 0, resume = () => {};
  const gain = { gain: { value: 1 }, connect() {}, disconnect() {} };
  const media = { duration: 4, pause() {}, async play() { streams++; } } as unknown as HTMLAudioElement;
  const original = buffer(1, 32000, 8000);
  const starts: { when: number; offset: number; source: AudioBufferSourceNode }[] = [];
  const ctx = {
    sampleRate: 8000, currentTime: 10, state: "running",
    getOutputTimestamp() { return { performanceTime: performance.now() + 1, contextTime: this.currentTime - .1 }; },
    createBuffer: buffer, createGain: () => gain,
    resume() { return new Promise<void>(resolve => { resume = () => { ctx.state = "running"; resolve(); }; }); },
    close() {},
    createBufferSource() {
      return {
        playbackRate: { value: 1 }, connect() {}, disconnect() {},
        stop() { stopped++; },
        start(when: number, offset: number) { starts.push({ when, offset, source: this as unknown as AudioBufferSourceNode }); },
      };
    },
  };
  const deck = createRecording(media, decoded ? { buffer: original, context: ctx as unknown as AudioContext } : undefined,
    () => {}, () => { failures++; });
  return { deck, ctx, original, gain, starts, resume: () => resume(), counts: () => [failures, streams, stopped] };
}
const now = () => performance.timeOrigin + performance.now();

test("linked playback uses one decoded source, honors volume and leaves manual playback intact", () => {
  const { deck, ctx, original, gain, starts, counts } = fixture();
  deck.update(loop);
  deck.volume(.31);
  const anchor = now() + 2000;
  deck.startSynced(anchor);
  const { when, offset, source } = starts[0];
  assert.equal(source.buffer, original);
  assert.deepEqual([source.loop, source.loopStart, source.loopEnd, source.playbackRate.value], [true, .25, 2.25, .75]);
  assert.equal(gain.gain.value, .31);
  assert.equal(offset, .25);
  assert.ok(when > ctx.currentTime);
  ctx.currentTime = when + .1 + 400 * (2 / .75) + 1;
  close(deck.position(), 1);
  assert.equal(starts.length, 1);
  deck.pause();
  deck.update(loop, .75, true);
  assert.equal(starts[1].offset, .75);
  assert.deepEqual(counts(), [0, 0, 1]);
  deck.dispose();
});

test("pitch-preserving sync corrects rounded stretch frames and stays aligned over 1000 repeats", async () => {
  const { deck, ctx, starts } = fixture();
  const p = { ...loop, b: loop.a + 12345 / ctx.sampleRate, pitch: true, rate: .65 };
  deck.update(p);
  deck.startSynced(now() - 2300);
  while (deck.preparing) await new Promise(resolve => setImmediate(resolve));
  const { when, offset, source } = starts[0];
  const period = (p.b - p.a) / p.rate;
  assert.equal(source.loopStart, 0);
  assert.equal(source.loopEnd, Math.round(12345 / p.rate) / ctx.sampleRate);
  assert.notEqual(source.playbackRate.value, 1);
  close(source.loopEnd / source.playbackRate.value, period);
  close(when, ctx.currentTime + 256 / ctx.sampleRate);
  assert.ok(offset >= 0 && offset < source.loopEnd);
  const expected = p.a + offset * (p.b - p.a) / source.loopEnd;
  ctx.currentTime = when + .1 + 1000 * period;
  close(deck.position(), expected);
  deck.dispose();
});

test("stopping, replacing or disposing during resume prevents stale launches; streams are never scheduled", async () => {
  const { deck, ctx, resume, starts, counts } = fixture();
  ctx.state = "suspended";
  deck.update(loop);
  deck.startSynced(now() + 1000);
  assert.ok(deck.preparing);
  deck.pause();
  resume();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(starts, []);
  ctx.state = "suspended";
  deck.startSynced(now());
  deck.dispose();
  resume();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(starts, []);
  assert.deepEqual(counts(), [0, 0, 0]);
  const fallback = fixture(false);
  fallback.deck.update(loop);
  fallback.deck.startSynced(now());
  assert.deepEqual(fallback.counts(), [1, 0, 0]);
  assert.equal(fallback.deck.active, false);
  fallback.deck.update(loop, loop.a, true);
  assert.deepEqual(fallback.counts(), [1, 1, 0]);
  fallback.deck.dispose();
});
