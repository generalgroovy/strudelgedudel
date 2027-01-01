import { action } from "./views";

const icon = (path: string) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const tools = [
  ["lessons", "Learn", "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14"],
  ["builder", "Experiment", "M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v5H3zM14 15h7v5h-7z"],
  ["editor", "Code", "M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16"],
  ["reference", "Transcribe", "M2 11v2m4-6v10m4-14v18m4-13v8m4-11v14m4-9v4"],
  ["registry", "Songs", "M4 20V4m5 16V4m5 16V4m3 1 4 14"],
];

export function studioToolbar(paneOptions: string, displayMode: string) {
  return `<header class="app-header">
    <strong class="brand">${icon("M2 10v4m4-8v12m4-15v18m4-13v8m4-11v14m4-9v4")}strudelgedudel</strong>
    <nav class="tool-nav" aria-label="Studio tools">
      ${tools.map(([id, name, path]) => action(id === "reference" ? "transcribe" : id === "registry" ? "show-registry" : "open-tool",
        icon(path) + name, `data-tool="${id}"`)).join("")}
    </nav>
    ${action("navigate", icon("M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0") + '<span>Go to</span><kbd>Ctrl K</kbd>',
      'id="go-button" aria-label="Go to" title="Search the studio (Ctrl+K)" aria-keyshortcuts="Control+k"')}
    <div class="transport-controls" role="group" aria-label="Playback and draft">
      <button class="primary" id="main-transport" data-action="toggle-play" title="Play the current code" aria-keyshortcuts="Space"><span aria-hidden="true" class="transport-symbol">▶</span><span data-transport-label>Play</span></button>
      <button id="record-take" data-action="record-take" aria-label="Record performance" aria-pressed="false" aria-keyshortcuts="Control+Shift+R" title="Record performance (Ctrl+Shift+R)"><i></i></button>
      ${action("apply-edits", "Apply", 'class="apply-edits" aria-label="Apply edits" title="Apply on the running clock (Ctrl+Shift+Enter)" hidden')}
      <label class="global-tempo">BPM<input type="number" min="30" max="240" step="any" data-field="bpm" aria-label="Tempo (BPM)"></label>
      <button id="transport-position" data-tool="player" data-action="open-tool" aria-label="Show beat clock" title="Bar and beat · Open player"><span>1.1</span><i></i><i></i><i></i><i></i></button>
      ${action("undo-code", "Undo", 'id="undo-load" title="Undo the last control change or load" disabled')}
      ${action("save-version", "Save", 'title="Save a named version in Songs"')}
    </div>
    <nav class="utility-nav" aria-label="Files and tools">
      <button id="more-button" popovertarget="more-tools">Tools <span aria-hidden="true">▾</span></button>
    </nav>
    <nav id="more-tools" popover aria-label="More tools">
      ${action("open-tool", "Player", 'data-tool="player"')}
      ${action("open-tool", "Functions", 'data-tool="functions"')}
      ${action("open-tool", "Language", 'data-tool="language"')}
      ${action("open-tool", "Documentation", 'data-tool="research"')}
      ${action("open-tool", "Rework", 'data-tool="rework"')}
      ${action("open-tool", "Arrangement", 'data-tool="song"')}
      ${action("open-tool", "Controllers", 'data-tool="controllers"')}
      ${action("takes", "Takes")}
      ${action("history", "History")}
      ${action("export-wav", "Export WAV…")}
      <button id="workspace-button" popovertarget="workspace-options" aria-controls="workspace-options">Workspace <span aria-hidden="true">▾</span></button>
    </nav>
    <div id="engine-mount"></div>
  </header>
  <section id="workspace-options" popover aria-label="Workspace settings">
    <h2>Layout &amp; files</h2>
    <label for="add-view">Add beside</label>
    <div class="add-tool-row"><select id="add-view">${paneOptions}</select>${action("add-pane", "Add pane")}</div>
    <label>Arrange panes<select id="layout-preset">
      <option value="">Choose a layout…</option><option value="jam">Make</option><option value="build">Make + code</option><option value="studio">Player + code</option>
      <option value="default">Functions + code</option><option value="lessons">Learning + code</option>
      <option value="registry">Songs + song details + code</option><option value="song">Arrangement + code</option>
      <option value="reference">Reference audio + code</option><option value="all">Six tools</option>
    </select></label>
    <div class="workspace-style">
      <label>Theme<select data-studio-style="theme"><option value="slate">Slate</option><option value="pine">Pine</option><option value="contrast">High contrast</option></select></label>
      <label>Code size<select data-studio-style="size">${[12, 14, 16, 18, 20, 24].map(n => `<option value="${n}">${n} px</option>`).join("")}</select></label>
    </div>
    <label class="check"><input type="checkbox" data-studio-style="compact"> Compact spacing</label>
    <label>Display<select id="workspace-display" aria-label="Workspace view">${[
      ["auto", "Auto · stack in narrow windows"], ["split", "Split · keep side by side"], ["stack", "Stack · one column"],
    ].map(([id, label]) => '<option value="' + id + '"' + (id === displayMode ? " selected" : "") + ">" + label + "</option>").join("")}</select></label>
    <div class="workspace-project"><h3>Project file</h3><div class="actions">${action("import-project", "Import project…")}${action("export-project", "Export project…")}</div></div>
    <details><summary>Pane controls and shortcuts</summary><p>Drag a divider or use its arrow keys. Focus expands a pane. Restore returns to the split.</p><p><kbd>Ctrl+K</kbd> searches. <kbd>Ctrl+Shift+K</kbd> opens the draft outline. <kbd>Ctrl+Enter</kbd> plays the current code. <kbd>Esc</kbd> closes a dialog or stops audio.</p></details>
  </section>
  <main id="workspace" aria-label="Resizable Strudel workspace"></main>
  <section id="take-dock" aria-label="Record performance" hidden></section>
  <footer class="status-bar">
    <span id="engine-status" role="status">Loading the Strudel engine…</span>
    <span id="size-warning" role="status" hidden>Over 60,000 characters · shorten to play</span>
    <span id="save-warning" role="alert" hidden>Unsaved · ${action("export-project", "Export a copy")}</span>
    ${action("recover-project", "Back up unreadable project", 'id="recover-project" hidden')}
    ${action("recover-registry", "Back up unreadable songs", 'id="recover-registry" hidden')}
    <span id="current-track"></span>
  </footer>
  <dialog id="save-version-dialog" aria-labelledby="save-version-title"><form id="save-version-form"><h2 id="save-version-title">Save song</h2>
    <label>Name<input name="title" maxlength="80" required autocomplete="off"></label>
    <div class="actions"><button type="submit">Save</button>${action("cancel-save", "Cancel", 'type="button"')}</div>
    <p id="save-error" role="alert" hidden></p></form></dialog>
  <div id="toast" role="status" hidden></div>
  <input id="project-file" type="file" accept="application/json,.json" hidden><input id="registry-file" type="file" accept="application/json,.json" hidden>`;
}
