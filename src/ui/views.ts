import { functions } from "../data/catalog";
import { lessons } from "../data/lessons";
import { extensionCards } from "../lib/extensions";
import {
  presets,
  SOUND_OPTIONS,
  type Song,
  type Track,
  type Section,
} from "../lib/song";
import type { Panel } from "../lib/workspace";

export const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export const sourceUrl = "https://github.com/generalgroovy/strudel-atlas-handoff";
export const action = (name: string, label: string, attrs = "") =>
  `<button data-action="${name}" ${attrs}>${label}</button>`;
const link = (url: string, label: string) =>
  `<a href="${esc(url)}" target="_blank" rel="noreferrer">${label} ↗</a>`;
const pre = (code: string) =>
  `<pre class="example"><code>${esc(code)}</code></pre>`;
const beside = (view: string, subject: string, label = "Open beside") =>
  action(
    "open-beside",
    label,
    `data-view="${view}" data-subject="${esc(subject)}"`,
  );
export const categories = [
  "All categories",
  ...new Set(functions.map((f) => f.category)),
  "Atlas extensions",
];

export function catalogResults(p: Panel) {
  const query = (p.query || "").trim().toLowerCase(),
    category = p.category || categories[0];
  const matches = functions.filter(
    (f) =>
      (category === categories[0] || category === f.category) &&
      `${f.name} ${f.summary} ${f.category} ${f.tags.join(" ")}`
        .toLowerCase()
        .includes(query),
  );
  const extensions =
    category === categories[0] || category === "Atlas extensions"
      ? extensionCards.filter((f) =>
          `${f.name} ${f.description}`.toLowerCase().includes(query),
        )
      : [];
  const row = (id: string, name: string, description: string, group: string) =>
    `<article class="function-row"><div class="row-heading">${action("read-function", `<code>${esc(name)}</code>`, `class="text-button" data-subject="${esc(id)}"`)}<span class="muted">${esc(group)}</span></div><p>${esc(description)}</p><div class="row-actions">${beside("detail", id)}${action("load-function", "Load code", `data-subject="${esc(id)}"`)}</div></article>`;
  return (
    matches.map((f) => row(f.id, f.name, f.summary, f.category)).join("") +
      extensions
        .map((f) =>
          row(`extension:${f.id}`, f.name, f.description, "Atlas extension"),
        )
        .join("") || "<p>No matches. Change the search or category.</p>"
  );
}
export function catalogView(p: Panel) {
  return `<div class="catalog-filters"><label>Search functions<input type="search" data-field="search" value="${esc(p.query || "")}" placeholder="Name, effect, or technique"></label><label>Category<select data-field="category">${categories.map((c) => `<option ${c === (p.category || categories[0]) ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label></div><p class="help">Select a name to read its reference. Open beside keeps both visible. Load code replaces the shared draft.</p><div class="catalog-results">${catalogResults(p)}</div>`;
}
export function functionCode(subject?: string) {
  return subject?.startsWith("extension:")
    ? extensionCards.find((x) => x.id === subject.slice(10))?.code
    : functions.find((f) => f.id === subject)?.example;
}
export function detailView(p: Panel) {
  const x = p.subject?.startsWith("extension:")
    ? extensionCards.find((x) => x.id === p.subject!.slice(10))
    : undefined;
  if (x)
    return `<h2>${esc(x.name)}</h2><p class="muted">Atlas extension · supplied by this app</p><code class="signature">${esc(x.signature)}</code><p>${esc(x.description)}</p>${pre(x.code)}<div class="actions">${action("load-function", "Load code", `data-subject="extension:${x.id}"`)}${beside("detail", `extension:${x.id}`, "Compare in another pane")}</div><p class="help">The helper definitions are included when you export code or load the official Strudel pane.</p>${link(x.source, "Underlying Strudel API")}`;
  const f = functions.find((f) => f.id === p.subject) || functions[0];
  return `<h2>${esc(f.name)}</h2><p class="muted">${esc(f.category)} · ${esc(f.level)}</p><code class="signature">${esc(f.signature)}</code><p>${esc(f.explanation)}</p>${pre(f.example)}<div class="actions">${action("load-function", "Load code", `data-subject="${f.id}"`)}${beside("detail", f.id, "Compare in another pane")}</div><h3>Experiment</h3><p>${esc(f.challenge)}</p><h3>Related functions</h3><div class="actions">${f.related
    .map((r) => {
      const target = functions.find(
        (f) => f.id === r || f.name === r || f.name === `.${r}`,
      );
      return target
        ? action("read-here", esc(r), `data-subject="${target.id}"`)
        : "";
    })
    .join("")}</div><p>${link(f.docs, "Official reference")}</p>`;
}
export function editorView(bpm: number) {
  return `<div class="editor-heading"><span>Pattern code</span><label class="check"><input type="checkbox" data-field="follow"> Follow playback</label></div>
    <div class="editor-mount"></div>
    <aside class="compile-problem" aria-label="Compilation error" hidden><div><strong data-error-location></strong> <span data-error-message></span></div>
      ${action("go-to-error", "Go to error", "hidden")}<details hidden><summary>Compiler details</summary><code data-error-detail></code></details></aside>
    <div class="editor-foot"><span class="draft-state"></span><span>Ctrl+Space · Suggestions &nbsp; Ctrl+Enter · Play / apply edits</span></div>
    <div class="editor-secondary">${action("suggest-code", "Suggest code", 'title="Show suggestions at the cursor (Ctrl+Space)"')}${action("find-code", "Find / replace", 'title="Find or replace text in this editor (Ctrl+F)"')}${action("inspect", "Inspect events", 'title="Stop playback and show the first four cycles"')}<label class="inline-field" title="The pattern can set its own tempo">Default BPM <input aria-label="Default tempo in beats per minute" data-field="bpm" type="number" min="30" max="240" value="${bpm}"></label></div>
    <details class="editor-tools"><summary>Draft tools &amp; snapshots</summary><p>Type a name or a dot to see suggestions. Ctrl+Space opens the list. Use ↑ and ↓ to choose, then Enter to insert. Try <code>bassline</code> for a playable snippet and Tab through its fields.</p><p>Hover over a function for help. Gutter arrows fold long calls. Ctrl+D selects the next matching word for editing. Double-click inside quotes to select a phrase, or type an opening bracket around a selection. Ctrl+/ toggles a line comment.</p><div class="actions">${action("line-code", "Go to line…")}${action("definition-code", "Go to definition", 'title="Jump to a declaration in this draft (F12)"')}${action("back-code", "Jump back", 'title="Return from Go to definition (Alt+Left)"')}${action("save-new-song", "Save draft as song")}${action("snapshot", "Save snapshot")}${action("export-code", "Export .strudel")}${beside("events", "", "Open events beside")}${beside("repl", "", "Open official Strudel")}</div><div class="snapshots actions"></div></details>`;
}
export function lessonState(p: Panel) {
  const [id, index] = (p.subject || "").split(":");
  const lesson = lessons.find((l) => l.id === id) || lessons[0];
  const stepIndex = Math.max(
    0,
    Math.min(lesson.steps.length - 1, Number(index) || 0),
  );
  return { lesson, stepIndex, step: lesson.steps[stepIndex] };
}
export function lessonView(p: Panel, completed: string[]) {
  const { lesson: l, stepIndex: i, step } = lessonState(p);
  return `<label>Lesson<select data-field="lesson">${lessons.map((l2) => `<option value="${l2.id}" ${l2.id === l.id ? "selected" : ""}>${esc(l2.title)}${completed.includes(l2.id) ? " · completed" : ""}</option>`).join("")}</select></label><p class="help">${esc(l.subtitle)}</p><nav class="step-nav" aria-label="Lesson steps">${l.steps.map((s, n) => action("lesson-step", `${n + 1}. ${esc(s.title)}`, `data-step="${n}" aria-current="${i === n ? "step" : "false"}"`)).join("")}</nav><h2>${esc(step.title)}</h2><p>${esc(step.body)}</p>${pre(step.code)}<h3>Try it</h3><p>${esc(step.task)}</p><div class="actions">${action("load-lesson", "Load code")}${beside("lessons", `${l.id}:${i}`, "Open step beside")}${action("lesson-next", i === l.steps.length - 1 ? "Mark lesson complete" : "Next step")}</div>`;
}
function voiceCard(t: Track, song: Song) {
  return `<article class="song-card"><div class="row-heading"><h3>${esc(t.name)}</h3>${beside("track", t.id)}</div><label>Voice name<input data-track="${t.id}" data-field="name" value="${esc(t.name)}" maxlength="120"></label><label>Note pattern<input class="mono" data-track="${t.id}" data-field="pattern" value="${esc(t.pattern)}" maxlength="2048"></label><div class="field-row"><label>Sound<select data-track="${t.id}" data-field="sound">${SOUND_OPTIONS.map((s) => `<option ${s === t.sound ? "selected" : ""}>${s}</option>`).join("")}</select></label><label>Gain<input data-track="${t.id}" data-field="gain" type="number" min="0" max="1" step=".05" value="${t.gain}"></label></div><div class="actions">${action("mute-track", t.muted ? "Unmute" : "Mute", `data-subject="${t.id}" aria-pressed="${t.muted}"`)}${action("remove-track", "Remove voice", `data-subject="${t.id}"`)}</div><p class="help">${
    song.sections
      .filter((s) => s.tracks.includes(t.id))
      .map((s) => esc(s.name))
      .join(", ") || "Not assigned to a section"
  }</p></article>`;
}
function sectionCard(s: Section, song: Song) {
  return `<article class="song-card"><div class="row-heading"><h3>${esc(s.name)}</h3>${beside("section", s.id)}</div><div class="field-row"><label>Section name<input data-section="${s.id}" data-field="name" value="${esc(s.name)}" maxlength="120"></label><label>Cycles<input data-section="${s.id}" data-field="cycles" type="number" min="1" max="64" value="${s.cycles}"></label></div><fieldset><legend>Include voices</legend>${song.tracks.map((t) => `<label class="check"><input type="checkbox" data-route-section="${s.id}" data-route-track="${t.id}" ${s.tracks.includes(t.id) ? "checked" : ""}>${esc(t.name)}</label>`).join("")}</fieldset><div class="actions">${action("move-section", "Move earlier", `data-subject="${s.id}" ${song.sections[0]?.id === s.id ? "disabled" : ""}`)}${action("remove-section", "Remove section", `data-subject="${s.id}"`)}</div></article>`;
}
export function songView(p: Panel, song: Song) {
  if (p.view === "track") {
    const t = song.tracks.find((t) => t.id === p.subject) || song.tracks[0];
    return `<label>Voice<select data-field="voice-choice">${song.tracks.map((v) => `<option value="${v.id}" ${v.id === t?.id ? "selected" : ""}>${esc(v.name)}</option>`).join("")}</select></label>${t ? voiceCard(t, song) : "<p>No voices. Add one in Song builder.</p>"}<div class="actions">${action("compile-song", "Build song into code")}${beside("song", "", "Open song builder")}</div>`;
  }
  if (p.view === "section") {
    const s = song.sections.find((s) => s.id === p.subject) || song.sections[0];
    return `<label>Section<select data-field="section-choice">${song.sections.map((v) => `<option value="${v.id}" ${v.id === s?.id ? "selected" : ""}>${esc(v.name)}</option>`).join("")}</select></label>${s ? sectionCard(s, song) : "<p>No sections. Add one in Song builder.</p>"}<div class="actions">${action("compile-song", "Build song into code")}${beside("song", "", "Open song builder")}</div>`;
  }
  const cycles = song.sections.reduce((n, s) => n + s.cycles, 0);
  return `<details><summary>Load a starter arrangement</summary><label>Starter<select data-field="song-preset"><option value="">Choose…</option>${presets.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label><p class="help">Replaces the song builder. The code draft stays as it is until you build.</p></details><div class="field-row"><label>Song title<input data-field="song-title" value="${esc(song.title)}" maxlength="120"></label><label>Tempo (BPM)<input data-field="song-bpm" type="number" min="30" max="240" value="${song.bpm}"></label></div><div class="actions">${action("compile-song", "Build song into code", 'class="primary"')}</div><p class="help">Build replaces the code draft; Undo load restores it. Write pitches directly in each voice. One cycle is 4 beats.</p><div class="row-heading"><h2>Voices</h2>${action("add-track", "Add voice")}</div>${song.tracks.map((t) => voiceCard(t, song)).join("")}<div class="row-heading"><h2>Sections</h2>${action("add-section", "Add section")}</div><p>Sections play in order, then repeat.</p>${song.sections.map((s) => sectionCard(s, song)).join("")}<p class="arrangement-duration">${cycles} cycles · ${Math.round((cycles * 240) / song.bpm)} seconds per arrangement</p>`;
}
export function referenceView(
  song: Song,
  url: string,
  start: number,
  end: number,
  enabled: boolean,
  name: string,
) {
  return `<label>Open local audio<input data-field="reference-file" type="file" accept="audio/*"></label><p class="help reference-name">${esc(name || "Audio stays on this device. Choose the file again after reloading.")}</p><audio class="reference-audio" controls ${url ? `src="${esc(url)}"` : ""}></audio><div class="field-row"><label>Loop start (seconds)<input data-field="loop-start" type="number" min="0" step=".1" value="${start}"></label><label>Loop end (seconds)<input data-field="loop-end" type="number" min="0" step=".1" value="${end}"></label></div><div class="actions">${action("toggle-loop", enabled ? "Disable loop" : "Enable loop", `aria-pressed="${enabled}"`)}${action("tap-tempo", "Tap tempo")}<span class="tap-result">Tap at least 4 beats</span></div><label>Reference title<input data-reference="title" value="${esc(song.reference.title)}" maxlength="120"></label><label>Reference link<input data-reference="url" type="url" value="${esc(song.reference.url)}"></label><label>Listening / transcription notes<textarea data-reference="notes" rows="5" maxlength="4000" placeholder="Pulse, subdivisions, bass, chords, melody, tone…">${esc(song.reference.notes)}</textarea></label><details><summary>Reconstruction steps</summary><ol><li>Tap a steady quarter-note pulse.</li><li>Loop 1–4 bars and count the subdivisions.</li><li>Rebuild the bass rhythm, then find its pitches.</li><li>Add harmony and melody as separate voices.</li><li>Match envelopes and tone before adding effects.</li><li>Compare by ear and save a snapshot.</li></ol><p class="help">Manual ear training; no automatic transcription.</p></details>`;
}
const docs = [
  [
    "language",
    "JavaScript and mini-notation",
    "JavaScript builds and transforms patterns; mini-notation describes events inside strings. The transpiler supports REPL syntax such as $: labels and implicit final expressions.",
    "https://strudel.cc/learn/code/",
  ],
  [
    "time",
    "Pattern queries and cycles",
    "Patterns are functions of time. queryArc(0, 4) asks for four cycles of events. Each event has a whole span and the part inside the query. The Events pane shows the actual output of the bundled engine.",
    "https://strudel.cc/technical-manual/patterns/",
  ],
  [
    "audio",
    "Audio scheduling and effects",
    "The scheduler queries upcoming time, then Web Audio creates voices with per-event controls. Filter and effect chains mostly assign values into a fixed graph; call order is not a universal routing system.",
    "https://strudel.cc/learn/effects/",
  ],
  [
    "integration",
    "Interpreter integration",
    "This app bundles @strudel/web 1.3.0 in an isolated audio frame. Core, mini, tonal, and transpiler are pinned to 1.2.6. The official Strudel pane runs a separate engine with its own transport.",
    "https://strudel.cc/technical-manual/project-start/",
  ],
  [
    "packages",
    "Additional packages",
    "MIDI, OSC, Hydra, Csound, serial devices, sample slicing, and microtonality extend Strudel. Some require additional packages, permissions, or services. This workspace starts with built-in synthesis.",
    "https://strudel.cc/technical-manual/packages/",
  ],
  [
    "coverage",
    "Catalog and runtime coverage",
    "The reference covers selected functions rather than every upstream API. Website documentation can describe functions newer than published npm packages. Catalog examples are tested against the pinned runtime.",
    "https://strudel.cc/learn/",
  ],
];
export function researchView(p: Panel) {
  const selected = docs.find((d) => d[0] === p.subject);
  return `${selected ? action("all-docs", "All documentation topics") : ""}${(selected ? [selected] : docs).map(([id, title, body, url]) => `<article class="doc-card"><h2>${esc(title)}</h2><p>${esc(body)}</p><div class="actions">${beside("research", id)}${link(url, "Official documentation")}</div></article>`).join("")}<p>${link(`${sourceUrl}/blob/main/docs/RESEARCH.md`, "Full research notebook")}</p><p>${link(sourceUrl, "Source repository")} · AGPL-3.0-or-later</p>`;
}
export function replView() {
  return `<p class="help">Official strudel.cc editor with its own audio controls. Load sends the current draft in the URL fragment. Reload it after changing the draft. Close this pane to unload it.</p><div class="actions">${action("load-repl", "Load current draft")}${action("unload-repl", "Unload")}</div><div class="repl-mount"><p>The official editor has not been loaded.</p></div>`;
}
