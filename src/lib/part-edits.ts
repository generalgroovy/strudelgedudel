import { parseExpressionAt, type AnyNode, type Expression, type Node, type Property, type Token } from "acorn";
import { analyzeMix, readSong, unused, type Lane } from "./parts";

export type PartOp = "comment" | "restore" | "duplicate" | "remove";
type Edit = { from: number; to: number; insert: string };
type Song = ReturnType<typeof readSong>;
type Span = Pick<Node, "start" | "end">;
type Route = { node: Expression; list?: Node[]; label?: string; statement?: Node };

export function editableParts(source: string) {
  return analyzeMix(source, true).lanes;
}

function unsafe(): never {
  throw Error("This part uses custom routing. Edit its source or use Mute.");
}

function marker(name: string, value: string) {
  // A nested block comment or a literal */ must not close the outer comment.
  const text = value.replace(/\*(\\*)\//g, "*$1\\/");
  const label = /[:\r\n]|\*\//.test(name) ? "Pattern" : name;
  return "silence /* @off " + label + ": " + text + " */";
}

function restore(song: Song, span: Span) {
  const saved = song.off.get(span.start);
  if (!saved || saved.end !== span.end) throw Error("The disabled part has changed. Check its comment.");
  const text = saved.expression;
  // A hand-edited comment may no longer be a single expression.
  const node = parseExpressionAt(text, 0, { ecmaVersion: 2022, allowAwaitOutsideFunction: true, preserveParens: true });
  if (node.end !== text.length) throw Error("Restore one expression at a time.");
  return text;
}

/** Only an output, a label, a stack argument or a section's pattern can be split or removed. */
function routeIndex(song: Song) {
  const routes = new Map<number, Route>();
  function route(node: Expression, options: Omit<Route, "node"> = {}) {
    routes.set(node.start, { node, ...options });
  }
  if (song.output) route(song.output);
  for (const statement of song.body) {
    if (statement.type === "LabeledStatement" && statement.body.type === "ExpressionStatement")
      route(statement.body.expression, { label: statement.label.name, statement });
  }
  // Restrict template routing to known outputs. A helper that uses a part elsewhere is a dependency.
  const pending: AnyNode[] = [];
  if (song.template) {
    for (const key of ["loop", "song"]) {
      const value = song.definitions.get(key);
      if (value) { route(value); pending.push(value); }
    }
    pending.push(song.template);
  } else pending.push(...song.body);
  while (pending.length) {
    const node = pending.pop()!;
    if (node.type === "CallExpression" && node.callee.type === "Identifier") {
      const list = node.arguments;
      if (node.callee.name === "stack" && list.every(arg => arg.type !== "SpreadElement"))
        for (const arg of list) route(arg as Expression, { list });
      if (node.callee.name === "arrange") for (const arg of list) {
        const part = arg.type === "ArrayExpression" && arg.elements[1];
        if (part && part.type !== "SpreadElement") route(part);
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) pending.push(child);
      } else if (value?.type) pending.push(value);
    }
  }
  return routes;
}

/** Keep all unrelated comments. Separators come from the tokenizer, including in multiline lists. */
function removeItems(source: string, changes: Edit[], commas: Map<number, Token>, list: Node[], selected: Set<number>, song: Song) {
  const firstKept = list.findIndex(node => !selected.has(node.start));
  for (let i = 0; i < list.length; i++) {
    const node = list[i];
    if (!selected.has(node.start)) continue;
    const end = Math.max(node.end, song.off.get(node.start)?.end ?? node.end);
    if (firstKept < 0 && !i) {
      // Removing the final voice leaves the section timing and downstream effects intact.
      changes.push({ from: node.start, to: end, insert: "silence" });
      continue;
    }
    const before = i > firstKept;
    const left = before ? i - 1 : i;
    const comma = commas.get(list[left].end);
    if (!comma || comma.end > list[left + 1].start) unsafe();
    if (before && /^\s*$/.test(source.slice(comma.end, node.start))) {
      changes.push({ from: comma.start, to: end, insert: "" });
    } else {
      changes.push({ from: node.start, to: end, insert: "" });
      const whitespace = /^[ \t]*/.exec(source.slice(comma.end))![0];
      changes.push({ from: comma.start, to: comma.end + whitespace.length, insert: "" });
    }
  }
}

function deleteStatement(source: string, changes: Edit[], statement: Span, end = statement.end) {
  // Consume empty lines only when the statement occupies its own line.
  const start = source.lastIndexOf("\n", statement.start - 1) + 1;
  const blank = /^[ \t]*\r?\n(?:[ \t]*\r?\n)?/.exec(source.slice(end));
  if (blank && !source.slice(start, statement.start).trim()) {
    changes.push({ from: start, to: end + blank[0].length, insert: "" });
  } else changes.push({ from: statement.start, to: end, insert: "" });
}

function updateSelector(source: string, song: Song, property: Property, copy: string | undefined, changes: Edit[], commas: Map<number, Token>) {
  const start = song.declarations.get("PLAY");
  if (start === undefined || property.key.type !== "Identifier") unsafe();
  const header = /^const PLAY = '(\w+)' \/\/ (\w+(?:, \w+)*)(?=\r?\n|$)/.exec(source.slice(start));
  if (!header) unsafe();
  const names = header[2].split(", "), index = names.indexOf(property.key.name);
  if (index < 0 || !names.includes("loop")) unsafe();
  const selected = !copy && header[1] === property.key.name ? (names.includes("song") ? "song" : "loop") : header[1];
  if (copy) {
    names.splice(index + 1, 0, copy);
    changes.push({ from: property.end, to: property.end, insert: ", " + copy });
  } else {
    names.splice(index, 1);
    removeItems(source, changes, commas, song.template!.properties, new Set([property.start]), song);
  }
  changes.push({ from: start, to: start + header[0].length, insert: "const PLAY = '" + selected + "' // " + names.join(", ") });
}

function bindingOf(song: Song, part: Lane) {
  if (!part.id.startsWith("name/")) return;
  for (const statement of song.body) if (statement.type === "VariableDeclaration") {
    for (const { id, init } of statement.declarations) {
      if (init?.start !== part.from || id.type !== "Identifier") continue;
      return { statement, id, init };
    }
  }
}

function nameTokens(tokens: Token[], name: string) {
  return tokens.filter(t => t.type.label === "name" && (t as Token & { value: string }).value === name);
}

/** Plan a complete edit from the current source, never from cached ranges or evaluated JavaScript. */
export function editPart(source: string, id: string, op: PartOp) {
  const tokens: Token[] = [];
  const song = readSong(source, tokens);
  const { lanes } = analyzeMix(source, true, song);
  const part = lanes.find(l => l.id === id);
  if (!part) throw Error("The part changed. Choose it again.");
  if (part.disabled && op !== "restore" && op !== "remove") throw Error("Restore this part first.");
  if (!part.disabled && op === "restore") throw Error("This part is already active.");
  if (song.definitions.has("silence")) throw Error("Rename the local silence variable first.");
  const changes: Edit[] = [];
  const insert = (from: number, text: string) => changes.push({ from, to: from, insert: text });
  const replace = (s: Span, value: string) => changes.push({ from: s.start, to: s.end, insert: value });
  const original = (s: Span) => source.slice(s.start, s.end);
  const name = part.id.replace(/^(?:name|line\/\d+)\//, "");
  const binding = bindingOf(song, part);
  const target = { start: part.from, end: part.to };
  const sharedKit = binding && part.spans.length > 1 && part.spans[0].start === part.from;
  const selector = song.template?.properties.find((p): p is Property =>
    p.type === "Property" && p.key.type === "Identifier" && p.key.name === name &&
    p.value.type === "Identifier" && p.value.name === binding?.id.name);
  const spans = binding && selector ? nameTokens(tokens, binding.id.name)
    .filter(t => t.start !== binding.id.start && t.start !== selector.value.start) : part.spans;
  let position = part.from;
  if (binding && !song.template && !song.practice && op !== "restore") {
    // A shared base pattern can also feed another part or a custom helper.
    const uses = new Set([binding.id.start, ...part.spans.map(s => s.start)]);
    if (nameTokens(tokens, binding.id.name).some(t => !uses.has(t.start)))
      throw Error("Another expression uses " + binding.id.name + ". Edit its routing or use Mute.");
  }

  if (op === "comment" || op === "restore") {
    for (const span of binding && !sharedKit ? [target] : part.spans)
      replace(span, op === "comment" ? marker(name, original(span)) : restore(song, span));
  } else {
    const routes = routeIndex(song);
    const lists = new Map<Node[], Set<number>>();
    const commas = new Map<number, Token>();
    for (let i = 1; i < tokens.length; i++) {
      if (tokens[i].type.label === ",") commas.set(tokens[i - 1].end, tokens[i]);
    }
    let copy: string | undefined;
    if (binding) {
      if (sharedKit || song.practice || (song.template && !selector) ||
          binding.statement.kind !== "const" || binding.statement.declarations.length !== 1) unsafe();
      if (op === "duplicate") {
        copy = unused(binding.id.name, song.names);
        const next = song.body[song.body.indexOf(binding.statement) + 1];
        if (!next) unsafe();
        position = next.start;
        const semi = source[binding.statement.end - 1] === ";" || /^[([+\-/\x60]/.test(source.slice(next.start));
        insert(next.start, "const " + copy + " = " + original(binding.init) + (semi ? ";" : "") + "\n\n");
      } else {
        for (const item of song.off.values()) {
          if (item.end !== part.to && readSong("(" + item.expression + ")").names.has(binding.id.name))
            throw Error("A disabled expression may use this part. Restore it first.");
        }
        position = binding.statement.start;
        deleteStatement(source, changes, binding.statement, Math.max(binding.statement.end, part.to));
      }
      if (selector) updateSelector(source, song, selector, copy, changes, commas);
    }

    for (const span of spans) {
      const route = routes.get(span.start);
      if (!route || Math.max(route.node.end, song.off.get(span.start)?.end ?? 0) !== span.end) unsafe();
      const { list, label, statement } = route;
      if (op === "duplicate") {
        const value = copy ?? original(span);
        if (list) insert(span.end, ", " + value);
        else if (label && statement) {
          const key = label.includes("$") ? label : unused(label, song.names);
          insert(statement.end, "\n" + key + ": " + value + (source[statement.end - 1] === ";" ? ";" : ""));
        } else {
          insert(span.start, "stack(");
          insert(span.end, ", " + value + ")");
        }
      } else if (list) {
        if (!lists.has(list)) lists.set(list, new Set());
        lists.get(list)!.add(span.start);
      } else if (label?.includes("$") && statement && song.labels.length > 1) {
        deleteStatement(source, changes, statement, Math.max(statement.end, span.end));
      } else replace(span, "silence");
    }
    for (const [list, selected] of lists) removeItems(source, changes, commas, list, selected, song);
  }

  changes.sort((a, b) => a.from - b.from);
  let cursor = 0, next = "", mapped = position;
  for (const change of changes) {
    if (change.from < cursor) unsafe();
    if (change.from < position) mapped += change.insert.length - (Math.min(change.to, position) - change.from);
    next += source.slice(cursor, change.from) + change.insert;
    cursor = change.to;
  }
  next += source.slice(cursor);
  if (next.length > Math.max(60000, source.length)) throw Error("This edit would exceed 60,000 characters.");
  // Reparse after all edits. Unknown registration styles cannot silently change other parts.
  const after = editableParts(next);
  const delta = op === "remove" ? -1 : op === "duplicate" ? 1 : 0;
  if (after.length !== lanes.length + delta) unsafe();
  if (!delta) {
    const updated = after.find(l => l.id === id);
    if (!updated || Boolean(updated.disabled) !== (op === "comment")) unsafe();
  }
  if (op === "duplicate" && !binding) {
    const duplicated = after[lanes.indexOf(part) + 1];
    if (duplicated && next.slice(duplicated.from, duplicated.to) === original(target)) mapped = duplicated.from;
  }
  return { changes, position: Math.min(next.length, mapped) };
}
