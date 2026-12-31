import { songLanes, type Lane } from "../lib/parts";
import { action, esc } from "./views";

const pageSize = 64;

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
      // Only materialize the current page. Each split keeps its own position.
      const count = Math.max(1, Math.ceil(lanes.length / pageSize));
      const page = Math.min(Number(panel.dataset.page || 0), count - 1);
      if (!invalid) panel.dataset.page = String(page);
      const start = page * pageSize;
      const visible = lanes.slice(start, start + pageSize);
      const key = JSON.stringify([invalid, page, count, ...visible.map(l => [l.id, l.label])]);
      if (rows.dataset.key !== key) {
        rows.dataset.key = key;
        rows.innerHTML = visible.map(({ id, label }) => {
          const attr = 'data-subject="' + esc(id) + '"';
          const control = (name: string) => action(name.toLowerCase(), name[0],
            attr + ' title="' + name + ' ' + esc(label) + '" aria-label="' + name + ' ' + esc(label) + '"');
          return '<div class="mix-row">' +
            action("go-part", esc(label), attr + ' title="Go to ' + esc(label) + '"') +
            control("Mute") + control("Solo") + '</div>';
        }).join("") || '<p>' + (invalid ? "Finish the current code to edit parts." : "No parts yet.") + '</p>';
        panel.querySelector(".mix-pages")?.remove();
        if (count > 1) rows.insertAdjacentHTML("beforebegin", '<div class="mix-pages">' +
          action("mix-prev", "‹", 'aria-label="Previous parts"' + (page ? "" : " disabled")) +
          '<span role="status">' + (page + 1) + ' / ' + count + '</span>' +
          action("mix-next", "›", 'aria-label="Next parts"' + (page + 1 < count ? "" : " disabled")) + '</div>');
      }
      visible.forEach(({ id }, index) => {
        const row = rows.children[index];
        row.classList.toggle("off", off(id));
        row.querySelector('[data-action="mute"]')!.setAttribute("aria-pressed", String(muted.has(id)));
        row.querySelector('[data-action="solo"]')!.setAttribute("aria-pressed", String(solo.has(id)));
      });
    }
  }

  return {
    paint,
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
    blocked(source: string, submitting = false) {
      if (!muted.size && !solo.size) return [];
      read(draft());
      // Editing a name must not hide Reset while an older revision is still muted.
      if (submitting && source === last && !invalid) {
        const ids = new Set(lanes.map(lane => lane.id));
        for (const set of [muted, solo]) for (const id of set) if (!ids.has(id)) set.delete(id);
        paint();
      }
      // Apply shared IDs to the playing revision without evaluating pending edits.
      let playing = lanes;
      if (source !== last) {
        try { playing = songLanes(source); } catch { return []; }
      }
      return playing.filter(lane => off(lane.id)).map(lane => lane.id);
    },
  };
}
