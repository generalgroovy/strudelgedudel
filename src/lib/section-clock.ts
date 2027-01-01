/** The scheduler owns a monotonically increasing cycle counter. Only the time
 * queried from the song changes when a section is launched. */
export const MAX_CYCLES = 1_000_000;
export type Grid = "beat" | "bar";
export type Cue = { start: number; bars: number; loop: boolean };
export type Jump = { to: Cue | null; grid: Grid } | { cancel: true };
type Move = { at: number; to: Cue | null };
export type JumpState = {
  shifted: boolean;
  looping?: number;
  pending?: { start: number | null; loop: boolean; beats: number; committed: boolean };
};

function valid(cue: Cue) {
  // A passage copied between takes can start or end between whole bars.
  // Keep the same exact tick lattice as the recorded event table.
  return typeof cue.start === "number" && typeof cue.bars === "number" &&
    Number.isSafeInteger(cue.start * 64) && cue.start >= 0 && Number.isSafeInteger(cue.bars * 64) &&
    cue.bars > 0 && cue.start + cue.bars <= MAX_CYCLES && typeof cue.loop === "boolean";
}

function position(move: Move, t: number) {
  const cue = move.to;
  if (!cue) return { offset: 0, since: move.at, end: Infinity };
  const repeats = cue.loop ? Math.floor((t - move.at) / cue.bars) : 0;
  const since = move.at + repeats * cue.bars;
  return { offset: cue.start - since, since, end: cue.loop ? since + cue.bars : Infinity };
}

// Preserve the interpreter's fractional time objects at the outer edges of each query.
interface Time { add(n: number): Time; sub(n: number): Time }
interface Span { begin: Time; end: Time; withTime(fn: (time: Time) => Time | number): Span }
type State = { span: Span; controls: { cyclist?: string }; setSpan(span: Span): State };
type Hap = { withSpan(fn: (span: Span) => Span): Hap };
type Pattern = { query(state: State): Hap[] };

export class SectionClock {
  private current: Move;
  private next?: Move;

  constructor(start?: Cue) {
    this.current = { at: 0, to: start && valid(start) ? start : null };
  }

  /** lastEnd is the exclusive end of the last query, including silent intervals.
   * A launch inside already submitted audio cannot be undone. */
  schedule(command: Jump, lastEnd: number) {
    if (!Number.isFinite(lastEnd) || lastEnd < 0 || (this.next && lastEnd > this.next.at)) return false;
    if ("cancel" in command) {
      this.next = undefined;
      return true;
    }
    const { grid, to } = command;
    if (to !== null && !valid(to) || (grid !== "beat" && grid !== "bar")) return false;
    // Return aligns to the original song. A new launch follows the bar you hear.
    const offset = to ? position(this.current, lastEnd).offset : 0;
    const units = grid === "beat" ? 4 : 1;
    const at = Math.ceil((lastEnd + offset) * units) / units - offset;
    this.next = { at, to };
    return true;
  }

  /** Edits keep the running clock, but cannot leave a hidden loop in a different arrangement. */
  apply(lastEnd: number) {
    this.schedule({ cancel: true }, lastEnd);
    const audible = this.next ?? this.current;
    const { offset } = position(audible, lastEnd);
    // Keep the song position at the last launch, including a partial bar.
    if (audible.to?.loop) {
      const release = { at: audible.to.start - offset, to: { ...audible.to, loop: false } };
      // The scheduler may already be on the next loop while the device is still playing the old bar.
      if (this.next || release.at > this.current.at) this.next = release;
      else this.current = release;
    }
  }

  /** Commit only when audio reaches the boundary. The query may already be past it. */
  display(cycle: number, lastEnd: number) {
    if (this.next && this.next.at <= cycle) {
      this.current = this.next;
      this.next = undefined;
    }
    const { since, offset } = position(this.current, cycle);
    const state: JumpState = { shifted: this.current.to !== null };
    if (this.current.to?.loop) state.looping = this.current.to.start;
    if (this.next) state.pending = {
      start: this.next.to?.start ?? null,
      loop: !!this.next.to?.loop,
      beats: Math.ceil((this.next.at - cycle) * 4),
      committed: lastEnd > this.next.at,
    };
    return { cycle: cycle + offset, offset, since, state };
  }

  /** Split a scheduler request where a launch or wrap lies inside the arc.
   * Shift whole AND part back or Strudel's onset test and trigger times would be wrong. */
  query(pattern: Pattern, state: State): Hap[] {
    if (state.controls.cyclist !== "cyclist" || (!this.current.to && !this.next)) return pattern.query(state);
    const { span } = state;
    const from = Number(span.begin), end = Number(span.end);
    const output: Hap[] = [];
    let left = from;
    while (left < end) {
      const queued = this.next && this.next.at <= left;
      const { offset, end: wrap } = position(queued ? this.next! : this.current, left);
      const right = Math.min(end, wrap, !queued && this.next ? this.next.at : Infinity);
      if (right <= left) throw Error("Invalid section boundary.");
      const window = left === from && right === end ? span :
        span.withTime(t => Number(t) < left ? left : Number(t) > right ? right : t);
      const source = offset ? window.withTime(t => t.add(offset)) : window;
      const events = pattern.query(state.setSpan(source));
      for (const hit of events) output.push(offset ? hit.withSpan(s => s.withTime(t => t.sub(offset))) : hit);
      left = right;
    }
    return output;
  }
}
