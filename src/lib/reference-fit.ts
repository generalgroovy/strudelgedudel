import { stretchPassage } from "./stretch";

/** Source frames at the equally spaced beat boundaries. The first entry may be
 * negative when the downbeat falls just before A at the end of the loop. */
export type BeatFit = { frames: number; anchors: number[]; hits: number; maxMs: number };
type Result = { state: "weak" } | { state: "steady" } | { state: "fitted"; fit: BeatFit };
const weak: Result = { state: "weak" };
const wrap = (n: number, length: number) => n < 0 ? n + length : n >= length ? n - length : n;

/** Detect attacks on the user's counted beats, not a new tempo. Work on
 * channel energy instead of a mono mix so opposite stereo phases don't cancel.
 * The circular windows never inspect samples outside the selected A–B range. */
export function fitBeats(input: Float32Array[], sr: number, beats: number): Result {
  const frames = input[0]?.length ?? 0;
  if (!Number.isInteger(beats) || beats < 3 || !Number.isFinite(sr) || sr < 4000 ||
      frames > 60 * sr || input.some(data => data.length !== frames)) return weak;
  const period = frames / beats;
  if (period < .249 * sr || period > 2.04 * sr) return weak;
  const width = Math.round(sr / 1000), bins = Math.ceil(frames / width);
  const power = new Float32Array(bins);
  const left = input[0], right = input[1] ?? left;
  for (let bin = 0; bin < bins; bin++) {
    const start = bin * width, end = Math.min(start + width, frames);
    let sum = 0;
    for (let i = start; i < end; i++) sum += left[i] * left[i] + right[i] * right[i];
    power[bin] = sum / (2 * (end - start));
  }
  // Compare the next 6 ms to both the immediate and longer local background.
  // Prefix sums keep this scan linear even at high sampling rates.
  const sum = new Float64Array(32 + bins + 6 + 1);
  for (let i = 0; i < sum.length - 1; i++) sum[i + 1] = sum[i] + power[wrap(i - 32, bins)];
  const rise = new Float32Array(bins);
  let peak = 0;
  for (let bin = 0; bin < bins; bin++) {
    const i = bin + 32;
    const after = Math.sqrt((sum[i + 6] - sum[i]) / 6);
    const before = Math.sqrt((sum[i] - sum[i - 12]) / 12);
    const floor = Math.sqrt((sum[i] - sum[i - 32]) / 32);
    rise[bin] = after - Math.max(1.7 * before, 1.35 * floor);
    peak = Math.max(peak, rise[bin]);
  }
  if (!(peak >= .0005)) return weak;
  const candidates = Array.from({ length: beats }, () => ({ shift: 0, power: 0, rival: 0 }));
  const radius = Math.min(.13 * sr, period * .22);
  for (let bin = 0; bin < bins; bin++) {
    const strength = rise[bin];
    if (strength < peak * .1 || strength < rise[wrap(bin - 1, bins)] || strength <= rise[wrap(bin + 1, bins)]) continue;
    // Locate the attack inside the coarse energy window, in source samples.
    const from = (bin - 4) * width, to = (bin + 8) * width;
    let loudest = 0;
    for (let t = from; t < to; t++) {
      const i = wrap(t, frames);
      loudest = Math.max(loudest, Math.abs(left[i]), Math.abs(right[i]));
    }
    const threshold = Math.max(loudest * .16, 2.5 * Math.sqrt((sum[bin + 32] - sum[bin + 20]) / 12));
    let t = from;
    for (; t < to; t++) {
      const i = wrap(t, frames);
      if (Math.max(Math.abs(left[i]), Math.abs(right[i])) >= threshold) break;
    }
    if (t === to) continue;
    const nearest = Math.round(t / period), shift = t - nearest * period;
    if (Math.abs(shift) > radius) continue;
    const hit = candidates[wrap(nearest, beats)];
    const separate = Math.abs(hit.shift - shift) > sr * .024;
    if (strength > hit.power) {
      if (separate) hit.rival = hit.power;
      hit.power = strength;
      hit.shift = shift;
    } else if (separate) hit.rival = Math.max(hit.rival, strength);
  }

  // Competing hits in one window are ambiguous. Interpolate only short gaps
  // between trustworthy neighbours; never invent a beat from a sparse passage.
  const found: number[] = [];
  for (const [i, hit] of candidates.entries()) if (hit.power && hit.rival < .75 * hit.power) found.push(i);
  if (found.length < Math.max(3, beats * .7)) return weak;
  const anchors: number[] = [];
  let max = 0;
  for (const [i, beat] of found.entries()) {
    const next = found[i + 1] ?? (found[0] + beats);
    const distance = next - beat;
    const shift = candidates[beat].shift;
    const slope = (candidates[next % beats].shift - shift) / distance;
    if (distance > 3 || Math.abs(slope) > period * .25) return weak;
    for (let j = 0; j < distance; j++) {
      const k = (beat + j) % beats;
      anchors[k] = Math.round(k * period + shift + j * slope);
    }
    max = Math.max(max, Math.abs(shift));
  }
  if (max < .002 * sr) return { state: "steady" };
  anchors.push(anchors[0] + frames);
  return { state: "fitted", fit: { frames, anchors, hits: found.length, maxMs: Math.round(max * 1000 / sr) } };
}

/** Invert the rendered beat map for the playhead on the original waveform. */
export function sourcePhase(fit: BeatFit, phase: number, outputFrames: number) {
  const beats = fit.anchors.length - 1;
  const at = phase * outputFrames;
  // Rounding is identical to the rendering boundaries below.
  let i = Math.min(beats - 1, Math.floor(phase * beats));
  if (i > 0 && at < Math.round(i * outputFrames / beats)) i--;
  else if (i < beats - 1 && at >= Math.round((i + 1) * outputFrames / beats)) i++;
  const start = Math.round(i * outputFrames / beats), end = Math.round((i + 1) * outputFrames / beats);
  const source = fit.anchors[i] + (fit.anchors[i + 1] - fit.anchors[i]) * (at - start) / (end - start);
  return wrap(source, fit.frames) / fit.frames;
}

/** Keep transients on the grid, stretching only between successive attacks.
 * A shifted downbeat splits one source interval at B. All other slices are views. */
export async function renderFit(input: Float32Array[], output: Float32Array[], sr: number, fit: BeatFit, stale: () => boolean) {
  const beats = fit.anchors.length - 1, frames = output[0].length;
  let deadline = performance.now() + 6;
  for (let i = 0; i < beats; i++) {
    if (stale()) return false;
    const from = wrap(fit.anchors[i], fit.frames), length = fit.anchors[i + 1] - fit.anchors[i];
    const src = input.map(channel => {
      if (from + length <= channel.length) return channel.subarray(from, from + length);
      const data = new Float32Array(length);
      data.set(channel.subarray(from));
      data.set(channel.subarray(0, length - (channel.length - from)), channel.length - from);
      return data;
    });
    const a = Math.round(i * frames / beats), b = Math.round((i + 1) * frames / beats);
    const dest = output.map(channel => channel.subarray(a, b));
    if (b - a === length) dest.forEach((channel, j) => channel.set(src[j]));
    else if (!await stretchPassage(src, dest, sr, stale)) return false;
    if (performance.now() > deadline) {
      await new Promise(resolve => setTimeout(resolve, 0));
      deadline = performance.now() + 6;
    }
  }
  return !stale();
}
