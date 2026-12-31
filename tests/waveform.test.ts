import assert from "node:assert/strict";
import test from "node:test";
import { buildWavePeaks, waveRange, waveTime, waveWindow, zoomAt } from "../src/lib/waveform.ts";

test("zoom keeps the pointer anchored and clamps panning to the file", () => {
  const view = waveWindow(144, 0, 144);
  const zoom = zoomAt(view, 144, .75, 4);
  assert.deepEqual(zoom, { start: 81, span: 36 });
  assert.deepEqual(zoomAt(zoom, 144, .75, .25), view);
  assert.deepEqual(waveWindow(144, 130, 36), { start: 108, span: 36 });
  assert.deepEqual(waveWindow(144, -20, Infinity), view);
  assert.equal(zoomAt(zoom, 144, 0, 1e5).span, .02);
  assert.deepEqual(waveWindow(.005, 0, .001), { start: 0, span: .005 });
});

test("selections snap to frames, reverse cleanly and cannot cross a fixed edge", () => {
  const rate = 44100, length = rate + 1, duration = length / rate;
  const expected = { start: 15 / rate, end: 100 / rate };
  assert.deepEqual(waveRange(14.9 / rate, 100 / rate, rate, length), expected);
  assert.deepEqual(waveRange(100 / rate, 15 / rate, rate, length), expected);
  assert.deepEqual(waveRange(1, 2, rate, length, "a"), { start: (rate - 1) / rate, end: 1 });
  assert.deepEqual(waveRange(1, -3, rate, length, "b"), { start: 1, end: duration });
  assert.deepEqual(waveRange(duration, duration, rate, length), { start: 1, end: duration });
  assert.deepEqual(waveRange(-10, 5, rate, length), { start: 0, end: duration });
  assert.deepEqual(waveRange(0, 0, rate, 1), { start: 0, end: 1 / rate });
});

test("waveform times round across minute boundaries", () => {
  assert.equal(waveTime(59.9998), "1:00.000");
  assert.equal(waveTime(60.00499, 2), "1:00.00");
  assert.equal(waveTime(3723, 0), "62:03");
});

const audio = (...data: Float32Array<ArrayBuffer>[]) => ({
  length: data[0].length, numberOfChannels: data.length, getChannelData: (i: number) => data[i],
});

test("peak pyramid matches direct sample extrema at whole-file and sub-block zoom levels", async () => {
  const length = 33577;
  const data = [1, 2].map(n => Float32Array.from({ length }, (_, i) => Math.sin(i * n) / (1 + i % 53)));
  data[0][length - 1] = -1;
  data[1][length - 1] = 1;
  const peaks = await buildWavePeaks(audio(...data), new AbortController().signal);
  assert.ok(peaks);
  assert.deepEqual([...peaks(0, length, 1)], [-1, 1]);
  for (const [first, frames, width] of [[0, length, 7], [0, 32768, 32], [25.25, 16700, 53], [30, 60, 120], [length - 3, 3, 3]]) {
    const columns = peaks(first, frames, width);
    assert.equal(columns.length, width * 2);
    for (let x = 0; x < width; x++) {
      const start = Math.floor(first + x * frames / width);
      const end = Math.max(start + 1, Math.floor(first + (x + 1) * frames / width));
      const samples = data.flatMap(c => [...c.subarray(start, end)]);
      assert.equal(columns[x * 2], Math.min(...samples));
      assert.equal(columns[x * 2 + 1], Math.max(...samples));
    }
  }
});

test("peak calculation handles a single sample and cancellation", async () => {
  const source = audio(new Float32Array([.5]));
  const peaks = await buildWavePeaks(source, new AbortController().signal);
  assert.deepEqual([...(peaks!(0, 1, 2))], [.5, .5, .5, .5]);
  assert.equal(await buildWavePeaks(source, AbortSignal.abort()), undefined);
});

test("seconds converted back to frames keep the last transient", async () => {
  const samples = new Float32Array(15);
  samples[14] = 1;
  const peaks = await buildWavePeaks(audio(samples), new AbortController().signal);
  assert.ok(peaks);
  assert.deepEqual([...peaks(0, 15 / 44100 * 44100, 1)], [0, 1]);
});
