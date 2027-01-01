import { exportProject, importProject, PROJECT_FILE_BYTES, type Draft, type Project, type openDocument } from "../lib/project";
import { PLAY_LIMIT } from "../lib/audio";
import { createHistory } from "./history";

interface Options {
  store: ReturnType<typeof openDocument<Project>>;
  current(): Project;
  apply(next: Draft | Project, showEditor: boolean): void;
  notify(message: string): void;
  status(message: string): void;
  download(filename: string, text: string, type: string): void;
}

/** One owner for destructive document transitions, distinct from CodeMirror typing undo. */
export function createProjectFiles({ store, current, apply, notify, status, download }: Options) {
  const input = document.querySelector<HTMLInputElement>("#project-file")!;
  const undo = document.querySelector<HTMLButtonElement>("#undo-load")!;
  const warning = document.querySelector<HTMLElement>("#save-warning")!;
  const size = document.querySelector<HTMLElement>("#size-warning")!;
  warning.hidden = !store.protectedData;
  size.hidden = current().code.length <= PLAY_LIMIT;
  document.getElementById("recover-project")!.hidden = store.backup === null;
  let previous: Draft | Project | undefined;
  const history = createHistory({
    current, initial: store.value, notify,
    restore(next) { replace(next, "Revision restored."); },
  });

  function remember(draft?: Draft) {
    previous = structuredClone(draft ?? current());
    undo.disabled = false;
    undo.title = draft ? "Undo the last control change or load" : "Restore the previous project";
  }

  function replace(next: Project, message: string) {
    remember();
    apply(next, true);
    notify(message + " Undo restores the previous project.");
  }

  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > PROJECT_FILE_BYTES) throw new Error("Choose a project up to 32 MiB.");
      const next = importProject(await file.text(), current().favorites);
      history.checkpoint("Before import");
      replace(next, "Project imported.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not import this project.");
    } finally { input.value = ""; }
  };

  function save() {
    const project = current();
    const ok = store.write(project);
    warning.hidden = ok;
    size.hidden = project.code.length <= PLAY_LIMIT;
    history.changed(ok);
    return ok;
  }

  function command(name: string) {
    switch (name) {
      case "undo-code": {
        if (!previous) break;
        history.checkpoint("Before undo");
        const restore = previous;
        previous = undefined;
        undo.disabled = true;
        apply(restore, false);
        status("song" in restore ? "Previous project restored." : "Previous code and tempo restored.");
        break;
      }
      case "history": history.open(); break;
      case "import-project": input.click(); break;
      case "export-project": {
        const { text, oversized } = exportProject(current());
        download("strudelgedudel-project.json", text, "application/json");
        notify(oversized
          ? "Backup exceeds the 32 MiB import limit. Also export .strudel from Draft tools."
          : "Project exported. Audio files are not included.");
        break;
      }
      case "recover-project":
        if (store.backup !== null) download("project-recovery.json", store.backup, "application/json");
        break;
      default: return false;
    }
    return true;
  }
  return {
    command, save, checkpoint: history.checkpoint, rememberProject: () => remember(),
    rememberDraft(loading = false) {
      if (loading) history.checkpoint("Before load");
      const { code, bpm, loop, rework } = current();
      remember({ code, bpm, loop, rework });
    },
  };
}
