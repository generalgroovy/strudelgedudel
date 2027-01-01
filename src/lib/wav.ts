/** The desktop convention is one cycle = four beats at the initial Strudel tempo. */
export const WAV_RATE = 44100;
export const WAV_SECONDS = 180;
export const WAV_EVENTS = 12000;
export type Bounce = { first: number; bars: number; tail: number };

export function renderRange({ first, bars, tail }: Bounce, cps: number) {
  if (!Number.isInteger(first) || first < 1 || first > 65536 ||
      !Number.isInteger(bars) || bars < 1 || bars > 512 || ![0, 1, 2, 4].includes(tail))
    throw new Error("Choose a start bar, 1–512 bars and a tail.");
  if (!Number.isFinite(cps) || cps <= 0) throw new Error("Check the draft tempo.");
  const frames = Math.round((bars / cps + tail) * WAV_RATE);
  if (frames < 1 || frames > WAV_RATE * WAV_SECONDS)
    throw new Error("Select at most 3 minutes including the tail. Export longer songs in sections.");
  return { begin: first - 1, end: first - 1 + bars, frames };
}

/** Interleave the stereo master as little-endian PCM. Attenuate only if it would clip. */
export function stereoWav(left: Float32Array, right: Float32Array) {
  if (left.length !== right.length || !left.length || left.length > WAV_RATE * WAV_SECONDS)
    throw new Error("Invalid stereo render.");
  let peak = 0;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  if (!Number.isFinite(peak)) throw new Error("Invalid audio samples. Check your effects.");
  const bytes = left.length * 4;
  const buffer = new ArrayBuffer(44 + bytes);
  const out = new DataView(buffer);
  const ascii = (pos: number, tag: string) => {
    for (let i = 0; i < tag.length; i++) out.setUint8(pos + i, tag.charCodeAt(i));
  };
  ascii(0, "RIFF");
  out.setUint32(4, bytes + 36, true);
  ascii(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 2, true);
  out.setUint32(24, WAV_RATE, true);
  out.setUint32(28, WAV_RATE * 4, true);
  out.setUint16(32, 4, true);
  out.setUint16(34, 16, true);
  ascii(36, "data");
  out.setUint32(40, bytes, true);
  const scale = 32767 / Math.max(1, peak);
  for (let i = 0; i < left.length; i++) {
    out.setInt16(44 + 4 * i, Math.round(left[i] * scale), true);
    out.setInt16(46 + 4 * i, Math.round(right[i] * scale), true);
  }
  return { buffer, peak };
}
