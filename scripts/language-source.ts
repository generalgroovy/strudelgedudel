import { parse, type Node } from "acorn";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// A separate, lazy text resource. Never import or execute the audio packages
// in the renderer. Index actual bindings, not a text search for similar names.
export function languageSource() {
  const blocks: { path: string; text: string }[] = [];
  const byName: Record<string, number[]> = Object.create(null);
  for (const dir of ["core", "mini", "tonal", "webaudio", "web"]) {
    const folder = join("node_modules", "@strudel", dir);
    for (const file of readdirSync(folder).filter(file => file.endsWith(".mjs")).sort()) {
      const source = readFileSync(join(folder, file), "utf8").replace(/\r\n?/g, "\n");
      const ast = parse(source, { ecmaVersion: "latest", sourceType: "module", locations: true });
      const keep = (node: Node, ...keys: string[]) => {
        if (!keys.length) return;
        const id = blocks.push({ path: dir + "/" + file + "#" + node.loc!.start.line, text: source.slice(node.start, node.end) }) - 1;
        for (const key of keys) (byName[key] ??= []).push(id);
      };
      function inspect(statement: typeof ast.body[number], repl = false) {
        const node = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
        if (!node) return;
        if (node.type === "VariableDeclaration") {
          for (const item of node.declarations) {
            if (item.id.type === "Identifier") {
              const name = item.id.name;
              if (repl && name === "injectPatternMethods") {
                const names = Array.from({ length: 9 }, (_, i) => ["p", "q", "d"].map(k => k + (i + 1))).flat();
                keep(node, "p", "q", "cpm", ...names);
              }
              if (repl && !["hush", "setCps", "setCpm", "all", "each", "cpm", "compileKabel"].includes(name)) continue;
              if (repl || node !== statement) keep(node, name, ...(["setCps", "setCpm"].includes(name) ? [name.toLowerCase()] : []));
            } else if (item.id.type === "ObjectPattern" && node !== statement) {
              keep(node, ...item.id.properties.flatMap(p => p.type === "Property" && p.value.type === "Identifier" ? [p.value.name] : []));
            }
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
          for (const stmt of node.expression.callee.body.body) {
            if (stmt.type !== "VariableDeclaration") continue;
            const decl = stmt.declarations[0];
            if (decl.id.type === "Identifier" && decl.id.name === "composers" && decl.init?.type === "ObjectExpression") {
              const keys = decl.init.properties.flatMap(p => p.type === "Property" && p.key.type === "Identifier" ? [p.key.name, "_" + p.key.name] : []);
              keep(node, ...keys);
            }
          }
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
  return { byName, blocks };
}
