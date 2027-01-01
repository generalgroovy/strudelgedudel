import { audibleTime } from "./live";

// Loop playback is scheduled once. Small, temporary rate changes correct
// clock drift without seeking, restarting the loop or changing recorded BPM.
const duration = .25;
const maxSpeedChange = .005;
const deadband = .0015;

export class PlaybackCalibration {
  private readings: number[] = [];
  private total = 0;
  private since = 0;
  private delta = 0;
  private readonly nominal: number;

  constructor(private readonly source: AudioBufferSourceNode, private readonly start: number, private readonly target: number) {
    this.nominal = source.playbackRate.value;
  }

  private correction(time: number) {
    return this.total + this.delta * Math.max(0, Math.min(duration, time - this.since));
  }

  // Seconds along the original playback schedule, including any rate nudges.
  elapsed(time: number) { return time - this.start + this.correction(time); }

  sample(anchorMs: number, nowMs = performance.timeOrigin + performance.now()) {
    const { context, playbackRate } = this.source;
    if (context.state !== "running" || context.currentTime < this.start || !Number.isFinite(anchorMs)) return;
    const now = context.currentTime;
    // The projected time is absolute. Message delivery latency cancels out.
    const expected = audibleTime(context as AudioContext) + (anchorMs - nowMs) / 1000;
    const shift = this.target - expected;
    if (!Number.isFinite(shift) || Math.abs(shift - this.total) > .25) return;
    this.readings.push(shift);
    if (this.readings.length > 5) this.readings.shift();
    if (this.readings.length < 5) return;
    const median = [...this.readings].sort((a, b) => a - b)[2];
    const current = this.correction(now);
    const error = median - current;
    if (Math.abs(error) <= deadband) return;
    // Reject unstable estimates, including simultaneous device changes.
    if (this.readings.filter(v => Math.abs(v - median) < .006).length < 3) return;
    this.total = current;
    this.since = now;
    this.delta = Math.max(-maxSpeedChange, Math.min(maxSpeedChange, error));
    playbackRate.cancelScheduledValues(now);
    playbackRate.setValueAtTime(this.nominal * (1 + this.delta), now);
    // Always return to the nominal speed even when UI callbacks are delayed.
    playbackRate.setValueAtTime(this.nominal, now + duration);
  }
}
