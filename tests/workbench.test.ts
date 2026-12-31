import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { EditorState } from "@codemirror/state";
import { CompletionContext } from "@codemirror/autocomplete";
import { studioLanguage } from "../src/ui/code-assist.ts";
import { languageNotes } from "../scripts/language-notes.ts";
import { languageSource } from "../scripts/language-source.ts";
import { numericControl, songChoices } from "../src/lib/controls.ts";
import { createDestinationIndex, draftOutline, searchDestinations } from "../src/lib/navigate.ts";
import { runtimeIndex } from "../src/lib/runtime-index.ts";
import { indexRuntime, proposeCode, symbolHelp } from "../src/lib/code-assist.ts";
import { eventLanes } from "../src/ui/events.ts";

function state(doc: string) {
  const pos = doc.indexOf("|");
  return EditorState.create({ doc: doc.replace("|", ""), selection: { anchor: Math.max(0, pos) }, extensions: [studioLanguage] });
}

test("outline ignores comments, strings and nested variables and preserves source offsets", () => {
  const code = '// const old = 1\nconst beat = s("sbd")\nfunction kit(x) { const hat = x }\n$: beat';
  const outline = draftOutline(code);
  assert.deepEqual(outline.map(d => d.label), ["beat", "kit", "$"]);
  for (const d of outline) assert.equal(code.slice(d.from, d.to), d.label);
  const destinations = createDestinationIndex();
  const items = destinations(code, [], [{ name: "queryArc", member: "function" }]);
  assert.equal(searchDestinations(items, "@kit", "All")[0].detail.startsWith("Line 3"), true);
  assert.equal(searchDestinations(items, ">new song", "All")[0].target, "new");
  for (const [label, target] of [["parts", "parts"], ["add parts", "add-parts"], ["reset mix", "reset-mix"], ["inspect events", "inspect"]])
    assert.equal(searchDestinations(items, ">" + label, "All")[0].target, target);
  assert.equal(searchDestinations(items, "queryArc", "All")[0].kind, "Language");
  assert.equal(searchDestinations(items, "insert rests", "Learn")[0].target, "first-loop:1");
  assert.equal(searchDestinations(items, "lpf", "Functions")[0].label, "lpf");
  assert.equal(searchDestinations(items, "drums", "Songs").length, 0);
  const changed = destinations("const bass = 1", [], []);
  assert.equal(searchDestinations(changed, "@kit", "All").length, 0);
  assert.equal(searchDestinations(changed, "@bass", "All")[0].label, "bass");
  assert.equal(searchDestinations(changed, "queryArc", "Language").length, 0);
});

test("parameter control only changes one literal in an appropriate Strudel call", () => {
  const s = state('note("a").lpf(90|0)');
  const c = numericControl(s)!;
  assert.equal(c.unit, "Hz");
  assert.equal(s.sliceDoc(c.from, c.to), "900");
  for (const input of ['const gain = x => x; gain(.|5)', 'note("c3").gain(.5| * 2)', 's("a").lpf(sine.range(50|0,900))',
    'note("c3").pan(2|)', 'const mix = {gain: x => x}; mix.gain(.2|)', 's("a").lpf("90|0")'])
    assert.equal(numericControl(state(input)), undefined, input);
});

test("variation controls reflect only the template declarations still present", () => {
  const template = readFileSync("songs/new-song.strudel", "utf8").replace(/\r/g, "");
  const options = songChoices(state(template));
  assert.deepEqual(options.map(row => row.name), ["PLAY", "DRUMS", "BASS", "CHORDS", "MELODY"]);
  assert.deepEqual(songChoices(EditorState.create({ doc: template })), options, "works before the editor parser has started");
  for (const option of options) assert.equal(template.slice(option.from, option.to), option.value);
  assert.equal(songChoices(state(template.replace("const DRUMS = 'grid'", "const DRUMS = calculate()"))).length, 4);
  assert.deepEqual(songChoices(state("const PLAY = 'loop' // loop, melody")), []);
});

test("runtime discovery does not invoke getters and resetting the engine preserves proposal uniqueness", () => {
  const proto = { get sideEffect() { throw new Error("unsafe getter"); }, wtdecay() {} };
  const names = runtimeIndex({ wtdecay() {} }, proto, name => name === "wtdecay");
  assert.equal(names.find(e => e.name === "sideEffect")?.member, "getter");
  indexRuntime(names);
  indexRuntime(names);
  const s = state('s("sine").wtdec|ay(.3)'), pos = s.selection.main.head;
  assert.equal(symbolHelp(s, pos, -1)?.help.reference, "runtime:wtdecay");
  const matches = proposeCode(new CompletionContext(s, pos, true))!.options.filter(o => o.label === "wtdecay");
  assert.equal(matches.length, 1);
  const docs = languageNotes();
  assert.match(docs.wtdecay.params[0], /seconds/);
  assert.match(docs.queryArc.returns, /Hap/);
  assert.equal(docs.wtdecay.file, docs.wtdec.file);
});

test("offline source covers direct, aliased and generated definitions", () => {
  const { byName, blocks } = languageSource();
  for (const [name, expected] of [["lpf", "registerControl"], ["queryArc", "new TimeSpan"], ["setcpm", "setCpm"],
    ["fmi12", "registerControl"], ["p4", "injectPatternMethods"], ["add", "composers"],
    ["_take", "stepRegister"], ["_fast", "Pattern.prototype"], ["duckorbit", "registerControl"],
    ["plyforeach", "plyForEach"], ["structAll", "keep.out"], ["out", "hows"], ["parse", "krill.pegjs"],
    ["samples", "fetchSampleMap"], ["pitchwheel", "Pattern.prototype.pitchwheel"]])
    assert.ok(byName[name]?.some(index => blocks[index].text.includes(expected)), name);
});

test("event roll keeps simultaneous pitches distinct and reuses a lane at the next onset", () => {
  const hit = (begin: number, end: number, s = "sine") => ({ begin, end, onset: true, ranges: [], value: { s } });
  const result = eventLanes([hit(.25, .75), hit(0, .25), hit(0, .5), hit(.2, .4, "sbd")]);
  assert.deepEqual(result.get("sine"), [[1, 0], [2]]);
  assert.deepEqual(result.get("sbd"), [[3]]);
});
