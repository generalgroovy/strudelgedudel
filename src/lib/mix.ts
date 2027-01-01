import { analyzeMix, type Lane } from "./parts";

/** Only the evaluated copy contains gates. Keep the line count and map mini offsets back to the draft. */
export function prepareMix(source: string, muted: string[] = []) {
  let lanes: Lane[] = [], helper = "__sgPart";
  try { ({ lanes, helper } = analyzeMix(source)); } catch { /* Let Strudel diagnose the original input. */ }
  const spans = lanes.flatMap(({ spans }, index) => spans.map(({ start, end }) => ({ start, end, index })))
    .sort((a, b) => a.start - b.start);
  const blocked = new Set(muted);
  let tag = false;
  let code = "", cursor = 0;
  const shifts: [number, number][] = [];
  if (spans.every((span, i) => !i || span.start >= spans[i - 1].end)) {
    for (const { start, end, index } of spans) {
      code += source.slice(cursor, start) + helper + "(" + index + ",(";
      shifts.push([code.length, code.length - start]);
      code += source.slice(start, end);
      code += "))";
      shifts.push([code.length, code.length - end]);
      cursor = end;
    }
  }
  code += source.slice(cursor);
  const offsets = new Uint32Array(code.length + 1);
  shifts.forEach(([at, delta], i) => offsets.fill(delta, at, shifts[i + 1]?.[0]));
  return {
    code,
    helper,
    lanes,
    tagVoices() { tag = true; },
    position: (at: number) => at - (offsets[at] ?? 0),
    set(ids: string[]) {
      blocked.clear();
      for (const id of ids) blocked.add(id);
    },
    gate(index: number, pattern: any) {
      if (!pattern?._Pattern || !lanes[index]) return pattern;
      const { id } = lanes[index];
      // Tag at the same source ranges as mute/solo. A sound name alone cannot
      // distinguish two instruments that use the same synthesizer.
      return pattern.withHaps((events: any[]) => blocked.has(id) ? [] : !tag ? events :
        events.map(h => h.setContext({ ...h.context, sgVoice: id })));
    },
  };
}
