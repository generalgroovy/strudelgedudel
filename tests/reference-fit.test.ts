import assert from "node:assert/strict";
import test from "node:test";
import { createRecording } from "../src/lib/recording.ts";
import { fitBeats, renderFit, sourcePhase } from "../src/lib/reference-fit.ts";

const sr = 8000, drift = [0, .020, .034, .048, .045, .029, .018, .009];
const close = (actual: number, expected: number, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) < tolerance, actual + " should equal " + expected);

// A synthetic percussive pulse at each counted beat. NaN denotes a missing hit.
function pulses(offsets = drift, rate = sr) {
  const data = new Float32Array(offsets.length * rate / 2);
  for (const [i, offset] of offsets.entries()) {
    if (!Number.isFinite(offset)) continue;
    const at = Math.round((i * .5 + offset) * rate);
    for (let j = 0; j < rate * .08; j++) {
      const t = j / rate;
      data[(data.length + at + j) % data.length] = .4 * Math.cos(2 * Math.PI * 180 * t) * Math.exp(-t * 50);
    }
  }
  return data;
}

test("fitting finds local drift at native sample positions even with opposite stereo polarity", () => {
  for (const rate of [sr, 44100, 48000]) {
    const left = pulses(drift, rate), right = left.map(v => -v);
    const result = fitBeats([left, right], rate, 8);
    assert.equal(result.state, "fitted");
    const fit = result.fit;
    assert.equal(fit.hits, 8);
    assert.equal(fit.maxMs, 48);
    for (const [i, offset] of drift.entries()) close(fit.anchors[i], Math.round((i * .5 + offset) * rate), 2);
    assert.equal(fit.anchors[8] - fit.anchors[0], left.length);
  }
});

test("steady timing, near silence, continuous tones, noise and competing hits do not get warped", () => {
  assert.equal(fitBeats([pulses(Array(8).fill(0))], sr, 8).state, "steady");
  let seed = 42;
  const noise = Float32Array.from({ length: 4 * sr }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - .5);
  const competing = pulses(Array(8).fill(-.05));
  pulses(Array(8).fill(.05)).forEach((value, i) => { competing[i] += value; });
  for (const weak of [
    new Float32Array(4 * sr), pulses().map(v => v * .0001), noise, competing,
    Float32Array.from(noise, (_, i) => Math.sin(2 * Math.PI * 110 * i / sr)),
  ]) assert.equal(fitBeats([weak], sr, 8).state, "weak");
  assert.equal(fitBeats([pulses()], sr, 2).state, "weak");
  assert.equal(fitBeats([new Float32Array(sr * 61)], sr, 122).state, "weak");
});

test("one missing beat interpolates surrounding shifts; sparse hits and excessive jumps fall back", () => {
  const one = drift.slice();
  one[3] = NaN;
  const result = fitBeats([pulses(one)], sr, 8);
  assert.equal(result.state, "fitted");
  assert.equal(result.fit.hits, 7);
  assert.equal(result.fit.anchors[3], 1.5 * sr + (.034 + .045) / 2 * sr);
  assert.equal(fitBeats([pulses([0, NaN, NaN, .02, NaN, .04, NaN, 0])], sr, 8).state, "weak");
  assert.equal(fitBeats([pulses([-.1, .1, -.1, .1])], sr, 4).state, "weak");
});

test("the fitted buffer aligns each attack and maps the playhead through a wrapped, shifted downbeat", async () => {
  for (const first of [-.012, .032]) {
    const data = pulses([first, ...drift.slice(1)]);
    const before = data.slice();
    const result = fitBeats([data], sr, 8);
    assert.equal(result.state, "fitted");
    const output = new Float32Array(Math.round(data.length / .65)).fill(NaN);
    assert.ok(await renderFit([data], [output], sr, result.fit, () => false));
    assert.deepEqual(data, before);
    assert.ok(output.every(Number.isFinite));
    for (let i = 0; i < 8; i++) {
      const at = Math.round(i * output.length / 8);
      close(output[at], .4);
      const original = sourcePhase(result.fit, at / output.length, output.length);
      close(original * data.length, (result.fit.anchors[i] + data.length) % data.length);
    }
    close(sourcePhase(result.fit, 0, output.length), sourcePhase(result.fit, 1, output.length));
    let checks = 0;
    assert.equal(await renderFit([data], [output], sr, result.fit, () => ++checks === 2), false);
  }
});

function buffer(channels: number, length: number, sampleRate: number): AudioBuffer {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return { length, sampleRate, numberOfChannels: channels, duration: length / sampleRate,
    getChannelData: (i: number) => data[i] } as AudioBuffer;
}

function player(data: Float32Array) {
  const original = buffer(1, sr * 5, sr);
  original.getChannelData(0).fill(1).set(data, sr / 4);
  const starts: { when: number; offset: number; node: AudioBufferSourceNode }[] = [];
  const ctx = {
    state: "running", currentTime: 10, sampleRate: sr,
    createBuffer: buffer, close() {},
    createGain: () => ({ connect() {}, disconnect() {}, gain: { value: 1 } }),
    createBufferSource: () => ({
      playbackRate: { value: 1 }, connect() {}, disconnect() {}, stop() {},
      start(when: number, offset: number) { starts.push({ when, offset, node: this as unknown as AudioBufferSourceNode }); },
    }),
  };
  const deck = createRecording({ pause() {} } as HTMLAudioElement, { context: ctx as unknown as AudioContext, buffer: original },
    () => {}, () => assert.fail("Unexpected playback failure"));
  return { deck, ctx, original, starts };
}
const future = () => performance.timeOrigin + performance.now() + 2000;

test("the linked deck keeps a stable period, follows a region start, and restores untouched audio on toggle", async () => {
  const { deck, ctx, original, starts } = player(pulses());
  for (const [i, pitch] of [true, false].entries()) {
    const loop = { a: .25, b: 4.25, loop: true, rate: .65, pitch };
    deck.update(loop);
    assert.equal(deck.fit(8)?.state, "fitted");
    deck.startSynced(future(), 1 / loop.rate);
    while (deck.preparing) await new Promise(resolve => setImmediate(resolve));
    const { node, when, offset } = starts[i];
    assert.notEqual(node.buffer, original);
    assert.ok(node.buffer!.getChannelData(0).every(sample => Math.abs(sample) < .41), "no samples outside A–B");
    assert.equal(node.loopStart, 0);
    close(node.loopEnd / node.playbackRate.value, 4 / loop.rate);
    close(node.playbackRate.value, pitch ? 1 : .65, .0001);
    close(offset, node.loopEnd / 4);
    ctx.currentTime = when + 1000 * 4 / loop.rate;
    close(deck.position(), .25 + 1 + .034, 2 / sr);
    deck.pause();
  }
  deck.update({ ...deck.passage, rate: 1 });
  deck.fit(undefined);
  deck.startSynced(future());
  assert.equal(starts.at(-1)?.node.buffer, original);
  assert.equal(starts.at(-1)?.offset, .25);
  deck.dispose();
});

test("weak fits keep the original signal, and pause invalidates in-flight fit work", async () => {
  const loop = { a: .25, b: 4.25, loop: true, rate: 1, pitch: true };
  const quiet = player(new Float32Array(sr * 4));
  quiet.deck.update(loop);
  assert.equal(quiet.deck.fit(8)?.state, "weak");
  quiet.deck.startSynced(future());
  assert.equal(quiet.starts[0].node.buffer, quiet.original);
  quiet.deck.dispose();
  const { deck, starts } = player(pulses());
  deck.update(loop);
  deck.fit(8);
  deck.startSynced(future());
  deck.pause();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(starts.length, 0);
  deck.dispose();
});
