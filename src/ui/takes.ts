import type { createAudioClient } from "../lib/audio";
import type { LiveFrame } from "../lib/live";
import { songLanes } from "../lib/parts";
import { Overdub, type LayerPoint } from "../lib/overdub";
import { attachTake, readTake, takeLanesMatch, type Take, type TakeMix, type TakeSection } from "../lib/take";
import { TakeCapture } from "../lib/take-capture";
import { alternativesFor, keepTake, regionText, readTakes, TAKE_SLOTS, TAKE_STORAGE, type SavedTake } from "../lib/take-store";
import { checkPunch, sliceTake, type Punch } from "../lib/take-comp";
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
  preview(button: HTMLElement, code: string, bpm: number, tick: (frame: LiveFrame | null) => void, region?: Punch): void;
  endPreview(button: HTMLElement): void;
  paint(): void;
  notify(message: string): void;
};

type Session = {
  source: string;
  program: string;
  tempo: number;
  capture: TakeCapture | Overdub;
  previousMix: TakeMix;
  projectTempo: boolean;
  dock: ReturnType<typeof createTakeDock>;
};

export function createTakes(options: Options) {
  const { mixer, audio, storage, notify } = options;
  const root = document.querySelector<HTMLElement>("#take-dock")!;
  const record = document.querySelector<HTMLButtonElement>("#record-take")!;
  const tempo = document.querySelector<HTMLInputElement>(".global-tempo input")!;
  let active: Session | undefined;
  let armed: { draft: string; program: string; region?: Punch; bpm?: number } | undefined;
  let memory: SavedTake[] = [];

  function report(error: unknown) { notify(error instanceof Error ? error.message : "Check the take."); }
  function indicator() {
    const on = !!active || armed !== undefined;
    record.setAttribute("aria-pressed", String(on));
    const title = on ? "Finish recording" : options.draft().includes("\n// @take ") ? "Overdub take" : "Record performance";
    record.setAttribute("aria-label", title);
    record.title = title + " (Ctrl+Shift+R)";
    tempo.disabled = on || !!audio.reference;
    if (audio.reference) {
      tempo.value = String(Number((240 * audio.reference.cps).toFixed(2)));
      tempo.title = "Reference playback · take saves at " + Number(audio.reference.bpm.toFixed(2)) + " BPM";
    } else if (tempo.title) {
      tempo.value = String(options.bpm());
      tempo.title = "";
    }
  }
  function save(item: SavedTake) {
    try {
      keepTake(storage, item);
      memory = memory.filter(r => r.when !== item.when);
    } catch {
      memory = [item, ...memory.filter(r => r.when !== item.when)].slice(0, TAKE_SLOTS);
      notify("Take kept in memory only. Send to Code and export the project.");
    }
  }

  function previous() {
    try {
      const rows = readTakes(storage);
      return [...memory, ...rows.filter(r => !memory.some(m => m.when === r.when))];
    } catch { return memory; }
  }
  function recordRegion(item: SavedTake, draft: string, region: Punch) {
    if (draft !== options.draft()) throw Error("The draft changed. Reopen this take.");
    if (options.busy() || active || armed) throw Error("Wait for playback to start.");
    const take = readTake(item.code)!.take;
    const range = checkPunch(region, take.length);
    // Keep an edited, unsent starting point available even if the pass is
    // interrupted. Never write the audition program into the shared draft.
    if (item.code !== draft) {
      const match = previous().find(row => row.code === item.code);
      // Refresh an older starting pass before adding its replacement so
      // the comparison survives even when the shelf is full.
      save(match ?? { ...item, when: Date.now(), region: range });
    }
    armed = { draft, program: item.code, region: range, bpm: item.bpm };
    indicator();
    if (!audio.evaluate(item.code, item.bpm, true, false, undefined, range)) {
      complete(false);
      throw Error("Could not start recording.");
    }
  }

  function edit(item: SavedTake, attached = false) {
    try {
      const current = options.draft();
      const saved = readTake(item.code);
      if (!saved) throw Error("No take in this draft.");
      const { source, take } = saved;
      const history = previous();
      let canPunch = false;
      try { canPunch = (readTake(current)?.source ?? current) === source; } catch { /* Saved takes still open. */ }
      const lanes = songLanes(source);
      function build(next: Take) {
        const code = attachTake(source, next, saved?.projectTempo);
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
        region: item.region ?? history.find(r => r.code === item.code)?.region,
        alternatives: alternativesFor(item, current, history),
        punch: canPunch ? (next, region) =>
          recordRegion({ ...item, code: build(next) }, current, region) : undefined,
        audition: (button, next, region) => {
          const grid = button.closest("dialog")!.querySelector<HTMLElement>(".take-grid")!;
          const cut = region ? sliceTake(next, region) : next;
          options.preview(button, build(cut), item.bpm, frame => {
            grid.classList.toggle("playing", !!frame);
            if (frame) {
              const cycle = frame.clock?.cycle ?? frame.bar - 1 + frame.step / 16;
              if (region && audio.reference && cycle >= cut.length) return options.endPreview(button);
              const at = (region?.from ?? 0) + cycle % cut.length;
              grid.style.setProperty("--playhead", at * 100 / next.length + "%");
            }
          }, region);
        },
        endPreview: options.endPreview,
        save: (next, region) => {
          const code = build(next);
          save({ ...item, code, region, when: code === item.code ? item.when : Date.now() });
        },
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
    const items = [...memory, ...rows.filter(row => !memory.some(m => m.when === row.when))];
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
      const name = item.label || (item.region ? regionText(item.region) : take.events.find(e => e.type === "section")?.name ?? "Take");
      row.innerHTML = `<button data-open><strong>${esc(name)}</strong> · ${take.length * 4} beats · ${Number(item.bpm.toFixed(2))} BPM
        <small>${esc(date)}${memory.includes(item) ? " · in memory" : ""}</small></button>
        <button data-rename title="Rename take" aria-label="Rename take">Rename</button>
        <button data-delete aria-label="Remove take ${esc(date)}">×</button>`;
      row.querySelector<HTMLElement>("[data-open]")!.onclick = () => { dialog.close(); edit(item); };
      const rename = row.querySelector<HTMLButtonElement>("[data-rename]")!;
      const open = row.querySelector<HTMLButtonElement>("[data-open]")!;
      rename.onclick = () => {
        const input = document.createElement("input");
        input.maxLength = 64;
        input.value = item.label ?? name;
        input.setAttribute("aria-label", "Take name");
        open.replaceWith(input);
        rename.disabled = true;
        const close = (keep: boolean) => {
          if (!input.isConnected) return;
          const label = input.value.trim();
          if (keep && label && label !== name) {
            try {
              if (memory.includes(item)) item.label = label;
              else {
                const rows = readTakes(storage);
                const stored = rows.find(r => r.when === item.when);
                if (!stored) throw Error("Take no longer available.");
                stored.label = label;
                storage.setItem(TAKE_STORAGE, JSON.stringify(rows));
                item.label = label;
              }
              open.querySelector("strong")!.textContent = label;
            } catch { notify("Could not rename the take."); }
          }
          input.onblur = null;
          input.replaceWith(open);
          rename.disabled = false;
        };
        input.onblur = () => close(true);
        input.onkeydown = e => {
          if (e.key !== "Escape" && e.key !== "Enter") return;
          e.preventDefault();
          e.stopPropagation();
          close(e.key === "Enter");
          rename.focus();
        };
        input.select();
      };
      const remove = row.querySelector<HTMLButtonElement>("[data-delete]")!;
      remove.onclick = () => {
        if (remove.textContent === "×") { remove.textContent = "Remove"; return; }
        try {
          if (!invalid) {
            const next = readTakes(storage).filter(entry => entry.when !== item.when);
            storage.setItem(TAKE_STORAGE, JSON.stringify(next));
          }
          memory = memory.filter(row => row.when !== item.when);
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
    if (!active) return;
    const { capture, dock } = active;
    const mix = capture instanceof Overdub ? capture.mix(mixer.snapshot()) : mixer.snapshot();
    if (capture instanceof Overdub) mixer.setMix(mix);
    dock.update(capture.elapsed, capture.count, mix);
  }
  function mixChanged(id?: string) {
    if (active) {
      const current = mixer.snapshot();
      audio.write(active.capture instanceof Overdub ?
        active.capture.touch(id, current) : { type: "mix", ...current });
      refresh();
    } else audio.setMix();
  }
  function begin(program: string, clock?: LiveFrame["clock"], region?: Punch, tempo = options.bpm()) {
    const attached = readTake(program);
    const source = attached?.source ?? program;
    const lanes = songLanes(source);
    const sections = options.sections(program);
    const mix = mixer.snapshot();
    const layer = attached ? new Overdub(attached.take, clock, region) : undefined;
    const capture = layer ?? new TakeCapture(sections, mix, clock, 59900 - source.length);
    if (!audio.record(mix, layer?.origin)) throw Error("Wait for the song to start.");
    const dock = createTakeDock(root, {
      source, lanes, sections, finish, layer, beats: audio.reference?.beats,
      mix(id, mode) { mixer.toggle(mode, id); mixChanged(id); },
      reset() { mixer.reset(); mixChanged(); },
      gesture(id, key, value) {
        audio.write({ type: "control", id, key, value });
        mixer.showControl(id, key, value);
      },
    });
    active = {
      source, program, capture, previousMix: mix, tempo: audio.reference?.bpm ?? tempo, dock,
      projectTempo: !!(audio.reference || attached?.projectTempo),
    };
    mixer.recordControls(dock.write, layer?.value.bind(layer));
    mixer.followControls();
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
    const { tempo, capture, source, dock, projectTempo } = session;
    const until = dock.end;
    dock.destroy();
    if (capture instanceof Overdub) mixer.setMix(session.previousMix);
    mixer.recordControls();
    const take = capture instanceof Overdub
      ? capture.finish(next => attachTake(source, next, projectTempo).length <= 60000) : capture.finish(until);
    if (capture instanceof Overdub && take === capture.base) {
      notify(capture.full ? "No room for this overdub. Shorten Code or thin a gesture." : "No changes. Original take kept.");
      if (review && capture.punch) edit({ code: session.program, bpm: tempo, region: capture.punch, when: Date.now() },
        session.program === options.draft());
      return;
    }
    const region = capture instanceof Overdub ? capture.punch : undefined;
    const when = Date.now();
    // An imported take may have no shelf copy. Preserve the starting version
    // through Send to Code, without consuming a slot on a cancelled pass.
    if (region && session.program === options.draft()) {
      save(previous().find(row => row.code === session.program) ??
        { code: session.program, bpm: options.bpm(), when: when - 1 });
    }
    const item = { code: attachTake(source, take, projectTempo), bpm: tempo, when, region };
    save(item);
    if (capture.full) notify("Take reached its limit. Review the captured passage.");
    else if (!review && !memory.includes(item)) notify("Recorded performance saved in Tools → Takes.");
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
      const attached = readTake(source);
      if (!source.trim()) return notify("Start with a pattern in Code.");
      if (!attached && source.length > 59000) return notify("Shorten Code to make space for the take.");
      // A linked new recording always starts on A. An overdub can punch in
      // while listening to a previous take on its original timeline.
      if (options.playingDraft() && (attached ? !options.clock()?.offset : !audio.reference)) {
        const clock = options.clock();
        if (!clock) return notify("Wait for the first beat or apply edits before recording.");
        begin(source, clock);
      } else {
        armed = { draft: source, program: source };
        indicator();
        if (!options.play()) complete(false);
      }
    } catch (error) { armed = undefined; indicator(); report(error); }
  }
  window.addEventListener("pagehide", () => complete(false));
  indicator();
  return {
    toggle, finish, shelf, editCurrent, mixChanged, indicator,
    control(mode: "mute" | "solo" | "value", value?: number) { active?.dock.control(mode, value); },
    get active() { return !!active || armed !== undefined; },
    get program() { return active?.program ?? armed?.program; },
    beforeSubmit() { if (active) complete(false); },
    interrupted() {
      if (!active && armed === undefined) return;
      complete(false);
      audio.stop();
    },
    transport(playing: boolean, busy: boolean) {
      indicator();
      if (!playing && !busy && (active || armed !== undefined)) complete(false);
      if (armed !== undefined && playing && !busy) {
        const { program, draft, region, bpm } = armed;
        armed = undefined;
        try {
          if (options.draft() === draft) begin(program, undefined, region, bpm);
        } catch (error) { report(error); }
        indicator();
      }
    },
    frame(frame: LiveFrame | null) {
      if (!active || !frame?.clock) return;
      const capture = active.capture;
      const revision = capture instanceof Overdub ? capture.revision : 0;
      capture.advance(frame.clock);
      if (capture instanceof Overdub && capture.revision !== revision) mixer.followControls();
      if (active.capture.full || active.capture.elapsed >= active.dock.end ||
          active.capture instanceof Overdub && active.capture.done) return finish();
      refresh();
    },
    written(point: LayerPoint) { active?.capture.write(point); },
  };
}
