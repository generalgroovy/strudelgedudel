import type { EditorState } from "@codemirror/state";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { SyntaxNode, Tree } from "@lezer/common";

const functionScopes = new Set(["ArrowFunction", "FunctionDeclaration", "FunctionExpression", "MethodDeclaration"]);
const blockScopes = new Set(["Script", "Block", "ForStatement", "SwitchBody", "CatchClause", "ClassBody"]);
interface Binding { definition: SyntaxNode; scope: SyntaxNode }
const indexes = new WeakMap<Tree, Map<string, Binding[]>>();

function scopeOf(definition: SyntaxNode) {
  let owner = definition.parent;
  while (owner && ["ArrayPattern", "ObjectPattern", "PatternProperty", "Spread"].includes(owner.name)) owner = owner.parent;
  const functionScoped = owner?.name === "VariableDeclaration" && owner.firstChild?.name === "var";
  const outer = owner?.name === "FunctionDeclaration" || owner?.name === "ClassDeclaration";
  for (let p = outer ? owner?.parent : owner; p; p = p.parent) {
    if (p.name === "Script" || functionScopes.has(p.name) || (p.name === "Property" && p.getChild("ParamList"))) return p;
    if (!functionScoped && blockScopes.has(p.name)) return p;
  }
}

export function bindingFor(state: EditorState, use: SyntaxNode, full = true) {
  let tree = (full ? ensureSyntaxTree(state, state.doc.length, 45) : null) ?? syntaxTree(state);
  // A freshly parsed node can be ahead of the tree published in EditorState.
  // Resolve its bindings in that same parse without blocking on another one.
  if (tree.length < state.doc.length) {
    let root = use;
    while (root.parent) root = root.parent;
    tree = root.tree ?? tree;
  }
  let index = indexes.get(tree);
  if (!index) {
    const names = new Map<string, Binding[]>();
    tree.iterate({ enter(n) {
      if (n.name !== "VariableDefinition") return;
      const definition = n.node, scope = scopeOf(definition);
      if (!scope) return;
      const name = state.sliceDoc(n.from, n.to), bindings = names.get(name) ?? [];
      bindings.push({ definition, scope });
      names.set(name, bindings);
    } });
    indexes.set(tree, names);
    index = names;
  }
  const matches = index.get(state.sliceDoc(use.from, use.to));
  if (!matches) return;
  for (let p: SyntaxNode | null = use; p; p = p.parent) {
    const binding = matches.find(({ scope }) => scope.from === p!.from && scope.to === p!.to && scope.name === p!.name);
    if (binding) return binding.definition;
  }
}

export function initializer(def: SyntaxNode) {
  if (def.parent?.name === "VariableDeclaration" && def.nextSibling?.name === "Equals") return def.nextSibling.nextSibling;
  return null;
}

export function objectProperties(state: EditorState, value: SyntaxNode) {
  if (value.name !== "ObjectExpression") return;
  const properties = new Map<string, SyntaxNode>();
  for (const prop of value.getChildren("Property")) {
    const key = prop.firstChild;
    if (!key || (key.name !== "PropertyDefinition" && key.name !== "String")) continue;
    const name = key.name === "String" ? state.sliceDoc(key.from + 1, key.to - 1) : state.sliceDoc(key.from, key.to);
    if (/^[$A-Z_a-z][$\w]*$/.test(name)) properties.set(name, key);
  }
  return properties;
}

/** Only statically named, direct properties of an object literal are knowable here. */
export function draftProperties(state: EditorState, receiver: SyntaxNode) {
  const def = receiver.name === "VariableName" ? bindingFor(state, receiver) : null;
  const value = def ? initializer(def) : receiver;
  if (value) return objectProperties(state, value);
}

export function propertyValue(key: SyntaxNode) {
  return key.nextSibling?.name === ":" ? key.nextSibling.nextSibling : null;
}

export function definitionAt(state: EditorState, pos: number) {
  const tree = ensureSyntaxTree(state, Math.min(pos + 1, state.doc.length), 35) ?? syntaxTree(state);
  for (const side of [-1, 1] as const) {
    const node = tree.resolveInner(pos, side);
    if (node.name === "VariableName") return bindingFor(state, node);
    if (node.name === "PropertyName" && node.parent?.name === "MemberExpression" && node.parent.firstChild) {
      return draftProperties(state, node.parent.firstChild)?.get(state.sliceDoc(node.from, node.to));
    }
  }
}
