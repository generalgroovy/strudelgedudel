import { normalizePoint, type TakeChange, type TakeEvent, type TakeMix } from "./take";

type Values = Record<string, number>;
type State = { mute: Set<string>; solo: Set<string>; controls: Map<string, Values> };
type Hit = {
  context?: { sgVoice?: string };
  whole?: { begin: unknown };
  part: { begin: unknown };
  withValue(fn: (value: any) => any): Hit;
};
const snapshot = (mix: TakeMix) => ({ mute: new Set(mix.mute), solo: new Set(mix.solo) });

/** The live engine retains only the current and next state, regardless of take length.
 * A write arrives after the last exclusive query end. Round it forward to the same
 * 1/64-cycle point that will appear in the take. Never move an already scheduled note. */
export class LiveDesk {
  private current: State;
  private pending?: { at: number; state: State };

  constructor(mix: TakeMix) {
    this.current = { ...snapshot(mix), controls: new Map() };
  }
  write(change: TakeChange, lastEnd: number): TakeEvent {
    const at = Math.ceil(64 * Math.max(0, lastEnd)) / 64;
    const event = normalizePoint({ ...change, at: 0 });
    if (this.pending && this.pending.at <= lastEnd) {
      this.current = this.pending.state;
      this.pending = undefined;
    }
    const next = this.pending?.state ?? { ...this.current, controls: new Map(this.current.controls) };
    if (event.type === "mix") Object.assign(next, snapshot(event));
    if (event.type === "control") {
      const field = event.key === "lpf" ? "cutoff" : event.key === "hpf" ? "hcutoff" : event.key;
      const values = { ...next.controls.get(event.id) };
      if (event.value === null) delete values[field];
      else values[field] = event.value;
      if (Object.keys(values).length) next.controls.set(event.id, values);
      else next.controls.delete(event.id);
    }
    this.pending = { at, state: next };
    return { ...event, at };
  }

  apply(hits: Hit[]) {
    const output: Hit[] = [];
    for (const hit of hits) {
      const id = hit.context?.sgVoice;
      if (!id) { output.push(hit); continue; }
      const onset = Number((hit.whole ?? hit.part).begin);
      const state = this.pending && onset >= this.pending.at ? this.pending.state : this.current;
      if (state.mute.has(id) || (state.solo.size && !state.solo.has(id))) continue;
      const values = state.controls.get(id);
      output.push(!values ? hit : hit.withValue(v =>
        ({ ...(v && typeof v === "object" ? v : { note: v }), ...values })));
    }
    return output;
  }
}
