import {
  MAX_BARS, normalizePoint, normalizeTake, pointKey as track, takeKeys, tick as rounded,
  type Take, type TakeControl, type TakeEvent, type TakeLane, type TakeSection,
} from "../lib/take";
import { knobs } from "../lib/part-controls";
import { editTakeAutomation, takeGesture, type AutomationRange, type TakeShape } from "../lib/take-automation";
import type { Punch } from "../lib/take-comp";
import { createTakeRegion, regionMarkup, type RegionOptions } from "./take-region";
import { esc } from "./views";
import "./take-editor.css";

type Options = RegionOptions & {
  take: Take;
  lanes: TakeLane[];
  sections: TakeSection[];
  audition(button: HTMLElement, take: Take, region?: Punch): void;
  apply(take: Take): void;
  save(take: Take, region?: Punch): void;
  remove?(): void;
};
type Snapshot = { take: Take; selected: number; at: number; range?: AutomationRange };
const tick = 1 / 64;
const beat = (at: number) => 1 + at * 4;
const position = (at: number) => "Bar " + (1 + Math.floor(at)) + " · Beat " + beat(at % 1);
const same = (a: TakeEvent, b: TakeEvent) => a.at === b.at && track(a) === track(b);
const choice = (value: string | number, text: string, selected: boolean) =>
  `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(text)}</option>`;

/** Source section offsets are independent of when the performer launched them. */
export function resizeTake(take: Take, bars: number, stretch: boolean) {
  if (!Number.isFinite(bars) || bars < tick || bars > MAX_BARS) throw Error("Length must be 1/64 to " + MAX_BARS + " bars.");
  const length = rounded(bars);
  const events = stretch
    ? take.events.map(e => ({ ...e, at: Math.min(length - tick, rounded(e.at * length / take.length)) }))
    : take.events.filter(e => e.at < length);
  return normalizeTake({ length, events });
}

export function splitRepeat(take: Take, section: TakeEvent) {
  if (section.type !== "section") return;
  const end = take.events.find(e => e.type === "section" && e.at > section.at)?.at ?? take.length;
  if (end - section.at < 2 * tick) return;
  return { ...section, at: rounded((section.at + end) / 2) };
}

/** A drag or a lane change must not silently erase the point underneath it. */
export function setTakePoint(take: Take, index: number, change: TakeEvent) {
  const point = normalizePoint(change);
  if (point.at >= take.length) throw Error("Choose a beat inside the take.");
  const events = take.events.filter((_, i) => i !== index);
  if (events.some(e => same(point, e))) throw Error("That point already exists. Choose another beat.");
  return normalizeTake({ length: take.length, events: [...events, point] });
}

const markup = `
  <header>
    <h2 id="take-title">Edit take</h2>
    <label>Bars <input type="number" data-take-length aria-label="Length in bars" min="${tick}" max="${MAX_BARS}" step="${tick}"></label>
    <select aria-label="Resize mode" data-take-resize>
      <option value="trim">Trim or extend</option><option value="stretch">Stretch events</option>
    </select>
    <button data-take-undo title="Undo (Ctrl+Z)">Undo</button><button data-take-redo title="Redo (Ctrl+Y)">Redo</button>
  </header>
  <div class="take-tools">
    <button data-take-add="section">+ Section</button>
    <button data-take-add="mix">+ Mix</button>
    <button data-take-add="control">+ Control</button>
    <button data-take-region aria-controls="take-region" aria-keyshortcuts="R"
      title="Select or clear a region (R) · Drag across the ruler to set the limits">Region</button>
    <label>Step <select data-take-grid>
      <option value="1">Bar</option><option value=".25" selected>Beat</option>
      <option value=".0625">¼ beat</option><option value=".015625">1/16 beat</option>
    </select></label>
    <label>Zoom <input type="range" min="0" max="6" value="0" data-take-zoom></label>
  </div>
  ${regionMarkup}
  <div class="take-scroll" role="region" aria-label="Take timeline" tabindex="0"><div class="take-grid"></div></div>
  <section class="take-inspector" aria-label="Event details">
    <div class="take-position">
      <select aria-label="Event" data-take-index></select>
      <label title="Beats counted from the start of the take">Beat <input type="number" min="1" step=".0625" data-take-at aria-label="Position in beats"></label>
      <button data-take-step="-1" aria-label="Move earlier" title="Move earlier">←</button>
      <button data-take-step="1" aria-label="Move later" title="Move later">→</button>
      <button data-take-delete>Delete</button>
    </div>
    <div class="take-fields"></div>
  </section>
  <div class="take-note" role="status"></div>
  <footer>
    <button data-take-preview data-preview-title="Take">Preview</button>
    <button data-take-punch hidden>Record region</button>
    <button data-take-remove hidden>Detach</button>
    <button data-take-cancel>Cancel</button><button data-take-save>Keep take</button>
    <button data-take-apply class="primary">Send to Code</button>
  </footer>`;

/** Local edits only. Audition, keeping the take and writing Code are separate explicit actions. */
export function openTakeEditor(options: Options) {
  if (document.querySelector("dialog[open]")) return;
  const take = normalizeTake(structuredClone(options.take));
  const { lanes, sections } = options;
  const names = new Map(lanes.map(lane => [lane.id, lane.label]));
  const label = (id: string) => names.get(id) ?? id;
  let state: Snapshot = { take, selected: take.events.length ? 0 : -1, at: take.events[0]?.at ?? 0 };
  const undo: Snapshot[] = [], redo: Snapshot[] = [];
  const dialog = document.createElement("dialog");
  dialog.id = "take-editor";
  dialog.setAttribute("aria-labelledby", "take-title");
  dialog.innerHTML = markup;
  const field = <T extends HTMLElement = HTMLButtonElement>(key: string) => dialog.querySelector<T>("[data-take-" + key + "]")!;
  const preview = field("preview"), length = field<HTMLInputElement>("length");
  const input = field<HTMLInputElement>("at"), index = field<HTMLSelectElement>("index");
  const zoom = field<HTMLInputElement>("zoom"), grid = field<HTMLSelectElement>("grid");
  const timeline = dialog.querySelector<HTMLElement>(".take-grid")!;
  const details = dialog.querySelector<HTMLElement>(".take-fields")!;
  const note = dialog.querySelector<HTMLElement>(".take-note")!;
  const active = () => state.take.events[state.selected];
  const pct = (at: number) => (100 * at / state.take.length) + "%";
  const region = createTakeRegion(dialog, options, () => state, label);

  function caption(event: TakeEvent) {
    if (event.type === "section") return event.name;
    if (event.type === "control") return label(event.id) + " · " + knobs[event.key][0] + " " + (event.value ?? "original");
    const list = (ids: string[]) => ids.slice(0, 2).map(label).join(", ") + (ids.length > 2 ? " +" + (ids.length - 2) : "");
    const flags = [event.mute.length && "M " + list(event.mute), event.solo.length && "S " + list(event.solo)];
    return flags.filter(Boolean).join(" · ") || "Full mix";
  }

  function adjust(key: TakeControl, value: number, delta: number) {
    const [, min, max, step] = knobs[key];
    return Math.max(min, Math.min(max, Number((value + delta * step).toFixed(6))));
  }

  function drawTimeline() {
    const { events, length } = state.take;
    const rows = new Map<string, number[]>([["section", []], ["mix", []]]);
    events.forEach((event, i) => {
      const key = track(event);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push(i);
    });
    const scale = 2 ** Number(zoom.value);
    const width = dialog.clientWidth || Math.min(innerWidth * .94, 880);
    const columns = Math.max(3, Math.floor((width - 140) / 58));
    const stride = Math.max(tick, 2 ** Math.ceil(Math.log2(length / (scale * columns))));
    timeline.style.width = scale * 100 + "%";
    timeline.style.setProperty("--bar", pct(stride));
    timeline.style.setProperty("--cursor", pct(state.at));
    const ticks = Array.from({ length: Math.ceil(length / stride) }, (_, i) =>
      `<span style="left:${pct(i * stride)}">${stride < 1 ? beat(i * stride) : i * stride + 1}</span>`).join("");
    const band = '<span class="take-band" aria-hidden="true"></span>';
    const html = [`<div class="take-ruler"><b>${stride < 1 ? "Beats" : "Bars"}</b><div data-take-track data-take-ruler title="Click to position or drag to select a region">${ticks}${band}</div></div>`];
    for (const [key, ids] of rows) {
      const first = events[ids[0]];
      const name = key === "section" ? "Sections" : key === "mix" ? "Mix" :
        first.type === "control" ? label(first.id) + " · " + knobs[first.key][0] : "";
      const buttons = ids.map((id, i) => {
        const event = events[id], selected = id === state.selected;
        const span = (events[ids[i + 1]]?.at ?? length) - event.at;
        const title = esc(caption(event) + " · " + position(event.at));
        const hint = event.type === "control" && event.value !== null ? " · Shift+click to select a range" : "";
        const attrs = `data-take-event="${id}" aria-label="${title}" title="${title}${hint}" aria-pressed="${selected}" tabindex="${selected ? 0 : -1}"`;
        const left = "left:" + pct(event.at);
        if (event.type !== "control") {
          return `<button ${attrs} style="${left};width:${pct(span)}">${esc(caption(event))}</button>`;
        }
        const [, min, max] = knobs[event.key];
        const level = event.value === null ? 14 : 14 + (event.value - min) / (max - min) * 72;
        const style = `${left};bottom:${level}%`;
        const next = events[ids[i + 1]];
        const dy = next?.type === "control" && next.value !== null && event.value !== null ?
          (next.value - event.value) / (max - min) * 72 : 0;
        const edge = dy ? `<i class="take-rise" style="left:${pct(next.at)};bottom:${Math.min(level, level + dy)}%;height:${Math.abs(dy)}%"></i>` : "";
        const line = event.value === null ? "" : `<i style="${style};width:${pct(span)}"></i>`;
        return `${line}${edge}<button ${attrs} class="take-dot${event.value === null ? " original" : ""}" style="${style}"></button>`;
      });
      html.push(`<div class="take-row"><b title="${esc(name)}">${esc(name)}</b><div data-take-track data-compare-lane="${esc(key)}">${buttons.join("")}${band}</div></div>`);
    }
    timeline.innerHTML = html.join("");
  }

  function rangeFields(event: TakeEvent) {
    const gesture = takeGesture(state.take, event);
    if (!gesture) return "";
    const { points, endpoint } = gesture;
    const range = state.range ?? gesture.range;
    if (!range) return endpoint
      ? '<button data-take-endpoint title="Add a second point to create a ramp">Add endpoint</button>'
      : '<span>Leave space before Original or the take end.</span>';
    const options = (end: "from" | "to") => points.slice(end === "from" ? 0 : 1, end === "from" ? -1 : undefined)
      .map(p => choice(beat(p.at), String(beat(p.at)), range[end] === p.at)).join("");
    return `<div class="take-curves" role="group" aria-label="Shape automation">
      <label>From beat <select data-take-from>${options("from")}</select></label>
      <label>To <select data-take-to aria-label="To beat">${options("to")}</select></label>
      <button data-take-range title="Select this control up to the nearest Original resets">All points</button>
      <button data-take-curve="linear" title="Replace the range with a straight ramp using Step">Linear</button>
      <button data-take-curve="ease" title="Ramp with a gradual start and finish">Ease</button>
      <button data-take-curve="smooth" title="Soften interior values without moving points">Smooth</button>
      <button data-take-curve="thin" title="Reduce points while keeping peaks and dips">Thin</button>
    </div>`;
  }

  function showRange() {
    timeline.querySelector(".take-span")?.classList.remove("take-span");
    const lane = timeline.querySelector('.take-dot[aria-pressed="true"]')?.parentElement;
    const from = field<HTMLSelectElement>("from"), to = field<HTMLSelectElement>("to");
    if (!lane || !from || !to) return;
    lane.style.setProperty("--from", pct((Number(from.value) - 1) / 4));
    lane.style.setProperty("--span", pct((Number(to.value) - Number(from.value)) / 4));
    lane.classList.add("take-span");
  }

  function fields(event?: TakeEvent) {
    if (!event) return `<span>${position(state.at)} · Add an event here.</span>`;
    if (event.type === "section") {
      const current = sections.some(s => s.start === event.start) ? sections :
        [{ name: event.name, start: event.start, bars: 0 }, ...sections];
      return `<label>Section<select data-take-section>${current.map(s => choice(s.start, s.name, s.start === event.start)).join("")}</select></label>
        <button data-take-split title="Restart this section halfway through its span" ${splitRepeat(state.take, event) ? "" : "disabled"}>Split &amp; repeat</button>`;
    }
    if (event.type === "mix") {
      const ids = new Set([...names.keys(), ...event.mute, ...event.solo]);
      const toggle = (id: string, key: "mute" | "solo", action: string) =>
        `<button data-take-${key}="${esc(id)}" aria-label="${action} ${esc(label(id))}" title="${action} ${esc(label(id))}" aria-pressed="${event[key].includes(id)}">${action[0]}</button>`;
      return `<div class="take-mix">${Array.from(ids, id =>
        `<span><b>${esc(label(id))}</b>${toggle(id, "mute", "Mute")}${toggle(id, "solo", "Solo")}</span>`).join("")}</div>
        <button data-take-clear>Full mix</button>`;
    }
    const [title, min, max, step, fallback] = knobs[event.key];
    const value = event.value ?? fallback;
    const ids = new Set([...names.keys(), event.id]);
    const attrs = `min="${min}" max="${max}" value="${value}"${event.value === null ? " disabled" : ""}`;
    return `<label>Part<select data-take-lane>${Array.from(ids, id => choice(id, label(id), id === event.id)).join("")}</select></label>
      <label>Control<select data-take-key>${takeKeys.map(key => choice(key, knobs[key][0], key === event.key)).join("")}</select></label>
      <input type="range" aria-label="Adjust ${title}" data-take-slider step="${step}" ${attrs}>
      <input type="number" aria-label="Value" data-take-value step="any" ${attrs}>
      <label title="Use the original value from Code"><input type="checkbox" data-take-original ${event.value === null ? "checked" : ""}> Original</label>
      ${rangeFields(event)}`;
  }

  function paint(refresh = true) {
    const { take, selected, at } = state;
    if (refresh) {
      drawTimeline();
      region.paint();
      length.value = String(take.length);
      index.innerHTML = choice(-1, "Insert at cursor", false) + take.events.map((e, i) =>
        choice(i, position(e.at) + " · " + caption(e), i === selected)).join("");
      field("undo").disabled = !undo.length;
      field("redo").disabled = !redo.length;
    } else {
      timeline.style.setProperty("--cursor", pct(at));
      const was = timeline.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      const now = timeline.querySelector<HTMLButtonElement>(`[data-take-event="${selected}"]`);
      if (was) { was.tabIndex = -1; was.setAttribute("aria-pressed", "false"); }
      if (now) { now.tabIndex = 0; now.setAttribute("aria-pressed", "true"); }
    }
    index.value = String(selected);
    input.value = String(beat(at));
    input.max = String(beat(take.length - tick));
    field("delete").disabled = selected < 0;
    for (const button of dialog.querySelectorAll<HTMLButtonElement>("[data-take-step]")) {
      const target = at + Number(button.dataset.takeStep) * Number(grid.value);
      button.disabled = target < 0 || target >= take.length;
    }
    // Keep keyboard focus on the same slider or mix switch across a local edit.
    const focused = details.contains(document.activeElement) ? document.activeElement : null;
    const attr = focused?.getAttributeNames().find(name => name.startsWith("data-take-"));
    const scroll = details.querySelector(".take-mix")?.scrollTop ?? 0;
    details.innerHTML = fields(active());
    showRange();
    const mix = details.querySelector(".take-mix");
    if (mix && focused) mix.scrollTop = scroll;
    if (attr && focused) {
      Array.from(details.querySelectorAll<HTMLElement>("[" + attr + "]"))
        .find(el => el.getAttribute(attr) === focused.getAttribute(attr))?.focus({ preventScroll: true });
    }
    note.textContent = "";
  }

  function select(id: number, at = state.take.events[id]?.at ?? state.at, range?: AutomationRange) {
    state = { ...state, selected: id, at, range };
    paint(false);
  }

  function chooseRange(from: number, to: number, changed?: "from" | "to") {
    const points = takeGesture(state.take, active())?.points ?? [];
    if (from >= to && changed === "from") to = points.find(p => p.at > from)?.at ?? to;
    if (from >= to && changed === "to") from = points.filter(p => p.at < to).at(-1)?.at ?? from;
    const first = points.find(p => p.at === from);
    if (!first || from >= to || !points.some(p => p.at === to))
      throw Error("Choose two points on this control without crossing Original.");
    const anchor = state.at >= from && state.at <= to ? active() : first;
    select(state.take.events.indexOf(anchor), anchor.at, { from, to });
  }

  function commit(next: Take, target?: TakeEvent, range?: AutomationRange) {
    options.endPreview(preview);
    undo.push(state);
    if (undo.length > 32) undo.shift();
    redo.length = 0;
    const selected = target ? next.events.findIndex(e => same(target, e)) : Math.min(state.selected, next.events.length - 1);
    state = { take: next, selected, at: next.events[selected]?.at ?? Math.min(state.at, next.length - tick), range };
    region.resetComparison();
    paint();
  }

  function history(from: Snapshot[], to: Snapshot[]) {
    if (!from.length) return;
    options.endPreview(preview);
    to.push(state);
    state = from.pop()!;
    region.resetComparison();
    paint();
  }

  function update(point: TakeEvent, add = false) {
    // Adjusting a value should not discard a range chosen for the next operation.
    const keep = !add && point.type === "control" && point.value !== null && same(point, active());
    commit(setTakePoint(state.take, add ? -1 : state.selected, point), point, keep ? state.range : undefined);
  }

  function move(at: number) {
    at = rounded(at);
    if (!Number.isFinite(at) || at < 0 || at >= state.take.length) throw Error("Choose a beat inside the take.");
    if (active()) update({ ...active(), at });
    else select(-1, at);
  }

  function add(type: string) {
    const { take, at } = state;
    const event = active();
    let point: TakeEvent;
    if (type === "section") {
      const next = event?.type === "section" ? sections.findIndex(s => s.start === event.start) + 1 : 0;
      const section = sections[next] ?? sections[0];
      point = { type, at, name: section.name, start: section.start };
    } else if (type === "mix") {
      point = { type, at, mute: [], solo: [] };
    } else {
      point = event?.type === "control" ? { ...event, at } :
        { type: "control", at, id: lanes[0].id, key: "gain", value: knobs.gain[4] };
    }
    const occupied = new Set(take.events.filter(e => track(e) === track(point)).map(e => e.at));
    while (occupied.has(point.at)) point.at += Number(grid.value);
    if (point.at >= take.length) throw Error("Choose an earlier beat or extend the take.");
    if (point.type === "mix") {
      const last = take.events.filter(e => e.type === "mix" && e.at < point.at).at(-1);
      if (last?.type === "mix") point = { ...last, at: point.at };
    }
    update(point, true);
  }

  function change(el: HTMLInputElement | HTMLSelectElement) {
    if (region.change(el)) return;
    const event = active();
    const value = el instanceof HTMLInputElement ? el.valueAsNumber : Number(el.value);
    if (el === length) {
      const count = state.take.events.length;
      const next = resizeTake(state.take, value, field<HTMLSelectElement>("resize").value === "stretch");
      commit(next);
      if (count > next.events.length) note.textContent = "Some events were trimmed or combined. Undo to restore.";
    } else if (el === index) {
      select(value);
      timeline.querySelector(`[data-take-event="${value}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else if (el === input) move((value - 1) / 4);
    else if (el === grid) paint(false);
    else if (el.hasAttribute("data-take-from") || el.hasAttribute("data-take-to")) {
      const read = (key: string) => (Number(field<HTMLSelectElement>(key).value) - 1) / 4;
      chooseRange(read("from"), read("to"), el.hasAttribute("data-take-from") ? "from" : "to");
    } else if (event?.type === "section" && el.hasAttribute("data-take-section")) {
      const section = sections.find(s => s.start === value);
      if (section) update({ ...event, name: section.name, start: section.start });
    } else if (event?.type === "control") {
      if (el.hasAttribute("data-take-lane")) update({ ...event, id: el.value });
      if (el.hasAttribute("data-take-key")) {
        const key = el.value as TakeControl;
        update({ ...event, key, value: event.value === null ? null : knobs[key][4] });
      }
      if (el.hasAttribute("data-take-original")) update({ ...event, value: event.value === null ? knobs[event.key][4] : null });
      if (el.matches("[data-take-slider],[data-take-value]")) update({ ...event, value });
    }
  }

  function run(action: () => void) {
    try { note.textContent = ""; action(); }
    catch (error) {
      paint();
      note.textContent = (error as Error).message;
    }
  }

  function click(button: HTMLButtonElement, extend: boolean) {
    const data = button.dataset, event = active();
    if (data.takeEvent !== undefined) {
      const id = Number(data.takeEvent), other = state.take.events[id];
      if (extend && event?.type === "control" && other.type === "control") {
        if (track(event) !== track(other)) throw Error("Select points on the same control.");
        chooseRange(Math.min(event.at, other.at), Math.max(event.at, other.at));
      } else select(id);
    } else if (data.takeCurve || button === field("range") || button === field("endpoint")) {
      const gesture = takeGesture(state.take, event);
      if (!gesture) return;
      if (data.takeCurve) {
        const range = state.range ?? gesture.range;
        if (!range) return;
        const result = editTakeAutomation(state.take, event, {
          ...range, type: data.takeCurve as TakeShape, step: Number(grid.value),
        });
        if (result.take !== state.take) {
          const target = result.take.events.some(e => same(event, e)) ? event : { ...event, at: range.from };
          commit(result.take, target, range);
        }
        note.textContent = result.message;
      } else if (gesture.endpoint) {
        update(gesture.endpoint, true);
        note.textContent = "Set the endpoint value, then choose Linear or Ease.";
      } else chooseRange(gesture.points[0].at, gesture.points.at(-1)!.at);
    } else if (data.takeAdd) add(data.takeAdd);
    else if (data.takeStep) move(state.at + Number(grid.value) * Number(data.takeStep));
    else if (button === field("undo")) history(undo, redo);
    else if (button === field("redo")) history(redo, undo);
    else if (button === field("delete")) {
      commit(normalizeTake({ ...state.take, events: state.take.events.filter((_, i) => i !== state.selected) }));
    } else if (button === field("split")) {
      const repeat = splitRepeat(state.take, event);
      if (repeat) update(repeat, true);
    } else if (button === field("region")) region.toggle();
    else if (button === field("reset-region")) region.reset();
    else if (button === field("comp") && region.range) {
      const next = region.candidate();
      if (next === state.take) {
        options.endPreview(preview);
        region.resetComparison();
        region.paint();
        note.textContent = "The selected versions already match here.";
        return;
      }
      const { from, to } = region.range;
      const lane = field<HTMLSelectElement>("comp-lane").value;
      commit(next, next.events.find(e => e.at >= from && e.at < to && (lane === "all" || track(e) === lane)));
      note.textContent = "Region updated. Ctrl+Z to undo.";
    } else if (button === field("punch") && options.punch && region.range) {
      options.endPreview(preview);
      options.punch(state.take, region.range);
      dialog.close();
    } else if (button === preview) options.audition(preview, region.audition(), region.range);
    else if (button === field("cancel")) dialog.close();
    else if (button === field("apply") || button === field("save") || button === field("remove")) {
      options.endPreview(preview);
      if (button === field("apply")) options.apply(state.take);
      else if (button === field("save")) options.save(state.take, region.range);
      else options.remove?.();
      dialog.close();
    } else if (event?.type === "mix") {
      const id = data.takeMute ?? data.takeSolo;
      if (button === field("clear")) update({ ...event, mute: [], solo: [] });
      else if (id !== undefined) {
        const mute = event.mute.filter(s => s !== id), solo = event.solo.filter(s => s !== id);
        if (data.takeMute !== undefined && !event.mute.includes(id)) mute.push(id);
        if (data.takeSolo !== undefined && !event.solo.includes(id)) solo.push(id);
        update({ ...event, mute, solo });
      }
    }
  }

  // Move in time and value, then commit one edit on release.
  timeline.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    const ruler = (e.target as HTMLElement).closest<HTMLElement>("[data-take-ruler]");
    if (ruler) return region.drag(e, ruler, Number(grid.value));
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-take-event]");
    if (!button) return;
    const { take } = state;
    const id = Number(button.dataset.takeEvent), point = take.events[id];
    const { width, height } = button.parentElement!.getBoundingClientRect();
    const step = Number(grid.value);
    const original = point.type === "control" ? point.value : null;
    let at = point.at, value = original, dragging = false;
    button.setPointerCapture(e.pointerId);
    button.onpointermove = move => {
      if (move.pointerId !== e.pointerId) return;
      const dx = move.clientX - e.clientX, dy = e.clientY - move.clientY;
      if (!dragging && Math.abs(dx) < 4 && (original === null || Math.abs(dy) < 4)) return;
      if (!dragging && state.selected !== id) select(id);
      dragging = true;
      const offset = Math.abs(dx) < 4 ? 0 : Math.round((dx / width) * take.length / step);
      at = Math.max(0, Math.min(take.length - tick, point.at + offset * step));
      if (point.type === "control" && original !== null) {
        const [, min, max, increment] = knobs[point.key];
        const steps = Math.round((dy / (height * .72)) * (max - min) / increment);
        value = Math.abs(dy) < 4 ? original : adjust(point.key, original, steps);
        button.style.bottom = 14 + (value - min) / (max - min) * 72 + "%";
        button.style.left = pct(at);
        field<HTMLInputElement>("value").value = String(value);
        field<HTMLInputElement>("slider").value = String(value);
      }
      timeline.style.setProperty("--cursor", pct(at));
      input.value = String(beat(at));
    };
    button.onpointerup = button.onpointercancel = end => {
      if (end.pointerId !== e.pointerId) return;
      button.onpointermove = button.onpointerup = button.onpointercancel = null;
      if (!dragging) return;
      if (end.type === "pointercancel" || take !== state.take || (point.at === at && value === original)) return paint();
      const moved = point.type === "control" ? { ...point, at, value } : { ...point, at };
      run(() => commit(setTakePoint(take, id, moved), moved, state.selected === id && point.at === at ? state.range : undefined));
    };
  };
  dialog.onclick = e => {
    const target = e.target as HTMLElement;
    const button = target.closest("button");
    if (button) return run(() => click(button, e.shiftKey));
    const lane = target.closest<HTMLElement>("[data-take-track]");
    if (!lane) return;
    const bounds = lane.getBoundingClientRect();
    const step = Number(grid.value);
    const at = Math.round(((e.clientX - bounds.left) / bounds.width) * state.take.length / step) * step;
    select(-1, Math.max(0, Math.min(state.take.length - tick, at)));
  };
  dialog.oninput = e => {
    if (e.target === zoom) {
      drawTimeline();
      showRange();
      timeline.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
    } else if (e.target instanceof HTMLInputElement && e.target.hasAttribute("data-take-slider")) {
      field<HTMLInputElement>("value").value = e.target.value;
    }
  };
  dialog.onchange = e => {
    const el = e.target;
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) run(() => change(el));
  };
  dialog.onkeydown = e => {
    if (e.key.toLowerCase() === "r" && !e.ctrlKey && !e.metaKey && !e.altKey &&
        !(e.target as HTMLElement).matches("input, select")) {
      e.preventDefault();
      if (!e.repeat) run(region.toggle);
    } else if ((e.ctrlKey || e.metaKey) && ["z", "y"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      if (e.shiftKey || e.key.toLowerCase() === "y") history(redo, undo);
      else history(undo, redo);
    } else if (e.target instanceof HTMLButtonElement && e.target.hasAttribute("data-take-event") &&
        e.key.startsWith("Arrow")) {
      const point = active();
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        run(() => move(state.at + (e.key === "ArrowLeft" ? -1 : 1) * Number(grid.value)));
      } else if (point.type === "control" && point.value !== null) {
        const value = adjust(point.key, point.value, e.key === "ArrowUp" ? 1 : -1);
        if (value !== point.value) run(() => update({ ...point, value }));
      } else return;
      e.preventDefault();
      timeline.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    } else if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type === "number") {
      e.preventDefault();
      e.target.blur();
    }
  };

  field("remove").hidden = !options.remove;
  if (take.length <= .25) grid.value = ".015625";
  for (const add of dialog.querySelectorAll<HTMLButtonElement>("[data-take-add]"))
    add.disabled = add.dataset.takeAdd === "section" ? !sections.length : !lanes.length;
  dialog.onclose = () => { options.endPreview(preview); dialog.remove(); };
  paint();
  document.body.append(dialog);
  dialog.showModal();
}
