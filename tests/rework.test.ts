import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { compileRework, normalizeRework, reworkDefaults, reworkCode } from "../src/lib/rework.ts";
import { compileLoop, normalizeLoop, applyGroove, varyGroove } from "../src/lib/loop.ts";

const esm = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "@kabelsalat/web") return next(esm, context);
  if (/^@tonaljs\/[^/]+$/.test(specifier)) return next(specifier + "/dist/index.mjs", context);
  return next(specifier, context);
} });
const core = await import("@strudel/core");
const mini = await import("@strudel/mini");
const tonal = await import("@strudel/tonal");
const { transpiler } = await import("@strudel/transpiler");
await core.evalScope(core, mini, tonal);
const repl = core.repl({ transpiler, getTime: () => 0, defaultOutput: () => {} });
async function events(source: string) {
  const pattern = await repl.evaluate(source, false);
  assert.equal(repl.state.evalError, undefined);
  return pattern.queryArc(0, 1, { _cps: 0.5 });
}

test("Rework keeps definitions, the final expression and source marks while changing real events", async () => {
  const source = `const voice = 'triangle';\nnote("c4 ~ g4 ~").s(voice) // tail`;
  const result = compileRework(source, { ...reworkDefaults(), speed: 2, pitch: 12, space: 0.2, echo: true });
  const haps = (await events(result)).sort((a: any, b: any) => Number(a.part.begin) - Number(b.part.begin));
  assert.equal(haps.length, 4);
  assert.deepEqual(haps.map((h: any) => Number(h.part.begin)), [0, .25, .5, .75]);
  assert.deepEqual(haps.map((h: any) => h.value.note), ["C5", "G5", "C5", "G5"]);
  assert.ok(haps.every((h: any) => h.value.room === .2 && h.value.delay === .25));
  assert.ok(haps[0].context.locations.some((l: any) => result.slice(l.start, l.end) === "c4"));
});

test("Rework affects all labeled voices after existing all transforms", async () => {
  const source = `all(p => p.room(0.8));\n$: note("c4").s('triangle');\n$: s("white ~").gain(0.1); // last voice`;
  const haps = await events(compileRework(source, { ...reworkDefaults(), space: .2, tone: 600 }));
  assert.equal(haps.length, 2);
  assert.deepEqual(new Set(haps.map((h: any) => h.value.s)), new Set(["triangle", "white"]));
  assert.ok(haps.every((h: any) => h.value.room === .2 && h.value.cutoff === 600));
});

test("Reset is byte-for-byte original, and tempo changes override a song's initial tempo", async () => {
  const source = `setcps(199/60/4);\nnote("c4").s('sine');`;
  assert.equal(compileRework(source, reworkDefaults()), source);
  const draft = normalizeRework({ source, bpm: 199, tempo: 90 })!;
  await events(reworkCode(draft));
  assert.equal(repl.scheduler.cps, 90 / 60 / 4);
  draft.original = true;
  assert.equal(reworkCode(draft), source);
});

test("a song's trailing all call runs before the Rework effects", async () => {
  const source = `$: note("c4").s('sine');\nall(p => p.room(0.8)) // global effect`;
  const haps = await events(compileRework(source, { ...reworkDefaults(), space: .2 }));
  assert.equal(haps.length, 1);
  assert.equal(haps[0].value.room, .2);
});

test("Rework settings normalize imports and survive project serialization", () => {
  assert.equal(normalizeRework({ source: "x".repeat(60000) }), undefined);
  const draft = normalizeRework({ source: 'silence', settings: { pitch: 999, speed: Infinity, tone: -10, space: 1, echo: "yes" } })!;
  assert.deepEqual(draft.settings, { speed: 1, pitch: 12, tone: 0, space: 0, echo: false });
  assert.deepEqual(normalizeRework(JSON.parse(JSON.stringify(draft))), draft);
  assert.throws(() => compileRework("note(", { ...reworkDefaults(), pitch: 2 }));
});

test("grooves, variation, mute and echo change actual events without losing stored pads", async () => {
  const loop = normalizeLoop();
  applyGroove(loop, "break");
  const original = structuredClone(loop.drums);
  const haps = await events(compileLoop(loop));
  assert.equal(haps.length, 12);
  loop.muted.snare = true;
  loop.echo = true;
  const muted = await events(compileLoop(loop));
  assert.ok(muted.every((h: any) => h.value.s !== "white" && h.value.delay === .25));
  assert.deepEqual(loop.drums, original);
  varyGroove(loop);
  assert.notDeepEqual(loop.drums, original);
  assert.equal(loop.drums.kick[0], true);
});
