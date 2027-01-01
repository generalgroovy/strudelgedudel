import { songLanes } from "./parts";
import { MAX_STEMS, ZIP_LIMIT } from "./wav";

/** Match prepareMix: if source spans overlap its gates are deliberately disabled. */
export function exportVoices(code: string) {
  try {
    const lanes = songLanes(code);
    const spans = lanes.flatMap(l => l.spans).sort((a, b) => a.start - b.start);
    if (spans.some((s, i) => i && s.start < spans[i - 1].end)) return [];
    return lanes.map(({ id, label }) => ({ id, label }));
  } catch {
    return []; // The regular mix render reports the interpreter's error.
  }
}

export function audioName(raw: string, fallback = "strudelgedudel") {
  const clean = raw.normalize("NFC").replace(/[^\p{L}\p{M}\p{N} _.-]/gu, "").replace(/\s+/gu, " ");
  const name = [...clean].slice(0, 56).join("").replace(/^[ .]+|[ .]+$/g, "");
  if (!name) return fallback;
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name) ? "_" + name : name;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i;
});

async function checksum(bytes: Uint8Array, signal: AbortSignal) {
  let crc = -1;
  const block = 4 * 1024 * 1024;
  for (let start = 0; start < bytes.length; start += block) {
    if (start) await new Promise(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
    const end = Math.min(start + block, bytes.length);
    for (let i = start; i < end; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
  }
  return (crc ^ -1) >>> 0;
}

/** ZIP32, stored (method 0) with UTF-8 filenames. Only small headers stay in JS
 * between renders. Blob parts avoid concatenating a second archive-sized array. */
export function createStemZip() {
  const files: BlobPart[] = [], directory: BlobPart[] = [];
  let count = 0, offset = 0, directorySize = 0, length = 0;
  async function add(label: string, wav: ArrayBuffer, signal: AbortSignal) {
    if (length && wav.byteLength !== length)
      throw new Error("Voice lengths differ. Set a fixed tempo before exporting stems.");
    const prefix = String(count + 1).padStart(2, "0") + " - ";
    const name = new TextEncoder().encode(prefix + audioName(label, "Voice") + ".wav");
    const size = offset + directorySize + 30 + 46 + name.length * 2 + wav.byteLength + 22;
    if (count === MAX_STEMS || size > ZIP_LIMIT) throw new Error("Choose fewer voices or bars.");
    const crc = await checksum(new Uint8Array(wav), signal);
    signal.throwIfAborted();
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(12, 0x0021, true); // Earliest DOS date, 1980-01-01.
    local.setUint32(14, crc, true);
    local.setUint32(18, wav.byteLength, true);
    local.setUint32(22, wav.byteLength, true);
    local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, offset, true);
    files.push(local, name, new Blob([wav]));
    directory.push(central, name);
    offset += local.byteLength + name.length + wav.byteLength;
    directorySize += central.byteLength + name.length;
    length = wav.byteLength;
    count++;
  }
  function finish() {
    if (!count) throw new Error("Select at least one voice.");
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, count, true);
    end.setUint16(10, count, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...files, ...directory, end], { type: "application/zip" });
  }
  return { add, finish };
}
