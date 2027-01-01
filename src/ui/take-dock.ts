import { type TakeLane, type TakeSection, type TakeControl, takeKeys } from "../lib/take";
import type { Overdub } from "../lib/overdub";
import { knobs, partControls } from "../lib/part-controls";
import { songLanes, type Lane } from "../lib/parts";
import { esc } from "./views";
import "./take-dock.css";

type Options = {
  lanes: TakeLane[];
  sections: TakeSection[];
  source: string;
  layer?: Overdub;
  beats?: number;
  mix(id: string, action: "mute" | "solo"): void;
  reset(): void;
  gesture(id: string, key: TakeControl, value: number | null): void;
  finish(): void;
};

function strip(lane: TakeLane) {
  const name = esc(lane.label), id = esc(lane.id);
  return `<div class="take-strip">
    <button data-take-choose="${id}" aria-pressed="false" title="Control ${name}">${name}</button>
    <button data-take-mute="${id}" aria-pressed="false" aria-label="Mute ${name}" title="Mute ${name}">M</button>
    <button data-take-solo="${id}" aria-pressed="false" aria-label="Solo ${name}" title="Solo ${name}">S</button>
  </div>`;
}

/** One dock per recording. A gesture overrides a control until release, even across part changes. */
export function createTakeDock(root: HTMLElement, options: Options) {
  const { lanes, source, layer, beats } = options;
  const punch = layer?.punch;
  const length = layer?.limit ?? (beats ? beats / 4 : 0);
  root.dataset.mode = layer ? "overdub" : "record";
  root.innerHTML = `<div class="take-tools">
    <div class="take-info"><strong>${layer ? "Overdub" : "REC"}${beats ? " · A–B" : ""}</strong><span data-take-time title="Bar · beat">1.1</span>
      ${beats && !layer ? '<label title="Finish at the next full A–B loop"><input type="checkbox" data-take-once>1 loop</label>' : ""}
      <span data-take-count>0 changes</span></div>
    <div class="take-gesture"${lanes.length ? "" : " hidden"}>
      <select aria-label="Take part" data-take-lane>${lanes.map(l => `<option value="${esc(l.id)}">${esc(l.label)}</option>`).join("")}</select>
      <select aria-label="Take control" data-take-control>${takeKeys.map(key => `<option value="${key}">${knobs[key][0]}</option>`).join("")}</select>
      <input type="range" data-take-value>
      <span data-take-readout></span>
      <button data-take-release title="${layer ? "Return this control to the previous take" : "Release this control to the pattern in Code"}" disabled>${layer ? "Resume" : "Use code"}</button>
    </div>
    <button data-take-finish title="Finish recording">Finish</button>
  </div>
  <div class="take-mix"${lanes.length ? "" : " hidden"}>
    <div class="take-rail">${lanes.map(strip).join("")}</div>
    <button data-take-reset disabled>${layer ? "Resume mix" : "Reset mix"}</button>
  </div>
  <div class="player-launch" hidden></div>`;
  const get = <T extends HTMLElement>(name: string) => root.querySelector<T>("[data-take-" + name + "]")!;
  const part = get<HTMLSelectElement>("lane"), effect = get<HTMLSelectElement>("control");
  const slider = get<HTMLInputElement>("value"), readout = get("readout");
  const release = get<HTMLButtonElement>("release"), reset = get<HTMLButtonElement>("reset");
  const time = get("time"), changes = get("count");
  const mode = root.querySelector("strong")!;
  if (punch) mode.title = "In at beat " + (punch.from * 4 + 1) + " · Out at beat " + (punch.to * 4 + 1) +
    ". Moves during the lead-in start at In.";
  const once = get<HTMLInputElement>("once");
  let end = Infinity;
  if (once) once.onchange = () => {
    end = once.checked ? (Math.floor(elapsed / length) + 1) * length : Infinity;
  };
  const rail = root.querySelector<HTMLElement>(".take-rail")!;
  // A mouse wheel can reach off-screen voices and section pads without a trackpad.
  for (const row of [rail, root.querySelector<HTMLElement>(".player-launch")!]) {
    row.onwheel = e => {
      if (e.deltaX || !e.deltaY || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const scroller = (e.target as Element).closest<HTMLElement>(".take-rail, .jump-pads");
      if (!scroller) return;
      const before = scroller.scrollLeft;
      scroller.scrollLeft += e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 24 : 1);
      if (before !== scroller.scrollLeft) e.preventDefault();
    };
  }
  const strips = Array.from(rail.querySelectorAll<HTMLElement>(".take-strip"), el => {
    const [choose, mute, solo] = el.querySelectorAll("button");
    return { el, choose, mute, solo, held: new Map<TakeControl, number>() };
  });

  // Seed the slider from literals only. An LFO or arbitrary expression has no fixed starting value.
  let definitions: Lane[] = [];
  try { if (lanes.length) definitions = songLanes(source); } catch { /* Custom source can still accept gestures. */ }
  const sources = new Map(definitions.map(l => [l.id, l]));
  const controls = new Map<string, ReturnType<typeof partControls>>();
  let selected = 0, elapsed = 0;
  let previousValue: number | null | undefined;
  function select(index: number) {
    strips[selected].choose.setAttribute("aria-pressed", "false");
    selected = part.selectedIndex = index;
    const { choose, held } = strips[index];
    choose.setAttribute("aria-pressed", "true");
    const lane = sources.get(part.value);
    if (lane && !controls.has(lane.id)) controls.set(lane.id, partControls(source, lane));
    const key = effect.value as TakeControl;
    const current = controls.get(part.value)?.get(key);
    const [title, min, max, step, fallback] = knobs[key];
    const label = lanes[index].label + " " + title;
    previousValue = layer?.value(part.value, key);
    const value = held.get(key) ?? previousValue ?? current?.value;
    Object.assign(slider, { min, max, step, value: value ?? fallback });
    slider.setAttribute("aria-label", label);
    release.disabled = !held.has(key);
    readout.textContent = value !== undefined ? String(value) : current ? "Auto" : "—";
    readout.title = !release.disabled ? "Manual override" : layer ? "Following take" : "Using Code";
    slider.setAttribute("aria-valuetext", value === undefined ? "Using Code" : String(value));
    for (const option of effect.options) {
      const field = option.value as TakeControl;
      option.text = knobs[field][0] + (held.has(field) ? " •" : "");
    }
  }

  function gesture(value: number | null) {
    const { choose, held } = strips[selected];
    const key = effect.value as TakeControl;
    if ((held.get(key) ?? null) === value) return;
    if (value === null) held.delete(key);
    else held.set(key, value);
    choose.classList.toggle("held", !!held.size);
    if (value === null) select(selected);
    else {
      if (release.disabled) {
        release.disabled = false;
        effect.selectedOptions[0].text = knobs[key][0] + " •";
        readout.title = "Manual override";
      }
      readout.textContent = slider.value;
      slider.setAttribute("aria-valuetext", slider.value);
    }
    options.gesture(part.value, key, value);
  }

  if (lanes.length) select(0);
  part.onchange = () => {
    select(part.selectedIndex);
    strips[selected].el.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  effect.onchange = () => select(selected);
  slider.oninput = slider.onchange = () => gesture(slider.valueAsNumber);
  release.onclick = () => gesture(null);
  reset.onclick = () => options.reset();
  get("finish").onclick = () => options.finish();
  strips.forEach(({ choose, mute, solo }, i) => {
    choose.onclick = () => { select(i); slider.focus({ preventScroll: true }); };
    mute.onclick = () => options.mix(lanes[i].id, "mute");
    solo.onclick = () => options.mix(lanes[i].id, "solo");
  });

  let beat = 0, events = 0;
  const previous = { mute: new Set<string>(), solo: new Set<string>() };
  root.hidden = false;
  return {
    write(id: string, key: TakeControl, value: number) {
      const index = lanes.findIndex(l => l.id === id);
      if (index < 0) return;
      if (index !== selected || key !== effect.value) {
        effect.value = key;
        select(index);
      }
      slider.valueAsNumber = value;
      gesture(value);
      readout.textContent = String(value);
    },
    control(mode: "mute" | "solo" | "value", value?: number) {
      if (!lanes.length) return;
      if (mode !== "value") return options.mix(part.value, mode);
      if (value === undefined || !Number.isFinite(value)) return;
      // The range input applies the same bounds and step as mouse/keyboard input.
      slider.valueAsNumber = Number(slider.min) + value * (Number(slider.max) - Number(slider.min));
      gesture(slider.valueAsNumber);
    },
    get end() { return end; },
    update(position: number, count: number, mix: { mute: string[]; solo: string[] }) {
      elapsed = position;
      if (layer && lanes.length && release.disabled &&
          previousValue !== layer.value(part.value, effect.value as TakeControl)) select(selected);
      if (length) {
        const progress = punch ? Math.max(0, Math.min(1, (position - punch.from) / (punch.to - punch.from))) :
          layer ? Math.min(1, position / length) : (position % length) / length;
        root.style.setProperty("--pass", (progress * 100).toFixed(2) + "%");
      }
      if (punch) {
        const waiting = position < punch.from;
        root.dataset.mode = waiting ? "lead" : "punch";
        const remaining = Math.ceil((punch.from - position) * 4);
        const text = waiting ? "In · " + remaining + (remaining === 1 ? " beat" : " beats") :
          "REC · Out " + (1 + punch.to * 4);
        if (mode.textContent !== text) mode.textContent = text;
      }
      const tick = Math.floor(Math.max(0, elapsed) * 4);
      if (beat !== tick) {
        beat = tick;
        time.textContent = (1 + Math.floor(beat / 4)) + "." + (beat % 4 + 1);
        if (layer) time.title = "Bar · beat. Overdub ends at " + length * 4 + " beats.";
      }
      if (events !== count) {
        events = count;
        changes.textContent = count + (count === 1 ? " change" : " changes");
      }
      for (const key of ["mute", "solo"] as const) {
        const last = previous[key], ids = mix[key];
        if (last.size === ids.length && ids.every(id => last.has(id))) continue;
        const next = new Set(ids);
        lanes.forEach(({ id }, index) => {
          if (last.has(id) !== next.has(id)) strips[index][key].setAttribute("aria-pressed", String(next.has(id)));
        });
        previous[key] = next;
      }
      reset.disabled = layer ? !layer.overridingMix : !mix.mute.length && !mix.solo.length;
    },
    destroy() {
      root.hidden = true;
      root.style.removeProperty("--pass");
      delete root.dataset.mode;
      root.replaceChildren();
    },
  };
}
