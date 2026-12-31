import assert from "node:assert/strict";
import test from "node:test";
import { indentUnit, syntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { formatCode, normalizeCodeFormat, type CodeFormat } from "../src/lib/format-code.ts";
import { studioLanguage } from "../src/ui/code-assist.ts";

const format = (input: string, options?: Partial<CodeFormat>, from = 0, to = input.length) => {
  const settings = normalizeCodeFormat(options);
  const state = EditorState.create({ doc: input, extensions: [studioLanguage, indentUnit.of(" ".repeat(settings.indent))] });
  return formatCode(state, [{ from, to }], settings).apply(state.doc).toString();
};

test("format groups chain calls by use and keeps the selected region stable on a second pass", () => {
  const code = 'const lead = note("c4 e4").s("triangle").attack(.01).release(.1).lpf(900).lpq(2).room(.2)';
  const expected = 'const lead = note("c4 e4")\n  .s("triangle")\n  .attack(.01).release(.1)\n  .lpf(900).lpq(2)\n  .room(.2)';
  assert.equal(format(code), expected);
  assert.equal(format(expected), expected);
});

test("format keeps mini-notation and comments intact, with adjustable indentation and chain line breaks", () => {
  const grid = '`\n[sbd ~ ~ ~ ~ ~ ~ ~]\n    [~ ~ ~ ~ ~ ~ ~ sbd]\n`';
  const untouched = 'const other = note("e4").s("sine").gain(.2)';
  const target = '  s(' + grid + ').hpf(4400) /* retain */ .decay(.05).gain(.2)';
  const doc = [untouched, target, "// after"].join("\n");
  const options = { chains: "one-per-line", indent: 4, chainDepth: 2 } as const;
  const result = format(doc, options, untouched.length + 1, untouched.length + 1 + target.length);
  assert.ok(result.startsWith(untouched + "\n"));
  assert.ok(result.includes(grid));
  assert.ok(result.includes("\n        .hpf(4400) /* retain */ .decay(.05)\n        .gain(.2)"));
  assert.ok(result.endsWith("\n// after"));
});

test("format uses the completed tree even when CodeMirror's initial parse yielded early", t => {
  const doc = '// a previous line\n  note("c3").s("sine").gain(.2)';
  let time = 0;
  const clock = t.mock.method(Date, "now", () => time += 25);
  const state = EditorState.create({ doc, extensions: [studioLanguage, indentUnit.of("  ")] });
  clock.mock.restore();
  assert.ok(syntaxTree(state).length < doc.length);
  const changes = formatCode(state, [{ from: doc.indexOf("\n") + 1, to: doc.length }], normalizeCodeFormat({ chains: "one-per-line" }));
  assert.equal(changes.apply(state.doc).toString(), '// a previous line\nnote("c3")\n  .s("sine")\n  .gain(.2)');
});

test("per-type depths override only the requested Strudel groups and round-trip cleanly", () => {
  const options = { chainDepth: 2, typeDepths: { Filters: 1, Envelopes: 3, Synthesis: 9, bogus: 3 } };
  const result = format('note("a").attack(.01).release(.3).lpf(800).room(.4)', options);
  assert.equal(result, 'note("a")\n      .attack(.01).release(.3)\n  .lpf(800)\n    .room(.4)');
  assert.equal(format(result, options), result);
  assert.deepEqual({ ...normalizeCodeFormat(options).typeDepths }, { Filters: 1, Envelopes: 3 });
});

test("preserve breaks reindents the continuations without splitting inline calls", () => {
  const code = 'note("d4").s("sine")\n    .gain(.4).room(.1)';
  assert.equal(format(code, { chains: "keep", indent: 4, chainDepth: 2 }), 'note("d4").s("sine")\n        .gain(.4).room(.1)');
  assert.equal(format("Math.abs(-1).toFixed(2)"), "Math.abs(-1).toFixed(2)");
});
