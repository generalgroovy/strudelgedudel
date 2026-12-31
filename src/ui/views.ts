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
import type { EditorMode, Panel } from "../lib/workspace";
import type { SuggestionOrder } from "../lib/code-assist";
import { chainCategories, type CodeFormat } from "../lib/format-code";
import { matchesQuery } from "../lib/library";

export const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export const sourceUrl = "https://github.com/generalgroovy/strudelgedudel";
export const action = (name: string, label: string, attrs = "") =>
  `<button data-action="${name}" ${attrs}>${label}</button>`;
export const favoriteButton = (id: string, title: string, favorites: string[]) =>
  action("favorite", favorites.includes(id) ? "★" : "☆",
    `class="favorite-button" data-subject="${esc(id)}" aria-label="Favorite ${esc(title)}" aria-pressed="${favorites.includes(id)}" title="Favorite"`);
export const referenceActions = (title: string, controls: string) =>
  `<div class="reference-actions" role="group" aria-label="Actions for ${esc(title)}">${controls}</div>`;
export const notesButton = (id: string, title: string, open = false) =>
  action("toggle-notes", '<span aria-hidden="true">▸</span>',
    `class="notes-toggle" title="Notes" aria-label="Notes for ${esc(title)}" aria-controls="${esc(id)}" aria-expanded="${open}"`);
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
const catalog = [...functions, ...extensionCards.map(card => ({
  ...card, id: "extension:" + card.id, category: "Studio extensions", summary: card.description,
  example: card.code, docs: card.source, explanation: "", challenge: "", related: [], tags: [],
}))];
const catalogById = new Map(catalog.map(entry => [entry.id, entry]));
const categories = ["All categories", ...new Set(catalog.map(entry => entry.category))];

export function catalogResults(p: Panel, favorites: string[] = []) {
  const query = p.query || "", category = p.category || categories[0];
  const groups = new Map<string, typeof catalog>();
  for (const f of catalog) {
    if (
      (category === categories[0] || category === f.category) &&
      (!p.favoritesOnly || favorites.includes(`function:${f.id}`)) &&
      matchesQuery(query, f.name, f.signature, f.summary, f.explanation, f.example, f.category, ...f.tags)
    ) {
      const entries = groups.get(f.category) || [];
      entries.push(f);
      groups.set(f.category, entries);
    }
  }
  return [...groups].map(([heading, entries]) => `<section class="reference-group">
    <h2>${esc(heading)}</h2>${entries.map(f => functionRow(p.id, f, favorites)).join("")}</section>`).join("") ||
    `<p role="status">${p.favoritesOnly ? "No favorites match. Star a function in All." : "No matches."}</p>`;
}

export function catalogView(p: Panel, favorites: string[] = []) {
  return `<div class="reader-view">
    <div class="reader-controls function-filters">
      <input type="search" data-field="search" aria-label="Search functions" value="${esc(p.query || "")}" placeholder="Find a function">
      <select data-field="category" aria-label="Category">${categories.map(c =>
        `<option${c === (p.category || categories[0]) ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
      <div class="reader-tabs">${action("reader-filter", "All", `data-favorites="false" aria-pressed="${!p.favoritesOnly}"`)}${action("reader-filter", "Favorites", `data-favorites="true" aria-pressed="${!!p.favoritesOnly}"`)}${action("open-tool", "Language", 'data-tool="language" title="All runtime names and mini-notation"')}</div>
    </div>
    <div class="reader-scroll" tabindex="0" role="region" aria-label="Function results">
      <div class="catalog-results">${catalogResults(p, favorites)}</div>
    </div>
  </div>`;
}

export function functionCode(subject?: string) {
  return subject ? catalogById.get(subject)?.example : undefined;
}

export function detailView(p: Panel, favorites: string[] = []) {
  return functionRow(p.id, catalogById.get(p.subject || "") ?? catalog[0], favorites, true);
}

function functionRow(paneId: string, f: typeof catalog[number], favorites: string[], expanded = false) {
  const related = f.related.map(name => {
    const target = catalogById.get(name) || catalogById.get("." + name);
    return target ? action("read-here", esc(name), `data-subject="${esc(target.id)}"`) : "";
  }).join("");
  const explanation = f.explanation !== f.summary && f.explanation ? `<p>${esc(f.explanation)}</p>` : "";
  const exercise = f.challenge ? `<p class="exercise"><strong>Try</strong> ${esc(f.challenge)}</p>` : "";
  const notes = explanation + exercise + (related ? `<div class="actions related-functions"><span>Related</span>${related}</div>` : "");
  const notesId = `${paneId}-notes-${f.id}`;
  const signature = `<code class="function-signature">${esc(f.signature)}</code>`;
  return `<article class="function-row reference-row" data-reader-anchor="${esc(f.id)}" tabindex="-1">
    <div class="reference-copy">
      <div class="reference-heading">${notes ? notesButton(notesId, f.signature, expanded) : ""}
        ${expanded ? `<h2>${signature}</h2>` : `<h3>${signature}</h3>`}
      </div>
      <p>${esc(f.summary)}</p>
      ${pre(f.example)}
      ${notes ? `<div id="${esc(notesId)}" class="reference-notes"${expanded ? "" : " hidden"}>${notes}</div>` : ""}
    </div>
    ${referenceActions(f.name, favoriteButton(`function:${f.id}`, f.name, favorites) +
      action("preview-function", "Preview", `data-subject="${esc(f.id)}" title="Hear this example without loading it" aria-pressed="false"`) +
      action("load-function", "Load", `data-subject="${esc(f.id)}" aria-label="Load code" title="Load code into the draft"`) +
      action("open-beside", "Beside", `data-view="detail" data-subject="${esc(f.id)}" aria-label="Open beside" title="Open this function beside the list"`) +
      link(f.docs, "Docs"))}
  </article>`;
}

export function editorView(mode: EditorMode | undefined, order: SuggestionOrder, formatting: CodeFormat) {
  const selector = (key: Exclude<keyof CodeFormat, "typeDepths">, label: string, values: [string | number, string][]) =>
    `<label>${label}<select data-code-format="${key}" aria-label="${label}">${values.map(([value, name]) =>
      `<option value="${value}"${formatting[key] === value ? " selected" : ""}>${name}</option>`).join("")}</select></label>`;
  return `<div class="editor-heading">
    <div class="editor-modes" role="group" aria-label="Coding mode">
      ${action("editor-mode", "Development", `data-mode="development" aria-pressed="${mode !== "performance"}"`)}
      ${action("editor-mode", "Performance", `data-mode="performance" aria-pressed="${mode === "performance"}"`)}
    </div>
    ${action("parts", "Parts", 'title="Add, mute or solo parts" aria-expanded="false"')}
    ${action("outline", "Outline", 'title="Jump to a definition (Ctrl+Shift+K)"')}
    <label class="check"><input type="checkbox" data-field="follow"> Follow playback</label></div>
    <div class="song-choices" role="group" aria-label="Song variations" hidden></div>
    <figure class="performance-stage"${mode === "performance" ? "" : " hidden"}>
      <canvas aria-hidden="true"></canvas><figcaption data-stage-caption>Play to animate the pattern</figcaption>
    </figure>
    <div class="editor-mount">
      <aside class="part-mixer" aria-label="Song parts" hidden>
        <div class="mix-head">${action("add-parts", "+ Add", 'aria-label="Add parts" title="Insert parts into this song"')}
          ${action("reset-mix", "Reset", 'aria-label="Reset mix" title="Clear mute and solo" disabled')}</div>
        <div class="mix-rows"></div>
      </aside>
    </div>
    <aside class="compile-problem" aria-label="Compilation error" hidden><div><strong data-error-location></strong> <span data-error-message></span></div>
      ${action("go-to-error", "Go to error", "hidden")}<details hidden><summary>Compiler details</summary><code data-error-detail></code></details></aside>
    <div class="editor-foot"><span class="draft-state"></span><span>Ctrl+Space Suggest &nbsp; Ctrl+Enter Play</span><span data-caret></span></div>
    <div class="editor-secondary">
      <div class="suggestion-tools">
        ${action("suggest-code", "Suggest code", 'title="Show suggestions at the cursor (Ctrl+Space)"')}
        <select data-field="suggestion-order" aria-label="Suggestion order" title="Sort code suggestions">
          <option value="use-case"${order === "use-case" ? " selected" : ""}>By use</option>
          <option value="alphabetic"${order === "alphabetic" ? " selected" : ""}>A–Z</option>
        </select>
      </div>
      ${action("find-code", "Find / replace", 'title="Find text (Ctrl+F with no selection)"')}
      ${action("format-code", "Format", 'title="Format selection or draft (Ctrl+Shift+F)"')}
      ${action("inspect", "Inspect events", 'title="Stop playback and show the first four cycles"')}
    </div>
    <details class="editor-tools"><summary>Draft tools &amp; snapshots</summary>
    <p class="code-key"><span class="code-track">Tracks</span><span class="code-signal">Modulation</span><span class="code-time">Timing</span><span class="code-pitch">Pitch</span><span class="code-sound">Sound &amp; mix</span></p>
    <p>Ctrl+Space shows suggestions. Tab moves through snippet fields. Double-click quoted text to select it. Type a bracket to wrap a selection. Ctrl+D selects the next match. Ctrl+/ toggles comments.</p><div class="actions">${action("line-code", "Go to line…")}${action("definition-code", "Go to definition", 'title="Jump to a declaration in this draft (F12)"')}${action("back-code", "Jump back", 'title="Return from Go to definition (Alt+Left)"')}${action("history", "History")}${action("snapshot", "Save snapshot")}${action("export-code", "Export .strudel")}${beside("events", "", "Open events beside")}${beside("repl", "", "Open official Strudel")}</div><div class="snapshots actions"></div>
    <details class="format-options"><summary>Formatting</summary><div class="actions">
      ${selector("chains", "Chains", [["grouped", "By function type"], ["one-per-line", "One call per line"], ["keep", "Keep line breaks"]])}
      ${selector("indent", "Indent spaces", [[2, "2"], [4, "4"], [8, "8"]])}
      ${selector("chainDepth", "Chain indent levels", [[1, "1"], [2, "2"], [3, "3"]])}
    </div>
    <details><summary>Indent by function type</summary><div class="actions type-indent">
      <label>Function type<select aria-label="Function type" data-chain-category>
        ${chainCategories.map(kind => `<option value="${esc(kind)}">${esc(kind)}</option>`).join("")}</select></label>
      <label>Type indent levels<select aria-label="Type indent levels" data-chain-type-depth>
        ${[0, 1, 2, 3].map(depth => `<option value="${depth}"${depth === (formatting.typeDepths[chainCategories[0]] ?? 0) ? " selected" : ""}>${depth || "Use chain indent"}</option>`).join("")}
      </select></label>
    </div></details><p class="help">Ctrl+F formats selected code. Ctrl+Shift+F formats the draft when the selection is empty.</p></details>
    </details>`;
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
  return `${selected ? action("all-docs", "All documentation topics") : ""}${(selected ? [selected] : docs).map(([id, title, body, url]) =>
    `<article class="doc-card reference-row">
      <div class="reference-copy"><h2>${esc(title)}</h2><p>${esc(body)}</p></div>
      ${referenceActions(title, link(url, "Docs") +
        action("open-beside", "Beside", `data-view="research" data-subject="${esc(id)}" aria-label="Open beside"`))}
    </article>`).join("")}
    <p>${link(`${sourceUrl}/blob/main/docs/RESEARCH.md`, "Full research notebook")}</p><p>${link(sourceUrl, "Source repository")} · AGPL-3.0-or-later</p>`;
}
export function replView() {
  return `<p class="help">Official strudel.cc editor with its own audio controls. Load sends the current draft in the URL fragment. Reload it after changing the draft. Close this pane to unload it.</p><div class="actions">${action("load-repl", "Load current draft")}${action("unload-repl", "Unload")}</div><div class="repl-mount"><p>The official editor has not been loaded.</p></div>`;
}
