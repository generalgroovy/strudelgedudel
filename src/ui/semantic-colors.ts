import { syntaxTree } from "@codemirror/language";
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";
import { codeColor, type CodeColor } from "../lib/editor-semantics";

const colors = new Map<CodeColor, Decoration>();
const tokens = new Set(["VariableName", "VariableDefinition", "PropertyName", "Label"]);
function visibleColors(view: EditorView) {
  const tree = syntaxTree(view.state);
  const ranges = view.visibleRanges.flatMap(({ from, to }) => {
    const marks: ReturnType<Decoration["range"]>[] = [];
    tree.iterate({ from, to, enter(node) {
      if (!tokens.has(node.name) || node.from < from || node.to > to) return;
      const role = codeColor(view.state, node.node);
      if (!role) return;
      let mark = colors.get(role);
      if (!mark) {
        mark = Decoration.mark({ class: "code-" + role });
        colors.set(role, mark);
      }
      marks.push(mark.range(node.from, node.to));
    } });
    return marks;
  });
  return Decoration.set(ranges, true);
}

export const semanticColors = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = visibleColors(view); }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || syntaxTree(update.state) !== syntaxTree(update.startState))
      this.decorations = visibleColors(update.view);
  }
}, { decorations: view => view.decorations });
