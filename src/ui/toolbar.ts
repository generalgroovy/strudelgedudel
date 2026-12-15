import { action } from "./views";

export function studioToolbar(paneOptions: string, displayMode: string) {
  return `<header class="app-header">
    <strong class="brand">strudelgedudel</strong>
    <nav class="tool-nav" aria-label="Studio tools">
      ${action("open-tool", "Learn", 'data-tool="lessons"')}
      ${action("transcribe", "Transcribe", 'data-tool="reference"')}
      ${action("open-tool", "Experiment", 'data-tool="builder"')}
    </nav>
    <div class="transport-controls" role="group" aria-label="Playback and draft">
      <button class="primary" id="main-transport" data-action="toggle-play" title="Play the current code" aria-keyshortcuts="Space"><span aria-hidden="true" class="transport-symbol">▶</span><span data-transport-label>Play</span></button>
      ${action("apply-edits", "Apply", 'class="apply-edits" aria-label="Apply edits" title="Play the edited code from the beginning (Ctrl+Enter)" hidden')}
      <label class="global-tempo">BPM<input type="number" min="30" max="240" data-field="bpm" aria-label="Tempo (BPM)"></label>
      ${action("undo-code", "Undo", 'id="undo-load" title="Undo the last control change or load" disabled')}
      ${action("save-version", "Save", 'title="Save a named version in Songs"')}
    </div>
    <nav class="utility-nav" aria-label="Files and tools">
      ${action("show-registry", "Songs", 'data-tool="registry"')}
      ${action("open-tool", "Code", 'data-tool="editor"')}
      <button id="more-button" popovertarget="more-tools">Tools <span aria-hidden="true">▾</span></button>
    </nav>
    <nav id="more-tools" popover aria-label="More tools">
      ${action("open-tool", "Player", 'data-tool="player"')}
      ${action("open-tool", "Functions", 'data-tool="functions"')}
      ${action("open-tool", "Rework", 'data-tool="rework"')}
      ${action("open-tool", "Arrangement", 'data-tool="song"')}
      ${action("open-tool", "Controllers", 'data-tool="controllers"')}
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
      <option value="registry">Songs + song details + code</option><option value="song">Song builder + code</option>
      <option value="reference">Reference audio + code</option><option value="all">Six tools</option>
    </select></label>
    <label>Display<select id="workspace-display" aria-label="Workspace view">${[
      ["auto", "Auto · stack in narrow windows"], ["split", "Split · keep side by side"], ["stack", "Stack · one column"],
    ].map(([id, label]) => '<option value="' + id + '"' + (id === displayMode ? " selected" : "") + ">" + label + "</option>").join("")}</select></label>
    <div class="workspace-project"><h3>Project file</h3><div class="actions">${action("import-project", "Import project…")}${action("export-project", "Export project…")}</div></div>
    <details><summary>Pane controls and shortcuts</summary><p>Split right or below to compare tools. Drag a divider, or focus it and use the arrow keys. Focus expands a pane. Restore returns to the split.</p><p><kbd>Space</kbd> plays or stops outside the editor and controls. <kbd>Ctrl / ⌘ + Enter</kbd> plays the current code. <kbd>Esc</kbd> stops audio.</p></details>
  </section>
  <main id="workspace" aria-label="Resizable Strudel workspace"></main>
  <footer class="status-bar"><span id="engine-status" role="status">Loading the Strudel engine…</span></footer>
  <dialog id="save-version-dialog"><form id="save-version-form"><h2>Save song</h2>
    <label>Name<input name="title" maxlength="80" required autocomplete="off"></label>
    <div class="actions"><button type="submit">Save</button>${action("cancel-save", "Cancel", 'type="button"')}</div>
    <p id="save-error" role="alert" hidden></p></form></dialog>
  <div id="toast" role="status" hidden></div>
  <input id="project-file" type="file" accept="application/json,.json" hidden><input id="registry-file" type="file" accept="application/json,.json" hidden>`;
}
