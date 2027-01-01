import { Compartment, EditorSelection, EditorState, StateEffect, StateField, Transaction, type ChangeSet, type SelectionRange } from "@codemirror/state";
import { Decoration, EditorView, keymap, lineNumbers, highlightActiveLineGutter, type DecorationSet } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from "@codemirror/commands";
import { setDiagnostics, lintGutter } from "@codemirror/lint";
import { clearSnippet, closeBrackets, closeBracketsKeymap, closeCompletion, completionStatus, startCompletion } from "@codemirror/autocomplete";
import { bracketMatching, ensureSyntaxTree, HighlightStyle, indentUnit, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { codeAssistance } from "./code-assist";
import type { SuggestionOrder } from "../lib/code-assist";
import { semanticColors } from "./semantic-colors";
import { createPerformance } from "./performance";
import { gotoLine, openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { tags } from "@lezer/highlight";
import type { LiveFrame, SourceRange } from "../lib/live";
import type { CompileProblem } from "../lib/diagnostics";
import { definitionAt } from "../lib/draft-symbols";
import { callHelp, symbolHelp } from "../lib/code-assist";
import { formatCode, type CodeFormat } from "../lib/format-code";
import { songChoices } from "../lib/controls";
import { addParts } from "../lib/parts";
import type { Part, SongSetup } from "../lib/new-song";

const delimiters = new Map([["(", ")"], ["[", "]"], ["{", "}"], ["<", ">"], ['"', '"'], ["'", "'"], ["`", "`"]]);
export function quotedContents(state: EditorState, pos: number, side: -1 | 1): SourceRange | null {
  const tree = ensureSyntaxTree(state, Math.min(pos + 1, state.doc.length), 50) ?? syntaxTree(state);
  const character = side < 0 ? pos - 1 : pos;
  for (let node = tree.resolveInner(pos, side); node.parent; node = node.parent) {
    if (node.name === "Interpolation") return null;
    if (node.name !== "String" && node.name !== "TemplateString") continue;
    const open = state.sliceDoc(node.from, node.from + 1);
    if (character <= node.from || character >= node.to - 1 || !['"', "'", "`"].includes(open) ||
        state.sliceDoc(node.to - 1, node.to) !== open || node.lastChild?.type.isError) return null;
    return { from: node.from + 1, to: node.to - 1 };
  }
  return null;
}
const selectQuotedText = EditorView.domEventHandlers({
  dblclick(event, view) {
    if (event.button || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return false;
    const point = view.posAndSideAtCoords({ x: event.clientX, y: event.clientY });
    const range = point && quotedContents(view.state, point.pos, point.assoc);
    if (!range) return false;
    view.dispatch({ selection: { anchor: range.from, head: range.to }, userEvent: "select.pointer" });
    return true;
  },
});
const surroundSelection = EditorView.inputHandler.of((view, from, to, input) => {
  const close = delimiters.get(input), main = view.state.selection.main;
  if (!close || view.compositionStarted || view.state.readOnly || main.empty || from !== main.from || to !== main.to) return false;
  const changes = view.state.changeByRange(range => {
    if (range.empty) return { changes: { from: range.from, insert: input }, range: EditorSelection.cursor(range.from + 1) };
    return { changes: [{ from: range.from, insert: input }, { from: range.to, insert: close }],
      range: EditorSelection.range(range.anchor + 1, range.head + 1) };
  });
  view.dispatch(changes, { userEvent: "input.type", annotations: isolateHistory.of("full"), scrollIntoView: true });
  return true;
});

// Keep the insertion point in view even after scrolling away from it. Shared
// edits, playback marks and template controls must leave other views alone.
const followTyping = EditorState.transactionExtender.of(tr => {
  if (!tr.docChanged || !(tr.isUserEvent("input.type") || tr.isUserEvent("input.paste") ||
    tr.isUserEvent("input.complete") || tr.isUserEvent("input.indent") || tr.isUserEvent("delete"))) return null;
  return { effects: EditorView.scrollIntoView(tr.newSelection.main.head, { y: "nearest", yMargin: 28 }) };
});

export const markTargets = StateEffect.define<SourceRange[]>();
const activeMark = Decoration.mark({ class: "sounding-token" });
const targets = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(previous, tr) {
    for (const e of tr.effects) if (e.is(markTargets)) {
      return Decoration.set(e.value.map(r => activeMark.range(r.from, r.to)), true);
    }
    return tr.docChanged ? Decoration.none : previous;
  },
  provide: field => EditorView.decorations.from(field),
});
const syntax = HighlightStyle.define([
  { tag: tags.comment, color: "#88999d", fontStyle: "italic" },
  { tag: [tags.string, tags.special(tags.string)], color: "#b6dbb9" },
  { tag: tags.number, color: "#dfbb91" },
  { tag: [tags.keyword, tags.operatorKeyword], color: "#c0addf" },
  { tag: tags.function(tags.variableName), color: "#a9cbde" },
  { tag: tags.propertyName, color: "#d1c7df" },
]);
/** Shared by the song and the on-demand lesson editor. Each gets its own undo history. */
export function editingBasics(order: () => SuggestionOrder) {
  return [history(), surroundSelection, followTyping, closeBrackets(), bracketMatching(),
    codeAssistance(order), syntaxHighlighting(syntax), semanticColors, EditorView.darkTheme.of(true),
    targets, EditorView.lineWrapping, selectQuotedText];
}

export function dismissAssist(view: EditorView) {
  if (completionStatus(view.state) === "active") return closeCompletion(view);
  return clearSnippet(view);
}

type EditorPosition = { selection: EditorSelection; scroll: ReturnType<EditorView["scrollSnapshot"]> };

export function createEditor(parent: HTMLElement, stage: HTMLElement, source: string,
  changed: (code: string, changes: ChangeSet) => void, notify: (message: string) => void,
  suggestionOrder: () => SuggestionOrder, openReference: (id: string) => void, codeFormat: () => CodeFormat) {
  const performance = createPerformance(stage);
  const indentation = new Compartment();
  const choices = parent.parentElement!.querySelector<HTMLElement>(".song-choices")!;
  const caret = parent.parentElement!.querySelector<HTMLElement>("[data-caret]")!;
  function showPosition(state: EditorState) {
    const pos = state.selection.main.head, line = state.doc.lineAt(pos);
    const label = "Ln " + line.number + "  Col " + (pos - line.from + 1);
    if (caret.textContent !== label) caret.textContent = label;
  }
  let choiceKey = "";
  function refreshChoices(state: EditorState) {
    const options = songChoices(state);
    const key = options.map(c => c.name + ":" + c.values.join(",")).join("/");
    if (key !== choiceKey) {
      choiceKey = key;
      choices.hidden = !options.length;
      choices.replaceChildren(...options.map(c => {
        const label = document.createElement("label"), select = document.createElement("select");
        const title = c.name === "PLAY" ? "Part" : c.name[0] + c.name.slice(1).toLowerCase();
        select.setAttribute("aria-label", "Template " + title);
        select.replaceChildren(...c.values.map(value => new Option(value, value)));
        select.onchange = () => {
          const current = songChoices(view.state).find(row => row.name === c.name);
          if (!current?.values.includes(select.value)) return;
          view.dispatch({ changes: { from: current.from, to: current.to, insert: select.value },
            annotations: isolateHistory.of("full"), userEvent: "input.variation" });
        };
        label.append(title, select);
        return label;
      }));
    }
    options.forEach((c, i) => { choices.children[i].querySelector("select")!.value = c.value; });
  }
  let lastKey = "";
  let lastProblem: CompileProblem | null = null;
  let previousLocation: SelectionRange | null = null;
  function goToDefinition(editor: EditorView) {
    const origin = editor.state.selection.main;
    const target = definitionAt(editor.state, origin.head);
    if (!target) {
      const help = symbolHelp(editor.state, origin.head, -1)?.help ?? symbolHelp(editor.state, origin.head, 1)?.help ??
        callHelp(editor.state, origin.head)?.help;
      if (help) openReference(help.reference ?? "runtime:" + help.name);
      else notify("Place the cursor on a draft name or a Strudel function.");
      return true;
    }
    previousLocation = origin;
    reveal({ from: target.from, to: target.to }, true);
    return true;
  }
  function goBack(editor: EditorView) {
    if (!previousLocation) return false;
    const selection = previousLocation;
    previousLocation = null;
    editor.dispatch({ selection, scrollIntoView: true });
    editor.focus();
    return true;
  }
  function format(editor: EditorView, wholeIfEmpty: boolean) {
    const selected = editor.state.selection.ranges.filter(range => !range.empty);
    if (!selected.length && !wholeIfEmpty) return openSearchPanel(editor);
    const ranges = selected.length ? selected : [{ from: 0, to: editor.state.doc.length }];
    const changes = formatCode(editor.state, ranges, codeFormat());
    if (!changes.empty) editor.dispatch({ changes, annotations: isolateHistory.of("full"), userEvent: "input.format" });
    else notify("No formatting changes.");
    return true;
  }
  const view = new EditorView({
    parent,
    state: EditorState.create({ doc: source, extensions: [
      lineNumbers(), highlightActiveLineGutter(), editingBasics(suggestionOrder), lintGutter(), search({ top: true }),
      indentation.of(indentUnit.of(" ".repeat(codeFormat().indent))),
      EditorView.contentAttributes.of({ role: "textbox", "aria-label": "Strudel code", "aria-multiline": "true", spellcheck: "false" }),
      keymap.of([{ key: "Mod-f", run: editor => format(editor, false) }, { key: "Mod-Shift-f", run: editor => format(editor, true) },
        { key: "Mod-h", run: openSearchPanel }, { key: "F12", run: goToDefinition }, { key: "Alt-ArrowLeft", run: goBack },
        ...closeBracketsKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.updateListener.of(update => {
        if (update.selectionSet || update.docChanged) showPosition(update.state);
        if (update.docChanged) {
          refreshChoices(update.state);
          previousLocation = previousLocation?.map(update.changes) ?? null;
          lastKey = ""; changed(update.state.doc.toString(), update.changes);
        }
      }),
    ] }),
  });
  showPosition(view.state);
  refreshChoices(view.state);
  function reveal(range: SourceRange, select: boolean) {
    if (range.from < 0 || range.to > view.state.doc.length || range.from > range.to) return;
    view.dispatch({ ...(select ? { selection: { anchor: range.from, head: range.to } } : {}),
      effects: EditorView.scrollIntoView(range.from, { y: range.from === 0 ? "start" : "nearest", yMargin: 36 }) });
    if (select) view.focus();
    if (range.from === 0) view.scrollDOM.scrollTop = 0;
  }
  return {
    cursor: () => view.state.selection.main.head,
    applySongEdit(source: string, plan: { changes: { from: number; to: number; insert: string }[]; position: number }) {
      if (view.state.doc.toString() !== source) throw Error("The draft changed. Try again.");
      view.dispatch({ changes: plan.changes, selection: { anchor: plan.position },
        annotations: isolateHistory.of("full"), userEvent: "input.parts", scrollIntoView: true });
      view.focus();
    },
    addParts(ids: Part[], rhythm: SongSetup["rhythm"]) {
      try {
        const { changes, position } = addParts(view.state.doc.toString(), ids, rhythm);
        view.dispatch({ changes, selection: { anchor: position }, scrollIntoView: true,
          annotations: isolateHistory.of("full"), userEvent: "input.parts" });
        view.focus();
      } catch (error) {
        notify(error instanceof SyntaxError ? "Finish the current code before adding parts." : (error as Error).message);
      }
    },
    format() { view.focus(); format(view, true); },
    setIndentation(width: number) {
      view.dispatch({ effects: indentation.reconfigure(indentUnit.of(" ".repeat(width))) });
    },
    position: (): EditorPosition => ({ selection: view.state.selection, scroll: view.scrollSnapshot() }),
    restorePosition(position: EditorPosition) {
      view.dispatch({ selection: position.selection, effects: position.scroll });
    },
    suggest() { view.focus(); startCompletion(view); },
    definition() { view.focus(); goToDefinition(view); },
    back() { if (!goBack(view)) notify("Use Go to definition first to set a return point."); },
    closeSuggestions: () => closeCompletion(view),
    dismissAssist: () => dismissAssist(view),
    find: () => openSearchPanel(view),
    goToLine: () => gotoLine(view),
    diagnose(problem: CompileProblem | null, scroll = false) {
      if (lastProblem === problem) {
        if (scroll && problem?.range) reveal(problem.range, false);
        return;
      }
      lastProblem = problem;
      const range = problem?.range;
      if (!range) {
        view.dispatch(setDiagnostics(view.state, []));
        return;
      }
      if (range.from < 0 || range.to < range.from || range.to > view.state.doc.length) return;
      view.dispatch(setDiagnostics(view.state, [{ ...range, severity: "error", message: problem.message }]));
      if (scroll) reveal(range, false);
    },
    replace(next: string, changes?: ChangeSet) {
      const doc = view.state.doc;
      if (doc.toString() === next) return;
      const shared = changes?.length === doc.length && changes.apply(doc).toString() === next;
      if (!shared) previousLocation = null;
      view.dispatch({
        changes: shared ? changes : { from: 0, to: doc.length, insert: next }, annotations: Transaction.addToHistory.of(false),
      });
    },
    mark(ranges: SourceRange[], follow: boolean) {
      const key = ranges.map(r => r.from + "-" + r.to).join(",");
      if (key === lastKey) return;
      lastKey = key;
      view.dispatch({ effects: markTargets.of(ranges) });
      if (follow && ranges.length && !view.hasFocus) reveal(ranges[0], false);
    },
    focus: () => view.focus(),
    reveal: (range: SourceRange) => reveal(range, true),
    paintStage: (frame: LiveFrame | null) => performance.paint(frame),
    destroy() { performance.destroy(); view.destroy(); },
  };
}
