import { automationCode, maxCycles, maxSteps, minCycles, sampleSteps, waves, type Automation, type Wave } from "../lib/automation";
import { automationTargets, editAutomation, knobs, partControls, type Knob } from "../lib/part-controls";
import type { Lane } from "../lib/parts";
import type { SongActions } from "./parts";
import { automationPlot } from "./automation-plot";
import { esc } from "./views";
import "../automation.css";

function initial(key: Knob, value = knobs[key][4] as number): Automation {
  const [, min, max] = knobs[key];
  const high = key === "pan" ? .9 : key === "lpf" || key === "hpf"
    ? Math.min(max, Math.max(min * 2, value * 2)) : value || knobs[key][4];
  const low = key === "pan" ? .1 : Math.max(min, +(high / 4).toFixed(4));
  return { shape: "sine", low, high, cycles: 2, steps: [] };
}

const option = (value: string | number, label: string) => `<option value="${value}">${label}</option>`;

function markup(lane: Lane, keys: Knob[]) {
  return `<form novalidate>
    <div class="auto-head">
      <h2>Automation · ${esc(lane.label)}</h2>
      <select aria-label="Automate control" name="effect">
        ${keys.map(key => option(key, knobs[key][0])).join("")}
      </select>
    </div>
    <div class="auto-modes">
      <button type="button" data-wave title="Low-frequency oscillator · repeating wave">LFO</button>
      <button type="button" data-steps>Steps</button>
      <select aria-label="Wave shape" name="wave">
        ${Object.entries(waves).map(([id, title]) => option(id, title)).join("")}
      </select>
      <select aria-label="Step count" name="count">
        ${Array.from({ length: maxSteps - 1 }, (_, i) => option(i + 2, String(i + 2))).join("")}
      </select>
      <select aria-label="Step preset" name="preset">
        <option value="">Preset…</option>
        <option value="rise">Rise</option><option value="fall">Fall</option>
        <option value="pulse">Pulse</option><option value="bounce">Bounce</option>
        <option value="flat">Flat</option>
      </select>
    </div>
    <div class="auto-graph"><svg viewBox="0 0 320 100" preserveAspectRatio="none"></svg><i hidden></i></div>
    <div class="auto-caption"><output></output><span></span></div>
    <div class="auto-values">
      <label>Low<input type="number" name="low"></label>
      <label>High<input type="number" name="high"></label>
      <label>Cycles per repeat
        <span><input type="number" name="cycles" step="any" min="${minCycles}" max="${maxCycles}">
        <button type="button" data-half aria-label="Halve period">÷2</button>
        <button type="button" data-double aria-label="Double period">×2</button></span>
      </label>
    </div>
    <code></code>
    <div class="auto-footer">
      <button type="button" data-audition title="Play the edited song from the start without saving" data-preview-title="Automation">Preview draft</button>
      <button type="button" data-remove>Remove effect</button>
      <button type="button" data-cancel>Cancel</button>
      <button type="submit" class="primary">Apply</button>
    </div>
  </form>`;
}

/** All gestures edit local values. Only Apply and Remove send a single change to CodeMirror. */
export function openAutomation(root: HTMLElement, source: string, lane: Lane, actions: SongActions, target?: Knob) {
  const controls = partControls(source, lane);
  if (!controls) return;
  const keys = automationTargets(controls);
  if (!keys.length) return;
  const dialog = document.createElement("dialog");
  dialog.className = "automation";
  dialog.setAttribute("aria-label", "Automation for " + lane.label);
  dialog.innerHTML = markup(lane, keys);
  const field = <T extends HTMLElement>(name: string) => dialog.querySelector<T>('[name="' + name + '"]')!;
  const button = (name: string) => dialog.querySelector<HTMLButtonElement>("[data-" + name + "]")!;
  const effect = field<HTMLSelectElement>("effect"), wave = field<HTMLSelectElement>("wave");
  const count = field<HTMLSelectElement>("count"), preset = field<HTMLSelectElement>("preset");
  const low = field<HTMLInputElement>("low"), high = field<HTMLInputElement>("high"), cycles = field<HTMLInputElement>("cycles");
  const preview = dialog.querySelector("code")!, submit = dialog.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const graph = automationPlot(dialog.querySelector("svg")!, paint);
  const marker = dialog.querySelector("i")!, audition = button("audition");
  let key = target ?? keys.find(k => controls.has(k)) ?? keys[0];
  let a: Automation;

  function error(message: string) {
    preview.textContent = message;
    preview.classList.add("invalid");
    audition.disabled = submit.disabled = true;
    actions.endPreview(audition);
  }
  function paint(reset = false) {
    const isSteps = a.shape === "steps";
    button("wave").setAttribute("aria-pressed", String(!isSteps));
    button("steps").setAttribute("aria-pressed", String(isSteps));
    wave.hidden = isSteps;
    count.hidden = preset.hidden = !isSteps;
    button("half").disabled = !(a.cycles >= minCycles * 2);
    button("double").disabled = !(a.cycles <= maxCycles / 2);
    const [, min, max] = knobs[key];
    try {
      const code = "." + key + "(" + automationCode(a, min, max) + ")";
      if (code !== preview.textContent) actions.endPreview(audition);
      preview.textContent = code;
      preview.classList.remove("invalid");
      audition.disabled = submit.disabled = false;
    } catch (e) { error((e as Error).message); }
    dialog.querySelector("output")!.textContent = graph(a, reset);
    dialog.querySelector(".auto-caption span")!.textContent = isSteps
      ? "Draw · ← → move · ↑ ↓ adjust" : "Sampled at each hit";
  }
  function load() {
    const current = controls!.get(key);
    a = current?.automation ? structuredClone(current.automation) : initial(key, current?.value);
    const [, min, max, step] = knobs[key];
    effect.value = key;
    low.value = String(a.low);
    high.value = String(a.high);
    cycles.value = String(a.cycles);
    for (const input of [low, high]) Object.assign(input, { min, max, step });
    wave.value = a.shape === "steps" ? "sine" : a.shape;
    count.value = String(a.steps.length || 8);
    button("remove").hidden = !current?.automation || !current.removable;
    paint(true);
  }
  effect.onchange = () => { key = effect.value as Knob; load(); };
  wave.onchange = button("wave").onclick = () => { a.shape = wave.value as Wave; paint(); };
  button("steps").onclick = () => {
    if (!a.steps.length) a.steps = sampleSteps(a.shape, [], Number(count.value));
    a.shape = "steps";
    paint();
  };
  count.onchange = () => { a.steps = sampleSteps("steps", a.steps, Number(count.value)); paint(); };
  preset.onchange = () => {
    if (!preset.value) return;
    a.steps = a.steps.map((_, i) => {
      const t = i / (a.steps.length - 1);
      const n = preset.value === "rise" ? t : preset.value === "fall" ? 1 - t :
        preset.value === "pulse" ? (i % 2 ? 0 : 1) : preset.value === "bounce" ? [1, .2, .65, .35][i % 4] : .5;
      return Math.round(n * 100) / 100;
    });
    preset.value = "";
    paint(true);
  };
  for (const input of [low, high, cycles]) input.oninput = () => {
    a.low = low.valueAsNumber;
    a.high = high.valueAsNumber;
    a.cycles = cycles.valueAsNumber;
    paint();
  };
  const scale = (factor: number) => { a.cycles *= factor; cycles.value = String(a.cycles); paint(); };
  button("half").onclick = () => scale(.5);
  button("double").onclick = () => scale(2);
  function changes(value: Automation | null) {
    if (actions.draft() !== source || !root.isConnected) throw Error("Draft changed. Open automation again.");
    return editAutomation(source, lane, key, value);
  }
  audition.onclick = () => {
    try {
      const [edit] = changes(a).changes;
      const test = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
      actions.preview(audition, test, frame => {
        // Transport frames have sixteenth-cycle resolution. Hide the cursor on faster waves.
        marker.hidden = !frame || a.cycles < .25;
        if (frame && !marker.hidden) {
          const cycle = frame.bar - 1 + frame.step / 16;
          marker.style.left = (cycle % a.cycles) * 100 / a.cycles + "%";
        }
      });
    } catch (e) { error((e as Error).message); }
  };
  function commit(value: Automation | null) {
    try {
      const plan = changes(value);
      const [edit] = plan.changes;
      // Release the modal focus trap before CodeMirror restores the caret.
      dialog.close();
      if (source.slice(edit.from, edit.to) !== edit.insert) actions.mutate(root, source, plan, "Before automation edit");
    } catch (e) {
      if (dialog.open) error((e as Error).message);
      else actions.notify((e as Error).message);
    }
  }
  dialog.querySelector("form")!.onsubmit = event => { event.preventDefault(); if (!submit.disabled) commit(a); };
  button("remove").onclick = () => commit(null);
  button("cancel").onclick = () => dialog.close();
  dialog.onclose = () => { actions.endPreview(audition); dialog.remove(); };
  load();
  document.body.append(dialog);
  dialog.showModal();
}
