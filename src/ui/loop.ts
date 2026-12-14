import { DRUMS, canArrangeLoop, drumNames, grooves, pitches, timbres, MAX_BEATS, loopWindow, normalizeLoopView, type Drum, type Loop, type LoopView } from "../lib/loop";
import type { LiveFrame } from "../lib/live";
import { action } from "./views";

const mute = (loop: Loop, voice: keyof Loop["muted"], label: string) => action("loop-mute", label,
  `class="mute-voice" data-voice="${voice}" data-loop-key="mute-${voice}" aria-pressed="${loop.muted[voice]}" title="${loop.muted[voice] ? "Unmute" : "Mute"} ${label}" aria-label="Mute ${label}"`);
function count(i: number, steps: number) {
  const beat = Math.floor(i / steps) + 1, part = i % steps;
  return !part ? "beat " + beat : steps === 2 ? "after beat " + beat : `beat ${beat}, step ${part + 1}`;
}
function drumGrid(loop: Loop, start: number, end: number) {
  const steps = loop.stepsPerBeat, first = start * steps, last = end * steps;
  const indices = Array.from({ length: last - first }, (_, i) => i + first);
  const ticks = indices.map(i => `<span data-tick="${i}" class="${i % (steps * 4) === 0 ? "bar-start" : ""}">${i % steps ? steps === 2 ? "&amp;" : ["", "e", "&amp;", "a"][i % steps] : Math.floor(i / steps) + 1}</span>`).join("");
  const rows = drumNames.map(drum => {
    const cells = indices.map(i => action("loop-hit", '<span aria-hidden="true"></span>',
      `class="drum-pad${i % (steps * 4) === 0 ? " bar-start" : ""}" data-drum="${drum}" data-index="${i}" data-loop-key="${drum}-${i}" data-tick="${i}" tabindex="${drum === "kick" && i === first ? 0 : -1}"
      ${drum === "snare" && i === steps && !loop.drums.snare[i] ? 'data-suggested aria-description="Suggested next hit"' : ""}
      aria-label="${DRUMS[drum].label}, ${count(i, steps)}" aria-pressed="${loop.drums[drum][i]}" title="${DRUMS[drum].label}, ${count(i, steps)}"`)).join("");
    return `<div class="drum-row${loop.muted[drum] ? " muted-row" : ""}" role="group" aria-label="${DRUMS[drum].label}">${mute(loop, drum, DRUMS[drum].label)}${cells}</div>`;
  }).join("");
  return `<div class="loop-grid-scroll"><div class="loop-grid" style="--steps:${indices.length};--pad-min:${indices.length > 32 ? 14 : 24}px" role="group" aria-label="Drum steps" aria-description="Arrow keys choose a pad. Space toggles it. Home and End jump to the loop boundaries."><div class="drum-row tick-labels" aria-hidden="true"><span></span>${ticks}</div>${rows}</div></div>`;
}
export function focusDrumPad(pad: HTMLElement, key: string, seek?: (drum: Drum, step: number) => void): boolean {
  const offsets: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, 0], End: [0, 0] };
  if (!Object.hasOwn(offsets, key)) return false;
  const root = pad.closest<HTMLElement>(".loop-builder")!, total = Number(root.dataset.totalSteps);
  const [dy, dx] = offsets[key];
  const drum = drumNames[Math.max(0, Math.min(drumNames.length - 1, drumNames.indexOf(pad.dataset.drum as Drum) + dy))];
  const step = key === "Home" ? 0 : key === "End" ? total - 1 : Math.max(0, Math.min(total - 1, Number(pad.dataset.index) + dx));
  const target = root.querySelector<HTMLElement>(`[data-loop-key="${drum}-${step}"]`);
  if (target) target.focus(); else seek?.(drum, step);
  return true;
}
function notesGrid(loop: Loop, start: number, end: number) {
  return `<div class="melody-row">${loop.notes.slice(start, end).map((note, offset) => {
    const i = start + offset;
    return `<label data-note-beat="${i}">Beat ${i + 1}<select aria-label="Note on beat ${i + 1}" data-field="loop-note" data-index="${i}" data-loop-key="note-${i}"><option value="~"${note === "~" ? " selected" : ""}>Rest</option>${Array.from({length: 7}, (_, octave) =>
      `<optgroup label="Octave ${octave + 1}">${pitches.filter(p => p.endsWith(String(octave + 1))).map(p => `<option value="${p}"${note === p ? " selected" : ""}>${p.toUpperCase()}</option>`).join("")}</optgroup>`).join("")}</select></label>`;
  }).join("")}</div>`;
}
function editWindow(loop: Loop, start: number, end: number) {
  return `<section class="jam-section"><h2>Drums</h2>${drumGrid(loop, start, end)}</section>
    <section class="jam-section"><div class="jam-section-heading"><h2>Melody</h2>${mute(loop, "melody", "Melody")}</div>${notesGrid(loop, start, end)}</section>`;
}
function overview(loop: Loop) {
  return `<nav class="loop-overview" aria-label="Loop overview"${loop.beats <= 4 ? " hidden" : ""}>${Array.from({length: Math.ceil(loop.beats / 4)}, (_, bar) => {
    const start = bar * 4, end = Math.min(loop.beats, start + 4);
    const hits = drumNames.reduce((sum, d) => sum + loop.drums[d].slice(start * loop.stepsPerBeat, end * loop.stepsPerBeat).filter(Boolean).length, 0) + loop.notes.slice(start, end).filter(n => n !== "~").length;
    const density = Math.round(100 * hits / ((end - start) * (3 * loop.stepsPerBeat + 1)));
    return action("loop-seek", String(start + 1), `data-beat="${start}" data-loop-key="overview-${start}" aria-label="Beats ${start + 1}–${end}" title="Beats ${start + 1}–${end}" style="--density:${density}%"`);
  }).join("")}</nav>`;
}
export function loopView(loop: Loop, prefs: LoopView | undefined, id: string, linked: boolean, canPaste = false): string {
  const view = normalizeLoopView(prefs), range = loopWindow(loop, view, 400);
  const readyToArrange = canArrangeLoop(loop);
  return `<div class="loop-builder" data-linked="${linked}" data-start="${range.start}" data-span="${range.span}" data-total-steps="${loop.beats * loop.stepsPerBeat}">
    ${linked ? "" : `<div class="loop-load"><p>Another draft is active.</p>${action("load-loop", "Load &amp; play loop")}</div>`}
    <div class="loop-length-controls">
      <label>Beats<input type="number" min="4" max="${MAX_BEATS}" step="1" list="lengths-${id}" data-field="loop-beats" data-loop-key="beats" value="${loop.beats}" title="4–512 beats"></label>
      <datalist id="lengths-${id}">${[4,8,16,32,64,128,256,512].map(n => `<option value="${n}"></option>`).join("")}</datalist>
      ${action("loop-double", "×2", 'aria-label="Double loop length" title="Double loop length"')}
      <span class="loop-clock" data-loop-clock>${loop.bpm} BPM</span>
    </div>
    ${loop.storedBeats > loop.beats ? `<p class="help">Beats ${loop.beats + 1}–${loop.storedBeats} kept. Extend to restore.</p>` : ""}
    <p class="loop-cue"><span data-listen-cue${linked ? "" : " hidden"}>Press Play. </span>Click pads to add hits. Click a name to mute.</p>
    <div class="actions groove-actions" role="group" aria-label="Drum grooves">
      ${Object.entries(grooves).map(([key, groove]) => action("loop-groove", groove.label, `data-groove="${key}" data-loop-key="groove-${key}" title="Fill the loop with this groove"`)).join("")}
      ${action("loop-vary", "Vary beat", 'data-loop-key="vary"')}
      ${action("arrange-loop", "Arrange track", `data-loop-key="arrange"${readyToArrange ? "" : " disabled"} title="Load an intro, full section, breakdown and return into Code"`)}
    </div>
    ${readyToArrange ? "" : '<p class="loop-cue">Add a second voice to arrange this loop.</p>'}
    ${overview(loop)}
    <div class="loop-navigation"${loop.beats <= 4 ? " hidden" : ""}>
      ${action("loop-page", "←", 'data-direction="-1" aria-label="Previous beats"')}
      <span data-loop-range></span>
      ${action("loop-page", "→", 'data-direction="1" aria-label="Next beats"')}
      <label>Zoom<select data-loop-view="zoom">${[[0,"Auto"],[4,"4 beats"],[8,"8 beats"],[16,"16 beats"]].map(([n,label]) => `<option value="${n}"${n === view.zoom ? " selected" : ""}>${label}</option>`).join("")}</select></label>
      <label class="loop-check"><input type="checkbox" data-loop-view="follow"${view.follow ? " checked" : ""}> Follow</label>
    </div>
    <div class="loop-window">${editWindow(loop, range.start, range.end)}</div>
    <section class="loop-sound"><label class="melody-sound">Melody sound<select data-field="loop-sound" data-loop-key="sound">${Object.entries(timbres).map(([key, name]) => `<option value="${key}"${loop.sound === key ? " selected" : ""}>${name}</option>`).join("")}</select></label>
      <div class="loop-effects"><label class="loop-check"><input type="checkbox" data-field="loop-reverb" data-loop-key="reverb" ${loop.reverb ? "checked" : ""}> Reverb</label>
      <label class="loop-check"><input type="checkbox" data-field="loop-echo" data-loop-key="echo" ${loop.echo ? "checked" : ""}> Echo</label>
      ${!linked ? `<label>Loop BPM<input type="number" min="30" max="240" data-field="loop-bpm" data-loop-key="bpm" value="${loop.bpm}"></label>` : ""}</div>
    </section>
    <details class="loop-settings-panel" data-disclosure="beat-settings"><summary>Beat settings</summary>
      <div class="loop-length-controls">
        <label>Steps per beat<select data-field="loop-grid" data-loop-key="grid" title="Fewer steps rounds drum hits to the nearest step. Undo restores them.">${[1,2,4].map(n => `<option value="${n}"${n === loop.stepsPerBeat ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>New beats<select data-loop-view="extend"><option value="repeat"${view.extend === "repeat" ? " selected" : ""}>Repeat</option><option value="empty"${view.extend === "empty" ? " selected" : ""}>Empty</option></select></label>
      </div>
      <div class="actions loop-edit-actions">${action("loop-copy", "Copy beats", 'title="Copy the shown beats"')}${action("loop-paste", "Paste beats", `title="Paste at the start of the shown beats"${canPaste ? "" : " disabled"}`)}${action("loop-clear", "Clear beats", 'title="Clear the shown beats. Undo restores them."')}</div>
    </details>
    <details class="loop-mix" data-disclosure="volume"><summary>Volume</summary><div>${[...drumNames, "melody" as const].map(voice => `<label>${voice === "melody" ? "Melody" : DRUMS[voice].label}<input type="range" min="0" max="100" value="${loop.levels[voice]}" data-loop-level="${voice}" data-loop-key="level-${voice}" aria-label="${voice} volume"><output>${loop.levels[voice]}%</output></label>`).join("")}</div></details>
  </div>`;
}

/** The beat ruler follows the scheduler's absolute cycle, including rests and loop wrap. */
export function loopPosition(frame: LiveFrame, loop: Loop) {
  const beats = (frame.bar - 1) * 4 + frame.step / 4;
  return { beat: Math.floor(beats % loop.beats), tick: Math.floor((beats % loop.beats) * loop.stepsPerBeat) };
}
export function paintLoop(root: HTMLElement, frame: LiveFrame | null, playing: boolean, loop: Loop, prefs?: LoopView) {
  const view = normalizeLoopView(prefs), position = frame ? loopPosition(frame, loop) : undefined;
  const current = loopWindow(loop, view, root.clientWidth || 400);
  if (view.follow && position && (position.beat < current.start || position.beat >= current.end) && !root.contains(document.activeElement))
    view.start = Math.floor(position.beat / current.span) * current.span;
  const {start, end, span} = loopWindow(loop, view, root.clientWidth || 400);
  if (Number(root.dataset.start) !== start || Number(root.dataset.span) !== span) {
    root.querySelector(".loop-window")!.innerHTML = editWindow(loop, start, end);
    root.dataset.start = String(start); root.dataset.span = String(span);
  }
  const cue = root.querySelector<HTMLElement>("[data-listen-cue]");
  if (cue) cue.hidden = playing || root.dataset.linked !== "true";
  const clock = root.querySelector<HTMLElement>("[data-loop-clock]")!;
  const text = frame ? `Bar ${frame.bar} · beat ${position!.beat + 1}/${loop.beats}` : `${loop.bpm} BPM`;
  if (clock.textContent !== text) clock.textContent = text;
  root.querySelector("[data-loop-range]")!.textContent = `${start + 1}–${end} of ${loop.beats}`;
  root.querySelector<HTMLButtonElement>('[data-direction="-1"]')!.disabled = start === 0;
  root.querySelector<HTMLButtonElement>('[data-direction="1"]')!.disabled = end === loop.beats;
  for (const button of root.querySelectorAll<HTMLElement>(".loop-overview button")) {
    const beat = Number(button.dataset.beat);
    button.classList.toggle("in-view", beat < end && beat + 4 > start);
    button.classList.toggle("at-tick", !!position && position.beat >= beat && position.beat < beat + 4);
    button.setAttribute("aria-pressed", String(beat < end && beat + 4 > start));
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-tick]")) {
    el.classList.toggle("at-tick", Number(el.dataset.tick) === position?.tick);
    if (!el.dataset.drum) continue;
    const drum = el.dataset.drum as Drum;
    const active = frame?.active.some(hit => {
      const hitTick = Math.round(((hit.cycle * 4) % loop.beats) * loop.stepsPerBeat);
      return hitTick === Number(el.dataset.tick) &&
        (drum === "kick" ? hit.voice === "sine" && hit.label === DRUMS[drum].token : hit.voice === DRUMS[drum].token);
    });
    el.classList.toggle("sounding-pad", !!active);
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-note-beat]"))
    el.classList.toggle("at-tick", Number(el.dataset.noteBeat) === position?.beat);
  return start;
}
