import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, historyKeymap } from "@codemirror/commands";
import { closeBracketsKeymap } from "@codemirror/autocomplete";
import { setDiagnostics } from "@codemirror/lint";
import type { SuggestionOrder } from "../lib/code-assist";
import type { CompileProblem } from "../lib/diagnostics";
import type { SourceRange } from "../lib/live";
import { dismissAssist, editingBasics, markTargets } from "./editor";

type Exercise = {
  subject: string;
  root: HTMLElement;
  view: EditorView;
  last: string;
};

/** One lazily mounted exercise per Learn pane. Edits live only for that pane's lifetime. */
export function createPractice(order: () => SuggestionOrder, stop: (button: HTMLElement) => void) {
  const editors = new Map<string, Exercise>();
  const edits = new Map<string, Map<string, string>>();
  const rowOf = (el: HTMLElement) => el.closest<HTMLElement>(".lesson-step");
  const buttonIn = (row: HTMLElement) => row.querySelector<HTMLButtonElement>('[data-action="preview-lesson"]')!;
  const source = (id: string, subject: string) => edits.get(id)?.get(subject);

  function show(button: HTMLElement, open: boolean, value?: string) {
    const pre = rowOf(button)!.querySelector("pre")!;
    pre.hidden = open;
    button.textContent = open ? "Done" : value === undefined ? "Try" : "Edit";
    button.setAttribute("aria-expanded", String(open));
    if (value !== undefined && pre.textContent !== value) pre.querySelector("code")!.textContent = value;
  }

  function close(id: string) {
    const current = editors.get(id);
    if (!current) return;
    const button = rowOf(current.root)?.querySelector<HTMLElement>('[data-action="try-lesson"]');
    if (button) show(button, false, source(id, current.subject));
    current.view.destroy();
    current.root.remove();
    editors.delete(id);
  }

  function toggle(id: string, subject: string, button: HTMLElement, original: string) {
    const done = editors.get(id)?.subject === subject;
    close(id);
    if (done) return;
    if (!edits.has(id)) edits.set(id, new Map());
    const scratch = edits.get(id)!;
    const root = document.createElement("div");
    root.className = "practice-editor";
    root.innerHTML = '<div class="practice-code"></div><div class="practice-tools"><span>Ctrl+Enter · Preview</span>' +
      '<button type="button">Reset</button></div><div class="practice-error" role="alert"></div>';
    const reset = root.querySelector("button")!;
    const problem = root.querySelector<HTMLElement>(".practice-error")!;
    const row = rowOf(button)!;
    const title = row.dataset.readerSection!;
    show(button, true);
    row.querySelector("pre")!.after(root);
    const view = new EditorView({
      parent: root.querySelector(".practice-code")!,
      doc: scratch.get(subject) ?? original,
      extensions: [
        editingBasics(order),
        EditorView.contentAttributes.of({ "aria-label": "Practice " + title, role: "textbox", spellcheck: "false" }),
        keymap.of([{ key: "Mod-Enter", run: () => { buttonIn(rowOf(root)!).click(); return true; } },
          ...closeBracketsKeymap, ...historyKeymap, ...defaultKeymap]),
        EditorView.updateListener.of(change => {
          if (!change.docChanged) return;
          const value = change.state.doc.toString();
          if (value === original) scratch.delete(subject);
          else scratch.set(subject, value);
          reset.disabled = value === original;
          // Finish CodeMirror's transaction before clearing timing and error decorations.
          queueMicrotask(() => {
            const row = rowOf(root);
            if (!row) return;
            stop(buttonIn(row));
            row.querySelector("pre code")!.textContent = value;
            if (problem.textContent) diagnose(buttonIn(row), value, null);
          });
        }),
      ],
    });
    reset.disabled = !scratch.has(subject);
    reset.onclick = () => {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: original }, selection: { anchor: 0 } });
      view.focus();
    };
    editors.set(id, { root, view, subject, last: "" });
    view.focus();
  }

  function active(button: HTMLElement) {
    const row = rowOf(button);
    if (!row) return;
    const editor = editors.get(row.closest<HTMLElement>(".pane")?.dataset.panelId ?? "");
    if (editor && row.contains(editor.root)) return editor;
  }

  function diagnose(button: HTMLElement, text: string, problem: CompileProblem | null) {
    const editor = active(button);
    if (!editor || editor.view.state.doc.toString() !== text) return;
    const { view, root } = editor;
    root.querySelector(".practice-error")!.textContent = problem?.message ?? "";
    const r = problem?.range;
    const valid = r && Number.isInteger(r.from) && Number.isInteger(r.to) && r.from >= 0 && r.from <= r.to && r.to <= text.length;
    view.dispatch(setDiagnostics(view.state, valid ? [{ ...r, message: problem!.message, severity: "error" }] : []));
  }

  return {
    toggle, source, diagnose,
    mount(id: string, pane: HTMLElement) {
      if (!edits.has(id)) return;
      const editor = editors.get(id);
      if (editor?.last) {
        editor.last = "";
        editor.view.dispatch({ effects: markTargets.of([]) });
      }
      for (const button of pane.querySelectorAll<HTMLElement>('[data-action="try-lesson"]')) {
        const subject = button.dataset.subject!;
        const open = editor?.subject === subject;
        show(button, open, source(id, subject));
        if (open) {
          rowOf(button)!.querySelector("pre")!.after(editor.root);
          editor.view.requestMeasure();
        }
      }
    },
    dismiss(id: string, target: Element) {
      const current = editors.get(id);
      return current?.root.contains(target) && dismissAssist(current.view);
    },
    paint(button: HTMLElement, ranges: SourceRange[]) {
      const current = active(button);
      if (!current) return;
      const key = ranges.map(r => r.from + "-" + r.to).join(",");
      if (key === current.last) return;
      current.last = key;
      current.view.dispatch({ effects: markTargets.of(ranges) });
    },
    remove(id: string) { close(id); edits.delete(id); },
  };
}
