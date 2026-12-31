import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { LoopLimitError, loopBudget, prepareProgram } from "../src/lib/engine-program.ts";
import { EXTENSION_PRELUDE } from "../src/lib/extensions.ts";
import { sourceRanges } from "../src/lib/live.ts";
import { prepareMix } from "../src/lib/mix.ts";
import { songLanes } from "../src/lib/parts.ts";

test("nested loops share elapsed time until the event loop can run a timer", async () => {
  let time = 0, reset: () => void;
  const check = loopBudget(() => time, f => { reset = f; });
  check(0, 3);
  time = 510;
  await Promise.resolve();
  assert.throws(() => check(7, 5), { range: { from: 7, to: 12 } });
  reset!();
  check(7, 5);
});

test("statement wrapping preserves ASI, labels, break, continue, nested loops, if/else and empty bodies", () => {
  const program = prepareProgram([
    "let n = 0, count = 0",
    "outer: for (let i = 0; i < 5; i++)",
    "  for (const j of [1,2]) if (i === 3) break outer; else if (j === 1) continue; else count++",
    "do n++; while (n < 2)",
    "while (n++ < 3);",
    "for (const k in {a:1, b:2}) { count++; }",
  ].join("\n"));
  const run = Function(program.helper, program.code + "\nreturn [n, count]");
  assert.deepEqual(run(program.gate), [4, 5]);
});

test("strings, comments, mini-notation, worklet bodies and syntax errors never get guard text", () => {
  for (const source of [
    's("for do while") // while(true)',
    "const hint = 'while (i < n) doIt()'; note(`do for`)",
    "const re = /for/; K(() => { for (;;) break; })",
    "s('sine').K(() => { do {} while (false) })",
    "while(false){}; note(",
  ]) assert.equal(prepareProgram(source).code, prepareMix(source).code);
});

// Match the browser package resolution used by the pinned Strudel interpreter.
const kabel = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@kabelsalat/web") return next(kabel, context);
    if (/^@tonaljs\/[^/]+$/.test(specifier)) return next(specifier + "/dist/index.mjs", context);
    return next(specifier, context);
  },
});
const core = await import("@strudel/core");
const mini = await import("@strudel/mini");
const { transpiler } = await import("@strudel/transpiler");
await core.evalScope(core, mini);
const repl = core.repl({ transpiler, getTime: () => 0, defaultOutput: () => {} });
const prefix = EXTENSION_PRELUDE + "\n";

async function evaluate(source: string) {
  const program = prepareProgram(source);
  Object.assign(globalThis, { [program.helper]: program.gate });
  const pattern = await repl.evaluate(prefix + program.code, false);
  if (repl.state.evalError) throw repl.state.evalError;
  return {
    program, hits: () => pattern.queryArc(0, 1),
    targets: (h: any) => sourceRanges(h, prefix.length, source.length, program.position).map(r => source.slice(r.from, r.to)),
  };
}

test("the pinned REPL stops a finite over-budget loop, then accepts valid code with exact mix and target offsets", async t => {
  const excessive = [
    "// 🎧",
    'first: note("c3")',
    "let i = 0; while (i < 2000001) i++",
    'second: note("e3")',
  ].join("\n");
  const from = excessive.indexOf("while");
  const log = t.mock.method(console, "error", () => {});
  await assert.rejects(evaluate(excessive), e => e instanceof LoopLimitError && e.range.from === from && e.range.to === from + 5);
  log.mock.restore();

  const source = excessive.replace("2000001", "3").replace("let i = 0;", [
    "const __sgPa\\u0072t = 0",
    "let i = 0; for await (const k of [1, 1]) i += k;",
    "do { if (i !== 2) throw Error('loop changed'); } while(false);",
  ].join("\n"));
  const { program, hits, targets } = await evaluate(source);
  assert.notEqual(program.helper, "__sgPart");
  assert.deepEqual(hits().flatMap(targets).sort(), ["c3", "e3"]);
  program.set([songLanes(source)[0].id]);
  assert.deepEqual(hits().flatMap(targets), ["e3"]);
});

test("registered transforms with loops can be reused on the next evaluation", async () => {
  await evaluate("register('sgRepeat', pat => { let n = 0; while (n < 3) n++; return pat.fast(n); }); silence");
  const { hits } = await evaluate('note("a3").sgRepeat()');
  assert.equal(hits().length, 3);
});
