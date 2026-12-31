/** Markers use seconds on the recording, independent of playback speed. */
export function markerTime(seconds: number, duration: number) {
  // A rounded-up endpoint can exceed the final sample.
  return Math.max(0, Math.min(Math.round(seconds * 1000), Math.floor(duration * 1000))) / 1000;
}

export function loopIssue(start: number, end: number, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) return "Open a recording first.";
  if (!Number.isFinite(start) || start < 0 || start >= duration) return "Set A inside the recording.";
  if (!Number.isFinite(end) || end > duration) return "Set B within the recording.";
  if (end <= start) return "Set B after A.";
  return "";
}

/** Step by a complete selection, without accumulating floating point drift or shortening the last bar. */
export function movePassage(a: number, b: number, direction: number, duration: number, rate?: number) {
  const scale = rate ?? 1e6;
  const first = Math.round(a * scale), last = Math.round(b * scale);
  const delta = (last - first) * direction;
  if (last <= first || first + delta < 0 || last + delta > Math.round(duration * scale)) return;
  return { a: (first + delta) / scale, b: (last + delta) / scale };
}

/** Count beats from one downbeat to the next on the original timeline. */
export function passageTempo(a: number, b: number, beats: number) {
  if (!Number.isInteger(beats) || beats < 1 || beats > 512 || !(a < b)) return;
  const bpm = Math.round(60 * beats / (b - a));
  if (bpm >= 30 && bpm <= 240) return bpm;
}

/** Schedule one wake-up at B. A stall or a speed change can move that deadline. */
export function loopDelay(start: number, end: number, position: number, rate: number) {
  if (position < start - .001 || position >= end) return 0;
  return Math.max(1, Math.ceil((end - position) * 1000 / rate));
}

/** Tap the audible beat, but apply the recording's original tempo to the draft. */
export function tapTempo() {
  let taps: number[] = [];
  let previousRate = 1;
  return (now: number, speed: number) => {
    const gap = now - (taps.at(-1) ?? now);
    if (speed !== previousRate || gap * speed > 2200 || gap <= 0) taps = [];
    previousRate = speed;
    taps.push(now);
    if (taps.length > 8) taps.shift();
    const bpm = taps.length < 4 ? undefined : Math.round(60000 * (taps.length - 1) / ((now - taps[0]) * speed));
    return { count: taps.length, bpm };
  };
}
