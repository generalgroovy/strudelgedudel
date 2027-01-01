import assert from "node:assert/strict";
import test from "node:test";
import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { foldable } from "@codemirror/language";
import { callHelp, orderedProposals, parameterNames, proposeCode, symbolHelp } from "../src/lib/code-assist.ts";
import { definitionAt } from "../src/lib/draft-symbols.ts";
import { codeColor } from "../src/lib/editor-semantics.ts";
import { ensureSyntaxTree } from "@codemirror/language";
import { studioLanguage } from "../src/ui/code-assist.ts";

function at(source: string) {
  const pos = source.indexOf("|");
  assert.notEqual(pos, -1);
  const initial = EditorState.create({ doc: source.replace("|", ""), extensions: [studioLanguage] });
  assert.ok(ensureSyntaxTree(initial, initial.doc.length, 1000));
  // Publish background parse work to the state, as an editor view does on the next update.
  const state = initial.update({}).state;
  const result = proposeCode(new CompletionContext(state, pos, true));
  return { state, pos, options: result?.options ?? [], labels: result?.options.map(o => o.label) ?? [], prefix: result && state.sliceDoc(result.from, pos) };
}
test("A–Z orders matching instruments without changing what accepting a proposal inserts", () => {
  const { state, pos } = at('s(|)');
  const context = new CompletionContext(state, pos, true);
  const byUse = orderedProposals(context, "use-case")!;
  const az = orderedProposals(context, "alphabetic")!;
  assert.ok(byUse.options.every(option => option.section));
  assert.ok(az.options.every(option => option.section === undefined));
  assert.equal(az.filter, false);
  assert.deepEqual(az.options.map(option => option.label), byUse.options.map(option => option.label).sort());
  assert.equal(az.options.find(option => option.label === "triangle")?.apply, '"triangle"');
  const match = at('s("SA|")');
  const filtered = orderedProposals(new CompletionContext(match.state, match.pos, true), "alphabetic")!;
  assert.deepEqual(filtered.options.map(option => option.label), ["sawtooth", "supersaw"]);
});
test("inferred receiver values separate pattern, JavaScript and local callable lists", () => {
  const sectionName = (option: (ReturnType<typeof at>)["options"][number]) =>
    typeof option.section === "string" ? option.section : option.section?.name;
  const bank = "const bank = { lead: note('c4'), hit(amp) { return amp; }, name: 'lead' }; ";
  const local = at(bank + "bank.|");
  assert.equal(sectionName(local.options.find(o => o.label === "hit")!), "Methods");
  assert.equal(sectionName(local.options.find(o => o.label === "lead")!), "Properties");
  assert.deepEqual(local.labels.sort(), ["hit", "lead", "name"]);
  const track = at(bank + "bank.lead.|");
  assert.equal(sectionName(track.options.find(o => o.label === "lpf")!), "Filters");
  assert.equal(sectionName(track.options.find(o => o.label === "fast")!), "Time");
  assert.deepEqual(at("const bank = { name: 'lead' }; bank.name.|").labels.includes("gain"), false);
  assert.ok(at("const letters = ['a']; letters.|").labels.includes("join"));
  assert.ok(at("const maths = Math; maths.|").labels.includes("round"));
  const sound = at("s(|)");
  assert.equal(sound.options.find(o => o.label === "triangle")?.apply, '"triangle"');
  assert.equal(sectionName(sound.options.find(o => o.label === "white")!), "Percussion & noise");
});

test("semantic colors distinguish tracks, modulation and shadowed JavaScript variables", () => {
  const source = "const bass = note('c3'); const wobble = sine.range(.1,.8); { const sine = 3; sine; }";
  const { state } = at(source + "|");
  const tree = ensureSyntaxTree(state, state.doc.length, 1000)!;
  const role = (index: number) => codeColor(state, tree.resolveInner(index + 1, 1));
  assert.equal(role(source.indexOf("bass")), "track");
  assert.equal(role(source.indexOf("wobble")), "signal");
  assert.equal(role(source.lastIndexOf("sine")), undefined);
});
test("semantic colors use a fresh parse before the editor has published it", () => {
  const doc = "const wave = sine; { const sine = 3; sine; }";
  const state = EditorState.create({ doc });
  const tree = javascriptLanguage.parser.parse(doc);
  assert.equal(codeColor(state, tree.resolveInner(doc.indexOf("sine") + 1)), "signal");
  assert.equal(codeColor(state, tree.resolveInner(doc.lastIndexOf("sine") + 1)), undefined);
});
test("the same prefix offers the correct globals, methods, local variables and object keys", () => {
  const root = at("st|").labels, chain = at('note("c4").|').labels;
  assert.ok(root.includes("stack") && root.includes("bassline") && !root.includes("atlasDust"));
  assert.ok(chain.includes("lpf") && chain.includes("atlasDust") && chain.includes("filterSweep") && !chain.includes("setcpm"));
  const local = at("const bass = note('g3'); function make(hidden) { return hidden; }\nstack(ba|)");
  assert.ok(local.labels.includes("bass") && !local.labels.includes("hidden"));
  const props = at("const kick = 1; const kit = {kick, 'snare': 2, [kick]: 3}; kit.|");
  assert.deepEqual(props.labels.sort(), ["kick", "snare"]);
  const math = at("Math.r|");
  assert.ok(math.labels.includes("round") && !math.labels.includes("room"));
});
test("pattern-value proposals replace one mini token and stay out of comments, ordinary strings and repeat counts", () => {
  for (const example of ['note("<c4 [e4 g#|4]>")', 'note(`c4\\n g#|4`)']) {
    const result = at(example);
    assert.equal(result.prefix, "g#"); assert.ok(result.labels.includes("g#4") && !result.labels.includes("gain"));
  }
  for (const example of [`note("a4").s('tr|iangle')`, 'sound("<sine [tr|iangle]>")']) {
    const result = at(example);
    assert.equal(result.prefix, "tr"); assert.ok(result.labels.includes("triangle") && !result.labels.includes("c4"));
  }
  for (const source of ['// ga|', '/* no| */', "const name = 'tr|';", 'note("c4*2|")',
    'note("c4(2,4)|")', 'const s = x => x; s("tr|")', 'let rx = /abc|d/']) assert.deepEqual(at(source).labels, [], source);
  assert.ok(at('const tone = 3; note(`${to|}`)').labels.includes("tone"));
});
test("signature help counts only direct arguments and respects locally shadowed names", () => {
  const contexts: [string, string, number][] = [
    ['stack(note("c4"), note("g3").echo(3, 1/4, |))', "echo", 2],
    ['arrange([4, stack(note("c4"), note("g4"))], |)', "arrange", 1],
    ['stack(note("c4")|, note("g4"))', "stack", 0],
  ];
  for (const [source, name, index] of contexts) {
    const { state, pos } = at(source), call = callHelp(state, pos);
    assert.equal(call?.help.name, name); assert.equal(call?.argument, index);
  }
  for (const source of ['note("c4")|', 'const gain = x => x; gain(|)', 'Math.round(|)']) {
    const { state, pos } = at(source); assert.equal(callHelp(state, pos), null);
  }
  assert.deepEqual(parameterNames("atlasArrange(scenes, [[cycles, name], …])"), ["scenes", "[[cycles, name], …]"]);
  const { state, pos } = at('note("c4").lp|f(600)');
  assert.equal(symbolHelp(state, pos, 1)?.help.signature, "lpf(cutoffHz)");
});
test("sound, scale and chord arguments propose playable values in empty calls and quoted pattern tokens", () => {
  for (const source of ["sound(|)", 'note("c4").sound( |)', 'sound("|")', 'sound(|']) {
    assert.ok(at(source).labels.includes("triangle"), source);
  }
  const samples = at(`samples({ custom_kick: ['kick.wav'] }, 'https://example.com/'); sound("custom_ki|")`);
  assert.equal(samples.prefix, "custom_ki");
  assert.ok(samples.labels.includes("custom_kick"));
  const scale = at('n("0 1").scale("F#4:mi|nor")');
  assert.equal(scale.prefix, "F#4:mi");
  assert.ok(scale.labels.includes("F#4:minor"));
  assert.ok(at('chord("<Dm7 G^|7>")').labels.includes("G^7"));
  assert.equal(at('note("c4").lpf(|)').options.find(option => option.label === "900")?.detail, "Midrange · 900 Hz");
  assert.deepEqual(at('const sound = () => {}; sound("si|")').labels, []);
});
test("definitions follow lexical scope and direct object properties, including shorthand", () => {
  function target(example: string, expected: string, last = false) {
    const { state, pos } = at(example), node = definitionAt(state, pos), doc = state.doc.toString();
    assert.ok(node, example); assert.equal(node.from, last ? doc.lastIndexOf(expected) : doc.indexOf(expected), example);
  }
  target('const bass = 1; { const bass=2; play(ba|ss); }', "bass=2");
  target('const bass = 1; { const bass=2; } play(ba|ss);', "bass =");
  target('const x=2; const f=(x) => play(x|);', "x)");
  target('let kick; const kit={kick, snare: 2}; kit.ki|ck;', "kick,");
  target('if (yes) { var tone=1; } tone|;', "tone=");
  const { state, pos } = at('function f(){const internal=2;} inter|nal;');
  assert.equal(definitionAt(state, pos), undefined);
});
test("folding a multiline arrangement keeps the function name and both parentheses", () => {
  const { state } = at('arrange(|\n [2, note("g3")],\n [4, note("e3")]\n)');
  const fold = foldable(state, 0, state.doc.line(1).to);
  assert.ok(fold);
  assert.equal(state.sliceDoc(0, fold.from) + state.sliceDoc(fold.to), "arrange()");
});
