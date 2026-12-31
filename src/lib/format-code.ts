import { ensureSyntaxTree, indentRange, syntaxTree } from "@codemirror/language";
import { type ChangeSpec, type EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { methods } from "../data/code-assist";
import { inferValue, isPatternValue } from "./editor-semantics";

// Keep explicit formatting bounded. A timeout must leave the entire selection unchanged.
const parseBudget = 150;

export type CodeFormat = {
  chains: "grouped" | "one-per-line" | "keep";
  indent: number;
  chainDepth: number;
  typeDepths: Record<string, number>;
};
type Span = { from: number; to: number };
const literal = new Set(["String", "TemplateString", "RegExp", "LineComment", "BlockComment"]);
export const chainCategories = [...new Set(Array.from(methods.values()).flatMap(method =>
  method.category ? [method.category] : []))].sort();

export function normalizeCodeFormat(input: unknown): CodeFormat {
  const o = input && typeof input === "object" ? input as Partial<CodeFormat> : {};
  const typeDepths: Record<string, number> = Object.create(null);
  for (const category of chainCategories) {
    const depth = o.typeDepths?.[category];
    if (depth === 1 || depth === 2 || depth === 3) typeDepths[category] = depth;
  }
  return {
    chains: o.chains === "one-per-line" || o.chains === "keep" ? o.chains : "grouped",
    indent: o.indent === 4 || o.indent === 8 ? o.indent : 2,
    chainDepth: o.chainDepth === 2 || o.chainDepth === 3 ? o.chainDepth : 1,
    typeDepths,
  };
}

function isWithin(ranges: readonly Span[], from: number, to: number) {
  return ranges.some(range => from >= range.from && to <= range.to && from < range.to);
}
function insideLiteral(node: SyntaxNode, pos: number) {
  for (let ancestor: SyntaxNode | null = node; ancestor; ancestor = ancestor.parent)
    if (literal.has(ancestor.name) && ancestor.from < pos && pos < ancestor.to) return true;
  return false;
}

function callLink(call: SyntaxNode) {
  if (call.name !== "CallExpression") return;
  const member = call.firstChild;
  const receiver = member?.firstChild, property = member?.lastChild;
  const dot = receiver?.nextSibling;
  if (member?.name === "MemberExpression" && receiver && property?.name === "PropertyName" &&
      (dot?.name === "." || dot?.name === "?.")) return { receiver, dot, property, end: call.to };
}

function chainChanges(state: EditorState, ranges: readonly Span[], format: CodeFormat): ChangeSpec[] | undefined {
  const tree = ensureSyntaxTree(state, ranges.at(-1)!.to, parseBudget);
  if (!tree) return;
  if (syntaxTree(state) !== tree) state = state.update({}).state;
  const changes: ChangeSpec[] = [];
  tree.iterate({ from: ranges[0].from, to: ranges.at(-1)!.to, enter({ node }) {
    if (node.name !== "CallExpression") return;
    const parent = node.parent;
    if (parent?.firstChild?.from === node.from && parent.firstChild.to === node.to &&
        parent.parent && callLink(parent.parent)) return;
    const links: NonNullable<ReturnType<typeof callLink>>[] = [];
    let base = node;
    for (let link = callLink(base); link; link = callLink(base)) {
      links.push(link);
      base = link.receiver;
    }
    if (!links.length) return;
    links.reverse();
    const group = links.map(link => {
      const receiver = inferValue(state, link.receiver);
      if (receiver && !isPatternValue(receiver)) return;
      return methods.get(state.sliceDoc(link.property.from, link.property.to))?.category;
    });
    const recognized = group.some(Boolean);
    const originalIndent = /^[ \t]*/.exec(state.doc.lineAt(base.from).text)![0];
    let column = base.to - state.doc.lineAt(base.to).from;
    for (const [i, link] of links.entries()) {
      const from = link.receiver.to, to = link.dot.from;
      const original = state.sliceDoc(from, to);
      const call = state.sliceDoc(to, link.end);
      const firstWidth = call.split("\n", 1)[0].length;
      const depth = format.typeDepths[group[i] ?? ""] ?? format.chainDepth;
      const indent = originalIndent + " ".repeat(format.indent * depth);
      const wrap = format.chains === "one-per-line" ||
        (format.chains === "grouped" && recognized &&
          ((links.length > 1 && (i === 0 || group[i] !== group[i - 1])) || column + firstWidth > 96));
      const insert = (format.chains === "keep" ? original.includes("\n") : wrap) ? "\n" + indent : "";
      const permitted = isWithin(ranges, from, to) && /^\s*$/.test(original) && !insideLiteral(link.dot, to);
      const layout = permitted && (format.chains !== "grouped" || recognized) ? insert : original;
      if (layout !== original) changes.push({ from, to, insert: layout });
      if (call.includes("\n")) column = call.length - call.lastIndexOf("\n") - 1;
      else if (layout.includes("\n")) column = layout.length - layout.lastIndexOf("\n") - 1 + call.length;
      else column += layout.length + call.length;
    }
  } });
  return changes;
}

/** Reindent selected code and change chain whitespace only. Strings and comments are source data. */
export function formatCode(state: EditorState, ranges: readonly Span[], format: CodeFormat) {
  if (!ranges.length) return state.changes([]);
  const tree = ensureSyntaxTree(state, ranges.at(-1)!.to, parseBudget);
  if (!tree) return state.changes([]);
  // ensureSyntaxTree advances the parser, but indentRange reads the immutable editor snapshot.
  // Adopt the completed tree locally before asking for indentation on newly pasted code.
  if (syntaxTree(state) !== tree) state = state.update({}).state;
  const indentation = new Map<number, ChangeSpec>();
  for (const range of ranges) indentRange(state, range.from, range.to).iterChanges((from, to, _newFrom, _newTo, insert) => {
    if (isWithin(ranges, from, to) && !insideLiteral(tree.resolveInner(from, 1), from) &&
        !insideLiteral(tree.resolveInner(to, 1), to)) indentation.set(from, { from, to, insert });
  });
  const indentChanges = state.changes([...indentation.values()]);
  const formattedIndent = state.update({ changes: indentChanges }).state;
  const mapped = ranges.map(({ from, to }) => ({ from: indentChanges.mapPos(from, -1), to: indentChanges.mapPos(to, 1) }));
  const chains = chainChanges(formattedIndent, mapped, format);
  if (!chains) return state.changes([]);
  const changes = indentChanges.compose(formattedIndent.changes(chains));
  return changes.apply(state.doc).eq(state.doc) ? state.changes([]) : changes;
}
