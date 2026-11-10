import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { compileLoop, normalizeLoop } from "../src/lib/loop.ts";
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
