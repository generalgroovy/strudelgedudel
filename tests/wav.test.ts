import test from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import {
  collectOnsets, MAX_STEMS, renderRange, silentWav, stereoWav, validateWav, wavBytes,
  WAV_EVENTS, WAV_RATE, WAV_SECONDS,
} from "../src/lib/wav.ts";
import { audioName, createStemZip, exportVoices } from "../src/lib/stem-zip.ts";

test("bar range and optional effect tail use the source clock and a bounded stereo buffer", () => {
  const request = { first: 5, bars: 8, tail: 2 };
  assert.deepEqual(renderRange(request, .5), { begin: 4, end: 12, frames: 18 * WAV_RATE });
  for (const cps of [0, NaN, -1, Infinity, .01]) assert.throws(() => renderRange(request, cps));
  for (const changes of [{ first: 0 }, { bars: -2 }, { bars: 180 }, { tail: .1 }, { first: 2.5 }])
    assert.throws(() => renderRange({ ...request, ...changes }, .5));
});

test("fractional bars stop at the recorded beat or finest grid tick", () => {
  const range = (bars: number) => renderRange({ first: 1, bars, tail: 0 }, .5);
  assert.deepEqual(range(1.25), { begin: 0, end: 1.25, frames: 110250 });
  assert.equal(range(1 / 64).frames, 1378);
  assert.throws(() => range(.01));
  assert.throws(() => range(1.001));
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

test("six minute renders and ZIP budgets use the actual tempo before allocating audio", () => {
  const maximum = { first: 1, bars: 178, tail: 4, stems: 4 };
  const { frames } = renderRange(maximum, .5);
  assert.equal(frames, WAV_RATE * 360);
  assert.equal(wavBytes(frames), 63_504_044);
  assert.ok(frames * 8 + wavBytes(frames) < 182 * 1024 * 1024);
  assert.throws(() => renderRange({ ...maximum, stems: 5 }, .5), /256 MiB/);
  assert.throws(() => renderRange({ ...maximum, bars: 179 }, .5), /6 minutes/);
  for (const stems of [0, -2, NaN, 1.1, MAX_STEMS + 1])
    assert.throws(() => renderRange({ ...maximum, stems }, .5), /voices/);
  assert.doesNotThrow(() => renderRange({ first: 1, bars: 45, tail: 0, stems: MAX_STEMS }, .5));
});

test("long queries keep only onsets and reject excessive density before querying later bars", () => {
  const calls: number[][] = [];
  const rows = collectOnsets(3, 21, (from, to) => {
    calls.push([from, to]);
    return [{ hasOnset: () => false, from: -1 }, { hasOnset: () => true, from }];
  });
  assert.deepEqual(calls, [[3, 11], [11, 19], [19, 21]]);
  assert.deepEqual(rows.map(row => row.from), [3, 11, 19]);
  let queries = 0;
  assert.throws(() => collectOnsets(0, 360, () => {
    queries++;
    return Array(WAV_EVENTS).fill({ hasOnset: () => true });
  }), /Too many notes/);
  assert.equal(queries, 2);
});

test("silent stems have valid full-length PCM and malformed render results are rejected", () => {
  const wav = silentWav(WAV_RATE);
  validateWav(wav);
  assert.equal(wav.peak, 0);
  assert.equal(wav.buffer.byteLength, wavBytes(WAV_RATE));
  assert.ok(new Int16Array(wav.buffer, 44).every(v => v === 0));
  for (const length of [0, -1, .5, NaN, WAV_RATE * WAV_SECONDS + 1]) assert.throws(() => silentWav(length));
  assert.throws(() => validateWav({ ...wav, peak: NaN }));
  assert.throws(() => validateWav({ ...wav, buffer: wav.buffer.slice(0, 48) }));
  new DataView(wav.buffer).setUint16(22, 1, true);
  assert.throws(() => validateWav(wav), /Invalid render/);
});

test("stems use the same named, active lanes as Code across repeated sections", () => {
  const code = [
    'const bell = note("a4")',
    'const off = silence /* @off off: note("c4") */',
    'const kick = note("c1")',
    'arrange([2, stack(bell, kick, off)], [2, kick])',
  ].join("\n");
  assert.deepEqual(exportVoices(code), [{ id: "name/bell", label: "bell" }, { id: "name/kick", label: "kick" }]);
  assert.deepEqual(exportVoices("stack("), []);
  assert.deepEqual(exportVoices("silence"), []);
});

test("ZIP central directory indexes unique flat UTF-8 WAV files with independent checksums", async () => {
  const zip = createStemZip(), signal = new AbortController().signal;
  const WAVs = [stereoWav(Float32Array.of(.25), Float32Array.of(0)), silentWav(1)];
  for (const wav of WAVs) await zip.add("../flûte: Δ/", wav.buffer, signal);
  const blob = zip.finish();
  assert.equal(blob.type, "application/zip");
  const data = Buffer.from(await blob.arrayBuffer());
  const end = data.length - 22;
  assert.equal(data.readUInt32LE(end), 0x06054b50);
  assert.equal(data.readUInt16LE(end + 10), 2);
  let central = data.readUInt32LE(end + 16), local = 0;
  assert.equal(central + data.readUInt32LE(end + 12), end);
  for (const [i, wav] of WAVs.entries()) {
    assert.equal(data.readUInt32LE(central), 0x02014b50);
    assert.equal(data.readUInt32LE(central + 42), local);
    assert.equal(data.readUInt32LE(local), 0x04034b50);
    assert.equal(data.readUInt16LE(local + 6), 0x0800);
    assert.equal(data.readUInt16LE(local + 8), 0);
    assert.equal(data.readUInt32LE(local + 14), crc32(Buffer.from(wav.buffer)));
    assert.equal(data.readUInt32LE(central + 16), data.readUInt32LE(local + 14));
    assert.equal(data.readUInt32LE(central + 24), wav.buffer.byteLength);
    const n = data.readUInt16LE(central + 28);
    const name = "0" + (i + 1) + " - flûte Δ.wav";
    assert.equal(data.toString("utf8", local + 30, local + 30 + n), name);
    assert.equal(data.toString("utf8", central + 46, central + 46 + n), name);
    local += 30 + n;
    assert.deepEqual(data.subarray(local, local + wav.buffer.byteLength), Buffer.from(wav.buffer));
    local += wav.buffer.byteLength;
    central += 46 + n;
  }
  assert.equal(central, end);
  assert.equal(local, data.readUInt32LE(end + 16));
  assert.equal(audioName("... /..."), "strudelgedudel");
  assert.equal(audioName("NUL"), "_NUL");
  assert.equal(audioName("  Bass ?  line  "), "Bass line");
});

test("ZIP creation cancels mid-file and rejects inconsistent lengths or excess entries", async () => {
  const zip = createStemZip();
  const cancel = new AbortController();
  const pending = zip.add("Long", silentWav(WAV_RATE * 25).buffer, cancel.signal);
  cancel.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.throws(() => zip.finish(), /one voice/);
  const signal = new AbortController().signal;
  await zip.add("Pulse", silentWav(1).buffer, signal);
  await assert.rejects(zip.add("Other", silentWav(2).buffer, signal), /fixed tempo/);
  for (let i = 1; i < MAX_STEMS; i++) await zip.add("Voice", silentWav(1).buffer, signal);
  await assert.rejects(zip.add("Extra", silentWav(1).buffer, signal), /fewer voices/);
});
