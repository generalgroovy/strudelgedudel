import { parse, type Expression, type Node, type Property } from "acorn";
import { partCode, type Part, type SongSetup } from "./new-song";

export type Insertion = { from: number; insert: string };
export type Lane = { id: string; label: string; from: number; to: number; spans: Pick<Node, "start" | "end">[] };
const call = (node: Expression, name: string) => node.type === "CallExpression" &&
  node.callee.type === "Identifier" && node.callee.name === name;
const setupCalls = new Set(["setcps", "setCps", "setcpm", "setCpm", "samples", "all", "each", "hush"]);

function unused(name: string, names: Set<string>) {
  let candidate = name;
  for (let i = 2; names.has(candidate); i++) candidate = name + i;
  return candidate;
}

function unwrap(expression: Expression) {
  while (expression.type === "ParenthesizedExpression") expression = expression.expression;
  return expression;
}

function readSong(source: string) {
  const names = new Set<string>();
  const { body } = parse(source, {
    ecmaVersion: 2022, allowAwaitOutsideFunction: true, preserveParens: true,
    // Acorn decodes Unicode escapes in identifiers. Comments and strings cannot bind a name.
    onToken(token) { if (token.type.label === "name") names.add((token as typeof token & { value: string }).value); },
  });
  const definitions = new Map<string, Expression>();
  const declarations = new Map<string, number>();
  const registered = new Map<string, { name: string; expression: Expression }>();
  const muted = new Set<Expression>();
  let numericGetter: string | undefined;
  let anonymous = 0;
  function register(name: string, expression: Expression, statement?: Expression) {
    // Match Strudel's .p() table: muted names do not register, repeated named
    // assignments replace their predecessors, and dollar labels accumulate.
    if (name.startsWith("_") || name.endsWith("_")) {
      if (statement) muted.add(statement);
      return;
    }
    const key = name.includes("$") ? name + anonymous++ : name;
    registered.set(key, { name, expression });
  }
  function inspect(expression: Expression) {
    const statement = unwrap(expression);
    let e = statement;
    while (true) {
      if (call(e, "hush")) { registered.clear(); anonymous = 0; return; }
      const member = e.type === "CallExpression" ? e.callee : e;
      if (member.type !== "MemberExpression" || member.object.type === "Super" ||
          member.computed || member.property.type !== "Identifier") return;
      const key = member.property.name;
      // The REPL registers the receiver at .p(), before any trailing effects.
      if (e.type === "CallExpression" && key === "p") {
        const id = e.arguments[0];
        register(id?.type === "Literal" && typeof id.value === "string" ? id.value : "$", member.object, statement);
        return;
      }
      if (e.type === "MemberExpression") {
        // The pinned REPL's .d1/.p1 getters pass numbers into its string-only .p().
        if (/^[dp][1-9]$/.test(key) && member.object.type === "CallExpression") {
          numericGetter = key;
          muted.add(statement);
        }
        return;
      }
      e = unwrap(member.object);
    }
  }
  for (const statement of body) {
    if (statement.type === "VariableDeclaration") {
      for (const { id, init } of statement.declarations) {
        if (id.type !== "Identifier" || !init) continue;
        definitions.set(id.name, init);
        declarations.set(id.name, statement.start);
        inspect(init);
      }
    } else if (statement.type === "LabeledStatement" && statement.body.type === "ExpressionStatement") {
      register(statement.label.name, statement.body.expression);
    } else if (statement.type === "ExpressionStatement") {
      inspect(statement.expression);
    }
  }
  const last = body.at(-1);
  const output = last?.type === "ExpressionStatement" ? last.expression : undefined;
  const returned = output && unwrap(output);
  const finalCall = returned?.type === "AwaitExpression" ? unwrap(returned.argument) : returned;
  const setup = finalCall?.type === "CallExpression" && finalCall.callee.type === "Identifier" && setupCalls.has(finalCall.callee.name);
  // A native solo removes non-solo registrations from the returned stack.
  const solos = [...registered].filter(([key]) => key.length > 1 && key.startsWith("S"));
  const labels = solos.length ? solos.map(([, entry]) => entry) : [...registered.values()];
  const routes = definitions.get("parts");
  const template = output?.type === "MemberExpression" && output.computed && output.object.type === "Identifier" &&
    output.object.name === "parts" && output.property.type === "Identifier" && output.property.name === "PLAY" &&
    routes?.type === "ObjectExpression" && source.startsWith("// New song in D minor") ? routes : undefined;
  const practice = source.includes("// @atlas-section") && source.includes("// @atlas-part") &&
    definitions.has("voices") && definitions.has("duration");
  return { names, definitions, declarations, labels, solo: solos.length > 0, numericGetter,
    output: setup || (returned && muted.has(returned)) ? undefined : output, template, practice };
}

function addToStack(changes: Insertion[], expression: Expression, list: string) {
  if (expression.type === "CallExpression" && call(expression, "stack") &&
      expression.arguments.every(arg => arg.type !== "SpreadElement")) {
    const end = expression.arguments.at(-1)?.end;
    changes.push({ from: end ?? expression.end - 1, insert: (end ? ", " : "") + list });
  } else {
    // A comma expression returns only its last value. Keep it one argument.
    const group = expression.type === "SequenceExpression";
    changes.push({ from: expression.start, insert: group ? "stack((" : "stack(" },
      { from: expression.end, insert: (group ? "), " : ", ") + list + ")" });
  }
}

/** Every change has zero deletion length, including the routing edits. */
export function addParts(source: string, ids: Part[], rhythm: SongSetup["rhythm"]) {
  const { names, declarations: starts, labels, solo, numericGetter, output, template, practice } = readSong(source);
  if (numericGetter) throw new Error("Replace ." + numericGetter + " with .p('name') before adding parts.");
  const changes: Insertion[] = [];
  const added = ids.map(id => {
    const name = unused(id, names);
    names.add(name);
    return name;
  });
  const declarations = ids.map((id, i) => partCode(id, rhythm, added[i])).join("\n\n");
  const list = added.join(", ");
  if (!ids.length) throw new Error("Choose a part first.");
  if (labels.length || !output) {
    const play = labels.length ? added.map(name => (solo ? "S$: " : "$: ") + name).join("\n") :
      added.length === 1 ? list : "stack(" + list + ")";
    changes.push({ from: source.length, insert: (source ? "\n\n" : "") + declarations + "\n\n" + play });
  } else if (template) {
    // Layer each new voice once at the output, even where an arrangement reuses its loop.
    const play = starts.get("PLAY");
    const header = play === undefined ? null : /^const PLAY = '\w+' \/\/ \w+(?:, \w+)+(?=\r?\n|$)/.exec(source.slice(play));
    const routes = template.properties.filter((p): p is Property =>
      p.type === "Property" && p.key.type === "Identifier" && ["song", "loop"].includes(p.key.name));
    if (play === undefined || !header || !routes.length) throw new Error("Check the PLAY options and parts list first.");
    changes.push({ from: play + header[0].length, insert: ", " + list },
      { from: template.properties.at(-1)!.end, insert: ", " + list });
    for (const p of routes) {
      if (p.shorthand && p.key.type === "Identifier") {
        changes.push({ from: p.end, insert: ": stack(" + p.key.name + ", " + list + ")" });
      } else addToStack(changes, p.value as Expression, list);
    }
    changes.push({ from: starts.get("parts")!, insert: declarations + "\n\n" });
  } else {
    changes.push({ from: output.start, insert: declarations + "\n\n" });
    // The bundled practice song has a finite full-length ending.
    const voices = practice ? added.map(name => name + ".filterWhen(t => SECTION >= 0 || t < duration)").join(", ") : list;
    addToStack(changes, output, voices);
  }
  changes.sort((a, b) => a.from - b.from);
  const next = changes.reduceRight((s, edit) => s.slice(0, edit.from) + edit.insert + s.slice(edit.from), source);
  if (next.length > 60000) throw new Error("Adding these parts would exceed 60,000 characters.");
  // Validate the combined program before touching CodeMirror.
  const position = readSong(next).declarations.get(added[0])!;
  return { changes, position, added };
}

function root(expression: Expression) {
  let node = expression;
  while (true) {
    if (node.type === "ParenthesizedExpression") node = node.expression;
    else if (node.type === "CallExpression" && node.callee.type === "MemberExpression") node = node.callee.object as Expression;
    else return node;
  }
}

function describe(node: Expression) {
  if (node.type === "Identifier") return node.name;
  if (node.type !== "CallExpression" || node.callee.type !== "Identifier") return "Pattern";
  const first = node.arguments[0];
  if (["s", "sound"].includes(node.callee.name) && first?.type === "Literal" && typeof first.value === "string")
    return first.value.match(/[\w-]+/)?.[0] ?? "Sound";
  return node.callee.name;
}

/** Follow the output graph. Never execute the draft or guess that every variable is a voice. */
export function analyzeMix(source: string) {
  const { definitions, labels, output, template, practice, names } = readSong(source);
  const lanes = new Map<string, Lane>();
  const used = new Set<Node>();
  const counts = new Map<string, number>();
  const groups = new Set<string>();
  function lane(node: Expression, label: string, named = false) {
    // Two aliases may point at one definition. Never wrap the same range twice.
    if (used.has(node)) return;
    used.add(node);
    // Keep only offsets in the editor and engine once this parse is complete.
    const span = { start: node.start, end: node.end };
    const existing = named && lanes.get("name/" + label);
    if (existing) { existing.spans.push(span); return; }
    const count = (counts.get(label) ?? 0) + 1;
    counts.set(label, count);
    const id = (named ? "name/" : "line/" + count + "/") + label;
    const target = named && node.type === "Identifier" ? definitions.get(label) ?? node : node;
    lanes.set(id, { id, label: count === 1 ? label : label + " " + count, from: target.start, to: target.end, spans: [span] });
  }
  function visit(expression: Expression) {
    const node = root(expression);
    if (node.type === "Identifier" && node.name === "silence") return;
    if (node.type === "Identifier" && definitions.has(node.name)) {
      const init = definitions.get(node.name)!;
      const base = root(init);
      if (call(base, "stack") || call(base, "arrange")) {
        if (groups.has(node.name)) return;
        groups.add(node.name);
        visit(init);
      } else lane(expression, node.name, node === expression);
    } else if (node.type === "CallExpression" && call(node, "stack") &&
        node.arguments.every(arg => arg.type !== "SpreadElement")) {
      for (const arg of node.arguments) visit(arg as Expression);
    } else if (node.type === "CallExpression" && call(node, "arrange") && node.arguments.every(arg =>
      arg.type === "ArrayExpression" && arg.elements[1] && arg.elements[1].type !== "SpreadElement")) {
      for (const arg of node.arguments) if (arg.type === "ArrayExpression") visit(arg.elements[1] as Expression);
    } else if (practice && node.type === "ConditionalExpression") {
      for (const name of ["left", "right", "bass", "pad", "lead", "kick", "snare", "snareBody", "ghosts", "hats", "openHat", "fill", "toms"]) {
        const part = definitions.get(name);
        if (part) lane(part, name, true);
      }
    } else lane(expression, describe(node));
  }
  if (labels.length) {
    for (const { name, expression } of labels) {
      if (name === "$" || name === "S$") visit(expression);
      else lane(expression, name);
    }
  } else if (template) {
    for (const p of template.properties) {
      if (p.type !== "Property" || p.key.type !== "Identifier" || ["song", "loop"].includes(p.key.name) ||
          p.value.type !== "Identifier") continue;
      // The full example reuses hatGrid directly in the intro and changes the drum kit by style.
      const kit = definitions.get("drumPatterns");
      if (p.value.name === "drums" && kit?.type === "ObjectExpression" &&
          ["kickGrid", "snareGrid", "hatGrid"].every(name => definitions.has(name))) {
        for (const drum of ["kick", "snare", "hat"]) lane(definitions.get(drum + "Grid")!, drum, true);
        for (const style of kit.properties) {
          if (style.type !== "Property" || style.value.type !== "CallExpression" || !call(style.value, "stack")) continue;
          for (const arg of style.value.arguments) {
            if (arg.type === "CallExpression" && arg.callee.type === "Identifier") lane(arg, arg.callee.name, true);
          }
        }
        continue;
      }
      const init = definitions.get(p.value.name);
      if (init) lane(init, p.key.name, true);
    }
  } else if (output) visit(output);
  return { lanes: [...lanes.values()], helper: unused("__sgPart", names) };
}

export function songLanes(source: string): Lane[] {
  return analyzeMix(source).lanes;
}
