import { songLanes, type Lane } from "../lib/parts";
import { editableParts, editPart } from "../lib/part-edits";
import { atCursor } from "../lib/part-controls";
import { takeKeys, type TakeControl } from "../lib/take";
import { reviewEdit } from "./edit-preview";
import { action, esc } from "./views";
import { markSection, paintSections, sectionAction } from "./code-form";
import { controlEdit, detail, previewKnob } from "./part-controls";
import type { createEditor } from "./editor";
import "../production.css";

export type SongActions = {
  draft(): string;
  refreshLaunch(): void;
  editor(el: HTMLElement): ReturnType<typeof createEditor> | undefined;
  notify(message: string): void;
  preview(button: HTMLElement, source: string, tick?: (frame: import("../lib/live").LiveFrame | null) => void): void;
  endPreview(button: HTMLElement): void;
  mutate(el: HTMLElement, source: string,
    plan: { changes: { from: number; to: number; insert: string }[]; position: number }, reason: string): void;
};

const pageSize = 64;
function rowMarkup(lane: Lane, expanded: boolean, source: string) {
  const { id, label, disabled } = lane;
  const attr = 'data-subject="' + esc(id) + '"';
  const control = (key: string, text: string, labelText: string, extra = "") => {
    const title = esc(labelText + " " + label);
    return action(key, text, attr + ' title="' + title + '" aria-label="' + title + '" ' + extra);
  };
  return `<div class="mix-row${disabled ? " commented" : ""}">
    ${action("go-part", esc(label), attr + ' title="Go to ' + esc(label) + '"')}
    ${disabled ? control("restore-part", "Restore", "Restore") :
    control("mute", "M", "Mute") + control("solo", "S", "Solo") + control("comment-part", "//", "Comment out")}
    ${control("edit-part", "⋯", "Edit", 'aria-expanded="' + expanded + '"')}
    ${expanded ? detail(source, lane) : ""}
  </div>`;
}

/** One live mix for the draft, with an independent sidebar in each Code split. */
export function createMixer(workspace: HTMLElement, actions: SongActions) {
  const { draft, notify } = actions;
  const rendered = new WeakMap<HTMLElement, string>();
  const muted = new Set<string>(), solo = new Set<string>();
  let last: string | undefined, lanes: Lane[] = [], invalid = false;
  let timer: ReturnType<typeof setTimeout>;
  const off = (id: string) => muted.has(id) || (solo.size > 0 && !solo.has(id));
  let recording: ((id: string, key: TakeControl, value: number) => void) | undefined;
  let baseline: ((id: string, key: TakeControl) => number | null | undefined) | undefined;
  const overrides = new Map<string, number>();
  let currentBar: number | undefined, currentSource = "";

  function read(source: string) {
    if (source === last) return;
    last = source;
    invalid = false;
    try { lanes = editableParts(source); }
    catch { lanes = []; invalid = true; }
  }

  function follow(row: HTMLElement, id: string) {
    for (const input of row.querySelectorAll<HTMLInputElement>(".part-control input")) {
      const key = input.closest<HTMLElement>(".part-control")!.dataset.control as TakeControl;
      const value = overrides.get(id + ":" + key) ?? baseline?.(id, key) ?? undefined;
      if (document.activeElement !== input || input.type !== "number")
        input.value = value === undefined ? input.defaultValue : String(value);
    }
  }

  function paint() {
    clearTimeout(timer);
    const panels = workspace.querySelectorAll<HTMLElement>(".part-mixer:not([hidden])");
    if (panels.length || muted.size || solo.size) read(draft());
    const active = muted.size + solo.size > 0;
    for (const button of workspace.querySelectorAll('[data-action="parts"]')) button.classList.toggle("mix-active", active);
    for (const panel of panels) {
      const updated = rendered.get(panel) !== last;
      rendered.set(panel, last!);
      if (panel.dataset.mode === "sections") {
        const root = panel.querySelector<HTMLElement>(".code-form")!;
        paintSections(root, last!, undefined, actions.editor(panel)?.cursor());
        markSection(root, currentBar, currentSource);
        actions.refreshLaunch();
        continue;
      }
      panel.querySelector<HTMLButtonElement>('[data-action="reset-mix"]')!.disabled = !active;
      panel.querySelector<HTMLButtonElement>('[data-action="add-parts"]')!.disabled = invalid;
      const rows = panel.querySelector<HTMLElement>(".mix-rows")!;
      const count = Math.max(1, Math.ceil(lanes.length / pageSize));
      const page = Math.min(Number(panel.dataset.page || 0), count - 1);
      if (!invalid) panel.dataset.page = String(page);
      const start = page * pageSize;
      const visible = lanes.slice(start, start + pageSize);
      const key = JSON.stringify([invalid, page, count, panel.dataset.expanded, ...visible.map(l => [l.id, l.label, l.disabled])]);
      if (rows.dataset.key !== key || (updated && panel.dataset.expanded)) {
        rows.dataset.key = key;
        rows.innerHTML = visible.map(lane => rowMarkup(lane, panel.dataset.expanded === lane.id, last!)).join("") ||
          '<p>' + (invalid ? "Finish the current code to edit parts." : "No parts yet.") + '</p>';
        panel.querySelector(".mix-pages")?.remove();
        if (count > 1) rows.insertAdjacentHTML("beforebegin", '<div class="mix-pages">' +
          action("mix-prev", "‹", 'aria-label="Previous parts"' + (page ? "" : " disabled")) +
          '<span role="status">' + (page + 1) + ' / ' + count + '</span>' +
          action("mix-next", "›", 'aria-label="Next parts"' + (page + 1 < count ? "" : " disabled")) + '</div>');
      }
      visible.forEach(({ id, disabled }, index) => {
        if (disabled) return;
        const row = rows.children[index];
        if (recording && panel.dataset.expanded === id) follow(row as HTMLElement, id);
        row.classList.toggle("off", off(id));
        row.querySelector('[data-action="mute"]')!.setAttribute("aria-pressed", String(muted.has(id)));
        row.querySelector('[data-action="solo"]')!.setAttribute("aria-pressed", String(solo.has(id)));
      });
    }
  }

  function mode(container: HTMLElement, name: string, toggle = false) {
    const panel = container.querySelector<HTMLElement>(".part-mixer")!;
    if (panel.dataset.mode !== name) rendered.delete(panel);
    panel.hidden = toggle && !panel.hidden && panel.dataset.mode === name;
    panel.dataset.mode = name;
    panel.querySelector<HTMLElement>(".part-listing")!.hidden = name !== "parts";
    panel.querySelector<HTMLElement>(".code-form")!.hidden = name !== "sections";
    for (const button of container.querySelectorAll<HTMLElement>('.editor-heading [aria-expanded]'))
      button.setAttribute("aria-expanded", String(!panel.hidden && button.dataset.action === name));
    return panel;
  }

  function manage(el: HTMLElement, id: string, source: string, name: string) {
    const op = name === "comment-part" ? "comment" : name === "restore-part" ? "restore" :
      name === "remove-part" ? "remove" : "duplicate";
    const result = editPart(source, id, op);
    reviewEdit(el, source, result, actions.draft, () => {
      actions.mutate(el, source, result, "Before part edit");
      if (op === "remove") {
        const panel = el.closest<HTMLElement>(".part-mixer");
        if (panel) panel.dataset.expanded = "";
        notify("Part removed. Ctrl+Z to undo.");
      }
      paint();
    });
  }

  function handle(el: HTMLElement) {
    const panel = el.closest<HTMLElement>(".part-mixer");
    if (!panel) return false;
    const source = draft();
    if (el.dataset.action === "reset-mix") return false;
    if (rendered.get(panel) !== source) {
      paint();
      notify("Draft changed. Choose the part or section again.");
      return true;
    }
    const name = el.dataset.action;
    if (panel.dataset.mode === "sections") {
      const done = sectionAction(el, source, actions);
      if (done) paint();
      return done;
    }
    const id = el.dataset.subject ?? el.closest<HTMLElement>(".mix-edit")?.dataset.subject;
    const lane = lanes.find(l => l.id === id);
    if (!lane) return false;
    if (name === "edit-part") {
      panel.dataset.expanded = panel.dataset.expanded === lane.id ? "" : lane.id;
      paint();
      const row = panel.querySelector<HTMLElement>('[data-action="edit-part"][data-subject="' + CSS.escape(lane.id) + '"]');
      row?.focus({ preventScroll: true });
      row?.closest(".mix-row")?.scrollIntoView({ block: "nearest" });
    } else if (name && ["comment-part", "restore-part", "duplicate-part", "remove-part"].includes(name)) {
      manage(el, lane.id, source, name);
    } else if (controlEdit(el, lane, source, actions)) {
      paint();
    } else return false;
    return true;
  }
  function command(el: HTMLElement) {
    try { return handle(el); }
    catch (error) {
      notify(error instanceof SyntaxError ? "Finish the current code first." : (error as Error).message);
      const panel = el.closest<HTMLElement>(".part-mixer");
      if (panel) rendered.delete(panel);
      paint();
      return true;
    }
  }
  // During a performance, existing effect sliders write the same lane as the recording strip.
  function perform(el: HTMLElement) {
    if (!recording || !(el instanceof HTMLInputElement)) return false;
    const id = el.closest<HTMLElement>(".mix-edit")?.dataset.subject;
    const key = el.closest<HTMLElement>(".part-control")?.dataset.control as TakeControl;
    if (!id || !takeKeys.includes(key)) return false;
    if (Number.isFinite(el.valueAsNumber) && el.validity.valid) recording(id, key, el.valueAsNumber);
    return true;
  }
  workspace.addEventListener("input", e => {
    const el = e.target;
    if (el instanceof HTMLInputElement && el.closest(".part-control")) {
      previewKnob(el);
      if (el.type === "range") perform(el);
    }
  });
  workspace.addEventListener("change", e => {
    const el = e.target;
    if (el instanceof HTMLElement && el.closest(".mix-edit, .code-form") && !perform(el)) command(el);
  });
  workspace.addEventListener("keydown", e => {
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement && e.target.closest(".part-mixer"))) return;
    e.preventDefault();
    e.stopPropagation();
    e.target.blur();
  });

  return {
    paint, command,
    followControls() {
      if (!baseline) return;
      for (const row of workspace.querySelectorAll<HTMLElement>(".part-mixer:not([hidden]) .mix-edit"))
        if (row.dataset.subject) follow(row, row.dataset.subject);
    },
    recordControls(handler?: typeof recording, original?: typeof baseline) {
      baseline = original;
      recording = handler;
      overrides.clear();
      if (!handler) {
        for (const panel of workspace.querySelectorAll<HTMLElement>(".part-mixer")) rendered.delete(panel);
        paint();
      }
    },
    showControl(id: string, key: TakeControl, value: number | null) {
      if (value === null) overrides.delete(id + ":" + key);
      else overrides.set(id + ":" + key, value);
      for (const row of workspace.querySelectorAll<HTMLElement>(".mix-edit"))
        if (row.dataset.subject === id) follow(row, id);
    },
    showBar(bar: number | undefined, source: string) {
      if (currentBar === bar && currentSource === source) return;
      currentBar = bar;
      currentSource = source;
      for (const root of workspace.querySelectorAll<HTMLElement>(".part-mixer:not([hidden]) .code-form:not([hidden])"))
        markSection(root, bar, source);
    },
    atCursor(container: HTMLElement, comment: boolean) {
      const editor = actions.editor(container);
      if (!editor) return;
      read(draft());
      const lane = atCursor(draft(), lanes, editor.cursor());
      if (lane && comment) {
        try { manage(container, lane.id, draft(), lane.disabled ? "restore-part" : "comment-part"); }
        catch (error) { notify((error as Error).message); }
        return;
      }
      const panel = mode(container, "parts");
      if (lane) {
        panel.dataset.page = String(Math.floor(lanes.indexOf(lane) / pageSize));
        panel.dataset.expanded = lane.id;
      }
      paint();
      if (!lane) {
        if (comment) notify("Place the cursor on a part or choose // beside its name.");
        panel.querySelector<HTMLElement>('[data-action="add-parts"]')?.focus();
      } else {
        panel.querySelector<HTMLElement>('.mix-edit button')?.focus();
        panel.querySelector(".mix-edit")?.scrollIntoView({ block: "nearest" });
      }
    },
    page(button: HTMLElement, step: number) {
      const panel = button.closest<HTMLElement>(".part-mixer")!;
      panel.dataset.page = String(Math.max(0, Number(panel.dataset.page) + step));
      paint();
      panel.querySelector(".mix-rows")!.scrollTop = 0;
      const same = panel.querySelector<HTMLButtonElement>('[data-action="' + button.dataset.action + '"]:enabled');
      (same ?? panel.querySelector<HTMLElement>(".mix-pages button:enabled"))?.focus();
    },
    schedule() {
      clearTimeout(timer);
      timer = setTimeout(paint, 120);
    },
    togglePanel(button: HTMLElement) {
      mode(button.closest<HTMLElement>(".pane-body")!, button.dataset.action!, true);
      paint();
    },
    setMix(next: { mute: string[]; solo: string[] }) {
      if (muted.size === next.mute.length && solo.size === next.solo.length &&
          next.mute.every(id => muted.has(id)) && next.solo.every(id => solo.has(id))) return;
      muted.clear();
      solo.clear();
      next.mute.forEach(id => muted.add(id));
      next.solo.forEach(id => solo.add(id));
      paint();
    },
    reset() { muted.clear(); solo.clear(); paint(); },
    find(id: string) { read(draft()); return lanes.find(l => l.id === id); },
    toggle(mode: "mute" | "solo", id: string) {
      read(draft());
      if (!lanes.some(lane => !lane.disabled && lane.id === id)) return;
      const [set, other] = mode === "mute" ? [muted, solo] : [solo, muted];
      if (!set.delete(id)) { other.delete(id); set.add(id); }
      paint();
    },
    snapshot() {
      read(draft());
      const valid = new Set(lanes.filter(l => !l.disabled).map(l => l.id));
      return { mute: [...muted].filter(id => valid.has(id)), solo: [...solo].filter(id => valid.has(id)) };
    },
    blocked(source: string, submitting = false) {
      if (!muted.size && !solo.size) return [];
      read(draft());
      // Editing a name must not hide Reset while an older revision is still muted.
      if (submitting && source === last && !invalid) {
        const ids = new Set(lanes.filter(l => !l.disabled).map(lane => lane.id));
        for (const set of [muted, solo]) for (const id of set) if (!ids.has(id)) set.delete(id);
        paint();
      }
      // Apply shared IDs to the playing revision without evaluating pending edits.
      let playing = lanes.filter(lane => !lane.disabled);
      if (source !== last) {
        try { playing = songLanes(source); } catch { return []; }
      }
      // Stale solo IDs still apply to the live revision, but should never silence a draft export.
      const hasSolo = solo.size && playing.some(lane => solo.has(lane.id));
      return playing.filter(({ id }) => muted.has(id) || (hasSolo && !solo.has(id))).map(lane => lane.id);
    },
  };
}
