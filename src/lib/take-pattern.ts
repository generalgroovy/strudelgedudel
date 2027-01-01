import type { Take, TakeEvent } from "./take";

type Settings = Record<string, number>;
type Frame = { at: number; values?: Settings };
type Mix = { at: number; mute: Set<string>; solo: Set<string> };

/** Also embedded verbatim into portable Strudel programs. Keep all runtime
 * helpers inside this function and use the incoming interpreter's Pattern. */
export function takePattern(pattern: any, take: Take, lanesOnly = false): any {
  const { length } = take;
  const sections = [{ at: 0, start: 0 }];
  const mixes: Mix[] = [];
  const tracks = new Map<string, Frame[]>();
  // The validated events are chronological. Snapshot only the affected voice
  // on change, so seeking in either direction takes one lookup per voice hit.
  const timeline = {
    section(event: Extract<TakeEvent, { type: "section" }>) {
      sections.push(event);
    },
    mix({ at, mute, solo }: Extract<TakeEvent, { type: "mix" }>) {
      mixes.push({ at, mute: new Set(mute), solo: new Set(solo) });
    },
    control({ at, id, key, value }: Extract<TakeEvent, { type: "control" }>) {
      let frames = tracks.get(id);
      if (!frames) tracks.set(id, frames = []);
      // lpf and hpf are aliases. The interpreter stores the canonical controls.
      const { lpf, hpf, ...values }: Record<string, number | null> =
        { ...frames.at(-1)?.values, [key]: value };
      if (lpf !== undefined) values.cutoff = lpf;
      if (hpf !== undefined) values.hcutoff = hpf;
      if (value === null) for (const k in values) if (values[k] === null) delete values[k];
      frames.push({ at, values: Object.keys(values).length ? values as Settings : undefined });
    },
    // Index of the first point strictly after the requested phase.
    after(points: { at: number }[], phase: number) {
      let lo = 0, hi = points.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (points[mid].at <= phase) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    },
  };
  for (const event of take.events) {
    if (lanesOnly && event.type === "section") continue;
    (timeline[event.type] as (e: TakeEvent) => void)(event);
  }

  return new pattern.constructor((state: any) => {
    const span = state.span;
    const begin = Number(span.begin), end = Number(span.end);
    if (end < begin) return [];
    const result = [];
    let left = begin;
    // Split only at source jumps and wraps. Keep the original fractional
    // endpoints for partial queries, including Strudel's zero-width samples.
    do {
      // During an overdub the inner section clock already maps the source.
      // Keep that clock absolute, even when punching into a later lap.
      const base = lanesOnly ? 0 : Math.floor(left / length) * length;
      const next = timeline.after(sections, left - base);
      const section = sections[next - 1];
      const right = lanesOnly ? end : Math.min(end, base + (sections[next]?.at ?? length));
      if (left < end && right <= left) break;
      const shift = section.start - (base + section.at);
      const window = left === begin && right === end ? span :
        span.withTime((t: any) => t < left ? left : t > right ? right : t);
      const source = shift ? window.withTime((t: any) => t.add(shift)) : window;
      for (const event of pattern.query(source === span ? state : state.setSpan(source))) {
        // withSpan translates both whole and part without retriggering a held note.
        let hit = shift ? event.withSpan((s: any) => s.withTime((t: any) => t.sub(shift))) : event;
        if (shift && event.stateful) hit.stateful = true;
        const id = hit.context?.sgVoice;
        if (id && (mixes.length || tracks.size)) {
          // Use the onset on the take clock. Later fragments of a note keep
          // their original mix even if the user moved a control in the meantime.
          const onset = Number(hit.wholeOrPart().begin);
          const phase = onset - Math.floor(onset / length) * length;
          const mix = mixes[timeline.after(mixes, phase) - 1];
          if (mix && (mix.mute.has(id) || (mix.solo.size && !mix.solo.has(id)))) continue;
          const frames = tracks.get(id);
          const values = frames?.[timeline.after(frames, phase) - 1]?.values;
          if (values && !event.stateful)
            hit = hit.withValue((v: any) => Object(v) === v ? { ...v, ...values } : { note: v, ...values });
        }
        result.push(hit);
      }
      left = right;
    } while (left < end);
    return result;
  }, pattern._steps);
}
