import assert from "node:assert/strict";
import test from "node:test";
import { canDecode, createRecording, decodeRecording, playbackMode, recordingPosition, type Passage } from "../src/lib/recording.ts";
import { stretchPassage } from "../src/lib/stretch.ts";

const MiB = 1024 * 1024;
const loop: Passage = { a: .25, b: .75, loop: true, rate: .5, pitch: true };

test("decode limits cover encoded bytes, PCM at the real sample rate and invalid metadata", () => {
  assert.ok(canDecode(96 * MiB, 600, 48000));
  assert.ok(!canDecode(96 * MiB + 1, 1, 48000));
  assert.ok(!canDecode(1, 600, 96000));
  for (const invalid of [-1, 0, NaN, Infinity]) {
    assert.ok(!canDecode(invalid, 1, 44100));
    assert.ok(!canDecode(1, invalid, 44100));
    assert.ok(!canDecode(1, 1, invalid));
  }
});

test("cancelled, failed and oversized multichannel decodes close the staging context", async t => {
  let closed = 0, stale = false, fault = false, channels = 2;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  Object.assign(globalThis, { AudioContext: class {
    sampleRate = 48000;
    async decodeAudioData() {
      if (fault) throw new Error("Unsupported codec");
      if (channels === 2) stale = true;
      return { duration: 300, length: 300 * this.sampleRate, numberOfChannels: channels };
    }
    close() { closed++; }
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "AudioContext", previous);
    else Reflect.deleteProperty(globalThis, "AudioContext");
  });
  const file = new File(["test"], "local.wav");
  const decode = () => decodeRecording(file, 300, () => stale);
  assert.equal(await decode(), undefined);
  stale = false;
  channels = 6;
  assert.equal(await decode(), undefined);
  fault = true;
  assert.equal(await decode(), undefined);
  assert.equal(closed, 3);
});

test("pitch lock uses a bounded stretch and tiny loops keep sample-based playback", () => {
  assert.equal(playbackMode(false, loop), "stream");
  assert.equal(playbackMode(true, { ...loop, rate: 1 }), "direct");
  assert.equal(playbackMode(true, { ...loop, pitch: false }), "direct");
  assert.equal(playbackMode(true, { ...loop, loop: false }), "stream");
  assert.equal(playbackMode(true, { ...loop, a: .5, b: .58 }), "stretch");
  assert.equal(playbackMode(true, { ...loop, b: loop.a + 1 / 48000 }), "direct");
  assert.equal(playbackMode(true, { ...loop, b: loop.a + 60 }), "stretch");
  assert.equal(playbackMode(true, { ...loop, b: loop.a + 60.001 }), "stream");
  const large = { ...loop, b: loop.a + 32 };
  assert.equal(playbackMode(true, large, MiB), "stretch");
  assert.equal(playbackMode(true, large, MiB + 1), "stream");
  assert.equal(playbackMode(true, { ...large, pitch: false }, MiB + 1), "direct");
});

test("the source clock clamps at the file end and wraps at B, including decimal boundaries", () => {
  assert.equal(recordingPosition({ ...loop, loop: false }, .5, 5, 2), 2);
  assert.equal(recordingPosition(loop, .5, -.5, 2), .5);
  assert.equal(recordingPosition(loop, .5, .25, 2), loop.a);
  assert.equal(recordingPosition(loop, .5, 50.375, 2), .375);
  const decimal = { ...loop, a: 0, b: .1 };
  assert.ok(recordingPosition(decimal, 0, .3, 1) < 1e-9);
  const last = decimal.b - 1 / 48000;
  assert.equal(recordingPosition(decimal, 0, last, 1), last);
  const tiny = { ...loop, a: 5 / 48000, b: 6 / 48000 };
  assert.ok(Math.abs(recordingPosition(tiny, tiny.a, 1, 1) - tiny.a) < 1e-9);
});

test("slower and faster playback retain a 440 Hz tone measured by rising zero crossings", async () => {
  const hz = 440, sampleRate = 44100;
  const input = Float32Array.from({ length: sampleRate }, (_, i) => Math.sin(2 * Math.PI * hz * i / sampleRate));
  for (const rate of [.5, .65, .75, .9, 1.25]) {
    const output = new Float32Array(Math.round(input.length / rate));
    assert.ok(await stretchPassage([input], [output], sampleRate, () => false));
    const crossings: number[] = [];
    for (let i = 1; i < output.length; i++) if (output[i - 1] < 0 && output[i] >= 0) crossings.push(i);
    const measured = sampleRate * (crossings.length - 1) / (crossings.at(-1)! - crossings[0]);
    assert.ok(Math.abs(measured - hz) < 1, `${measured} Hz at ${rate}×`);
  }
});

test("stretching preserves both endpoints and opposite stereo polarity at the shortest supported span", async () => {
  const left = Float32Array.from({ length: 3840 }, (_, i) => (i % 71 - 35) / 64);
  const right = left.map(x => -x);
  for (const rate of [.5, 1.25]) {
    const length = Math.round(left.length / rate);
    const out = [new Float32Array(length).fill(NaN), new Float32Array(length).fill(NaN)];
    assert.ok(await stretchPassage([left, right], out, 48000, () => false));
    assert.equal(out[0][0], left[0]);
    assert.equal(out[0].at(-1), left.at(-1));
    assert.ok(out[0].every((sample, i) => sample === -out[1][i]));
  }
});

test("time stretch abandons obsolete work between grains", async () => {
  const input = new Float32Array(16000).fill(.25), output = new Float32Array(32000);
  let checks = 0;
  assert.equal(await stretchPassage([input], [output], 16000, () => ++checks > 2), false);
  assert.equal(output[0], .25);
  assert.equal(output.at(-1), 0);
});

function buffer(channelCount: number, length: number, sampleRate: number) {
  const data = Array.from({ length: channelCount }, () => new Float32Array(length));
  return { numberOfChannels: channelCount, length, sampleRate, duration: length / sampleRate,
    getChannelData: (i: number) => data[i] } as AudioBuffer;
}

test("transport switches clocks, stretches only [A, B), and cancels pending starts", { timeout: 5000 }, async () => {
  const original = buffer(2, 16000, 16000);
  // A loud guard on both sides catches accidental reads outside the selected samples.
  original.getChannelData(0).fill(1).fill(.125, 4000, 12000);
  original.getChannelData(1).fill(-1).fill(-.25, 4000, 12000);
  const started: AudioBufferSourceNode[] = [];
  let stopped = 0, failures = 0, ready = () => {};
  const ctx = {
    currentTime: 0, state: "running", close() {}, resume: async () => {},
    createGain: () => ({ connect() {}, disconnect() {}, gain: { value: 1 } }),
    createBuffer: buffer,
    createBufferSource() {
      return {
        playbackRate: { value: 1 }, connect() {}, disconnect() {},
        stop() { stopped++; }, start() { started.push(this as unknown as AudioBufferSourceNode); ready(); },
      };
    },
  };
  const media = {
    currentTime: 0, paused: true, async play() { this.paused = false; }, pause() { this.paused = true; },
  };
  const deck = createRecording(media as HTMLAudioElement, { context: ctx as unknown as AudioContext, buffer: original },
    () => {}, () => { failures++; });
  await new Promise<void>(resolve => { ready = resolve; deck.update(loop, .25, true); });
  assert.equal(deck.mode, "stretch");
  const stretched = started[0].buffer!;
  assert.equal(stretched.length, 16000);
  assert.ok(stretched.getChannelData(0).every(sample => sample === .125));
  assert.ok(stretched.getChannelData(1).every(sample => sample === -.25));
  assert.equal(started[0].loopEnd, 1);
  ctx.currentTime = .5;
  assert.equal(deck.position(), .5);
  Object.assign(ctx, { getOutputTimestamp: () => ({ performanceTime: performance.now() + 1, contextTime: .4 }) });
  assert.equal(deck.position(), .45, "the playhead follows device presentation time");
  Reflect.deleteProperty(ctx, "getOutputTimestamp");
  deck.update({ ...loop, loop: false });
  assert.equal(deck.mode, "stream");
  assert.equal(stopped, 1);
  assert.equal(media.paused, false);
  assert.equal(media.currentTime, .5);
  media.currentTime = .625;
  deck.update({ ...loop, pitch: false });
  assert.equal(deck.mode, "direct");
  assert.equal(media.paused, true);
  assert.equal(started[1].buffer, original);
  assert.equal(started[1].playbackRate.value, .5);
  assert.equal(started[1].loopStart, loop.a);
  assert.equal(started[1].loopEnd, loop.b);
  ctx.currentTime = .75;
  assert.equal(deck.position(), loop.a);
  ctx.state = "suspended";
  deck.update(loop);
  deck.pause();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(started.length, 2);
  assert.equal(stopped, 2);
  assert.equal(failures, 0);
  deck.dispose();
});

test("a stale stream failure cannot pause a replacement or report a playback error", async () => {
  let fail!: (e: Error) => void, failures = 0;
  const media = {
    duration: 5, currentTime: 0, pause() {},
    play: () => new Promise<void>((_, reject) => { fail = reject; }),
  } as HTMLAudioElement;
  const deck = createRecording(media, undefined, () => {}, () => { failures++; });
  deck.update(loop, loop.a, true);
  const old = fail;
  deck.update(loop, .5, true);
  old(new Error("Replaced"));
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(deck.active, true);
  assert.equal(deck.position(), .5);
  assert.equal(failures, 0);
  fail(new Error("Current stream failed"));
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(deck.active, false);
  assert.equal(failures, 1);
  deck.dispose();
});
