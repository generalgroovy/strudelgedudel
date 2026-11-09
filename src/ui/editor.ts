import { EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import { Decoration, EditorView, keymap, lineNumbers, highlightActiveLineGutter, type DecorationSet } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { javascript } from "@codemirror/lang-javascript";
import { tags } from "@lezer/highlight";
import type { SourceRange } from "../lib/live";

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
  const view = new EditorView({
    parent,
    state: EditorState.create({ doc: source, extensions: [
      lineNumbers(), highlightActiveLineGutter(), history(), bracketMatching(), javascript(), syntaxHighlighting(syntax),
      EditorView.darkTheme.of(true), targets, EditorView.lineWrapping,
      EditorView.contentAttributes.of({ role: "textbox", "aria-label": "Strudel code", "aria-multiline": "true", spellcheck: "false" }),
      keymap.of([...historyKeymap, ...defaultKeymap, indentWithTab]),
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
