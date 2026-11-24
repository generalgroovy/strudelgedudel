import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { javascript } from "@codemirror/lang-javascript";
import { ensureSyntaxTree } from "@codemirror/language";
import { quotedContents } from "../src/ui/editor.ts";
import { compileProblem } from "../src/lib/diagnostics.ts";
import { EXTENSION_PRELUDE } from "../src/lib/extensions.ts";
import { effectComparison, exampleTrack, plainBass, sheetMarkdown, sheets, trackParts } from "../src/data/cheatsheets.ts";

const esm = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({ resolve(specifier, context, next) { return next(specifier === "@kabelsalat/web" ? esm : specifier, context); } });
const core = await import("@strudel/core"), mini = await import("@strudel/mini");
const { evaluate } = await import("@strudel/transpiler");
let cyclesPerMinute = 0;
await core.evalScope(core, mini, { setcpm: (v: number) => { cyclesPerMinute = v; } });
const prefix = EXTENSION_PRELUDE + "\n";
async function failure(code: string) {
  try { await evaluate(prefix + code); } catch (err) { return compileProblem(err, code, prefix, mini.parse); }
  assert.fail("Expected a compiler error");
}

test("compiler coordinates point into the submitted Unicode draft and locate unmatched groups at EOF", async () => {
  const typo = '// 🎵\nconst line = note("c3")\nline..gain(0.2)';
  const problem = await failure(typo);
  assert.equal(problem.range?.from, typo.indexOf("..") + 1);
  assert.equal(typo.slice(problem.range!.from, problem.range!.to), ".");
  assert.doesNotMatch(problem.message, /\(\d+:\d+\)/);
  const open = 'stack(\n  note("c4").gain(0.2),\n  note("g4")\n';
  assert.deepEqual((await failure(open)).range, { from: 5, to: 6 });
  assert.match((await failure(open)).message, /Add \)/);
});

test("mini diagnostics locate the failed group in the correct string, including multiline mini", async () => {
  for (const draft of [
    '// 🎵\nstack(note("c3 g3"), note("d4 [e4 g4"))',
    'note(`c3\n d4 [e4 g4`)',
  ]) {
    const problem = await failure(draft);
    assert.deepEqual(problem.range, { from: draft.indexOf("["), to: draft.indexOf("[") + 1 });
    assert.match(problem.message, /Add \]/);
  }
});

test("unknown functions select a unique identifier and leave ambiguous or unavailable locations unspecified", async () => {
  const draft = '// .mistyped is in a comment\nnote("c4").mistyped(1)';
  const problem = await failure(draft);
  assert.equal(draft.slice(problem.range!.from, problem.range!.to), "mistyped");
  assert.equal(problem.range!.from, draft.lastIndexOf("mistyped"));
  const ref = await failure('note("c4")\nmissingVoice');
  assert.deepEqual(ref.range, { from: 11, to: 23 });
  assert.equal(compileProblem(new Error("unknown is not defined"), "unknown + unknown", prefix, mini.parse).range, undefined);
  assert.equal(compileProblem(new Error("example"), 'note("a4")', prefix, mini.parse).range, undefined);
});

test("a final declaration has an actionable location and an explanation", async () => {
  const draft = '// intro\nconst bass = note("c3")';
  const problem = await failure(draft);
  assert.equal(problem.range!.from, draft.indexOf("const"));
  assert.match(problem.message, /End the draft/);
});

test("double-click ranges use JavaScript string boundaries, with escaped quotes, adjacent strings and template expressions", () => {
  const source = "// \"comment\"\nstack(note(\"c4 e4 g4\"), s('saw\\'tooth'), note(`a3\nb3`), `d3 ${answer}`)";
  const state = EditorState.create({ doc: source, extensions: [javascript()] });
  // Check range semantics against a complete tree, independent of CI scheduling.
  assert.ok(ensureSyntaxTree(state, state.doc.length, 1000));
  for (const [word, expected] of [["e4","c4 e4 g4"], ["tooth","saw\\'tooth"], ["b3","a3\nb3"]]) {
    const range = quotedContents(state, source.indexOf(word) + 1, 1)!;
    assert.equal(source.slice(range.from, range.to), expected);
  }
  for (const word of ["comment", "stack", "answer"]) assert.equal(quotedContents(state, source.indexOf(word) + 1, 1), null);
});

async function events(code: string, cycles = 2) {
  const { pattern } = await evaluate(code);
  return pattern.queryArc(0, cycles, { _cps: .5 });
}
test("the track sheet's playable arrangement has the beats, voices and tempo described", async () => {
  const bar = await events(exampleTrack, 1);
  assert.equal(cyclesPerMinute, 30);
  const times = (sound: string) => bar.filter((h: any) => h.value.s === sound).map((h: any) => Number(h.whole.begin));
  assert.deepEqual(times("sine"), [0, .5]);
  assert.deepEqual(times("white"), [.25, .75]);
  assert.deepEqual(times("triangle"), [0, .5, .625]);
});
for (const group of sheets.track.groups) for (const row of group.entries) {
  test("track sheet example · " + row.title, async () => {
    const code = row.id === "tempo" ? row.code + "\n" + plainBass : row.id === "name" ? row.code + "\nbass" : trackParts + "\n" + row.code;
    assert.ok((await events(code)).length);
  });
}
for (const group of sheets.effects.groups) for (const effect of group.entries) {
  test("effect comparison · " + effect.title, async () => {
    const haps = await events(effectComparison(effect));
    const a = haps.filter((h: any) => Number(h.whole.begin) < 1);
    const b = haps.filter((h: any) => Number(h.whole.begin) >= 1);
    assert.equal(a.length, 2);
    assert.deepEqual(b.map((h: any) => h.value.note), a.map((h: any) => h.value.note));
    assert.deepEqual(b.map((h: any) => Number(h.whole.begin) - 1), [0,.5]);
    assert.notDeepEqual(a.map((h: any) => h.value), b.map((h: any) => h.value));
    if (effect.id === "motion") assert.deepEqual(b.map((h: any) => h.value.lpf ?? h.value.cutoff), [350, 2200]);
  });
}
test("downloadable cheat sheets and repository copies have the same contents", () => {
  for (const id of ["track", "effects"] as const) {
    const path = new URL("../docs/" + id.toUpperCase() + "-CHEAT-SHEET.md", import.meta.url);
    assert.equal(readFileSync(path, "utf8").replace(/\r\n/g, "\n"), sheetMarkdown(id));
  }
});
