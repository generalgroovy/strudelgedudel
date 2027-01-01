import { parse, type CallExpression, type Expression, type Node } from "acorn";
import { PLAY_LIMIT } from "./audio";
import { unused } from "./parts";
import { MAX_CYCLES } from "./section-clock";

export type FormEdit =
  | { type: "create" }
  | { type: "duplicate" | "up" | "down" | "remove" | "add" | "split"; index: number }
  | { type: "length"; index: number; cycles: number }
  | { type: "name"; index: number; name: string }
  | { type: "toggle"; index: number; part: string };

type Range = Pick<Node, "start" | "end">;
type Edit = { from: number; to: number; insert: string };
type Section = { name: string; cycles: number; from: number; to: number; parts: string[]; editable: boolean };
type Form = {
  canArrange: boolean; sections: Section[]; choices: string[];
  playingOther?: string; disabled?: string[]; timed?: boolean;
};
type Row = {
  section: Section; pair: Range; length: Range; pattern: Range;
  label?: Range & { line: boolean; name: string }; comma?: number; after: number;
};
type Plan = {
  form: Form; create?: Edit[]; rows: Row[]; call?: CallExpression; play?: Expression;
};

const maxSections = 64;
const empty = (): Plan => ({ form: { sections: [], choices: [], canArrange: false }, rows: [] });
const replace = (range: Range, insert: string): Edit => ({ from: range.start, to: range.end, insert });
const at = (from: number, insert: string): Edit => ({ from, to: from, insert });
const stack = (parts: string[]) => parts.length > 1 ? "stack(" + parts.join(", ") + ")" : parts[0] ?? "silence";
const isCall = (e: Expression, name: string) => e.type === "CallExpression" &&
  e.callee.type === "Identifier" && e.callee.name === name;
const voiceCalls = new Set(["s", "sound", "note", "n", "freq", "chord", "seq", "cat", "slowcat", "stack"]);
const fixedTime = new Set([
  "s", "sound", "note", "n", "gain", "postgain", "pan", "lpf", "hpf", "bpf", "vowel", "crush", "shape", "distort",
  "attack", "decay", "sustain", "release", "room", "roomsize", "delay", "delaytime", "delayfeedback", "orbit",
]);

// Follow receivers without touching the effects on the outside of an arrangement.
function root(e: Expression, outer?: Form) {
  while (true) {
    if (e.type === "ParenthesizedExpression") e = e.expression;
    else if (e.type === "CallExpression" && e.callee.type === "MemberExpression" && e.callee.object.type !== "Super") {
      const method = !e.callee.computed && e.callee.property.type === "Identifier" ? e.callee.property.name : "";
      if (method === "p") throw Error("Live layers use their own routing.");
      // Only a known time-preserving outer chain can safely share the transport bar marker.
      if (outer && !fixedTime.has(method)) outer.timed = false;
      e = e.callee.object;
    } else return e;
  }
}

/** Only an immediate trailing name travels with a row. Leave preceding notes in place. */
function labelAt(tail: string, offset: number) {
  const match = /^([ \t]*,?[ \t]*)(\/\/[^\r\n\u2028\u2029]*)/.exec(tail) ??
    /^([ \t]*)(\/\*[^\r\n]*?\*\/)/.exec(tail);
  if (!match) return;
  const start = offset + match[1].length, line = match[2].startsWith("//");
  return { start, end: start + match[2].length, line, name: match[2].slice(2, line ? undefined : -2).trim() };
}

// Extract direct inline voices in their original evaluation order. Only move a
// complete argument with its own leading and trailing comments. No code runs here.
function nameInline(
  source: string, last: Expression, base: CallExpression, names: Set<string>, commas: Set<number>,
  bindings: Map<string, Expression>,
): Edit[] | undefined {
  const multiple = isCall(base, "stack");
  if (last.start !== base.start || (multiple && !/^stack\s*\(/.test(source.slice(base.start)))) return;
  const args = multiple ? base.arguments : [last];
  if (!args.length || args.length > 128) return;
  const declarations: string[] = [], parts: string[] = [];
  let start = multiple ? source.indexOf("(", base.start) + 1 : last.start;
  for (const [i, arg] of args.entries()) {
    if (arg.type === "SpreadElement") return;
    const before = source.slice(start, arg.start).trim();
    const bound = multiple ? args[i + 1]?.start ?? base.end - 1 : last.end;
    let end = arg.end;
    while (end < bound && !commas.has(end)) end++;
    const after = source.slice(arg.end, end).trim();
    // A trailing comma may be followed by a comment of its own.
    if (!args[i + 1] && source.slice(end + 1, bound).trim()) return;
    start = end + 1;
    if (arg.type === "Identifier") {
      // Reading a mutable binding after extracting a later call could change its value.
      if (before || after || !bindings.has(arg.name)) return;
      parts.push(arg.name);
      continue;
    }
    const call = root(arg);
    if (call.type !== "CallExpression" || call.callee.type !== "Identifier" ||
        !voiceCalls.has(call.callee.name) || isCall(call, "stack")) return;
    const first = call.arguments[0];
    const sound = ["s", "sound"].includes(call.callee.name) && first?.type === "Literal" && typeof first.value === "string"
      ? first.value.match(/[a-zA-Z]+/)?.[0] : undefined;
    const label = /^\/\/\s*([a-zA-Z-]{1,24})$/.exec(before)?.[1] ?? sound ?? String(i + 1);
    const suffix = label.replace(/(?:^|-)([a-zA-Z])/g, (_, c: string) => c.toUpperCase()).replaceAll("-", "");
    const name = unused("voice" + suffix.slice(0, 24), names);
    names.add(name);
    parts.push(name);
    declarations.push((before ? before + "\n" : "") + "const " + name + " = " +
      source.slice(arg.start, arg.end) + ";" + (after ? " " + after : ""));
  }
  if (!declarations.length) return;
  return [replace(multiple ? base : last, declarations.join("\n\n") +
    "\n\narrange(\n  [4, " + stack(parts) + "] // A\n)")];
}

function inspect(source: string): Plan {
  if (source.length > PLAY_LIMIT) return empty();
  const commas = new Set<number>();
  const names = new Set<string>();
  const { body } = parse(source, {
    ecmaVersion: 2022, allowAwaitOutsideFunction: true, preserveParens: true,
    onToken(token) {
      if (token.type.label === ",") commas.add(token.start);
      if (token.type.label === "name") names.add((token as typeof token & { value: string }).value);
    },
  });
  const last = body.at(-1);
  if (last?.type !== "ExpressionStatement") return empty();
  const defs = new Map<string, Expression>();
  let partsAt: number | undefined;
  for (const statement of body) {
    if (statement.type === "LabeledStatement") return empty();
    if (statement.type === "ExpressionStatement") root(statement.expression);
    if (statement.type !== "VariableDeclaration") continue;
    for (const { id, init } of statement.declarations) {
      if (id.type !== "Identifier" || !init) continue;
      root(init);
      if (statement.kind !== "const") continue;
      defs.set(id.name, init);
      if (id.name === "parts" && statement.declarations.length === 1) partsAt = statement.start;
    }
  }
  if (["stack", "arrange", "silence"].some(key => defs.has(key))) return empty();

  const plan = empty();
  // The REPL applies each() and all() after it evaluates the returned pattern.
  // Even an unchained arrange() can therefore run on a different clock.
  if (names.has("each") || names.has("all")) plan.form.timed = false;
  let output = root(last.expression, plan.form);
  const routes = defs.get("parts"), play = defs.get("PLAY");
  const template = output.type === "MemberExpression" && output.computed && output.object.type === "Identifier" &&
    output.object.name === "parts" && output.property.type === "Identifier" && output.property.name === "PLAY" &&
    source.startsWith("// New song in D minor");
  const eligible = new Set<string>();
  if (template) {
    if (routes?.type !== "ObjectExpression" || play?.type !== "Literal" || typeof play.value !== "string") return plan;
    const entries = new Map<string, Expression>();
    for (const p of routes.properties) {
      if (p.type !== "Property" || p.key.type !== "Identifier" || p.computed) return plan;
      const value = p.value as Expression;
      entries.set(p.key.name, value);
      if (!["song", "loop"].includes(p.key.name) && value.type === "Identifier") eligible.add(value.name);
    }
    const song = entries.get("song"), loop = entries.get("loop");
    if (!song) {
      if (partsAt === undefined || !loop || defs.has("song") || !/^'\w+' \/\/ loop(?:, |\r?\n)/.test(source.slice(play.start))) return plan;
      // Preserve the original Loop choice and every voice shortcut in the PLAY header.
      const pattern = source.slice(loop.start, loop.end);
      plan.create = [
        replace(play, "'song'"), at(play.end + 4, "song, "),
        at(partsAt, "const song = arrange(\n  [4, " + pattern + "] // A\n)\n\n"),
        at(routes.properties[0].start, "song, "),
      ];
      plan.form.canArrange = true;
      return plan;
    }
    output = root(song, plan.form);
    plan.play = play;
    if (play.value !== "song") plan.form.playingOther = play.value;
  }

  // Follow the returned expression only. An unrelated local arrange() is never a target.
  function resolve(node: Expression): Expression {
    const seen = new Set<string>();
    while (node.type === "Identifier" && defs.has(node.name) && !seen.has(node.name)) {
      seen.add(node.name);
      node = root(defs.get(node.name)!, plan.form);
    }
    return node;
  }
  let call = resolve(output);
  // Earlier templates wrapped the song in a stack when adding a global voice.
  if (call.type === "CallExpression" && isCall(call, "stack")) {
    const forms = call.arguments.flatMap(arg => arg.type === "SpreadElement" ? [] : [resolve(root(arg, plan.form))])
      .filter(node => isCall(node, "arrange"));
    if (forms.length > 1) return empty();
    if (forms.length) call = forms[0];
  }
  if (call.type !== "CallExpression" || !isCall(call, "arrange")) {
    if (!template && call.type === "CallExpression" && call.callee.type === "Identifier" && voiceCalls.has(call.callee.name)) {
      plan.create = nameInline(source, last.expression, call, names, commas, defs) ??
        [at(output.start, "arrange(\n  [4, "), at(output.end, "] // A\n)")];
      plan.form.canArrange = true;
    }
    return plan;
  }
  plan.call = call;
  if (!call.arguments.length || call.arguments.length > maxSections) return empty();
  const choices = new Set<string>();
  const declared = (name: string) => (defs.get(name)?.end ?? Infinity) < call.start;
  for (const [name, init] of defs) {
    if (!declared(name)) continue;
    const base = root(init);
    if (eligible.has(name) || (!template && base.type === "Identifier" && base.name === "silence" && name !== "loop") ||
        (!template && base.type === "CallExpression" && base.callee.type === "Identifier" &&
        voiceCalls.has(base.callee.name) && !isCall(base, "stack"))) choices.add(name);
  }

  // Expanding a plain named stack only changes this section. Effects on the section
  // stay outside the replacement. Unknown expressions and inline comments stay intact.
  function collect(expr: Expression, parts: string[], visited = new Set<string>()): boolean {
    if (expr.type === "Identifier") {
      // An inline disabled layer in a referenced loop must stay connected for Restore.
      if (expr.name === "silence") return !source.startsWith(" /* @off ", expr.end);
      if (!declared(expr.name)) return false;
      const init = defs.get(expr.name)!;
      if (isCall(init, "stack") || (expr.name === "loop" && init.type === "Identifier")) {
        if (visited.has(expr.name)) return false;
        visited.add(expr.name);
        return collect(init, parts, visited);
      }
      parts.push(expr.name);
      return true;
    }
    return expr.type === "CallExpression" && isCall(expr, "stack") &&
      expr.arguments.every(arg => arg.type !== "SpreadElement" && collect(arg, parts, visited));
  }

  let total = 0;
  for (const [index, pair] of call.arguments.entries()) {
    if (pair.type !== "ArrayExpression" || pair.elements.length !== 2) return empty();
    const [length, expression] = pair.elements;
    if (length?.type !== "Literal" || typeof length.value !== "number" || !Number.isFinite(length.value) ||
        length.value <= 0 || !expression || expression.type === "SpreadElement") return empty();
    total += length.value;
    if (!Number.isInteger(length.value) || total > MAX_CYCLES) plan.form.timed = false;
    const after = call.arguments[index + 1]?.start ?? call.end - 1;
    const tail = source.slice(pair.end, after), label = labelAt(tail, pair.end);
    let comma: number | undefined;
    for (let i = pair.end; i < after; i++) if (commas.has(i)) { comma = i; break; }
    const pattern = root(expression), parts: string[] = [];
    const editable = (pattern === expression || isCall(pattern, "stack")) &&
      !/\/\*|\/\//.test(source.slice(pattern.start, pair.end)) &&
      collect(pattern, parts) && parts.length === new Set(parts).size;
    const section = {
      name: label?.name || "Section " + (index + 1), cycles: length.value,
      from: pair.start, to: pair.end, parts: editable ? parts : [], editable,
    };
    for (const name of section.parts) choices.add(name);
    plan.rows.push({ section, pair, length, pattern, label, comma, after });
    plan.form.sections.push(section);
  }
  plan.form.choices = [...choices];
  plan.form.disabled = plan.form.choices.filter(name => {
    const expression = root(defs.get(name)!);
    return expression.type === "Identifier" && expression.name === "silence";
  });
  return plan;
}

export function songForm(source: string): Form {
  try { return inspect(source).form; }
  catch { return empty().form; } // A half-typed expression is normal while editing.
}

function rename(row: Row, name: string | undefined): Edit {
  const { label, pair } = row;
  if (name?.includes("*/") && !label?.line) throw Error("Remove */ from the section name first.");
  if (!label) return at(pair.end, name ? " /* " + name + " */" : "");
  return replace(label, name ? (label.line ? "// " + name : "/* " + name + " */") : "");
}

/** Keep the original argument text and its trailing comma convention. */
function insertAfter(source: string, row: Row, pair: string, name?: string) {
  const { comma, label } = row;
  const pos = Math.max(row.pair.end, (comma ?? -1) + 1, label?.end ?? 0);
  const line = source.slice(source.lastIndexOf("\n", row.pair.start) + 1, row.pair.start);
  // A line label here must not absorb a following block comment or extra code.
  const multiline = /^[ \t]*\r?\n/.test(source.slice(pos, row.after));
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const prefix = multiline ? newline + (/^[ \t]*$/.test(line) ? line : "  ") : " ";
  if (!multiline && name?.includes("*/")) throw Error("Remove */ from the section name first.");
  const suffix = comma === undefined ? "" : ",";
  const title = !name ? suffix : multiline ? suffix + " // " + name : " /* " + name + " */" + suffix;
  const changes = [];
  // A block label belongs before its separator. A line comment would swallow it there.
  if (comma === undefined) changes.push(at(label && !label.line ? label.end : row.pair.end, ","));
  changes.push(at(pos, prefix + pair + title));
  return changes;
}

function remove(source: string, row: Row) {
  const { pair, label, comma } = row;
  const tail = Math.max(pair.end, (comma ?? -1) + 1, label?.end ?? 0);
  const line = source.lastIndexOf("\n", pair.start) + 1;
  const end = source.indexOf("\n", tail);
  const changes = [replace(pair, "")];
  if (comma !== undefined) changes.push({ from: comma, to: comma + 1, insert: "" });
  if (label) changes.push(replace(label, ""));
  // Erase the entire line only if no other code or comments would be lost.
  if (end >= 0 && end <= row.after) {
    const leftovers = source.slice(line, end).split("");
    for (const change of changes) leftovers.fill("", change.from - line, change.to - line);
    if (!leftovers.join("").trim()) return [{ from: line, to: end + 1, insert: "" }];
  }
  return changes;
}

function moveInto(source: string, target: Row, other: Row) {
  const pair = source.slice(other.pair.start, other.pair.end);
  if (target.label?.line && other.label?.line) {
    // Keep aligned names and indentation with their original expressions, even at the last comma.
    const suffix = source.slice(other.pair.end, other.label.end).replace(/^[ \t]*,/, "");
    const comma = target.comma !== undefined && target.comma < target.label.start ? "," : "";
    return [{ from: target.pair.start, to: target.label.end, insert: pair + comma + suffix }];
  }
  return [replace(target.pair, pair), rename(target, other.label?.name)];
}

function apply(source: string, changes: Edit[]) {
  const next = changes.sort((a, b) => a.from - b.from)
    .reduceRight((code, c) => code.slice(0, c.from) + c.insert + code.slice(c.to), source);
  if (next.length > PLAY_LIMIT) throw Error("This edit exceeds 60,000 characters.");
  return next;
}

/** One CodeMirror transaction. Reparse the result before exposing any changes. */
export function editForm(source: string, edit: FormEdit) {
  const plan = inspect(source), { rows, form } = plan;
  const changes: Edit[] = [];
  let index = 0;
  if (edit.type === "create") {
    if (!plan.create) throw Error("Use a named loop or a stack to start a song.");
    changes.push(...plan.create);
  } else {
    index = edit.index;
    const row = rows[index];
    if (!row) throw Error("Choose an existing section.");
    const read = (r: Row) => source.slice(r.pair.start, r.pair.end);
    switch (edit.type) {
      case "length":
        if (!Number.isInteger(edit.cycles) || edit.cycles < 1 || edit.cycles > 512) throw Error("Use 1–512 cycles.");
        changes.push(replace(row.length, String(edit.cycles)));
        break;
      case "name": {
        const name = edit.name.trim();
        if (!name || [...name].length > 64 || /[\r\n\u2028\u2029]/.test(name)) throw Error("Use a single line of 1–64 characters.");
        changes.push(rename(row, name));
        break;
      }
      case "toggle": {
        if (!row.section.editable || !form.choices.includes(edit.part)) throw Error("Edit this section's patterns in Code.");
        const list = row.section.parts;
        const next = list.includes(edit.part) ? list.filter(name => name !== edit.part) : [...list, edit.part];
        changes.push(replace(row.pattern, stack(next)));
        break;
      }
      case "up": case "down": {
        index += edit.type === "up" ? -1 : 1;
        const other = rows[index];
        if (!other) throw Error("Already at the end of the list.");
        changes.push(...moveInto(source, row, other), ...moveInto(source, other, row));
        break;
      }
      case "split": {
        const bars = row.section.cycles, tail = Math.floor(bars / 2);
        if (rows.length >= maxSections) throw Error("Use up to 64 sections.");
        if (!tail || !Number.isInteger(bars)) throw Error("Split needs two or more whole bars.");
        const copy = source.slice(row.pair.start, row.length.start) + tail + source.slice(row.length.end, row.pair.end);
        changes.push(replace(row.length, String(bars - tail)),
          ...insertAfter(source, row, copy, row.section.name.slice(0, 62) + " B"));
        index++;
        break;
      }
      case "add": case "duplicate":
        if (rows.length >= maxSections) throw Error("Use up to 64 sections.");
        changes.push(...(edit.type === "duplicate" ? insertAfter(source, row, read(row), row.label?.name)
          : insertAfter(source, row, "[4, " + stack(form.choices) + "]", "Section " + (index + 2))));
        index++;
        break;
      case "remove":
        if (rows.length < 2) throw Error("Keep at least one section.");
        changes.push(...remove(source, row));
        index = Math.min(index, rows.length - 2);
        break;
    }
  }
  const next = inspect(apply(source, changes));
  const position = next.rows[index]?.pair.start;
  const delta = edit.type === "remove" ? -1 : ["add", "duplicate", "create", "split"].includes(edit.type) ? 1 : 0;
  if (position === undefined || next.rows.length !== rows.length + delta) throw Error("Check the arrangement in Code.");
  return { changes, position };
}

/** Audition the selected duration with all original declarations and outer effects. */
export function previewSection(source: string, index: number) {
  const { call, play, rows } = inspect(source);
  const row = rows[index];
  if (!call || !row) throw Error("Choose an existing section.");
  const changes = [replace(call, "arrange(" + source.slice(row.pair.start, row.pair.end) + ")")];
  if (play) changes.push(replace(play, "'song'"));
  return apply(source, changes);
}
