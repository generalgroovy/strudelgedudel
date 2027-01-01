export interface SourceRange { from: number; to: number }
export interface ScheduledHit {
  at: number;
  until: number;
  cycle: number;
  length: number;
  voice: string;
  label: string;
  ranges: SourceRange[];
}
export interface LiveFrame {
  clock?: { cycle: number; since: number; offset: number };
  jump?: import("./section-clock").JumpState;
  bar: number;
  step: number;
  bpm: number;
  active: ScheduledHit[];
  history: ScheduledHit[];
}
interface TriggerHap {
  whole: { begin: unknown };
  duration: unknown;
  context?: { locations?: { start: number; end: number }[] };
  value: unknown;
}

export function sourceRanges(hap: Pick<TriggerHap, "context">, prefix: number, size: number, position = (at: number) => at) {
  const ranges: SourceRange[] = [];
  for (const { start, end } of hap.context?.locations ?? []) {
    const from = position(start - prefix), to = position(end - prefix);
    if (Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to <= size && from < to
      && !ranges.some(r => r.from === from && r.to === to)) ranges.push({ from, to });
  }
  return ranges;
}

export function scheduledHit(hap: TriggerHap, at: number, cps: number, prefix: number, size: number, position?: (at: number) => number): ScheduledHit | undefined {
  const cycle = Number(hap.whole.begin);
  const length = Number(hap.duration);
  if (![at, cps, cycle, length].every(Number.isFinite) || cps <= 0 || length <= 0) return;
  const ranges = sourceRanges(hap, prefix, size, position);
  const value = (hap.value && typeof hap.value === "object" ? hap.value : { note: hap.value }) as Record<string, unknown>;
  const voice = String(value.s ?? (value.note != null ? "sine" : "pattern")).slice(0, 48);
  const label = String(value.note ?? value.n ?? voice).slice(0, 64);
  return { at, until: at + length / cps, cycle, length, voice, label, ranges };
}

export function playbackFrame(hits: ScheduledHit[], now: number, cycle: number, cps: number): LiveFrame | null {
  if (!Number.isFinite(cycle) || cycle < 0 || !Number.isFinite(now)) return null;
  const bar = Math.floor(cycle);
  const active = hits.filter(h => h.at <= now && now < h.until);
  const history = hits.filter(h => h.at <= now && h.cycle + h.length > bar && h.cycle < bar + 1);
  return { bar: bar + 1, step: Math.min(15, Math.floor((cycle - bar) * 16)), bpm: Math.round(cps * 2400) / 10, active, history };
}

// Chromium's output timestamp refers to the audio device presentation clock.
export function audibleTime(context: AudioContext, nowMs = performance.now()): number {
  const stamp = context.getOutputTimestamp?.();
  const { currentTime, baseLatency, outputLatency } = context;
  const at = stamp?.performanceTime ?? 0;
  const age = at > 0 ? Math.max(0, nowMs - at) / 1000 : Infinity;
  // At startup Chromium can return an old wall timestamp alongside a fresh
  // audio time. Extrapolating it can shift an entire recording by a buffer.
  // Estimate presentation at the midpoint of the current render block instead.
  if (baseLatency > 0 && outputLatency > 0 && age > Math.max(.015, 1.5 * baseLatency))
    return currentTime - outputLatency - baseLatency / 2;
  if (typeof stamp?.contextTime === "number" && Number.isFinite(stamp.contextTime) && Number.isFinite(age))
    return Math.min(currentTime, stamp.contextTime + age);
  return currentTime;
}
