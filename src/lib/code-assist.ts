import { CompletionContext, type Completion, type CompletionResult, insertCompletionText, pickedCompletion, snippet } from "@codemirror/autocomplete";
import { localCompletionSource, snippets as javascriptSnippets } from "@codemirror/lang-javascript";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { EditorSelection, type EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { globals, methods, pitchValues, soundValues, trackSnippets, type CodeHelp } from "../data/code-assist";
import { draftProperties } from "./draft-symbols";

function nodeAt(state: EditorState, pos: number, side: -1 | 1 = -1) {
  const tree = ensureSyntaxTree(state, Math.min(pos + 1, state.doc.length), 35) ?? syntaxTree(state);
  return tree.resolveInner(pos, side);
}

function wordEnd(state: EditorState, pos: number, token: RegExp) {
  return pos + (token.exec(state.sliceDoc(pos, state.doc.lineAt(pos).to))?.[0].length ?? 0);
}
const identifierTail = /^[\w$]*/;
const miniTail = /^[a-zA-Z0-9#~]*/;

// Complete just the name when editing an existing call. Otherwise put the caret
// between the new parentheses (or after them for a call without arguments).
function insertName(call: boolean, takesArguments = false, token = identifierTail): NonNullable<Completion["apply"]> {
  return (view, option, from, to) => {
    const state = view.state;
    const end = wordEnd(state, to, token);
    const existing = call && /^\s*\(/.test(state.sliceDoc(end));
    const text = option.label + (call && !existing ? "()" : "");
    const change = insertCompletionText(state, text, from, end);
    if (call && !existing && takesArguments && change.selection instanceof EditorSelection) {
      change.selection = EditorSelection.create(change.selection.ranges.map(range => EditorSelection.cursor(range.head - 1)), change.selection.mainIndex);
    }
    view.dispatch({ ...change, annotations: pickedCompletion.of(option) });
  };
}

function functionOptions(scope: Map<string, CodeHelp>, member: boolean): Completion[] {
  const favorites = member ? ["s", "gain", "lpf", "slow"] : ["note", "s", "stack", "setcpm"];
  return Array.from(scope.values(), help => {
    const params = help.signature.slice(help.name.length);
    return { label: help.name, detail: params || "signal / pattern", info: help.summary,
      type: params ? (member ? "method" : "function") : "constant", boost: favorites.includes(help.name) ? 5 : 0,
      apply: insertName(!!params, params !== "()") };
  });
}
function musicSnippets(member: boolean): Completion[] {
  return trackSnippets.filter(row => !!row.member === member).map(row => {
    const apply = snippet(row.template);
    return { label: row.label, detail: "snippet", info: row.detail + ". Tab moves to the next editable field.", type: "snippet",
      apply: (view, option, from, to) => apply(view, option, from, wordEnd(view.state, to, identifierTail)) };
  });
}

const roots = [...functionOptions(globals, false), ...musicSnippets(false), ...javascriptSnippets.filter(option => option.label !== "import"),
  ...["const", "let", "return"].map(label => ({ label, type: "keyword" }))];
const chains = [...functionOptions(methods, true), ...musicSnippets(true)];
const valueInsertion = insertName(false, false, miniTail);
const sounds: Completion[] = soundValues.map(label => ({ label, detail: "built-in sound", type: "constant", apply: valueInsertion }));
const notes: Completion[] = [
  ...pitchValues.map(label => ({ label, detail: "pitch", type: "constant", boost: label.endsWith("4") ? 2 : 0, apply: valueInsertion })),
  { label: "~", detail: "rest", type: "constant", apply: valueInsertion },
];
const staticMembers = new Map<string, Completion[]>();
for (const [name, obj] of Object.entries({ Math, JSON, Array, Object, Number, String, Date })) {
  staticMembers.set(name, Object.getOwnPropertyNames(obj).filter(key => !["length", "name", "prototype", "caller", "arguments"].includes(key)).map(key => {
    const fn = typeof Object.getOwnPropertyDescriptor(obj, key)?.value === "function";
    return { label: key, detail: name, type: fn ? "method" : "constant", apply: insertName(fn, fn) };
  }));
  roots.push({ label: name, type: "namespace" });
}

function callee(list: SyntaxNode) {
  if (list.name !== "ArgList" || list.parent?.name !== "CallExpression") return null;
  const expression = list.parent.firstChild;
  if (expression?.name === "VariableName") return expression;
  return expression?.name === "MemberExpression" && expression.lastChild?.name === "PropertyName" ? expression.lastChild : null;
}
function isLocal(state: EditorState, node: SyntaxNode) {
  const name = state.sliceDoc(node.from, node.to);
  return localCompletionSource(new CompletionContext(state, node.to, true))?.options.some(o => o.label === name);
}
function helpFor(state: EditorState, name: SyntaxNode) {
  const label = state.sliceDoc(name.from, name.to);
  if (name.name === "PropertyName") {
    const receiver = name.parent?.firstChild;
    if (receiver && foreignMembers(state, receiver)) return undefined;
    return methods.get(label);
  }
  if (name.name === "VariableName" && !isLocal(state, name)) return globals.get(label);
}

// Known JavaScript receivers get their own properties. Unknown names may hold
// patterns, as in bass.gain(...) or a callback's p.fast(...).
function foreignMembers(state: EditorState, receiver: SyntaxNode): Completion[] | undefined {
  if (receiver.name === "VariableName") {
    const label = state.sliceDoc(receiver.from, receiver.to);
    if (!isLocal(state, receiver)) return staticMembers.get(label);
    const keys = draftProperties(state, receiver);
    if (keys) return Array.from(keys.keys(), label => ({ label, type: "property", detail: "in this object", apply: insertName(false) }));
  }
  if (["Number", "BooleanLiteral", "RegExp", "ObjectExpression", "ArrayExpression"].includes(receiver.name)) return [];
  if (receiver.name === "String" && state.sliceDoc(receiver.from, receiver.from + 1) === "'") return [];
}

function inString(context: CompletionContext, node: SyntaxNode): CompletionResult | null {
  const { state, pos, explicit } = context;
  const quote = state.sliceDoc(node.from, node.from + 1);
  if (pos <= node.from || (pos === node.to && pos > node.from + 1 && !node.lastChild?.type.isError && state.sliceDoc(pos - 1, pos) === quote)) return null;
  const list = node.parent;
  const name = list && callee(list);
  if (!name || list?.firstChild?.nextSibling?.from !== node.from) return null;
  const help = helpFor(state, name);
  const options = help?.name === "note" ? notes : help?.name === "s" || help?.name === "sound" ? sounds : null;
  if (!options) return null;
  const before = state.sliceDoc(Math.max(node.from + 1, state.doc.lineAt(pos).from), pos);
  const prefix = /(?:^|[\s[<,{|])([a-zA-Z~][a-zA-Z0-9#]*|)$/.exec(before);
  if (!prefix || (!explicit && !prefix[1])) return null;
  return { from: pos - prefix[1].length, options, validFor: /^[a-zA-Z0-9#~]*$/ };
}

export function proposeCode(context: CompletionContext): CompletionResult | null {
  const { state, pos, explicit } = context;
  const node = nodeAt(state, pos);
  for (let p: SyntaxNode | null = node; p; p = p.parent) {
    if (p.name === "Interpolation") break;
    if (["LineComment", "BlockComment", "RegExp"].includes(p.name)) return null;
    if (p.name === "String" || p.name === "TemplateString") return inString(context, p);
  }
  const word = context.matchBefore(/[\w$]+/);
  const member = node.parent?.name === "MemberExpression" && [".", "?.", "PropertyName"].includes(node.name) ? node.parent : null;
  if (member && member.firstChild) {
    const options = foreignMembers(state, member.firstChild) ?? chains;
    return { from: word?.from ?? pos, options, validFor: /^[\w$]*$/ };
  }
  if (["VariableDefinition", "PropertyDefinition", "PropertyName", "Number", "Label"].includes(node.name) || (!word && !explicit)) return null;
  const local = localCompletionSource(context)?.options ?? [];
  const names = new Set(local.map(option => option.label));
  const options = local.map(option => ({ ...option, detail: "in this draft", boost: 12, apply: insertName(false) }));
  return { from: word?.from ?? pos, options: [...options, ...roots.filter(option => !names.has(option.label))], validFor: /^[\w$]*$/ };
}

export function symbolHelp(state: EditorState, pos: number, side: -1 | 1) {
  const node = nodeAt(state, pos, side);
  const help = helpFor(state, node);
  return help && { help, from: node.from, to: node.to };
}

export function callHelp(state: EditorState, pos: number) {
  for (let node: SyntaxNode | null = nodeAt(state, pos); node; node = node.parent) {
    if (node.name !== "ArgList" || pos <= node.from || (node.lastChild?.name === ")" && pos >= node.lastChild.to)) continue;
    const name = callee(node);
    const help = name && helpFor(state, name);
    if (!help || !help.signature.includes("(")) return null;
    let argument = 0;
    for (let child = node.firstChild; child && child.to <= pos; child = child.nextSibling) {
      if (child.name === ",") argument++;
    }
    return { help, argument };
  }
  return null;
}

/** A documented tuple such as [cycles, pattern] occupies one argument. */
export function parameterNames(signature: string): string[] {
  const open = signature.indexOf("(");
  if (open < 0) return [];
  const body = signature.slice(open + 1, -1), parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "[") depth++;
    else if (body[i] === "]") depth--;
    else if (body[i] === "," && !depth) { parts.push(body.slice(start, i).trim()); start = i + 1; }
  }
  if (body.trim()) parts.push(body.slice(start).trim());
  return parts;
}
