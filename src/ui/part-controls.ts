import { automationTargets, editControl, knobs, partControls, type Knob } from "../lib/part-controls";
import { waves } from "../lib/automation";
import { openAutomation } from "./automation";
import type { Lane } from "../lib/parts";
import { action, esc } from "./views";
import type { SongActions } from "./parts";

/** Only show controls for the expanded voice. Keep a direct jump to every pattern in Code. */
export function detail(source: string, lane: Lane) {
  const values = partControls(source, lane);
  const fields: string[] = [], options: string[] = [];
  if (values) for (const [key, [title, min, max, step]] of Object.entries(knobs)) {
    const current = values.get(key as Knob);
    if (!current) {
      options.push(`<option value="${key}">${title} · .${key}</option>`);
      continue;
    }
    const label = esc(lane.label) + " " + title;
    const reset = current.removable ? action("remove-knob", "×", `data-key="${key}" aria-label="Remove ${label}"`) : "";
    const value = current.value;
    if (value === undefined || value < min || value > max) {
      const jump = action("go-knob", title + " · Code", `data-key="${key}" title="Edit pattern in Code"`);
      const a = current.automation;
      const curve = a && action("automate", a.shape === "steps" ? a.steps.length + " steps" : waves[a.shape],
        `data-key="${key}" aria-label="Edit ${label} automation" title="${a.low}–${a.high} · ${a.cycles} cycles"`);
      fields.push(curve ? `<div class="part-modulation">${jump}${curve}</div>` : jump);
      continue;
    }
    fields.push(`<div class="part-control" data-control="${key}">
      <label>${title}<input type="number" step="any" min="${min}" max="${max}" aria-label="${label}" value="${value}"></label>
      ${reset}
      <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="Adjust ${label}">
    </div>`);
  }
  return `<div class="mix-edit" data-subject="${esc(lane.id)}">
    <div class="part-edit-tools">${lane.disabled ? "" : action("duplicate-part", "Duplicate")}
      ${action("remove-part", "Remove", 'title="Remove from Code · Ctrl+Z to undo"')}</div>
    ${values && automationTargets(values).length ? action("automate", "Automation", 'aria-haspopup="dialog"') : ""}
    ${fields.join("")}
    ${options.length ? '<select aria-label="Add control or effect" data-add-knob><option value="">+ Control or effect</option>' + options.join("") + '</select>' : ""}
  </div>`;
}

export function previewKnob(el: HTMLInputElement) {
  if (el.type !== "range") return;
  const number = el.closest(".part-control")?.querySelector<HTMLInputElement>('[type="number"]');
  if (number) number.value = el.value;
}

export function controlEdit(el: HTMLElement, lane: Lane, source: string, actions: SongActions) {
  const root = el.closest<HTMLElement>(".mix-edit");
  if (!root) return false;
  const add = el instanceof HTMLSelectElement && el.hasAttribute("data-add-knob");
  const key = (add ? el.value : el.dataset.key ?? el.closest<HTMLElement>(".part-control")?.dataset.control) as Knob;
  if (el.dataset.action === "automate") {
    openAutomation(root, source, lane, actions, key);
    return true;
  }
  if (!Object.hasOwn(knobs, key)) return false;
  const current = partControls(source, lane)?.get(key);
  if (el.dataset.action === "go-knob" && current) {
    actions.editor(root)?.reveal(current);
    return true;
  }
  const value = add ? knobs[key][4] : el instanceof HTMLInputElement ? el.valueAsNumber : null;
  if (value === current?.value) return true;
  actions.mutate(root, source, editControl(source, lane, key, value), "Before effect edit");
  return true;
}
