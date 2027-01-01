import type { SectionClock } from "./section-clock";
import type { Punch } from "./take-comp";

type Query = SectionClock["query"];
type State = Parameters<Query>[1];
type Hits = ReturnType<Query>;

// One bar to prepare. Before the start of the take the dock counts
// down silently, so even the first onset can be changed before scheduling.
export const leadStart = (punch: Punch) => punch.from - 1;

/** Query in take coordinates, return onsets in scheduler coordinates.
 * Stop asking the pattern for notes at Out, even in a lookahead window
 * that straddles the boundary. Source edits, inspection and exports bypass this. */
export function punchQuery(state: State, punch: Punch, query: (window: State) => Hits, offset = leadStart(punch)): Hits {
  const end = punch.to - offset;
  if (Number(state.span.begin) >= end || Number(state.span.end) <= -offset) return [];
  const span = state.span.withTime(t => Number(t) >= end ? punch.to : Number(t) < -offset ? 0 : t.add(offset));
  const events = query(state.setSpan(span));
  if (!offset) return events;
  return events.map(event => {
    const hit = event.withSpan(arc => arc.withTime(t => t.sub(offset)));
    if ("stateful" in event && event.stateful) Object.assign(hit, { stateful: true });
    return hit;
  });
}
