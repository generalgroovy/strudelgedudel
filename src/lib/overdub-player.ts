import { layerTake, type LayerChange, type LayerPoint } from "./overdub";
import { MAX_POINTS, pointKey, type Take } from "./take";
import { takePattern } from "./take-pattern";
import type { Punch } from "./take-comp";
import type { SectionClock } from "./section-clock";

/** Route the previous performance's sections, then apply mix and automation
 * in elapsed take time. A jump must not shift an untouched gesture lane. */
export function overdubPlayer(pattern: any, take: Take, clock: SectionClock, origin: number, punch?: Punch) {
  const sources = takePattern(pattern, { ...take, events: take.events.filter(e => e.type === "section") });
  const routed = new pattern.constructor((state: any) => clock.query(sources, state), sources._steps);
  const points = new Map<string, LayerPoint>();
  let score = takePattern(routed, take, true);
  let dirty = false;
  return {
    write(change: LayerChange, lastEnd: number) {
      // A control moved during the lead-in is queued at In. Later touches
      // still use the first writable scheduler tick.
      const absolute = Math.ceil(64 * Math.max(origin + (punch?.from ?? 0), lastEnd)) / 64;
      const at = absolute - origin;
      if (at < 0 || at >= (punch?.to ?? take.length) || points.size >= MAX_POINTS) return;
      const point = { ...change, at };
      points.set(at + "/" + pointKey(point), point);
      dirty = true;
      return { ...point, at: absolute };
    },
    query(state: any) {
      // One rebuild per changed scheduler window, regardless of controller
      // polling frequency. Playback and the saved take use the same merger.
      if (dirty) {
        score = takePattern(routed, layerTake(take, [...points.values()]), true);
        dirty = false;
      }
      return score.query(state);
    },
  };
}
