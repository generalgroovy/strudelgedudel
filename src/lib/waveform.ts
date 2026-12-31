export type WaveWindow = { start: number; span: number };
export const clamp = (x: number, max: number) => Math.max(0, Math.min(x, max));

export function waveWindow(duration: number, start: number, span: number): WaveWindow {
  span = Math.min(duration, Math.max(.02, span));
  return { start: clamp(start, duration - span), span };
}

/** Keep the sample under the pointer stationary unless the viewport meets a file boundary. */
export function zoomAt(view: WaveWindow, duration: number, ratio: number, factor: number) {
  const { span } = waveWindow(duration, 0, view.span / factor);
  return waveWindow(duration, view.start + clamp(ratio, 1) * (view.span - span), span);
}

/** End is exclusive. Keep an existing opposite edge fixed while trimming. */
export function waveRange(anchor: number, moving: number, rate: number, length: number, edge?: "a" | "b") {
  const frame = (time: number) => clamp(Math.round(time * rate), length);
  const a = frame(anchor), b = frame(moving);
  const left = edge === "a" || (!edge && b < a);
  const start = left ? Math.max(0, Math.min(b, a - 1)) : Math.min(a, length - 1);
  const end = left ? Math.max(a, 1) : Math.min(length, Math.max(b, a + 1));
  return { start: start / rate, end: end / rate };
}

export function waveTime(seconds: number, digits = 3) {
  const units = 10 ** digits, n = Math.round(seconds * units);
  const minutes = Math.floor(n / (60 * units));
  const tail = (n % (60 * units) / units).toFixed(digits);
  return minutes + ":" + tail.padStart(digits ? digits + 3 : 2, "0");
}

type Samples = Pick<AudioBuffer, "length" | "numberOfChannels" | "getChannelData">;
const block = 128;
const channels = (source: Samples) =>
  Array.from({ length: source.numberOfChannels }, (_, i) => source.getChannelData(i));

function extrema(data: Float32Array[], from: number, to: number, out: Float32Array, index: number) {
  let lo = out[index], hi = out[index + 1];
  for (const channel of data) for (let i = from; i < to; i++) {
    const value = channel[i];
    if (value < lo) lo = value;
    if (value > hi) hi = value;
  }
  out[index] = lo;
  out[index + 1] = hi;
}

/**
 * Each level stores interleaved minimum and maximum amplitudes. Preserve transients even
 * when opposite-polarity channels would cancel in a mono mix. Yield during long decodes.
 */
export async function buildWavePeaks(source: Samples, signal: AbortSignal) {
  if (signal.aborted) return;
  const levels: Float32Array[] = [];
  let deadline = performance.now() + 5;
  let previous: Float32Array | undefined;
  for (let size = Math.ceil(source.length / block); ; size = Math.ceil(size / 2)) {
    const level = new Float32Array(size * 2);
    let data = channels(source);
    for (let i = 0; i < size; i++) {
      if (i % 512 === 0) {
        if (performance.now() >= deadline) {
          await new Promise(resolve => setTimeout(resolve, 0));
          if (signal.aborted) return;
          deadline = performance.now() + 5;
          data = channels(source);
        }
      }
      if (!previous) {
        level[2 * i] = Infinity;
        level[2 * i + 1] = -Infinity;
        extrema(data, i * block, Math.min((i + 1) * block, source.length), level, i * 2);
      } else {
        const a = i * 4, b = Math.min(a + 2, previous.length - 2);
        level[2 * i] = Math.min(previous[a], previous[b]);
        level[2 * i + 1] = Math.max(previous[a + 1], previous[b + 1]);
      }
    }
    levels.push(level);
    if (size <= 1) break;
    previous = level;
  }

  /** Scan only partial edge blocks. Whole blocks use the cached tree in logarithmic time. */
  return (firstFrame: number, frames: number, width: number) => {
    const data = channels(source);
    const out = new Float32Array(width * 2);
    // Floating point drift in seconds → frames must not lose a sample at the file end.
    const boundary = (x: number) => clamp(Math.floor(firstFrame + frames * x / width + 1e-6), source.length);
    for (let x = 0; x < width; x++) {
      const index = x * 2;
      out[index] = Infinity;
      out[index + 1] = -Infinity;
      const from = Math.min(source.length - 1, boundary(x));
      const to = Math.max(from + 1, boundary(x + 1));
      let a = Math.ceil(from / block), b = Math.floor(to / block);
      if (a >= b) {
        extrema(data, from, to, out, index);
        continue;
      }
      extrema(data, from, a * block, out, index);
      extrema(data, b * block, to, out, index);
      for (let depth = 0; a < b; depth++) {
        const level = levels[depth];
        if (a % 2) {
          out[index] = Math.min(out[index], level[2 * a]);
          out[index + 1] = Math.max(out[index + 1], level[2 * a + 1]);
          a++;
        }
        if (b % 2) {
          b--;
          out[index] = Math.min(out[index], level[2 * b]);
          out[index + 1] = Math.max(out[index + 1], level[2 * b + 1]);
        }
        a /= 2;
        b /= 2;
      }
    }
    return out;
  };
}
