import { EditorSelection, EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import { Decoration, EditorView, keymap, lineNumbers, highlightActiveLineGutter, type DecorationSet } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from "@codemirror/commands";
import { setDiagnostics, lintGutter } from "@codemirror/lint";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { bracketMatching, ensureSyntaxTree, HighlightStyle, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { javascript } from "@codemirror/lang-javascript";
import { gotoLine, openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { tags } from "@lezer/highlight";
import type { SourceRange } from "../lib/live";
import type { CompileProblem } from "../lib/diagnostics";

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

const markTargets = StateEffect.define<SourceRange[]>();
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
export function createEditor(parent: HTMLElement, source: string, changed: (code: string) => void) {
  let lastKey = "";
  let lastProblem: CompileProblem | null = null;
  const view = new EditorView({
    parent,
    state: EditorState.create({ doc: source, extensions: [
      lineNumbers(), highlightActiveLineGutter(), history(), surroundSelection, closeBrackets(), bracketMatching(), javascript(), syntaxHighlighting(syntax),
      EditorView.darkTheme.of(true), targets, EditorView.lineWrapping, lintGutter(), selectQuotedText, search({ top: true }),
      EditorView.contentAttributes.of({ role: "textbox", "aria-label": "Strudel code", "aria-multiline": "true", spellcheck: "false" }),
      keymap.of([{ key: "Mod-h", run: openSearchPanel }, ...closeBracketsKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.updateListener.of(update => {
        if (update.docChanged) { lastKey = ""; changed(update.state.doc.toString()); }
      }),
    ] }),
  });
  function reveal(range: SourceRange, select: boolean) {
    if (range.from < 0 || range.to > view.state.doc.length || range.from >= range.to) return;
    view.dispatch({ ...(select ? { selection: { anchor: range.from, head: range.to } } : {}),
      effects: EditorView.scrollIntoView(range.from, { y: "nearest", yMargin: 36 }) });
    if (select) view.focus();
  }
  return {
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
    replace(next: string) {
      if (view.state.doc.toString() !== next) view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next }, annotations: Transaction.addToHistory.of(false),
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
    destroy: () => view.destroy(),
  };
}
