import { passageTempo } from "./reference";
import type { Passage } from "./recording";

type Clock = { beats: number; bpm: number; cps: number };
export type ReferenceSync = Clock & { start(anchorMs: number, cycles?: number): void; sample(anchorMs: number): void; stop(): void };

/** Keep the original recording tempo for a take, independent of practice speed.
 * The ordinary BPM control validates the nearest whole BPM; retain full precision here. */
export function referenceClock(p: Passage, beats: number, decoded: boolean, mode: string): Clock | { reason: string } {
  if (!p.loop) return { reason: "Loop A–B first." };
  if (!decoded) return { reason: "Streaming audio cannot sync." };
  if (mode === "stream") return { reason: "Shorten A–B or turn off Keep pitch." };
  if (passageTempo(p.a, p.b, beats) === undefined || !Number.isFinite(p.rate) || p.rate <= 0)
    return { reason: "Adjust the beats or A–B for 30–240 BPM." };
  const bpm = Math.max(30, Math.min(240, 60 * beats / (p.b - p.a)));
  return { beats, bpm, cps: beats * p.rate / (4 * (p.b - p.a)) };
}

/** Translate the absolute presentation time of Code's first beat into this
 * device's audio clock. A late start joins the current phase of the loop. */
export function syncStart(p: Passage, anchorMs: number, nowMs: number, audible: number, current: number,
    sampleRate: number, stretchedDuration?: number, phaseSeconds = 0) {
  const downbeat = audible + (anchorMs - nowMs) / 1000;
  const target = downbeat - phaseSeconds;
  const when = Math.max(downbeat, current + 256 / sampleRate); // Allow two audio render quanta.
  const span = p.b - p.a, period = span / p.rate;
  const elapsed = (when - target) % period;
  const phase = period - elapsed < 1e-9 ? 0 : elapsed / period;
  const offset = p.a + phase * span;
  // Stretching rounds the number of frames. Compensate that fraction of a
  // frame in the buffer rate so the loop repeats at the exact requested tempo.
  const rate = stretchedDuration === undefined ? p.rate : stretchedDuration / period;
  const start = stretchedDuration === undefined ? offset : phase * stretchedDuration;
  return { when, target, offset, start, rate };
}

/** Reading a candidate does not start, pause or otherwise change the deck.
 * The host may cancel it before the engine supplies a presentation time. */
export function createSyncLink(stopCode?: () => void) {
  let version = 0;
  let owner: ReferenceSync | undefined;
  function read(clock: Clock, offsetMs: number, player: { startSynced(ms: number, phase?: number): void; correctSync?(ms: number): void; pause(): void }): ReferenceSync {
    const revision = version;
    let cancelled = false, phase = 0;
    const session: ReferenceSync = {
      ...clock,
      start(anchorMs, cycles = 0) {
        if (cancelled || revision !== version || owner === session || !Number.isFinite(anchorMs)) return;
        owner?.stop();
        owner = session;
        const length = clock.beats / 4;
        phase = ((cycles % length + length) % length) / clock.cps;
        player.startSynced(anchorMs + offsetMs, phase);
      },
      sample(anchorMs) {
        if (owner === session && !cancelled && revision === version && Number.isFinite(anchorMs))
          player.correctSync?.(anchorMs + offsetMs - phase * 1000);
      },
      stop() {
        cancelled = true;
        if (owner !== session) return;
        owner = undefined;
        player.pause();
      },
    };
    return session;
  }
  return {
    read,
    get active() { return !!owner; },
    pause() { owner?.stop(); },
    interrupt(armed: boolean) {
      version++;
      const notify = armed || !!owner;
      owner?.stop();
      if (notify) stopCode?.();
    },
  };
}
