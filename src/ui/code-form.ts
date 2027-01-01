import { editForm, previewSection, songForm, type FormEdit } from "../lib/song-form";
import { readTake, takeSections } from "../lib/take";
import { reviewEdit } from "./edit-preview";
import { jumpButton } from "./section-launch";
import { action, esc } from "./views";
import type { SongActions } from "./parts";

type Form = ReturnType<typeof songForm>;
const info = new WeakMap<HTMLElement, { source: string; form: Form; selected: number }>();

function fields(form: Form, index: number) {
  const section = form.sections[index];
  if (!section) return "";
  const disabled = (limit: boolean) => limit ? "disabled" : "";
  return `<div class="section-settings">
    <div class="section-fields">
      <label>Name<input data-form-name maxlength="64" value="${esc(section.name)}"></label>
      <label>Bars<input data-form-bars type="number" min="1" max="512" value="${section.cycles}"></label>
    </div>
    <div class="section-tools">
      ${action("form-up", "↑", 'aria-label="Move section earlier" title="Move earlier" ' + disabled(!index))}
      ${action("form-down", "↓", 'aria-label="Move section later" title="Move later" ' + disabled(index === form.sections.length - 1))}
      ${action("form-duplicate", "Duplicate")}
      ${action("form-split", "Split", 'title="Divide the section in half" ' + disabled(section.cycles < 2 || !Number.isInteger(section.cycles)))}
      ${action("form-remove", "Remove", disabled(form.sections.length === 1))}
    </div>
    ${section.editable && form.choices.length ? `<div class="section-routing" role="group" aria-label="Parts in ${esc(section.name)}">
      ${form.choices.map(name => action("form-toggle", esc(name),
        `data-subject="${esc(name)}" aria-pressed="${section.parts.includes(name)}" ` +
        (form.disabled?.includes(name) ? 'class="commented" title="Commented out in Parts"' : `title="Include ${esc(name)}"`))).join("")}
    </div>` : '<p>Edit this pattern in Code.</p>'}
  </div>`;
}

export function paintSections(root: HTMLElement, source: string, selected?: number, cursor?: number) {
  const previous = info.get(root);
  if (previous?.source === source && selected === undefined) return;
  try {
    const current = readTake(source);
    if (current) {
      const sections = takeSections(current.take);
      const whole = sections.length <= 64 && sections.every(s => Number.isInteger(s.bars));
      const form = { sections: sections.map(s => ({ name: s.name, cycles: s.bars, from: 0, to: 0, parts: [], editable: false })),
        choices: [], canArrange: false, timed: whole };
      info.set(root, { source, form, selected: 0 });
      root.innerHTML = '<div class="form-head"><span>' + current.take.length * 4 + ' beats</span>' +
        action("edit-take", "Edit take") + action("record-take", "Overdub", 'title="Record a new pass over this take (Ctrl+Shift+R)"') + '</div>' + (whole ? '<div class="form-launch"></div>' : "") +
        '<div class="form-rows">' + sections.map((s, i) => '<div class="form-row take-row" data-start="' +
          (s.start + 1) + '" data-end="' + (s.start + s.bars + 1) + '">' +
          action("edit-take", '<span>' + esc(s.name) + '</span><small>' + (s.bars * 4) + ' beats</small>') +
          (whole ? jumpButton(s.name, i) : "") + '</div>').join("") + '</div>';
      return;
    }
  } catch {
    info.delete(root);
    root.innerHTML = "<p>Check the @take rows in Code.</p>";
    return;
  }
  const form = previous?.source === source ? previous.form : songForm(source);
  // Undo restores the originating editor selection. Follow its pair even if rows have moved.
  const atCursor = cursor === undefined ? -1 : form.sections.findIndex(row => row.from <= cursor && cursor <= row.to);
  const index = Math.max(0, Math.min(form.sections.length - 1, selected ?? (atCursor >= 0 ? atCursor : previous?.selected ?? 0)));
  info.set(root, { source, form, selected: index });
  if (!form.sections.length) {
    root.innerHTML = form.canArrange
      ? '<p>Start with the current loop.</p>' + action("form-create", "Create sections", 'class="primary"')
      : '<p>Use a named stack or arrange() in Code.</p>' + action("new-song", "New song…") + action("open-tool", "Visual arrangement", 'data-tool="song"');
    return;
  }
  const timed = form.timed !== false && !form.playingOther;
  const fractional = form.sections.some(row => !Number.isInteger(row.cycles));
  let bar = 1;
  const rows = form.sections.map((row, i) => {
    const start = bar;
    bar += row.cycles;
    const label = esc(row.name);
    const range = fractional ? row.cycles + (row.cycles === 1 ? " bar" : " bars") :
      row.cycles === 1 ? start : start + "–" + (bar - 1);
    return `<div class="form-row" data-start="${start}" data-end="${bar}">
      ${action("form-select", `<span>${label}</span><small>${range}</small>`,
        `data-index="${i}" aria-pressed="${i === index}" aria-label="Edit ${label}, ${fractional ? "" : "bars "}${range}" title="Go to ${label}"`)}
      ${timed ? jumpButton(row.name, i) : ""}
      ${action("preview-code-section", timed ? "↻" : "▶", `data-subject="${i}" data-preview-title="${label}" aria-label="Preview ${label}" title="Preview ${label} alone"`)}
    </div>`;
  }).join("");
  const scroll = root.querySelector(".form-rows")?.scrollTop ?? 0;
  root.innerHTML = `<div class="form-head"><span>${bar - 1} bars</span>${action("form-add", "+ Section", 'title="Insert after the selected section"')}</div>
    ${form.playingOther ? '<p>Set Part to song to play this order.</p>' : ""}
    ${timed ? '<div class="form-launch"></div>' : ""}
    <div class="form-rows">${rows}</div>${fields(form, index)}`;
  root.querySelector(".form-rows")!.scrollTop = scroll;
  if (selected !== undefined) root.querySelector('[data-index="' + index + '"]')?.scrollIntoView({ block: "nearest" });
}

export function sectionAction(el: HTMLElement, source: string, actions: SongActions) {
  const root = el.closest<HTMLElement>(".code-form");
  if (!root) return false;
  const state = info.get(root);
  if (!state || state.source !== source) {
    paintSections(root, source);
    return true;
  }
  const { form, selected: index } = state;
  if (el.dataset.action === "form-select") {
    const i = Number(el.dataset.index);
    if (i !== index) {
      state.selected = i;
      root.querySelector('[data-action="form-select"][aria-pressed=true]')?.setAttribute("aria-pressed", "false");
      el.setAttribute("aria-pressed", "true");
      root.querySelector(".section-settings")!.outerHTML = fields(form, i);
    }
    actions.editor(root)?.reveal({ from: form.sections[i].from, to: form.sections[i].from });
    return true;
  }
  if (el.dataset.action === "preview-code-section") {
    actions.preview(el, previewSection(source, Number(el.dataset.subject)));
    return true;
  }
  let edit: FormEdit;
  if (el instanceof HTMLInputElement && el.hasAttribute("data-form-name")) {
    if (el.value === form.sections[index].name) return true;
    edit = { type: "name", index, name: el.value };
  } else if (el instanceof HTMLInputElement && el.hasAttribute("data-form-bars")) {
    if (el.valueAsNumber === form.sections[index].cycles) return true;
    edit = { type: "length", index, cycles: el.valueAsNumber };
  } else {
    const type = el.dataset.action?.slice(5);
    switch (type) {
      case "create": edit = { type }; break;
      case "toggle": edit = { type, index, part: el.dataset.subject! }; break;
      case "up": case "down": case "remove": case "add": case "duplicate": case "split": edit = { type, index }; break;
      default: return false;
    }
  }
  try {
    const change = editForm(source, edit);
    const step = ["duplicate", "add", "down", "split"].includes(edit.type) ? 1 : edit.type === "up" ? -1 : 0;
    reviewEdit(el, source, change, actions.draft, () => {
      actions.mutate(root, source, change, "Before section edit");
      paintSections(root, actions.draft(), index + step);
      actions.refreshLaunch();
    });
  } catch (e) {
    paintSections(root, source, index);
    throw e;
  }
  return true;
}

/** Never paint old bar numbers onto edited or soloed code. */
export function markSection(root: HTMLElement, bar: number | undefined, source: string) {
  const state = info.get(root);
  if (!state) return;
  const { form } = state;
  const total = form.sections.reduce((sum, s) => sum + s.cycles, 0);
  const at = bar && form.timed !== false && !form.playingOther && total && state.source === source ? (bar - 1) % total + 1 : 0;
  for (const row of root.querySelectorAll<HTMLElement>(".form-row"))
    row.classList.toggle("now", at >= Number(row.dataset.start) && at < Number(row.dataset.end));
}
