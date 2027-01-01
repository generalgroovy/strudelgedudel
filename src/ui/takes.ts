import type { createAudioClient } from "../lib/audio";
import type { LiveFrame } from "../lib/live";
import { songLanes } from "../lib/parts";
import { attachTake, readTake, takeLanesMatch, type Take, type TakeEvent, type TakeSection } from "../lib/take";
import { TakeCapture } from "../lib/take-capture";
import { keepTake, readTakes, TAKE_SLOTS, TAKE_STORAGE, type SavedTake } from "../lib/take-store";
import type { createMixer } from "./parts";
import { createTakeDock } from "./take-dock";
import { openTakeEditor } from "./take-editor";
import { esc } from "./views";
import "./takes.css";

type Options = {
  draft(): string;
  bpm(): number;
  clock(): LiveFrame["clock"];
  playingDraft(): boolean;
  busy(): boolean;
  sections(source: string): TakeSection[];
  mixer: ReturnType<typeof createMixer>;
  audio: ReturnType<typeof createAudioClient>;
  storage: Pick<Storage, "getItem" | "setItem">;
  play(): boolean;
  load(source: string, bpm: number): void;
  preview(button: HTMLElement, code: string, bpm: number, tick: (frame: LiveFrame | null) => void): void;
  endPreview(button: HTMLElement): void;
  paint(): void;
  notify(message: string): void;
};

type Session = {
  source: string;
  tempo: number;
  capture: TakeCapture;
  dock: ReturnType<typeof createTakeDock>;
};

export function createTakes(options: Options) {
  const { mixer, audio, storage, notify } = options;
  const root = document.querySelector<HTMLElement>("#take-dock")!;
  const record = document.querySelector<HTMLButtonElement>("#record-take")!;
  const tempo = document.querySelector<HTMLInputElement>(".global-tempo input")!;
  let active: Session | undefined;
  let armed: string | undefined;
  let memory: SavedTake | undefined;

  function report(error: unknown) { notify(error instanceof Error ? error.message : "Check the take."); }
  function indicator() {
    const on = !!active || armed !== undefined;
    record.setAttribute("aria-pressed", String(on));
    record.setAttribute("aria-label", on ? "Finish recording" : "Record performance");
    record.title = (on ? "Finish recording" : "Record performance") + " (Ctrl+Shift+R)";
    tempo.disabled = on;
  }
  function save(item: SavedTake) {
    try {
      keepTake(storage, item);
      if (item.when === memory?.when) memory = undefined;
    } catch {
      memory = item;
      notify("Take kept in memory only. Send to Code and export the project.");
    }
  }

  function edit(item: SavedTake, attached = false) {
    try {
      const current = options.draft();
      const saved = readTake(item.code);
      if (!saved) throw Error("No take in this draft.");
      const { source, take } = saved;
      const lanes = songLanes(source);
      function build(next: Take) {
        const code = attachTake(source, next);
        if (!takeLanesMatch(next, lanes)) throw Error("Check part names in the mix and controls.");
        if (code.length > 60000) throw Error("Shorten the take to fit in Code.");
        return code;
      }
      function load(code: string) {
        if (current !== options.draft()) throw Error("The draft changed. Reopen this take.");
        options.load(code, item.bpm);
      }
      openTakeEditor({
        take, lanes, sections: options.sections(source),
        audition: (button, next) => {
          const grid = button.closest("dialog")!.querySelector<HTMLElement>(".take-grid")!;
          options.preview(button, build(next), item.bpm, frame => {
            grid.classList.toggle("playing", !!frame);
            if (frame) {
              const cycle = frame.clock?.cycle ?? frame.bar - 1 + frame.step / 16;
              grid.style.setProperty("--playhead", (cycle % next.length) * 100 / next.length + "%");
            }
          });
        },
        endPreview: options.endPreview,
        save: next => save({ ...item, code: build(next) }),
        apply: next => load(build(next)),
        remove: attached ? () => load(source) : undefined,
      });
    } catch (error) { report(error); }
  }

  function shelf() {
    if (active || armed !== undefined) return finish();
    const dialog = document.createElement("dialog");
    dialog.className = "takes";
    dialog.setAttribute("aria-label", "Takes");
    const rows: SavedTake[] = [];
    let invalid = false;
    try { rows.push(...readTakes(storage)); } catch { invalid = true; }
    const items = memory ? [memory, ...rows.filter(r => r.when !== memory!.when)] : rows;
    let inCode = false;
    try { inCode = !!readTake(options.draft()); } catch (error) { report(error); }
    dialog.innerHTML = `<header><h2>Takes</h2><button data-close>Close</button></header>
      ${inCode ? '<button data-edit-current class="primary">Edit take in Code</button>' : ""}
      <p>${invalid ? "Could not read local takes." : items.length ? "Last " + TAKE_SLOTS + " on this device" : "Press ● to record a performance."}</p>`;
    dialog.querySelector<HTMLElement>("[data-close]")!.onclick = () => dialog.close();
    const current = dialog.querySelector<HTMLElement>("[data-edit-current]");
    if (current) current.onclick = () => { dialog.close(); editCurrent(); };
    for (const item of items) {
      const take = readTake(item.code)!.take;
      const row = document.createElement("div");
      const date = new Date(item.when).toLocaleString();
      const name = take.events.find(e => e.type === "section")?.name ?? "Take";
      row.innerHTML = `<button data-open><strong>${esc(name)}</strong> · ${take.length * 4} beats · ${item.bpm} BPM
        <small>${esc(date)}${memory === item ? " · in memory" : ""}</small></button>
        <button data-delete aria-label="Remove take ${esc(date)}">×</button>`;
      row.querySelector<HTMLElement>("[data-open]")!.onclick = () => { dialog.close(); edit(item); };
      const remove = row.querySelector<HTMLButtonElement>("[data-delete]")!;
      remove.onclick = () => {
        if (remove.textContent === "×") { remove.textContent = "Remove"; return; }
        try {
          if (!invalid) {
            const next = readTakes(storage).filter(entry => entry.when !== item.when);
            storage.setItem(TAKE_STORAGE, JSON.stringify(next));
          }
          if (memory === item) memory = undefined;
          row.remove();
        } catch { notify("Could not remove the saved take."); }
      };
      dialog.append(row);
    }
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }
  function editCurrent() { edit({ code: options.draft(), bpm: options.bpm(), when: Date.now() }, true); }

  function refresh() {
    if (active) active.dock.update(active.capture.elapsed, active.capture.count, mixer.snapshot());
  }
  function mixChanged() {
    if (active) {
      audio.write({ type: "mix", ...mixer.snapshot() });
      refresh();
    } else audio.setMix();
  }
  function begin(source: string, clock?: LiveFrame["clock"]) {
    const lanes = songLanes(source);
    const sections = options.sections(source);
    const mix = mixer.snapshot();
    const capture = new TakeCapture(sections, mix, clock, 59900 - source.length);
    if (!audio.record(mix)) throw Error("Wait for the song to start.");
    const dock = createTakeDock(root, {
      source, lanes, sections, finish,
      mix(id, mode) { mixer.toggle(mode, id); mixChanged(); },
      reset() { mixer.reset(); mixChanged(); },
      gesture(id, key, value) {
        audio.write({ type: "control", id, key, value });
        mixer.showControl(id, key, value);
      },
    });
    active = { source, capture, tempo: options.bpm(), dock };
    mixer.recordControls(dock.write);
    indicator();
    refresh();
    options.paint();
  }
  function complete(review: boolean) {
    const session = active;
    active = undefined;
    armed = undefined;
    indicator();
    if (!session) return;
    session.dock.destroy();
    mixer.recordControls();
    const { tempo, capture, source } = session;
    const item = { code: attachTake(source, capture.finish()), bpm: tempo, when: Date.now() };
    save(item);
    if (capture.full) notify("Take reached its limit. Review the captured passage.");
    else if (!review && memory !== item) notify("Recorded performance saved in Tools → Takes.");
    if (review) edit(item);
  }
  function finish() {
    if (!active && armed === undefined) return;
    complete(true);
    audio.stop();
  }
  function toggle() {
    if (active || armed !== undefined) return finish();
    if (options.busy()) return notify("Wait for playback to start.");
    const source = options.draft();
    try {
      if (readTake(source)) {
        notify("Detach this take before recording another.");
        return editCurrent();
      }
      if (!source.trim()) return notify("Start with a pattern in Code.");
      if (source.length > 59000) return notify("Shorten Code to make space for the take.");
      if (options.playingDraft()) {
        const clock = options.clock();
        if (!clock) return notify("Wait for the first beat or apply edits before recording.");
        begin(source, clock);
      } else {
        armed = source;
        indicator();
        if (!options.play()) complete(false);
      }
    } catch (error) { armed = undefined; indicator(); report(error); }
  }
  window.addEventListener("pagehide", () => complete(false));
  return {
    toggle, finish, shelf, editCurrent, mixChanged,
    control(mode: "mute" | "solo" | "value", value?: number) { active?.dock.control(mode, value); },
    get active() { return !!active || armed !== undefined; },
    beforeSubmit() { if (active) complete(false); },
    interrupted() {
      if (!active && armed === undefined) return;
      complete(false);
      audio.stop();
    },
    transport(playing: boolean, busy: boolean) {
      if (!playing && !busy && (active || armed !== undefined)) complete(false);
      if (armed !== undefined && playing && !busy) {
        const source = armed;
        armed = undefined;
        try {
          if (options.draft() === source) begin(source);
        } catch (error) { report(error); }
        indicator();
      }
    },
    frame(frame: LiveFrame | null) {
      if (!active || !frame?.clock) return;
      active.capture.advance(frame.clock);
      if (active.capture.full) return finish();
      refresh();
    },
    written(point: TakeEvent) { active?.capture.write(point); },
  };
}
