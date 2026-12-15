import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { globals, methods, type CodeHelp } from "../data/code-assist";
import { bindingFor, initializer, objectProperties, propertyValue } from "./draft-symbols";

type ValueKind = "track" | "signal" | "object" | "function" | "array" | "string" | "number" | "boolean" | "regexp" | "namespace";
type Value = { kind: ValueKind; node?: SyntaxNode };
export type CodeColor = "track" | "signal" | "time" | "pitch" | "sound";
export const namespaceNames = ["Math", "JSON", "Array", "Object", "Number", "String", "Date"];

function nameOf(state: EditorState, node: SyntaxNode) {
  return state.sliceDoc(node.from, node.to);
}

function roleOf(help: CodeHelp): CodeColor | undefined {
  switch (help.category) {
    case "Signals": return "signal";
    case "Rhythm": case "Time": case "Conditions": case "Transformations": return "time";
    case "Pitch & harmony": return "pitch";
    case "Pattern building": return "track";
    case "Synthesis": case "Envelopes": case "Filters": case "Space": case "Dynamics & texture": return "sound";
  }
}

export function inferValue(state: EditorState, node: SyntaxNode, depth = 0): Value | undefined {
  if (depth > 8) return;
  const infer = (child: SyntaxNode | null) => child ? inferValue(state, child, depth + 1) : undefined;
  switch (node.name) {
    case "ObjectExpression": return { kind: "object", node };
    case "ArrayExpression": return { kind: "array" };
    case "Number": return { kind: "number" };
    case "BooleanLiteral": return { kind: "boolean" };
    case "RegExp": return { kind: "regexp" };
    case "ArrowFunction": case "FunctionExpression": case "FunctionDeclaration": return { kind: "function" };
    case "String": return { kind: state.sliceDoc(node.from, node.from + 1) === "'" ? "string" : "track" };
    case "TemplateString": return { kind: "track" };
    case "ParenthesizedExpression": return infer(node.firstChild?.nextSibling ?? null);
    case "VariableDefinition": return node.parent?.name === "FunctionDeclaration"
      ? { kind: "function" } : infer(initializer(node));
    case "VariableName": {
      const def = bindingFor(state, node, false);
      if (def) return infer(def);
      const name = nameOf(state, node);
      const global = globals.get(name);
      if (global && !global.signature.includes("(")) return { kind: roleOf(global) === "signal" ? "signal" : "track" };
      if (namespaceNames.includes(name)) return { kind: "namespace", node };
      return;
    }
    case "MemberExpression": {
      const object = infer(node.firstChild);
      if (!object?.node || node.lastChild?.name !== "PropertyName") return;
      const key = objectProperties(state, object.node)?.get(nameOf(state, node.lastChild));
      if (!key) return;
      return key.nextSibling?.name === "ParamList" ? { kind: "function" } : infer(propertyValue(key));
    }
    case "CallExpression": {
      const call = node.firstChild;
      if (call?.name === "VariableName" && !bindingFor(state, call, false)) {
        const help = globals.get(nameOf(state, call));
        if (help) return { kind: roleOf(help) === "signal" ? "signal" : "track" };
      }
      if (call?.name === "MemberExpression") {
        const receiver = infer(call.firstChild);
        if (isPatternValue(receiver)) return receiver;
      }
      return;
    }
  }
}

export function isPatternValue(value: Value | undefined) {
  return value?.kind === "track" || value?.kind === "signal";
}

export function codeColor(state: EditorState, node: SyntaxNode): CodeColor | undefined {
  if (node.name === "Label") return nameOf(state, node).endsWith("$") ? "track" : undefined;
  if (node.name === "PropertyName" && node.parent?.name === "MemberExpression") {
    const owner = node.parent.firstChild;
    const value = owner && inferValue(state, owner);
    if (value && !isPatternValue(value)) return;
    const help = methods.get(nameOf(state, node));
    return help && roleOf(help);
  }
  if (node.name !== "VariableName" && node.name !== "VariableDefinition") return;
  const value = inferValue(state, node);
  if (value?.kind === "track" || value?.kind === "signal") return value.kind;
  if (node.name === "VariableName" && !bindingFor(state, node, false)) {
    const help = globals.get(nameOf(state, node));
    return help && roleOf(help);
  }
}
