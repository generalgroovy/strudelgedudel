import { editDiff, type DiffBlock, type EditPlan } from "../lib/edit-preview";
import "./edit-preview.css";

function renderBlock({ side, line, text, marks }: DiffBlock) {
  const row = document.createElement("div");
  row.className = "diff-" + side;
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", (side === "before" ? "Before, line " : "After, line ") + line);
  const gutter = document.createElement("span");
  gutter.textContent = (side === "before" ? "− " : "+ ") + line;
  gutter.setAttribute("aria-hidden", "true");
  const code = document.createElement("code");
  // Draft text, including HTML-like samples and comments, is never markup.
  let cursor = 0;
  for (const { from, to } of marks) {
    const mark = document.createElement("mark");
    mark.textContent = text.slice(from, to);
    code.append(text.slice(cursor, from), mark);
    cursor = to;
  }
  code.append(text.slice(cursor));
  row.append(gutter, code);
  return row;
}

/** The checkbox belongs to one Code pane, including its cursor shortcut.
 * The callback owns the original undo transaction and history checkpoint. */
export function reviewEdit(
  el: HTMLElement, source: string, plan: EditPlan, draft: () => string, apply: () => void,
) {
  const pane = el.closest<HTMLElement>(".pane");
  if (!pane?.querySelector(".part-mixer [data-review-edits]:checked")) {
    apply();
    return;
  }
  // Editing a section field fires change on blur. Show the committed value
  // underneath the modal until Apply repaints the section from the new source.
  if (el instanceof HTMLInputElement) el.value = el.defaultValue;
  if (document.querySelector("dialog[open]")) return;
  const diff = editDiff(source, plan);
  if (!diff.length) return;
  const dialog = document.createElement("dialog");
  dialog.id = "edit-preview";
  dialog.setAttribute("aria-labelledby", "edit-preview-title");
  dialog.innerHTML = '<header><h2 id="edit-preview-title">Review edits</h2>' +
    '<span class="diff-before">− Before</span><span class="diff-after">+ After</span></header>' +
    '<div class="edit-diff" role="region" aria-label="Code changes" tabindex="0"></div>' +
    '<div role="alert"></div><footer><button autofocus>Cancel</button><button class="primary">Apply</button></footer>';
  const content = dialog.querySelector(".edit-diff")!;
  for (const group of diff) {
    const hunk = document.createElement("div");
    hunk.append(...group.map(renderBlock));
    content.append(hunk);
  }
  const [cancel, accept] = dialog.querySelectorAll("button");
  cancel.onclick = () => dialog.close();
  accept.onclick = () => {
    if (!dialog.open || accept.disabled) return;
    try {
      if (!el.isConnected || draft() !== source) throw Error("Draft changed. Cancel and try again.");
      apply();
      dialog.close();
      pane.querySelector<HTMLElement>(".editor-mount .cm-content")?.focus({ preventScroll: true });
    } catch (error) {
      dialog.querySelector('[role="alert"]')!.textContent = (error as Error).message;
      accept.disabled = true;
      cancel.focus();
    }
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
