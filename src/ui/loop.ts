import { DRUMS, drumNames, grooves, pitches, timbres, type Drum, type Loop } from "../lib/loop";
import type { LiveFrame } from "../lib/live";
import { action, esc } from "./views";

const count = (i: number) => i % 2 ? "after beat " + ((i + 1) / 2) : "beat " + (i / 2 + 1);
const mute = (loop: Loop, voice: keyof Loop["muted"], label: string) => action("loop-mute", label,
  `class="mute-voice" data-voice="${voice}" data-loop-key="mute-${voice}" aria-pressed="${loop.muted[voice]}" title="${loop.muted[voice] ? "Unmute" : "Mute"} ${label}" aria-label="Mute ${label}"`);

function suggestHit(loop: Loop): { drum: Drum; index: number; cue: string } | undefined {
  if (!loop.drums.kick.some(Boolean)) return { drum: "kick", index: 0, cue: "Put a kick on beat 1." };
  if (!loop.drums.snare[2]) return { drum: "snare", index: 2, cue: "Click the snare on beat 2." };
  if (!loop.drums.snare[6]) return { drum: "snare", index: 6, cue: "Add another snare on beat 4." };
  if (!loop.drums.hat.some((on, i) => on && i % 2 === 1)) return { drum: "hat", index: 3, cue: "Put a hi-hat on the & after beat 2." };
}
function drumGrid(loop: Loop, suggested: ReturnType<typeof suggestHit>) {
  const ticks = Array.from({ length: 8 }, (_, i) => `<span data-tick="${i}">${i % 2 ? "&amp;" : i / 2 + 1}</span>`).join("");
  const rows = drumNames.map(drum => {
    const cells = loop.drums[drum].map((on, i) => action("loop-hit", '<span aria-hidden="true"></span>',
      `class="drum-pad" data-drum="${drum}" data-index="${i}" data-loop-key="${drum}-${i}" data-tick="${i}" tabindex="${drum === "kick" && i === 0 ? 0 : -1}"
      ${suggested?.drum === drum && suggested.index === i ? 'data-suggested aria-description="Suggested next hit"' : ""}
      aria-label="${DRUMS[drum].label}, ${count(i)}" aria-pressed="${on}" title="${DRUMS[drum].label}, ${count(i)}"`)).join("");
    return `<div class="drum-row${loop.muted[drum] ? " muted-row" : ""}" role="group" aria-label="${DRUMS[drum].label}">${mute(loop, drum, DRUMS[drum].label)}${cells}</div>`;
  }).join("");
  return `<div class="loop-grid-scroll"><div class="loop-grid" role="group" aria-label="Drum steps" aria-description="Use arrow keys to choose a pad and Space to toggle it."><div class="drum-row tick-labels" aria-hidden="true"><span></span>${ticks}</div>${rows}</div></div>`;
}

export function focusDrumPad(pad: HTMLElement, key: string): boolean {
  const offsets: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
  if (!Object.hasOwn(offsets, key)) return false;
  const [dy, dx] = offsets[key];
  const row = Math.max(0, Math.min(drumNames.length - 1, drumNames.indexOf(pad.dataset.drum as Drum) + dy));
  const step = Math.max(0, Math.min(7, Number(pad.dataset.index) + dx));
  pad.closest(".loop-grid")?.querySelector<HTMLElement>(`[data-loop-key="${drumNames[row]}-${step}"]`)?.focus();
  return true;
}

function notesGrid(loop: Loop) {
  return `<div class="melody-row">${loop.notes.map((note, i) => `<label data-note-beat="${i}">Beat ${i + 1}
    <select aria-label="Note on beat ${i + 1}" data-field="loop-note" data-index="${i}" data-loop-key="note-${i}">${pitches.map(key => `<option value="${key}"${note === key ? " selected" : ""}>${key === "~" ? "Rest" : key.toUpperCase()}</option>`).join("")}</select></label>`).join("")}</div>`;
}

function meter(loop: Loop) {
  return `<div class="loop-meter"><span>One bar · four beats</span><span data-loop-clock>${loop.bpm} BPM</span></div>`;
}

export function loopView(loop: Loop, subject: string | undefined, lastDrum: Drum, linked: boolean): string {
  return `<div class="loop-builder" data-linked="${linked}">
    ${linked ? "" : `<div class="loop-load"><p>Another draft is active.</p>${action("load-loop", "Load &amp; play loop")}</div>`}
    <p class="loop-cue"><span data-listen-cue${linked ? "" : " hidden"}>Press Play. </span>Click pads to change the beat. Click a voice name to mute it.</p>
    <div class="actions groove-actions" role="group" aria-label="Drum grooves">
      ${Object.entries(grooves).map(([key, groove]) => action("loop-groove", groove.label, `data-groove="${key}" data-loop-key="groove-${key}"`)).join("")}
      ${action("loop-vary", "Vary beat", 'data-loop-key="vary"')}
    </div>
    <section class="jam-section"><h2>Drums</h2>${meter(loop)}${drumGrid(loop, suggestHit(loop))}</section>
    <section class="jam-section"><div class="jam-section-heading"><h2>Melody</h2>${mute(loop, "melody", "Melody")}</div>
      ${notesGrid(loop)}
      <label class="melody-sound">Melody sound<select data-field="loop-sound" data-loop-key="sound">${Object.entries(timbres).map(([key, name]) => `<option value="${key}"${loop.sound === key ? " selected" : ""}>${name}</option>`).join("")}</select></label>
    </section>
    <section class="jam-section"><div class="loop-effects">
      <label class="loop-check"><input type="checkbox" data-field="loop-reverb" data-loop-key="reverb" ${loop.reverb ? "checked" : ""}> Reverb</label>
      <label class="loop-check"><input type="checkbox" data-field="loop-echo" data-loop-key="echo" ${loop.echo ? "checked" : ""}> Echo</label>
      ${!linked ? `<label>Loop BPM<input type="number" min="30" max="240" data-field="loop-bpm" data-loop-key="bpm" value="${loop.bpm}"></label>` : ""}
    </div></section>
    <div class="actions">${action("rework-current", "Rework this loop", linked ? "" : "disabled")}${action("open-tool", "Learn", 'data-tool="lessons"')}</div>
  </div>`;
}

export function paintLoop(root: HTMLElement, frame: LiveFrame | null, playing: boolean, bpm: number) {
  const cue = root.querySelector<HTMLElement>("[data-listen-cue]");
  if (cue) cue.hidden = playing || root.dataset.linked !== "true";
  const tick = frame ? Math.floor(frame.step / 2) : -1;
  const beat = frame ? Math.floor(frame.step / 4) : -1;
  const clock = root.querySelector<HTMLElement>("[data-loop-clock]");
  if (clock) {
    const text = frame ? `Bar ${frame.bar} · beat ${beat + 1}` : `${bpm} BPM`;
    if (clock.textContent !== text) clock.textContent = text;
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-tick]")) {
    el.classList.toggle("at-tick", Number(el.dataset.tick) === tick);
    if (!el.dataset.drum) continue;
    const drum = el.dataset.drum as Drum;
    const active = frame?.active.some(hit => {
      const token = DRUMS[drum].token;
      return Math.floor((hit.cycle % 1) * 8) === Number(el.dataset.tick) &&
        (drum === "kick" ? hit.voice === "sine" && hit.label === token : hit.voice === token);
    });
    el.classList.toggle("sounding-pad", !!active);
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-note-beat]")) {
    el.classList.toggle("at-tick", Number(el.dataset.noteBeat) === beat);
  }
}
