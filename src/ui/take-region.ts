import { knobs } from "../lib/part-controls";
import { pointKey, type Take } from "../lib/take";
import { checkPunch, compTake, type Punch } from "../lib/take-comp";

export type RegionOptions = {
  region?: Punch;
  alternatives?: { label: string; take: Take }[];
  punch?(next: Take, range: Punch): void;
  endPreview(button: HTMLElement): void;
};

type State = { take: Take; at: number; selected: number };
const beat = (cycle: number) => cycle * 4 + 1;
export const regionMarkup = `<div class="take-region" id="take-region" role="group" aria-label="Region in beats" hidden>
  <label title="First beat included">In beat <input type="number" step=".0625" min="1" data-take-in></label>
  <label title="First beat excluded">Out <input type="number" step=".0625" min="1.0625" aria-label="Out beat (exclusive)" data-take-out></label>
  <button data-take-reset-region aria-label="Reset region" title="Select the current section or bar">Reset</button>
  <div class="take-compare" hidden>
    <label>Compare <select data-take-alternative></select></label>
    <select data-take-comp-lane aria-label="Lane to compare"></select>
    <button data-take-comp title="Use the selected version in this region">Use region</button>
  </div>
</div>`;

/** Region limits follow the recorded take clock across source jumps. */
export function defaultPunch({ take, selected, at }: State): Punch {
  const point = take.events[selected];
  if (point?.type === "section") {
    const next = take.events.find(e => e.type === "section" && e.at > point.at);
    return { from: point.at, to: next?.at ?? take.length };
  }
  const from = Math.floor(at);
  return { from, to: Math.min(from + 1, take.length) };
}

/** A drag within one cell still selects a nonempty passage, even in a short last bar. */
export function rulerPunch(start: number, end: number, length: number, step: number): Punch {
  const limit = (at: number) => Math.min(length, Math.max(0, at));
  const snap = (at: number) => {
    const grid = Math.round(at / step) * step;
    return limit(Math.abs(length - at) < Math.abs(grid - at) ? length : grid);
  };
  const left = limit(Math.min(start, end)), right = limit(Math.max(start, end));
  const from = snap(left), to = snap(right);
  if (from < to) return checkPunch({ from, to }, length);
  const cell = Math.floor(Math.min(left, length - 1 / 64) / step) * step;
  return checkPunch({ from: cell, to: limit(cell + step) }, length);
}

/** Selection and comparison are temporary. Only Use region changes the working take. */
export function createTakeRegion(
  dialog: HTMLDialogElement, options: RegionOptions, current: () => State, label: (id: string) => string,
) {
  const field = <T extends HTMLElement = HTMLButtonElement>(name: string) => dialog.querySelector<T>("[data-take-" + name + "]")!;
  const toggle = field("region"), punch = field("punch"), use = field("comp"), preview = field("preview");
  const input = field<HTMLInputElement>("in"), output = field<HTMLInputElement>("out");
  const version = field<HTMLSelectElement>("alternative"), lane = field<HTMLSelectElement>("comp-lane");
  const timeline = dialog.querySelector<HTMLElement>(".take-grid")!;
  const alternatives = options.alternatives ?? [];
  let length = current().take.length;
  let range = options.region && checkPunch(options.region, length);
  const donor = () => range && version.value !== "current" ? alternatives[Number(version.value)]?.take : undefined;
  const stop = () => options.endPreview(preview);

  function highlight(area?: Punch) {
    timeline.classList.toggle("has-region", !!area);
    if (!area) return;
    timeline.style.setProperty("--region-start", area.from * 100 / length + "%");
    timeline.style.setProperty("--region-width", (area.to - area.from) * 100 / length + "%");
  }

  // Overlay the alternative's held values directly on the current lanes.
  // Leave the actual points and their drag handles in the working edit.
  function compare(take?: Take) {
    for (const previous of timeline.querySelectorAll(".take-alternate")) previous.remove();
    if (!take || !range) return;
    const { from, to } = range;
    const tracks = new Map(Array.from(timeline.querySelectorAll<HTMLElement>("[data-compare-lane]"),
      row => [row.dataset.compareLane!, row]));
    const paths = new Map<string, string[]>();
    const until = new Map<string, number>();
    for (let i = take.events.length - 1; i >= 0; i--) {
      const e = take.events[i];
      if (e.at >= to || e.type !== "control") continue;
      const key = pointKey(e);
      if (lane.value !== "all" && lane.value !== key || !tracks.has(key)) continue;
      const end = until.get(key) ?? to;
      until.set(key, e.at);
      if (end <= from || e.value === null) continue;
      const [, min, max] = knobs[e.key];
      const y = 86 - 72 * (e.value - min) / (max - min);
      if (!paths.has(key)) paths.set(key, []);
      paths.get(key)!.push("M" + Math.max(from, e.at) + " " + y + "H" + end);
    }
    for (const [key, steps] of paths) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const path = document.createElementNS(svg.namespaceURI, "path");
      svg.setAttribute("class", "take-alternate");
      svg.setAttribute("viewBox", "0 0 " + length + " 100");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("aria-hidden", "true");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      path.setAttribute("d", steps.join(" "));
      svg.append(path);
      tracks.get(key)!.append(svg);
    }
  }

  function paint() {
    toggle.setAttribute("aria-pressed", String(!!range));
    toggle.setAttribute("aria-expanded", String(!!range));
    dialog.querySelector<HTMLElement>(".take-region")!.hidden = !range;
    highlight(range);
    if (!preview.matches('[aria-pressed="true"]')) preview.textContent = range ? "Preview region" : "Preview";
    punch.hidden = !options.punch || !range;
    preview.disabled = field("save").disabled = false;
    input.removeAttribute("aria-invalid");
    output.removeAttribute("aria-invalid");
    if (!range) { compare(); return; }
    input.max = String(beat(length) - .0625);
    output.max = String(beat(length));
    input.value = String(beat(range.from));
    output.value = String(beat(range.to));

    const alternative = donor(), key = lane.value;
    // Keep the lane selection when switching back and forth for a comparison.
    if (alternative) {
      const tracks = new Map<string, string>([["all", "All lanes"]]);
      for (const take of [current().take, alternative]) for (const event of take.events) {
        tracks.set(pointKey(event), event.type === "mix" ? "Mix" : event.type === "section" ? "Sections" :
          label(event.id) + " · " + knobs[event.key][0]);
      }
      lane.replaceChildren(...Array.from(tracks, ([id, name]) => new Option(name, id)));
      lane.value = tracks.has(key) ? key : "all";
    }
    compare(alternative);
    lane.disabled = use.disabled = !alternative;
    punch.disabled = !!alternative;
    punch.title = alternative ? "Use the region or choose Current edit before recording" : "Record over the current edit";
    version.title = (version.selectedOptions[0]?.text ?? "") + (alternative ? " · Dashed line on control lanes" : "");
    lane.title = lane.selectedOptions[0]?.text ?? "";
  }

  function resetComparison() {
    if (length !== current().take.length) {
      length = current().take.length;
      range = undefined;
    }
    version.replaceChildren(new Option("Current edit", "current"));
    alternatives.forEach((item, i) => {
      if (item.take.length === length) version.add(new Option(item.label, String(i)));
    });
    lane.replaceChildren(new Option("All lanes", "all"));
    dialog.querySelector<HTMLElement>(".take-compare")!.hidden = version.options.length < 2;
  }
  resetComparison();

  function set(area?: Punch) {
    stop();
    range = area;
    dialog.querySelector(".take-note")!.textContent = "";
    if (!range) {
      resetComparison();
      toggle.focus({ preventScroll: true });
    }
    paint();
  }

  function change(el: HTMLElement) {
    if (el !== input && el !== output && el !== lane && el !== version) return false;
    const replay = (el === lane || el === version) && preview.matches('[aria-pressed="true"]');
    stop();
    try {
      range = checkPunch({ from: (input.valueAsNumber - 1) / 4, to: (output.valueAsNumber - 1) / 4 }, length);
      paint();
      if (replay) preview.click();
    } catch (error) {
      // Let the user enter either limit first. Never record the previous bounds by accident.
      input.setAttribute("aria-invalid", "true");
      output.setAttribute("aria-invalid", "true");
      preview.disabled = punch.disabled = use.disabled = field("save").disabled = true;
      dialog.querySelector(".take-note")!.textContent = (error as Error).message;
    }
    return true;
  }

  function candidate() {
    const base = current().take, other = donor();
    if (!other || !range) return base;
    return compTake(base, other, range, lane.value === "all" ? undefined : lane.value);
  }

  function drag(e: PointerEvent, ruler: HTMLElement, step: number) {
    const box = ruler.getBoundingClientRect();
    const at = (x: number) => (x - box.left) * length / box.width;
    let area: Punch | undefined;
    ruler.setPointerCapture(e.pointerId);
    ruler.onclick = click => { if (area) click.stopPropagation(); };
    ruler.onpointermove = move => {
      if (move.pointerId !== e.pointerId || (!area && Math.abs(move.clientX - e.clientX) < 4)) return;
      area = rulerPunch(at(e.clientX), at(move.clientX), length, step);
      highlight(area);
    };
    ruler.onpointerup = ruler.onpointercancel = end => {
      if (end.pointerId !== e.pointerId) return;
      ruler.onpointermove = ruler.onpointerup = ruler.onpointercancel = null;
      if (area && end.type === "pointerup") set(area);
      else highlight(range);
    };
  }

  return {
    paint, resetComparison, change, candidate, drag,
    get range() { return range; },
    audition() { return lane.value === "all" ? donor() ?? current().take : candidate(); },
    toggle() { set(range ? undefined : defaultPunch(current())); },
    reset() { set(defaultPunch(current())); },
  };
}
