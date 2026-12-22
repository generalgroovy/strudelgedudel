import type { Hap } from "../lib/audio";
import { action, esc } from "./views";

const sound = (e: Hap) => String(e.value?.s ?? (e.value?.note == null ? "pattern" : "sine"));
const label = (e: Hap) => String(e.value?.note ?? e.value?.n ?? sound(e));
const decimal = (n: number) => String(Number(n.toFixed(5)));

// Put simultaneous notes on separate rows. No quantization of start time or duration.
export function eventLanes(events: Hap[]) {
  const groups = new Map<string, number[][]>();
  const indices = events.map((_, i) => i).sort((a, b) => events[a].begin - events[b].begin);
  for (const i of indices) {
    const event = events[i], name = sound(event);
    if (!groups.has(name)) groups.set(name, []);
    const lanes = groups.get(name)!;
    const free = lanes.find(lane => events[lane.at(-1)!].end <= event.begin);
    if (free) free.push(i);
    else lanes.push([i]);
  }
  return groups;
}

export function eventsView(events: Hap[], total: number, inspected: boolean, stale: boolean) {
  if (!inspected) return action("inspect", "Inspect current code");
  const lanes = [...eventLanes(events)].map(([name, rows], group) => {
    const hits = rows.map(row => `<div class="hit-row">${row.map(i => {
      const e = events[i];
      const hint = `${label(e)} · ${decimal(e.begin)}–${decimal(e.end)} cycles`;
      return action("inspect-hit", esc(label(e)), `data-hit="${i}" aria-pressed="false" aria-label="${esc(hint)}" title="${esc(hint)}"
        style="left:${e.begin * 25}%;width:${(e.end - e.begin) * 25}%"`);
    }).join("")}</div>`).join("");
    return `<div class="hit-voice" style="--voice:var(--v${group % 4})"><span title="${esc(name)}">${esc(name)}</span><div>${hits}</div></div>`;
  }).join("");
  return `<div class="row-heading"><span>${total} events · 4 cycles${total > events.length ? " · first " + events.length + " shown" : ""}</span>
    ${action("inspect", "Inspect again")}</div>
    ${stale ? '<p class="notice">Draft changed. Inspect again to locate notes.</p>' : ""}
    <div class="event-roll"><div class="hit-voice"><span>Cycle</span><div class="hit-ruler"><b>0</b><b>1</b><b>2</b><b>3</b></div></div>${lanes}</div>
    <div class="hit-info" aria-live="polite">${events.length ? "Select an event to see its values." : "No events in this range."}</div>
    <details><summary>Event values (first 64)</summary><pre class="event-data">${esc(JSON.stringify(events.slice(0, 64), null, 2))}</pre></details>`;
}

export function showEvent(root: HTMLElement, button: HTMLElement, event: Hap, source: string | null) {
  root.querySelector('[data-hit][aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-pressed", "true");
  const links = source === null ? "" : event.ranges.map(({ from, to }) =>
    action("event-location", esc(source.slice(from, to).slice(0, 44)), `data-from="${from}" data-to="${to}" title="Select this text in Code"`)).join("");
  root.querySelector(".hit-info")!.innerHTML = `<strong>${esc(label(event))}</strong> · ${decimal(event.begin)}–${decimal(event.end)} cycles · ${decimal((event.end - event.begin) * 4)} beats
    <code>${esc(JSON.stringify(event.value))}</code>${links ? '<div class="actions">In code ' + links + "</div>" : ""}`;
}
