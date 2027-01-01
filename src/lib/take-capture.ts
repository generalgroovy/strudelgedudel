import type { LiveFrame } from "./live";
import { MAX_BARS, MAX_POINTS, normalizeTake, pointKey, tick, type Take, type TakeEvent, type TakeMix, type TakeSection } from "./take";

type Clock = NonNullable<LiveFrame["clock"]>;
const close = (x: number) => Math.abs(x) < 1e-8;

/** Musical time in the take is elapsed scheduler time. A jump changes only
 * where the source is read. A pending launch never reaches this recorder. */
export class TakeCapture {
  private readonly origin: number;
  private points = new Map<string, TakeEvent>();
  private route?: number;
  private nextSection = Infinity;
  private total: number;
  private used = 0;
  elapsed = 0;
  full = false;

  constructor(private sections: TakeSection[], mix: TakeMix, clock?: Clock, private room = 59500) {
    // When punching into an existing performance include its current sixteenth.
    this.origin = clock ? Math.floor(clock.cycle * 16) / 16 : 0;
    this.total = sections.reduce((n, s) => n + s.bars, 0);
    this.advance(clock ?? { cycle: 0, since: 0, offset: 0 });
    if (mix.mute.length || mix.solo.length) this.add({ ...mix, type: "mix", at: 0 });
  }

  get count() { return this.points.size; }

  private add(point: TakeEvent) {
    if (this.full || point.at < 0 || point.at >= MAX_BARS) return;
    const key = point.at + "/" + pointKey(point);
    const old = this.points.get(key);
    // Keep room for the original draft and the readable table. Estimate
    // conservatively so hitting the limit still leaves a usable performance.
    const size = JSON.stringify(point).length - (old ? JSON.stringify(old).length : 0);
    if ((!old && this.count >= MAX_POINTS) || this.used + size > this.room) {
      this.full = true;
      return;
    }
    this.used += size;
    this.points.set(key, point);
  }
  write(point: TakeEvent) {
    if (point.type === "section") return;
    this.add({ ...point, at: tick(point.at - this.origin) });
  }

  private mark(cycle: number, offset: number) {
    const start = tick(cycle + offset);
    const bar = start % this.total;
    const section = this.sections.find(s => s.start <= bar && bar < s.start + s.bars);
    const name = section?.name || (close(start) ? "Start" : "Beat " + (1 + start * 4));
    this.add({ type: "section", at: tick(cycle - this.origin), start, name });
    this.nextSection = section ? cycle + (section.start + section.bars - bar) : Infinity;
  }

  advance(clock: Clock) {
    if (clock.cycle < this.origin || !Number.isFinite(clock.cycle)) return;
    this.elapsed = Math.min(MAX_BARS, Math.max(this.elapsed, clock.cycle - this.origin));
    if (this.route !== clock.since) {
      // The first point of a punch-in is the actual song position, including
      // any previous offset. Later moves include returns and loop wraps.
      const boundary = this.route === undefined ? this.origin : clock.since;
      this.route = clock.since;
      this.mark(boundary, clock.offset);
    }
    while (!this.full && this.nextSection <= clock.cycle && this.nextSection < this.origin + MAX_BARS)
      this.mark(this.nextSection, clock.offset);
    if (this.elapsed >= MAX_BARS) this.full = true;
  }

  finish(limit = MAX_BARS): Take {
    // Close on a beat. Ignore changes in the lookahead that never became audible.
    const length = Math.min(limit, MAX_BARS, Math.max(.25, Math.ceil(this.elapsed * 4) / 4));
    return normalizeTake({ length, events: [...this.points.values()].filter(e => e.at < length && e.at <= this.elapsed) });
  }
}
