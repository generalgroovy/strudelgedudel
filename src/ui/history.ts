import { archive, capture, createSchedule, HISTORY_BYTES, HISTORY_LIMIT, RECOVERY } from "../lib/history";
import { readProject, type Project } from "../lib/project";
import "../history.css";

type Actions = {
  current(): Project;
  restore(project: Project): void;
  notify(message: string): void;
  initial?: Project;
};

export function createHistory(actions: Actions) {
  let enabled = true, unsaved = false, failed = false;
  let writes = Promise.resolve();
  let fallback: string | undefined;
  const timer = createSchedule(() => checkpoint(unsaved ? RECOVERY : "Automatic"));
  const warning = "History could not save. Export the project to keep a copy.";

  function reportFailure() {
    if (!failed) actions.notify(warning);
    failed = true;
  }
  try {
    if (!actions.initial) fallback = capture(actions.current(), "").raw;
  } catch { reportFailure(); }

  function checkpoint(reason: string, startup = false) {
    timer.cancel();
    if (!enabled) return;
    // Freeze before returning, but never block a load or save if capture itself fails.
    let snapshot: ReturnType<typeof capture> | undefined;
    try {
      const project = startup ? actions.initial : actions.current();
      snapshot = project && capture(project, reason);
    } catch {
      writes = writes.then(reportFailure);
      return;
    }
    // A missing or unreadable startup project may be represented by a generated example.
    if (!startup && snapshot?.raw === fallback) return;
    if (!startup) fallback = undefined;
    writes = writes.then(async () => {
      const result = await archive.write(snapshot, startup);
      enabled = result.enabled;
      failed = false;
      if (startup && result.recovery) actions.notify("An unsaved project is available in History.");
    }).catch(reportFailure);
  }

  checkpoint("Previous session", true);
  document.addEventListener("visibilitychange", () => { if (document.hidden) timer.run(); });
  window.addEventListener("pagehide", timer.run);
  return {
    checkpoint,
    changed(saved: boolean) {
      const firstFailure = !saved && !unsaved;
      unsaved = !saved;
      if (!enabled) return;
      if (firstFailure) checkpoint(RECOVERY);
      else timer.change(unsaved);
    },
    open() {
      if (document.querySelector("dialog[open]")) return;
      timer.run();
      showHistory({
        current: readProject(actions.current()),
        ready: async () => { await writes; return failed ? warning : ""; },
        restore(project) {
          checkpoint("Before restore");
          actions.restore(project);
        },
        enable(value, reset = false) {
          enabled = value;
          if (reset) failed = false;
          if (!enabled) timer.cancel();
        },
      });
    },
  };
}

function showHistory(actions: {
  current: Project;
  ready(): Promise<string>;
  restore(project: Project): void;
  enable(value: boolean, reset?: boolean): void;
}) {
  const dialog = document.createElement("dialog");
  dialog.id = "history";
  dialog.setAttribute("aria-label", "History");
  dialog.innerHTML = `
    <header><h2>History</h2><small class="history-budget"></small><button class="history-close" autofocus>Close</button></header>
    <div class="history-body">
      <div class="history-list" role="radiogroup" aria-label="Revisions"></div>
      <section>
        <strong class="history-info"></strong>
        <div class="history-changes" role="status"></div>
        <details class="history-notes" hidden><summary>Recording notes</summary><div></div></details>
        <pre tabindex="0" aria-label="Revision code"></pre>
      </section>
    </div>
    <div class="history-warning" role="alert"></div>
    <footer>
      <label><input type="checkbox" disabled> Automatic history</label>
      <button class="history-clear" disabled>Clear history…</button>
      <button class="primary history-restore" disabled>Restore project</button>
    </footer>
    <div class="history-confirm" hidden>
      <span>Delete all local revisions? Your project and manual snapshots stay.</span>
      <button class="history-cancel">Cancel</button><button class="history-delete">Delete all revisions</button>
    </div>`;
  const field = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const list = field(".history-list"), status = field(".history-changes"), info = field(".history-info");
  const code = field("pre"), warning = field(".history-warning");
  const notes = field(".history-notes");
  const automatic = field<HTMLInputElement>("footer input");
  const restore = field<HTMLButtonElement>(".history-restore"), clear = field<HTMLButtonElement>(".history-clear");
  const confirm = field(".history-confirm"), cancel = field(".history-cancel");
  let selected: Project | undefined;
  let ticket = 0;
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  field(".history-close").onclick = () => dialog.close();
  dialog.showModal();
  status.textContent = "Reading revisions…";

  function usage(bytes: number) {
    const mib = 1024 * 1024;
    const budget = field(".history-budget");
    const used = bytes && bytes < mib / 10 ? "<0.1" : (bytes / mib).toFixed(1);
    budget.textContent = used + " / " + HISTORY_BYTES / mib + " MiB";
    budget.title = "Local storage · up to " + HISTORY_LIMIT + " revisions";
  }
  function empty() {
    usage(0);
    ticket++;
    list.replaceChildren();
    info.textContent = "No revisions yet";
    status.textContent = automatic.checked ? "Edits are saved here after a short pause." : "Automatic history is off.";
    code.textContent = "";
    notes.hidden = true;
    field(".history-notes div").textContent = "";
    selected = undefined;
    clear.disabled = restore.disabled = true;
  }

  async function load() {
    warning.textContent = await actions.ready();
    const { enabled, rows } = await archive.list();
    if (!dialog.open) return;
    automatic.checked = enabled;
    automatic.disabled = false;
    if (!rows.length) return empty();
    usage(rows.reduce((total, row) => total + row.bytes, 0));
    clear.disabled = false;
    const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });
    async function preview(index: number, opening = false) {
      const row = rows[index], id = ++ticket;
      restore.disabled = true;
      notes.hidden = true;
      selected = undefined;
      try {
        const project = await archive.read(row.id);
        if (!dialog.open || ticket !== id) return;
        const changes = changedFields(actions.current, project);
        if (opening && !changes.length && rows.length > 1) {
          list.querySelectorAll("input")[1].checked = true;
          return void preview(1);
        }
        selected = project;
        restore.disabled = !changes.length;
        info.textContent = row.reason + " · " + project.bpm + " BPM";
        status.textContent = changes.length ? "Changes · " + changes.join(", ") : "Current project";
        code.textContent = project.code || "(empty code)";
        notes.hidden = !project.song.reference.notes;
        field(".history-notes div").textContent = project.song.reference.notes;
        code.scrollTop = 0;
      } catch {
        if (ticket !== id) return;
        info.textContent = "Unreadable revision";
        status.textContent = "Choose another revision.";
        code.textContent = "";
      }
    }
    rows.forEach((row, i) => {
      const label = document.createElement("label");
      label.innerHTML = '<input name="revision" type="radio"><span></span><small></small>';
      const input = label.querySelector("input")!;
      input.checked = i === 0;
      input.onchange = () => void preview(i);
      label.querySelector("span")!.textContent = row.title;
      label.querySelector("small")!.textContent = date.format(row.at) + (row.reason === RECOVERY ? " · Unsaved" : "");
      list.append(label);
    });
    await preview(0, true);
  }
  load().catch(() => {
    status.textContent = "Local history is unreadable. Clear history to reset it.";
    clear.disabled = false;
  });

  automatic.title = "Keep the latest " + HISTORY_LIMIT + " project revisions on this device";
  automatic.onchange = async () => {
    automatic.disabled = true;
    try {
      await archive.enable(automatic.checked);
      actions.enable(automatic.checked);
      if (!list.childElementCount) empty();
    } catch {
      automatic.checked = !automatic.checked;
      warning.textContent = "Could not change automatic history.";
    } finally { automatic.disabled = false; }
  };
  restore.onclick = () => {
    if (!selected || restore.disabled) return;
    dialog.close();
    actions.restore(selected);
  };
  function confirmation(show: boolean) {
    confirm.hidden = !show;
    field("footer").hidden = show;
    (show ? cancel : clear).focus();
  }
  clear.onclick = () => confirmation(true);
  cancel.onclick = () => confirmation(false);
  const remove = field<HTMLButtonElement>(".history-delete");
  remove.onclick = async () => {
    remove.disabled = true;
    try {
      automatic.checked = await archive.clear();
      automatic.disabled = false;
      actions.enable(automatic.checked, true);
      warning.textContent = "";
      confirmation(false);
      empty();
      automatic.focus();
    } catch {
      warning.textContent = "Could not clear history.";
    } finally { remove.disabled = false; }
  };
}

function changedFields(current: Project, other: Project) {
  const changes = new Set<string>();
  const labels = {
    code: "Code", bpm: "Tempo", song: "Arrangement or notes", loop: "Loop", rework: "Rework",
    completed: "Learning", favorites: "Favorites", snapshots: "Snapshots",
  };
  for (const key of Object.keys(labels) as (keyof Project)[])
    if (JSON.stringify(current[key]) !== JSON.stringify(other[key])) changes.add(labels[key]);
  return [...changes];
}
