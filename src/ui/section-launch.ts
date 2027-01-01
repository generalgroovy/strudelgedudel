import type { LiveFrame } from "../lib/live";
import { songForm } from "../lib/song-form";
import { readTake, takeSections } from "../lib/take";
import type { Grid, Jump, JumpState } from "../lib/section-clock";
import { action, esc } from "./views";
import "./section-launch.css";

type Section = { name: string; start: number; bars: number };
type Options = {
  draft(): string;
  bundled(source: string): Section[] | undefined;
  send(command: Jump): boolean;
  notify(message: string): void;
};

export function jumpButton(name: string, index: number, full = false) {
  const title = "Jump to " + esc(name);
  return action("jump-section", full ? esc(name) : "▶",
    `data-jump="${index}" aria-label="${title}" title="${title}"`);
}

const controls = `<div class="jump-settings">
  <label>Jump <select data-grid-time aria-label="Jump timing">
    <option value="bar">Next bar</option><option value="beat">Next beat</option>
  </select></label>
  <label title="Repeat the next section you launch"><input type="checkbox" data-loop-jump> Loop</label>
</div>
<div class="jump-status" hidden>
  <span role="status"></span>
  ${action("cancel-jump", "Cancel", 'title="Cancel queued jump"')}
  ${action("return-clock", "Return", 'title="Return to the original song clock"')}
</div>`;

/** One running clock and launch grid shared by the Player, Code splits and controllers.
 * Labels and indexes live in the host. The engine gets only validated numeric times. */
export function createSectionLaunch(workspace: HTMLElement, options: Options) {
  let grid: Grid = "bar", loop = false;
  let previous: string | undefined, sections: Section[] = [], total = 0;
  let frame: LiveFrame | null = null, dirty = false, previousKey = "";
  const mounted = new WeakMap<HTMLElement, string>();
  let parseTimer: ReturnType<typeof setTimeout>;

  function list(source: string): Section[] {
    const bundled = options.bundled(source);
    if (bundled) return bundled;
    try {
      const current = readTake(source);
      if (current) {
        const rows = takeSections(current.take);
        return rows.length <= 64 ? rows : [];
      }
    } catch { return []; }
    const form = songForm(source);
    let start = 0;
    return form.timed === false || form.playingOther ? [] : form.sections.map(s => {
      const row = { name: s.name, start, bars: s.cycles };
      start += s.cycles;
      return row;
    });
  }

  function read() {
    const source = options.draft();
    if (source === previous) return;
    previous = source;
    sections = list(source);
    total = sections.reduce((sum, s) => sum + s.bars, 0);
  }

  function index() {
    if (!frame || !total) return -1;
    const pos = frame.clock ? frame.clock.cycle + frame.clock.offset : frame.bar - 1 + frame.step / 16;
    const bar = Math.max(0, pos) % total;
    return sections.findIndex(s => s.start <= bar && bar < s.start + s.bars);
  }

  function send(command: Jump) {
    if (!options.send(command)) options.notify("Apply edits or wait for playback to start.");
  }

  function jump(i: number) {
    if (dirty) return options.notify("Apply edits before switching sections.");
    const section = sections[i];
    if (!section) return options.notify("Use a song with timed sections.");
    if (frame?.jump?.pending?.start === section.start) return send({ cancel: true });
    send({ grid, to: { start: section.start, bars: section.bars, loop } });
  }

  function status(root: HTMLElement, state: JumpState | undefined) {
    const line = root.querySelector<HTMLElement>(".jump-status")!;
    const pending = state?.pending;
    line.hidden = !state?.shifted && !pending && !dirty;
    if (line.hidden) return;
    const name = (start: number) => sections.find(s => s.start === start)?.name ?? "Section";
    const text = dirty ? "Apply edits to jump" : pending ?
      (pending.start === null ? "Return" : (pending.loop ? "Loop " : "Next · ") + name(pending.start)) +
      " · " + pending.beats + (pending.beats === 1 ? " beat" : " beats") :
      state?.looping !== undefined ? "Looping · " + name(state.looping) : "Jumped · " + (sections[index()]?.name ?? "");
    const label = line.querySelector("span")!;
    if (label.textContent !== text) label.textContent = text;
    label.title = text;
    const cancel = line.querySelector<HTMLButtonElement>('[data-action="cancel-jump"]')!;
    cancel.hidden = !pending;
    cancel.disabled = !!pending?.committed;
    line.querySelector<HTMLElement>('[data-action="return-clock"]')!.hidden = !!pending || !state?.shifted;
  }

  function paint() {
    clearTimeout(parseTimer);
    const roots = workspace.querySelectorAll<HTMLElement>(".player-launch, .part-mixer:not([hidden]) .code-form:not([hidden]) .form-launch");
    if (!roots.length) return;
    read();
    const current = index(), queued = frame?.jump?.pending?.start;
    for (const root of roots) {
      const player = root.classList.contains("player-launch");
      root.hidden = !sections.length;
      if (root.hidden) {
        if (player) root.replaceChildren();
        mounted.delete(root);
        continue;
      }
      if (!mounted.has(root) || (player && mounted.get(root) !== previous)) {
        const pads = player ? '<div class="jump-pads">' + sections.map((s, i) => jumpButton(s.name, i, true)).join("") + '</div>' : "";
        root.innerHTML = controls + pads;
        mounted.set(root, previous!);
      }
      root.querySelector<HTMLSelectElement>("[data-grid-time]")!.value = grid;
      root.querySelector<HTMLInputElement>("[data-loop-jump]")!.checked = loop;
      status(root, frame?.jump);
      const region = player ? root : root.parentElement!;
      for (const pad of region.querySelectorAll<HTMLButtonElement>("[data-jump]")) {
        const i = Number(pad.dataset.jump);
        const waiting = queued !== undefined && sections[i]?.start === queued;
        pad.disabled = dirty;
        pad.classList.toggle("queued", waiting);
        pad.closest(".form-row")?.classList.toggle("queued", waiting);
        pad.setAttribute("aria-current", String(!dirty && current === i));
        pad.title = waiting ? "Cancel queued jump" : (loop ? "Loop " : "Jump to ") + sections[i]?.name;
      }
    }
  }

  workspace.addEventListener("change", event => {
    const el = event.target;
    if (el instanceof HTMLSelectElement && el.hasAttribute("data-grid-time")) grid = el.value === "beat" ? "beat" : "bar";
    else if (el instanceof HTMLInputElement && el.hasAttribute("data-loop-jump")) loop = el.checked;
    else return;
    paint();
  });

  return {
    paint, list,
    update(next: LiveFrame | null, changed: boolean) {
      frame = next;
      dirty = changed;
      const key = JSON.stringify([frame?.bar, index(), frame?.jump, dirty]);
      if (key === previousKey) return;
      previousKey = key;
      if (previous !== options.draft()) {
        clearTimeout(parseTimer);
        parseTimer = setTimeout(paint, 120);
      } else paint();
    },
    command(el: HTMLElement) {
      const action = el.dataset.action;
      if (action === "jump-section") {
        if (previous !== options.draft()) {
          paint();
          options.notify("Draft changed. Choose the section again.");
        } else jump(Number(el.dataset.jump));
      } else if (action === "cancel-jump") send({ cancel: true });
      else if (action === "return-clock") send({ grid, to: null });
      else return false;
      return true;
    },
    step(direction: -1 | 1) {
      if (!frame || dirty) return options.notify("Play the current song to switch sections.");
      read();
      if (!sections.length) return options.notify("Use a song with timed sections.");
      const queued = sections.findIndex(s => s.start === frame?.jump?.pending?.start);
      jump(((queued < 0 ? index() : queued) + direction + sections.length) % sections.length);
    },
    resetClock() { if (frame?.jump) send(frame.jump.pending ? { cancel: true } : { grid, to: null }); },
    edited() {
      if (frame?.jump?.pending && !frame.jump.pending.committed) options.send({ cancel: true });
      clearTimeout(parseTimer);
      parseTimer = setTimeout(paint, 120);
    },
  };
}
