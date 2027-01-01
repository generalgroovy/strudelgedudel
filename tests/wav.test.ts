import test from "node:test";
import assert from "node:assert/strict";
import { renderRange, stereoWav, WAV_RATE } from "../src/lib/wav.ts";

test("bar range and optional effect tail use the source clock and a bounded stereo buffer", () => {
  const request = { first: 5, bars: 8, tail: 2 };
  assert.deepEqual(renderRange(request, .5), { begin: 4, end: 12, frames: 18 * WAV_RATE });
  for (const cps of [0, NaN, -1, Infinity, .01]) assert.throws(() => renderRange(request, cps));
  for (const changes of [{ first: 0 }, { bars: -2 }, { bars: 100 }, { tail: .1 }, { first: 2.5 }])
    assert.throws(() => renderRange({ ...request, ...changes }, .5));
});

test("RIFF header, stereo interleaving and linked attenuation preserve levels below full scale", () => {
  const { buffer, peak } = stereoWav(Float32Array.of(0, .5, -2), Float32Array.of(1, -1, 0));
  const wav = Buffer.from(buffer);
  assert.equal(peak, 2);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), WAV_RATE);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.deepEqual([...new Int16Array(buffer, 44)], [0, 16384, 8192, -16383, -32767, 0]);
  const quiet = stereoWav(Float32Array.of(.25), Float32Array.of(0));
  assert.equal(new DataView(quiet.buffer).getInt16(44, true), 8192);
  assert.throws(() => stereoWav(Float32Array.of(NaN), Float32Array.of(0)));
  assert.throws(() => stereoWav(Float32Array.of(1), Float32Array.of()));
});
