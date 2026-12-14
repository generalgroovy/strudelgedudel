import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { arrangeLoop, compileLoop, normalizeLoop, resizeLoop, setLoopGrid, copyLoopRange, pasteLoopRange, clearLoopRange, loopWindow, normalizeLoopView } from "../src/lib/loop.ts";
import { loopPosition } from "../src/ui/loop.ts";
import { normalizeLayout, panels, presetLayout, splitPanel } from "../src/lib/workspace.ts";
import { normalizeRecord, parseRegistry, registryDocument } from "../src/lib/registry.ts";

const esm = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({ resolve(specifier, context, next) { return next(specifier === "@kabelsalat/web" ? esm : specifier, context); } });
const core = await import("@strudel/core");
const mini = await import("@strudel/mini");
const { evaluate } = await import("@strudel/transpiler");
await core.evalScope(core, mini);
async function firstBar(source: string) {
  const { pattern } = await evaluate(source);
  return pattern.queryArc(0, 1, { _cps: 0.5 });
}

test("arranging an odd-length loop preserves beat spacing and contrasts the sections", async () => {
  assert.equal(arrangeLoop(normalizeLoop()), undefined);
  const loop = normalizeLoop({ beats: 5, notes: ["c4", "~", "~", "~", "g4"], reverb: true });
  const { pattern } = await evaluate(arrangeLoop(loop)!);
  const sounds = (start: number, end: number): [number, string, number][] => pattern.queryArc(start, end)
    .map((h: { whole: { begin: unknown }; value: { s: string; room: number } }) =>
      [Number(h.whole.begin), h.value.s, h.value.room]);
  assert.deepEqual(sounds(0, 1.25), [[0, "sine", 0.35], [0.5, "sine", 0.35], [1, "sine", 0.35]]);
  assert.deepEqual(sounds(3.75, 5), [[3.75, "triangle", 0.35], [4.75, "triangle", 0.35]]);
  assert.ok(sounds(5, 6.25).some(([time, voice]) => time === 5 && voice === "sine"));
  assert.ok(sounds(5, 6.25).some(([time, voice]) => time === 5 && voice === "triangle"));
});

test("the first loop plays two offline kicks on beats one and three and marks their own words", async () => {
  const loop = normalizeLoop();
  assert.equal(loop.bpm, 120);
  const source = compileLoop(loop);
  const haps = await firstBar(source);
  assert.deepEqual(haps.map((h: any) => [Number(h.part.begin), h.value.s, h.value.note]), [[0, "sine", "c2"], [0.5, "sine", "c2"]]);
  for (const h of haps) assert.ok(h.context.locations.some((l: any) => source.slice(l.start, l.end) === "c2"));
});

test("pads, pitches, the melody instrument and room reach the real interpreter on the selected beats", async () => {
  const loop = normalizeLoop();
  loop.drums.snare[2] = true;
  loop.drums.hat[7] = true;
  loop.notes[0] = "c4";
  loop.notes[2] = "g4";
  loop.sound = "sawtooth";
  loop.reverb = true;
  const haps = await firstBar(compileLoop(loop));
  assert.equal(haps.length, 6);
  for (const [sound, times] of [["sine", [0, .5]], ["white", [.25]], ["pink", [.875]], ["sawtooth", [0, .5]]] as const) {
    assert.deepEqual(haps.filter((h: any) => h.value.s === sound).map((h: any) => Number(h.part.begin)), times);
  }
  assert.deepEqual(haps.filter((h: any) => h.value.s === "sawtooth").map((h: any) => h.value.note), ["c4", "g4"]);
  assert.ok(haps.every((h: any) => h.value.room === .35));
});

test("clearing all steps yields a silent one-bar pattern that remains editable", async () => {
  const loop = normalizeLoop({ drums: { kick: [], snare: [], hat: [] } });
  assert.deepEqual(await firstBar(compileLoop(loop)), []);
  loop.notes[3] = "a4";
  const [hap] = await firstBar(compileLoop(loop));
  assert.equal(Number(hap.part.begin), .75);
  assert.equal(hap.value.note, "a4");
});

test("loop project data round-trips and malformed or old metadata produces bounded controls", () => {
  const original = normalizeLoop();
  original.drums.hat[5] = true;
  original.notes[3] = "c5";
  assert.deepEqual(normalizeLoop(JSON.parse(JSON.stringify(original))), original);
  assert.deepEqual(normalizeLoop(undefined), normalizeLoop(null));
  const loop = normalizeLoop({ drums: { kick: [true, "true", ...Array(25).fill(false)] }, notes: ["anything", "e4", null],
    title: "x".repeat(300), bpm: 500, sound: { toString: 22 }, reverb: "false" });
  assert.deepEqual(loop.notes, ["~", "e4", "~", "~"]);
  assert.equal(loop.drums.kick.length, 8);
  assert.equal(loop.drums.kick.filter(Boolean).length, 1);
  assert.equal(loop.title.length, 80);
  assert.equal(loop.bpm, 240);
  assert.equal(loop.sound, "triangle");
  assert.equal(loop.reverb, false);
});

test("two split builders keep independent learning steps alongside the shared Code pane", () => {
  const layout = presetLayout("build");
  assert.deepEqual(panels(layout).map(p => p.view), ["builder", "editor"]);
  const split = splitPanel(layout, panels(layout)[0].id, "builder", "rows", "notes");
  assert.deepEqual(panels(normalizeLayout(split)).map(p => [p.view, p.subject]),
    [["builder", undefined], ["builder", "notes"], ["editor", undefined]]);
});

test("saved loops reopen with their pads, while an edited song keeps its own source", () => {
  const loop = normalizeLoop();
  loop.drums.snare[6] = true;
  const record = normalizeRecord({ title: "Drum variation", code: compileLoop(loop), loop, bpm: 160 });
  const [copy] = parseRegistry(JSON.parse(JSON.stringify(registryDocument([record]))));
  assert.deepEqual(copy.loop, { ...loop, title: "Drum variation", bpm: 160 });
  assert.equal(normalizeRecord({ ...copy, code: 'note("g3")' }).loop, undefined);
});

test("long loops keep beat duration and play their last notes before repeating", async () => {
  const loop = normalizeLoop();
  resizeLoop(loop, 128, "empty");
  loop.drums.kick[254] = true;
  loop.notes[127] = "f#5";
  const source = compileLoop(loop), { pattern } = await evaluate(source);
  const haps = pattern.queryArc(31, 33, { _cps: 1 });
  const starts = haps.filter((h: any) => h.value.note === "f#5");
  assert.equal(starts.length, 1);
  assert.equal(Number(starts[0].whole.begin), 31.75);
  assert.equal(Number(starts[0].duration), .25);
  assert.ok(haps.some((h: any) => Number(h.whole.begin) === 32 && h.value.note === "c2"));
  assert.ok(starts[0].context.locations.some((l: any) => source.slice(l.start, l.end) === "f#5"));
});

test("shortening preserves later music through serialization, registry save and regrowth", () => {
  const loop = normalizeLoop();
  resizeLoop(loop, 128);
  loop.notes[127] = "g7";
  loop.drums.snare[255] = true;
  resizeLoop(loop, 4);
  assert.doesNotMatch(compileLoop(loop), /g7/);
  const record = normalizeRecord({ title: "Long draft", code: compileLoop(loop), loop, bpm: 120 });
  const [copy] = parseRegistry(JSON.parse(JSON.stringify(registryDocument([record]))));
  const restored = copy.loop!;
  assert.equal(restored.storedBeats, 128);
  resizeLoop(restored, 128, "empty");
  assert.equal(restored.notes[127], "g7");
  assert.equal(restored.drums.snare[255], true);
});

test("repeat and empty growth, odd beat lengths and bounded maximum lengths", async () => {
  const loop = normalizeLoop(); loop.notes[0] = "c#4";
  resizeLoop(loop, 5);
  assert.equal(loop.notes[4], "c#4");
  const { pattern } = await evaluate(compileLoop(loop));
  assert.ok(pattern.queryArc(1.25, 1.5).some((h: any) => Number(h.whole.begin) === 1.25));
  resizeLoop(loop, 8, "empty");
  assert.deepEqual(loop.notes.slice(5), ["~", "~", "~"]);
  resizeLoop(loop, 9999);
  assert.equal(loop.beats, 512);
  setLoopGrid(loop, 4);
  for (const row of Object.values(loop.drums)) row.fill(true);
  loop.notes.fill("c#7");
  assert.ok(compileLoop(loop).length < 60000);
  const restored = normalizeLoop({ ...loop, beats: 100000, storedBeats: Infinity });
  assert.equal(restored.drums.kick.length, 2048);
  assert.equal(restored.notes.length, 512);
});

test("grid changes keep beat positions and quantize coarse steps without changing loop length", async () => {
  const loop = normalizeLoop();
  resizeLoop(loop, 8, "empty");
  loop.drums.snare[15] = true;
  setLoopGrid(loop, 4);
  assert.equal(loop.drums.snare[30], true);
  const { pattern } = await evaluate(compileLoop(loop));
  assert.ok(pattern.queryArc(1, 2).some((h: any) => h.value.s === "white" && Number(h.whole.begin) === 1.875));
  resizeLoop(loop, 128, "empty");
  resizeLoop(loop, 8);
  setLoopGrid(loop, 1);
  assert.equal(loop.drums.snare[7], true);
  assert.equal(loop.beats, 8);
  assert.equal(loop.drums.snare[8], false, "rounding an active hit must not push it into the hidden tail");
});

test("copy, clear and paste affect only the chosen beats, with cross-grid placement", () => {
  const loop = normalizeLoop(); loop.notes[0] = "d#3";
  const clip = copyLoopRange(loop, 0, 4);
  resizeLoop(loop, 16, "empty"); setLoopGrid(loop, 4);
  pasteLoopRange(loop, clip, 12);
  assert.equal(loop.notes[12], "d#3");
  assert.equal(loop.drums.kick[48], true);
  assert.equal(loop.drums.kick[56], true);
  clearLoopRange(loop, 12, 16);
  assert.equal(loop.notes[12], "~");
  assert.equal(loop.drums.kick[48], false);
  assert.equal(loop.drums.kick[0], true);
  assert.equal(loop.notes[0], "d#3");
});

test("voice volume is audible data and default levels preserve legacy source", async () => {
  const loop = normalizeLoop(); loop.levels.kick = 25;
  const [hit] = await firstBar(compileLoop(loop));
  assert.equal(hit.value.gain, .175);
  assert.equal(normalizeLoop({ levels: { kick: -1, hat: 999 } }).levels.hat, 100);
  assert.equal(normalizeLoop({ levels: { kick: -1 } }).levels.kick, 0);
});

test("view windows scale independently of the music and playhead wraps at the true beat length", () => {
  const loop = normalizeLoop(); resizeLoop(loop, 128);
  const view = normalizeLoopView({ start: 127 });
  assert.deepEqual(loopWindow(loop, view, 400), {start: 124, end: 128, span: 4});
  assert.deepEqual(loopWindow(loop, view, 1200), {start: 112, end: 128, span: 16});
  const frame = {bar: 32, step: 12, bpm: 120, active: [], history: []};
  assert.deepEqual(loopPosition(frame, loop), {beat: 127, tick: 254});
  assert.deepEqual(loopPosition({...frame, bar: 33, step: 0}, loop), {beat: 0, tick: 0});
  const layout = presetLayout("build");
  panels(layout)[0].loopView = {start: 120, zoom: 8, follow: false, extend: "empty"};
  assert.deepEqual(panels(normalizeLayout(JSON.parse(JSON.stringify(layout))))[0].loopView, panels(layout)[0].loopView);
});
