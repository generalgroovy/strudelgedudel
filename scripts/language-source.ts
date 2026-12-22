import { parse, type Node } from "acorn";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { languagePackages } from "./language-packages.ts";

// A separate, lazy text resource. Never import or execute the audio packages
// in the renderer. Index actual bindings, not a text search for similar names.
export function languageSource() {
  const blocks: { path: string; text: string }[] = [];
  const byName: Record<string, number[]> = Object.create(null);
  const unpatterned = new Set<string>();
  for (const { dir, folder, files } of languagePackages) {
    if (dir === "mini") {
      // The grammar is the editable source for the generated Peggy parser.
      byName.parse = [blocks.push({ path: "mini/krill.pegjs#1", text: readFileSync(join(folder, "krill.pegjs"), "utf8") }) - 1];
    }
    for (const file of dir === "mini" ? [...files, "krill-parser.js"] : files) {
      const source = readFileSync(join(folder, file), "utf8").replace(/\r\n?/g, "\n");
      const ast = parse(source, { ecmaVersion: "latest", sourceType: "module", locations: true });
      const keep = (node: Node, ...keys: string[]) => {
        if (!keys.length) return;
        const id = blocks.push({ path: dir + "/" + file + "#" + node.loc!.start.line, text: source.slice(node.start, node.end) }) - 1;
        for (const key of new Set(keys)) (byName[key] ??= []).push(id);
      };
      function inspect(statement: typeof ast.body[number], repl = false) {
        const node = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
        if (!node) return;
        if (dir === "core" && file === "index.mjs" && node.type === "ImportDeclaration" && node.source.value === "./controls.mjs")
          keep(node, "controls");
        if (node.type === "FunctionDeclaration" && node.id) {
          if (file === "zyklus.mjs" && node.id.name === "createClock") keep(node, "createClock");
          if (file === "krill-parser.js" && node.id.name === "peg$SyntaxError") keep(node, "SyntaxError");
        }
        if (node.type === "VariableDeclaration") {
          for (const item of node.declarations) {
            const keys: string[] = [];
            const init = item.init;
            if (init?.type === "CallExpression" && init.callee.type === "Identifier") {
              const first = init.arguments[0];
              if (init.callee.name === "register" || init.callee.name === "stepRegister") {
                for (const arg of first?.type === "ArrayExpression" ? first.elements : [first]) {
                  if (arg?.type !== "Literal" || typeof arg.value !== "string") continue;
                  keys.push(arg.value);
                  unpatterned.add(arg.value);
                }
              }
              if (init.callee.name === "registerControl" && first?.type === "Literal" && typeof first.value === "string")
                keys.push(first.value);
            }
            if (item.id.type === "Identifier") {
              const name = item.id.name;
              if (file === "krill-parser.js" && name === "peg$allowedStartRules") keep(node, "StartRules");
              if (file === "fraction.mjs" && name === "fraction") keep(node, "Fraction");
              if (repl && name === "injectPatternMethods") {
                const names = Array.from({ length: 9 }, (_, i) => ["p", "q", "d"].map(k => k + (i + 1))).flat();
                keep(node, "p", "q", "cpm", ...names);
              }
              if (repl && !["hush", "setCps", "setCpm", "all", "each", "cpm", "compileKabel"].includes(name)) continue;
              if (repl || node !== statement) keys.push(name, ...(["setCps", "setCpm"].includes(name) ? [name.toLowerCase()] : []));
            } else if (item.id.type === "ObjectPattern" && node !== statement) {
              keys.push(...item.id.properties.flatMap(p => p.type === "Property" && p.value.type === "Identifier" ? [p.value.name] : []));
            }
            keep(node, ...keys);
          }
        }
        if (node.type === "FunctionDeclaration" && node.id && node !== statement) keep(node, node.id.name);
        if (node.type === "ClassDeclaration" && node.id && node !== statement) {
          keep(node, node.id.name);
          if (node.id.name === "Pattern") for (const method of node.body.body) {
            if (method.type === "MethodDefinition" && !method.static && method.key.type === "Identifier")
              keep(method, method.key.name);
          }
        }
        if (node.type === "ExpressionStatement" && node.expression.type === "AssignmentExpression") {
          const key = /^Pattern\.prototype\.([\w$]+)$/.exec(source.slice(node.expression.left.start, node.expression.left.end))?.[1];
          if (key) keep(node, key);
        }
        if (file === "pattern.mjs" && node.type === "ExpressionStatement" && node.expression.type === "CallExpression" &&
            node.expression.callee.type === "FunctionExpression") {
          const operators: string[] = [];
          for (const stmt of node.expression.callee.body.body) {
            if (stmt.type === "ExpressionStatement") inspect(stmt);
            if (stmt.type !== "VariableDeclaration") continue;
            const decl = stmt.declarations[0];
            if (decl.id.type === "Identifier" && decl.id.name === "hows" && decl.init?.type === "ArrayExpression")
              operators.push(...decl.init.elements.flatMap(e => e?.type === "Literal" && typeof e.value === "string" ? [e.value.toLowerCase()] : []));
            if (decl.id.type === "Identifier" && decl.id.name === "composers" && decl.init?.type === "ObjectExpression") {
              const keys = decl.init.properties.flatMap(p => p.type === "Property" && p.key.type === "Identifier" ? [p.key.name, "_" + p.key.name] : []);
              operators.push(...keys);
            }
          }
          keep(node, ...operators);
        }
        if (file === "controls.mjs" && node.type === "ForStatement" && source.slice(node.start, node.end).includes("registerControl("))
          keep(node, ...Array.from({ length: 81 }, (_, i) => "fmi" + Math.floor(i / 9) + (i % 9)));
      }
      for (const node of ast.body) {
        inspect(node);
        if (file !== "repl.mjs") continue;
        // These bindings are installed inside the REPL factory at evaluation time.
        if (node.type === "ExportNamedDeclaration" && node.declaration?.type === "FunctionDeclaration" && node.declaration.id?.name === "repl") {
          for (const stmt of node.declaration.body.body) inspect(stmt, true);
        }
      }
    }
  }
  // register() attaches a second method that takes plain, unpatterned arguments.
  // Only names confirmed by the running engine can surface in the reference.
  for (const name of unpatterned) byName["_" + name] ??= [...byName[name], ...byName.register];
  return { byName, blocks };
}
