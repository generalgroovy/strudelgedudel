import { parse, type AnyNode, type CallExpression } from "acorn";
import { prepareMix } from "./mix";

export class LoopLimitError extends Error {
  constructor(readonly range: { from: number; to: number }) {
    super("Loop stopped. Check the exit condition or split the work into shorter steps.");
  }
}

/** Share one budget across nested loops and microtasks. Only a turn of the event loop replenishes it. */
export function loopBudget(now = () => performance.now(), defer = (reset: () => void) => { setTimeout(reset, 0); }) {
  let steps = 0, deadline = 0;
  return (from: number, width: number) => {
    if (!steps) {
      deadline = now() + 500;
      defer(() => { steps = 0; });
    }
    if (++steps > 2_000_000 || now() > deadline)
      throw new LoopLimitError({ from, to: from + width });
  };
}

// Strudel serializes K's first argument into a separate worklet without access to the mix helper.
function worklet(node: CallExpression) {
  const callee = node.callee.type === "ChainExpression" ? node.callee.expression : node.callee;
  if (callee.type === "MemberExpression")
    return !callee.computed && callee.property.type === "Identifier" && callee.property.name === "K";
  return callee.type === "Identifier" && callee.name === "K";
}

/** Check explicit JavaScript loop bodies in the evaluated copy only. This is a recovery aid, not isolation. */
export function prepareProgram(source: string, muted: string[] = []) {
  const mix = prepareMix(source, muted);
  // register() can leave functions containing checkpoints callable in later, loop-free drafts.
  Object.assign(mix.gate, { tick: loopBudget() });
  if (!/\b(?:for|while|do)\b/.test(source)) return mix;
  const pending: AnyNode[] = [];
  try {
    pending.push(parse(mix.code, { ecmaVersion: 2022, allowAwaitOutsideFunction: true }));
  } catch {
    return mix; // Let Strudel report syntax errors on untouched code.
  }
  const edits: { at: number; text: string }[] = [];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.type === "TemplateLiteral" || node.type === "Literal") continue;
    if (node.type === "ForStatement" || node.type === "ForOfStatement" || node.type === "ForInStatement" ||
        node.type === "WhileStatement" || node.type === "DoWhileStatement") {
      const { body } = node;
      const width = node.type === "WhileStatement" ? 5 : node.type === "DoWhileStatement" ? 2 : 3;
      const guard = mix.helper + ".tick(" + mix.position(node.start) + "," + width + ");";
      if (body.type === "BlockStatement") edits.push({ at: body.start + 1, text: guard });
      else {
        edits.push({ at: body.start, text: "{" + guard });
        edits.push({ at: body.end, text: "}" });
      }
    }
    const skip = node.type === "CallExpression" && worklet(node) ? node.arguments[0] : undefined;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type && child !== skip) pending.push(child);
      } else if (value?.type) pending.push(value);
    }
  }
  if (!edits.length) return mix;

  // Preserve all newlines. Compose offsets with the mixer's translation back to the original draft.
  let code = "", cursor = 0;
  const offsets = new Uint32Array(mix.code.length + edits.reduce((sum, edit) => sum + edit.text.length, 0) + 1);
  for (const { at, text } of edits.sort((a, b) => a.at - b.at)) {
    const delta = code.length - cursor;
    offsets.fill(delta, code.length, at + delta);
    code += mix.code.slice(cursor, at) + text;
    cursor = at;
  }
  offsets.fill(code.length - cursor, code.length);
  code += mix.code.slice(cursor);
  return {
    ...mix, code,
    position: (at: number) => mix.position(at - (offsets[at] ?? 0)),
  };
}
