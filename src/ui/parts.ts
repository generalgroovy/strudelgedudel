import { songLanes, type Lane } from "../lib/parts";
import { action, esc } from "./views";

/** One session mix for the shared draft. Each split chooses whether to show it. */
export function createMixer(workspace: HTMLElement, draft: () => string) {
  const muted = new Set<string>(), solo = new Set<string>();
  let last: string | undefined, lanes: Lane[] = [], invalid = false;
  let timer: ReturnType<typeof setTimeout>;
  const off = (id: string) => muted.has(id) || (solo.size > 0 && !solo.has(id));

  function read(source: string) {
    if (source === last) return;
    last = source;
    invalid = false;
    try { lanes = songLanes(source); }
    catch { lanes = []; invalid = true; return; }
    const ids = new Set(lanes.map(lane => lane.id));
    for (const set of [muted, solo]) for (const id of set) if (!ids.has(id)) set.delete(id);
  }

  function paint() {
    clearTimeout(timer);
    const panels = workspace.querySelectorAll<HTMLElement>(".part-mixer:not([hidden])");
    if (panels.length || muted.size || solo.size) read(draft());
    const active = muted.size + solo.size > 0;
    for (const button of workspace.querySelectorAll('[data-action="parts"]')) button.classList.toggle("mix-active", active);
    for (const panel of panels) {
      panel.querySelector<HTMLButtonElement>('[data-action="reset-mix"]')!.disabled = !active;
      panel.querySelector<HTMLButtonElement>('[data-action="add-parts"]')!.disabled = invalid;
      const rows = panel.querySelector<HTMLElement>(".mix-rows")!;
      const key = JSON.stringify([invalid, ...lanes.map(lane => lane.id)]);
      if (rows.dataset.key !== key) {
        rows.dataset.key = key;
        rows.innerHTML = lanes.map(({ id, label }) => {
          const attr = 'data-subject="' + esc(id) + '"';
          const control = (name: string) => action(name.toLowerCase(), name[0],
            attr + ' title="' + name + ' ' + esc(label) + '" aria-label="' + name + ' ' + esc(label) + '"');
          return '<div class="mix-row">' +
            action("go-part", esc(label), attr + ' title="Go to ' + esc(label) + '"') +
            control("Mute") + control("Solo") + '</div>';
        }).join("") || '<p>' + (invalid ? "Finish the current code to edit parts." : "No parts yet.") + '</p>';
      }
      lanes.forEach(({ id }, index) => {
        const row = rows.children[index];
        row.classList.toggle("off", off(id));
        row.querySelector('[data-action="mute"]')!.setAttribute("aria-pressed", String(muted.has(id)));
        row.querySelector('[data-action="solo"]')!.setAttribute("aria-pressed", String(solo.has(id)));
      });
    }
  }

  return {
    paint,
    schedule() {
      clearTimeout(timer);
      timer = setTimeout(paint, 120);
    },
    togglePanel(button: HTMLElement) {
      const panel = button.closest(".pane-body")!.querySelector<HTMLElement>(".part-mixer")!;
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded", String(!panel.hidden));
      paint();
    },
    reset() { muted.clear(); solo.clear(); paint(); },
    find(id: string) { read(draft()); return lanes.find(l => l.id === id); },
    toggle(mode: "mute" | "solo", id: string) {
      read(draft());
      if (!lanes.some(lane => lane.id === id)) return;
      const [set, other] = mode === "mute" ? [muted, solo] : [solo, muted];
      if (!set.delete(id)) { other.delete(id); set.add(id); }
      paint();
    },
    blocked(source: string) {
      if (!muted.size && !solo.size) return [];
      read(draft());
      // Apply shared IDs to the playing revision without evaluating pending edits.
      const playing = source === last ? lanes : songLanes(source);
      return playing.filter(lane => off(lane.id)).map(lane => lane.id);
    },
  };
}
