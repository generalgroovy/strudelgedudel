/** The desktop convention is one cycle = four beats at the initial Strudel tempo. */
export const WAV_RATE = 44100;
// Six minutes require 121.1 MiB of float channels plus 60.6 MiB of interleaved
// PCM, before the audio graph. Only one OfflineAudioContext renders at a time.
export const WAV_SECONDS = 360;
export const WAV_EVENTS = 12000;
export const MAX_STEMS = 16;
export const ZIP_LIMIT = 256 * 1024 * 1024;
export type Bounce = { first: number; bars: number; tail: number; stems?: number };
export type RenderedWav = { buffer: ArrayBuffer; peak: number };
export const wavBytes = (frames: number) => 44 + frames * 4;

export function renderRange({ first, bars, tail, stems }: Bounce, cps: number) {
  if (!Number.isInteger(first) || first < 1 || first > 65536 ||
      !Number.isInteger(bars * 64) || bars < 1 / 64 || bars > 512 || ![0, 1, 2, 4].includes(tail))
    throw new Error("Choose a start bar, 1/64–512 bars and a tail.");
  if (!Number.isFinite(cps) || cps <= 0) throw new Error("Check the draft tempo.");
  const frames = Math.round((bars / cps + tail) * WAV_RATE);
  if (frames < 1 || frames > WAV_RATE * WAV_SECONDS)
    throw new Error("Select at most 6 minutes including the tail. Export longer songs in sections.");
  if (stems !== undefined) {
    if (!Number.isInteger(stems) || stems < 1 || stems > MAX_STEMS)
      throw new Error("Choose 1–" + MAX_STEMS + " voices.");
    // Reserve room for both ZIP headers and the UTF-8 name. Use the actual
    // Strudel clock here, since setcps() can override the dialog estimate.
    if (stems * (wavBytes(frames) + 1024) > ZIP_LIMIT)
      throw new Error("ZIP exceeds 256 MiB. Choose fewer voices or bars.");
  }
  return { begin: first - 1, end: first - 1 + bars, frames };
}

/** Bound the query itself for dense drafts instead of retaining a full song of haps. */
export function collectOnsets<T extends { hasOnset(): boolean }>(begin: number, end: number, query: (a: number, b: number) => T[]) {
  const events: T[] = [];
  for (let from = begin; from < end; from += 8) {
    for (const hap of query(from, Math.min(end, from + 8))) {
      if (!hap.hasOnset()) continue;
      if (events.length === WAV_EVENTS) throw new Error("Too many notes. Export a shorter range.");
      events.push(hap);
    }
  }
  return events;
}

/** An empty voice still occupies the whole range in a time-aligned stem set. */
export function silentWav(frames: number) {
  if (!Number.isInteger(frames) || frames < 1 || frames > WAV_RATE * WAV_SECONDS)
    throw new Error("Invalid stereo render.");
  const bytes = frames * 4;
  const buffer = new ArrayBuffer(wavBytes(frames));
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
  return { buffer, peak: 0 };
}

/** Interleave the stereo master as little-endian PCM. Attenuate only if it would clip. */
export function stereoWav(left: Float32Array, right: Float32Array): RenderedWav {
  if (left.length !== right.length || left.length > WAV_RATE * WAV_SECONDS)
    throw new Error("Invalid stereo render.");
  let peak = 0;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  if (!Number.isFinite(peak)) throw new Error("Invalid audio samples. Check your effects.");
  const { buffer } = silentWav(left.length);
  const out = new DataView(buffer);
  const scale = 32767 / Math.max(1, peak);
  for (let i = 0; i < left.length; i++) {
    out.setInt16(44 + 4 * i, Math.round(left[i] * scale), true);
    out.setInt16(46 + 4 * i, Math.round(right[i] * scale), true);
  }
  return { buffer, peak };
}

/** Check the export frame's exact PCM layout before saving or adding to a ZIP. */
export function validateWav({ buffer, peak }: RenderedWav) {
  if (buffer instanceof ArrayBuffer && buffer.byteLength > 44 && buffer.byteLength <= wavBytes(WAV_RATE * WAV_SECONDS) &&
      buffer.byteLength % 4 === 0 && Number.isFinite(peak) && peak >= 0) {
    const data = new DataView(buffer);
    if (data.getUint32(0) === 0x52494646 && data.getUint32(4, true) === buffer.byteLength - 8 &&
        data.getUint32(8) === 0x57415645 && data.getUint32(12) === 0x666d7420 && data.getUint32(16, true) === 16 &&
        data.getUint16(20, true) === 1 && data.getUint16(22, true) === 2 && data.getUint32(24, true) === WAV_RATE &&
        data.getUint32(28, true) === WAV_RATE * 4 && data.getUint16(32, true) === 4 && data.getUint16(34, true) === 16 &&
        data.getUint32(36) === 0x64617461 && data.getUint32(40, true) === buffer.byteLength - 44) return;
  }
  throw new Error("Invalid render. Try a shorter passage.");
}
