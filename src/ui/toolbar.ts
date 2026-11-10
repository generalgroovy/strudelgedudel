import { action } from "./views";

export function studioToolbar(paneOptions: string, displayMode: string) {
  return `<header class="app-header">
    <strong class="brand"><img src="./favicon.svg" alt="">strudelgedudel</strong>
    <div class="main-transport" role="group" aria-label="Playback">
      <button class="primary" id="main-transport" data-action="toggle-play" title="Play the current code" aria-keyshortcuts="Space"><span aria-hidden="true" class="transport-symbol">▶</span><span data-transport-label>Play</span></button>
      ${action("apply-edits", "Apply edits", 'class="apply-edits" title="Play the edited code from the beginning (Ctrl+Enter)" hidden')}
    </div>
    <nav class="tool-nav" aria-label="Studio tools">
      ${action("open-tool", "Build a loop", 'data-tool="builder"')}
      ${action("open-tool", "Player", 'data-tool="player"')}
      ${action("show-registry", "Songs", 'data-tool="registry"')}
      ${action("open-tool", "Lessons", 'data-tool="lessons"')}
      ${action("open-tool", "Functions", 'data-tool="functions"')}
      ${action("open-tool", "Cheat sheets", 'data-tool="sheets"')}
    </nav>
    <button id="workspace-button" popovertarget="workspace-options" aria-controls="workspace-options">Workspace <span aria-hidden="true">▾</span></button>
    <div id="engine-mount"></div>
  </header>
  <section id="workspace-options" popover aria-label="Workspace settings">
    <h2>Workspace</h2>
    <label for="add-view">Add a tool beside the active pane</label>
    <div class="add-tool-row"><select id="add-view">${paneOptions}</select>${action("add-pane", "Add pane")}</div>
    <label>Arrange panes<select id="layout-preset">
      <option value="">Choose a layout…</option><option value="build">Build a loop + code</option><option value="studio">Player + code</option>
      <option value="default">Functions + code</option><option value="lessons">Lessons + code</option>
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
  <footer class="status-bar"><span id="engine-status" role="status">Loading the Strudel engine…</span>${action("undo-code", "Undo load", 'id="undo-load" title="Restore the previous code and tempo" hidden')}</footer>
  <div id="toast" role="status" hidden></div>
  <input id="project-file" type="file" accept="application/json,.json" hidden><input id="registry-file" type="file" accept="application/json,.json" hidden>`;
}
