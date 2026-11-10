import { DRUMS, drumNames, drumPhrase, notePhrase, pitches, timbres, type Drum, type Loop } from "../lib/loop";
import type { LiveFrame } from "../lib/live";
import { action, esc } from "./views";

const stages = { drums: "Drums", notes: "Notes", sound: "Sound & save" } as const;
type Stage = keyof typeof stages;
const count = (i: number) => i % 2 ? "after beat " + ((i + 1) / 2) : "beat " + (i / 2 + 1);
const next = (stage: Stage, label: string) => action("loop-stage", label, `data-stage="${stage}" class="loop-next"`);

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
    return `<div class="drum-row" role="group" aria-label="${DRUMS[drum].label}"><b>${DRUMS[drum].label}</b>${cells}</div>`;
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

function phrase(source: string, explanation: string) {
  return `<div class="loop-phrase"><code>${esc(source)}</code><p>${explanation}</p></div>`;
}
function meter(loop: Loop) {
  return `<div class="loop-meter"><span>One bar · four beats</span><span data-loop-clock>${loop.bpm} BPM</span></div>`;
}

export function loopView(loop: Loop, subject: string | undefined, lastDrum: Drum, linked: boolean): string {
  const stage: Stage = subject && Object.hasOwn(stages, subject) ? subject as Stage : "drums";
  const steps = Object.entries(stages).map(([key, label]) => action("loop-stage", label,
    `data-stage="${key}" data-loop-key="stage-${key}"${stage === key ? ' aria-current="step"' : ""}`)).join("");
  let content: string;
  if (stage === "drums") {
    const suggested = suggestHit(loop);
    const hint = suggested?.cue || "Click a filled pad to remove a hit, or add some notes.";
    content = `<h2>Make a drum beat</h2><p class="loop-cue"><span data-listen-cue${linked ? "" : " hidden"}>Press Play. </span>${hint}</p>
      ${meter(loop)}${drumGrid(loop, suggested)}
      ${phrase(drumPhrase(loop, lastDrum), `${DRUMS[lastDrum].label} has eight steps. Each <code>~</code> leaves a step quiet.`)}
      ${next("notes", "Add notes →")}`;
  } else if (stage === "notes") {
    const hasNotes = loop.notes.some(note => note !== "~");
    content = `<h2>Add a melody</h2><p class="loop-cue">${hasNotes ? "Change a pitch or choose Rest to leave a beat quiet." : "Choose C4 on beat 1, then G4 on beat 3."}</p>
      ${meter(loop)}${notesGrid(loop)}
      ${phrase(notePhrase(loop), `One note per beat. <code>note()</code> sets its pitch.`)}
      ${next("sound", "Shape the sound →")}`;
  } else {
    content = `<h2>Shape the sound</h2><p class="loop-cue">Change the tempo, or switch reverb on to hear a tail after each hit.</p>
      <div class="loop-settings"><label>Tempo (BPM)<input type="number" min="30" max="240" step="1" data-field="loop-bpm" data-loop-key="bpm" value="${loop.bpm}"></label>
      <label>Melody sound<select data-field="loop-sound" data-loop-key="sound">${Object.entries(timbres).map(([key, name]) => `<option value="${key}"${loop.sound === key ? " selected" : ""}>${name}</option>`).join("")}</select></label></div>
      ${loop.notes.every(note => note === "~") ? `<p class="loop-melody-hint">${next("notes", "Add a note")} to hear the melody sound.</p>` : ""}
      <label class="loop-check"><input type="checkbox" data-field="loop-reverb" data-loop-key="reverb" ${loop.reverb ? "checked" : ""}> Reverb on the whole loop</label>
      <div class="loop-save"><label>Song name<input data-field="loop-title" maxlength="80" value="${esc(loop.title)}" placeholder="My loop"></label>
      ${action("save-loop", "Save to Songs", 'title="Save a copy of this loop in your song registry"')}</div>`;
  }
  return `<div class="loop-builder" data-linked="${linked}"><nav class="loop-stages" aria-label="Loop building tools">${steps}</nav>
    ${linked ? "" : `<div class="loop-load"><p>Code contains another draft. Load this loop when you’re ready to hear it.</p>${action("load-loop", "Load &amp; play loop")}<small>Undo load returns to your draft.</small></div>`}
    ${content}</div>`;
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
