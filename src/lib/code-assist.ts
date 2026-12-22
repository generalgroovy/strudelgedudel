import { CompletionContext, type Completion, type CompletionResult, type CompletionSection, insertCompletionText, pickedCompletion, snippet } from "@codemirror/autocomplete";
import { localCompletionSource, snippets as javascriptSnippets } from "@codemirror/lang-javascript";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { EditorSelection, type EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { globals, methods, pitchValues, instruments, scaleValues, chordValues, startingValues, trackSnippets, type CodeHelp } from "../data/code-assist";
import { objectProperties, propertyValue } from "./draft-symbols";
import { inferValue, isPatternValue } from "./editor-semantics";
import type { RuntimeEntry } from "./runtime-index";

function nodeAt(state: EditorState, pos: number, side: -1 | 1 = -1) {
  const tree = ensureSyntaxTree(state, Math.min(pos + 1, state.doc.length), 35) ?? syntaxTree(state);
  return tree.resolveInner(pos, side);
}

function wordEnd(state: EditorState, pos: number, token: RegExp) {
  return pos + (token.exec(state.sliceDoc(pos, state.doc.lineAt(pos).to))?.[0].length ?? 0);
}
const identifierTail = /^[\w$]*/;
const miniTail = /^[a-zA-Z0-9_#~^]*/;
const scaleTail = /^[a-zA-Z0-9_#~^:]*/;
const sections = new Map<string, CompletionSection>();
function section(name: string) {
  let value = sections.get(name);
  if (!value) {
    value = { name, rank: "dynamic" };
    sections.set(name, value);
  }
  return value;
}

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
      section: section(help.category ?? "Patterns"), type: params ? (member ? "method" : "function") : "constant", boost: favorites.includes(help.name) ? 5 : 0,
      apply: insertName(!!params, params !== "()") };
  });
}
function musicSnippets(member: boolean): Completion[] {
  return trackSnippets.filter(row => !!row.member === member).map(row => {
    const apply = snippet(row.template);
    return { label: row.label, detail: "snippet", section: section("Snippets"), info: row.detail + ". Tab moves to the next editable field.", type: "snippet",
      apply: (view, option, from, to) => apply(view, option, from, wordEnd(view.state, to, identifierTail)) };
  });
}

const roots: Completion[] = [...functionOptions(globals, false), ...musicSnippets(false),
  ...javascriptSnippets.filter(option => option.label !== "import").map(option => ({ ...option, section: section("JavaScript") })),
  ...["const", "let", "return"].map(label => ({ label, type: "keyword", section: section("JavaScript") }))];
const chains = [...functionOptions(methods, true), ...musicSnippets(true)];
const runtimeRoots = new Map<string, CodeHelp>(), runtimeMembers = new Map<string, CodeHelp>();

// Keep low-level internals out of the default proposals. F12 can still look
// them up. Replacing the engine must not duplicate the completion options.
export function indexRuntime(entries: RuntimeEntry[]) {
  for (const [i, side] of (["global", "member"] as const).entries()) {
    const target = i ? runtimeMembers : runtimeRoots;
    const proposals = i ? chains : roots;
    const extras = new Map<string, CodeHelp>();
    target.clear();
    proposals.length = curatedLengths[i];
    for (const entry of entries) {
      const { name, control } = entry;
      if (!entry[side] || (i ? methods : globals).has(name)) continue;
      const callable = entry[side] === "function";
      const info = {
        name, signature: name + (callable ? control ? "(value)" : "(…)" : ""),
        summary: (control ? "Strudel control" : i ? "Pattern member" : "Strudel global") + " · F12 for details",
        reference: "runtime:" + name, category: "More controls",
      };
      target.set(name, info);
      if (callable && control && !name.startsWith("_")) extras.set(name, info);
    }
    // CodeMirror scores an exact match 100 above a prefix. A short alias
    // such as lp must leave a preferred prefix such as lpf (+5) first.
    proposals.push(...functionOptions(extras, !!i).map(option => ({ ...option, boost: -99 })));
  }
}
const valueInsertion = insertName(false, false, miniTail);
const sounds: Completion[] = instruments.map(({ name, group, detail }) => ({
  label: name, section: section(group), detail, type: "constant", apply: valueInsertion,
}));
const notes: Completion[] = [
  ...pitchValues.map(label => ({ label, detail: "pitch", type: "constant", boost: label.endsWith("4") ? 2 : 0, apply: valueInsertion })),
  { label: "~", detail: "rest", type: "constant", apply: valueInsertion },
];
const scales: Completion[] = scaleValues.map(label => ({
  label, detail: "scale", type: "constant", boost: label.startsWith("C4:") ? 2 : 0,
  apply: insertName(false, false, scaleTail),
}));
const chords: Completion[] = chordValues.map(label => ({ label, detail: "chord", type: "constant", apply: valueInsertion }));
const numericValues = new Map(Object.entries(startingValues).map(([name, values]) => [name,
  values.map(([label, detail]) => ({ label, detail, section: section("Starting values"), type: "constant" })),
]));
const staticMembers = new Map<string, Completion[]>();
for (const [name, obj] of Object.entries({ Math, JSON, Array, Object, Number, String, Date })) {
  staticMembers.set(name, Object.getOwnPropertyNames(obj).filter(key => !["length", "name", "prototype", "caller", "arguments"].includes(key)).map(key => {
    const fn = typeof Object.getOwnPropertyDescriptor(obj, key)?.value === "function";
    return { label: key, detail: name, section: section(fn ? "Methods" : "Properties"), type: fn ? "method" : "constant", apply: insertName(fn, fn) };
  }));
  roots.push({ label: name, type: "namespace", section: section("JavaScript") });
}
const curatedLengths = [roots.length, chains.length];
const instanceMembers = new Map(Object.entries({
  array: ["at", "concat", "filter", "find", "flat", "flatMap", "forEach", "includes", "join", "map", "reduce", "slice", "toReversed", "toSorted", "length"],
  string: ["at", "endsWith", "includes", "padStart", "repeat", "replace", "slice", "split", "startsWith", "toLowerCase", "toUpperCase", "trim", "length"],
  number: ["toExponential", "toFixed", "toPrecision", "toString"],
  regexp: ["exec", "test", "source", "flags"],
  function: ["bind", "call", "apply", "name", "length"],
}).map(([kind, names]) => [kind, names.map(label => {
  const callable = !["length", "name", "source", "flags"].includes(label);
  return { label, detail: kind, section: section(callable ? "Methods" : "Properties"),
    type: callable ? "method" : "property", apply: insertName(callable, callable) };
})]));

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
    return methods.get(label) ?? runtimeMembers.get(label);
  }
  if (name.name === "VariableName" && !isLocal(state, name)) return globals.get(label) ?? runtimeRoots.get(label);
}

// Known JavaScript receivers get their own properties. Unknown names may hold
// patterns, as in bass.gain(...) or a callback's p.fast(...).
function foreignMembers(state: EditorState, receiver: SyntaxNode): Completion[] | undefined {
  const value = inferValue(state, receiver);
  if (!value || isPatternValue(value)) return;
  if (value.kind === "namespace" && value.node) return staticMembers.get(state.sliceDoc(value.node.from, value.node.to)) ?? [];
  if (value.node) return Array.from(objectProperties(state, value.node) ?? [], ([label, key]) => {
    const expression = propertyValue(key);
    const kind = expression ? inferValue(state, expression)?.kind : undefined;
    const callable = kind === "function" || key.nextSibling?.name === "ParamList";
    const takesArguments = !!(key.nextSibling?.name === "ParamList"
      ? key.nextSibling.getChild("VariableDefinition")
      : expression?.firstChild?.name === "VariableDefinition" || expression?.getChild("ParamList")?.getChild("VariableDefinition"));
    return { label, detail: callable ? "local method" : kind ?? "local property",
      section: section(callable ? "Methods" : "Properties"), type: callable ? "method" : "property",
      apply: insertName(callable, takesArguments) };
  });
  return instanceMembers.get(value.kind) ?? [];
}

function soundOptions(state: EditorState): Completion[] {
  const known = new Set(sounds.map(sound => sound.label));
  const samples: Completion[] = [];
  syntaxTree(state).iterate({ enter({ node }) {
    if (node.name !== "CallExpression" || samples.length >= 100) return;
    const list = node.getChild("ArgList");
    const name = list && callee(list);
    const object = list?.firstChild?.nextSibling;
    if (name?.name !== "VariableName" || state.sliceDoc(name.from, name.to) !== "samples" ||
        object?.name !== "ObjectExpression" || isLocal(state, name)) return;
    for (const label of objectProperties(state, object)?.keys() ?? []) {
      if (known.has(label) || !/^[a-zA-Z][\w]*$/.test(label) || samples.length >= 100) continue;
      known.add(label);
      samples.push({ label, detail: "sample named in this draft", section: section("Draft samples"), type: "constant", apply: valueInsertion });
    }
  } });
  return samples.length ? [...samples, ...sounds] : sounds;
}

function musicalValues(state: EditorState, name?: string) {
  if (name === "s" || name === "sound") return soundOptions(state);
  if (name === "note") return notes;
  if (name === "scale") return scales;
  if (name === "chord") return chords;
}
export const proposesArguments = (name: string) =>
  ["s", "sound", "note", "scale", "chord"].includes(name) || numericValues.has(name);

function inString(context: CompletionContext, node: SyntaxNode): CompletionResult | null {
  const { state, pos, explicit } = context;
  const quote = state.sliceDoc(node.from, node.from + 1);
  if (pos <= node.from || (pos === node.to && pos > node.from + 1 && !node.lastChild?.type.isError && state.sliceDoc(pos - 1, pos) === quote)) return null;
  const list = node.parent;
  const name = list && callee(list);
  if (!name || list?.firstChild?.nextSibling?.from !== node.from) return null;
  const help = helpFor(state, name);
  const options = musicalValues(state, help?.name);
  if (!options) return null;
  const before = state.sliceDoc(Math.max(node.from + 1, state.doc.lineAt(pos).from), pos);
  const scale = help?.name === "scale";
  const prefix = (scale ? /(?:^|[\s[<,{|])([a-zA-Z~][\w#^:]*|)$/ : /(?:^|[\s[<,{|])([a-zA-Z~][\w#^]*|)$/).exec(before);
  if (!prefix || (!explicit && !prefix[1] && pos !== node.from + 1)) return null;
  return { from: pos - prefix[1].length, options, validFor: scale ? /^[\w#~^:]*$/ : /^[\w#~^]*$/ };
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
  const list = node.name === "ArgList" ? node : node.parent;
  const opening = list?.firstChild;
  const next = opening?.nextSibling;
  if (list?.name === "ArgList" && opening?.name === "(" && (!next || next.name === ")" || (next.type.isError && next.from === next.to)) &&
      pos >= opening.to && !state.sliceDoc(opening.to, pos).trim()) {
    const name = callee(list), help = name && helpFor(state, name);
    const musical = musicalValues(state, help?.name);
    if (musical) {
      return { from: pos, options: musical.map(option => ({
        ...option, apply: '"' + option.label + '"',
      })) };
    }
    if (explicit && help && numericValues.has(help.name)) return { from: pos, options: numericValues.get(help.name)! };
  }
  const member = node.parent?.name === "MemberExpression" && [".", "?.", "PropertyName"].includes(node.name) ? node.parent : null;
  if (member && member.firstChild) {
    const options = foreignMembers(state, member.firstChild) ?? chains;
    return { from: word?.from ?? pos, options, validFor: /^[\w$]*$/ };
  }
  if (["VariableDefinition", "PropertyDefinition", "PropertyName", "Number", "Label"].includes(node.name) || (!word && !explicit)) return null;
  const local = localCompletionSource(context)?.options ?? [];
  const names = new Set(local.map(option => option.label));
  const options = local.map(option => ({ ...option, section: section("Draft"), detail: "in this draft", boost: 12, apply: insertName(false) }));
  return { from: word?.from ?? pos, options: [...options, ...roots.filter(option => !names.has(option.label))], validFor: /^[\w$]*$/ };
}

export type SuggestionOrder = "use-case" | "alphabetic";
const alphabetic = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function orderedProposals(context: CompletionContext, order: SuggestionOrder): CompletionResult | null {
  const result = proposeCode(context);
  if (!result || order === "use-case") return result;
  const query = context.state.sliceDoc(result.from, result.to ?? context.pos).toLowerCase();
  const options = result.options
    .filter(option => option.label.toLowerCase().includes(query))
    .sort((a, b) => alphabetic.compare(a.label, b.label))
    .map(option => ({ ...option, section: undefined }));
  if (!options.length) return null;
  // CodeMirror's comparison hook only breaks scoring ties. Supply the order
  // directly for A–Z and requery on each edit to update the matches.
  return {
    from: result.from, to: result.to, options, filter: false,
    getMatch(option) {
      const start = option.label.toLowerCase().indexOf(query);
      return query ? [start, start + query.length] : [];
    },
  };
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
    return { help, argument, args: node };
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
