import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { automationCode, drawSteps, sampleSteps, waveAt, waves, type Automation, type Wave } from "../src/lib/automation";
import { automationTargets, editAutomation, editControl, partControls, type Knob } from "../src/lib/part-controls";
import { editableParts } from "../src/lib/part-edits";

import { registerHooks } from "node:module";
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

const wave: Automation = { shape: "tri", low: .1, high: .9, cycles: 2, steps: [] };
const steps: Automation = { shape: "steps", low: .2, high: .8, cycles: .5, steps: [0, .5, 1, .75] };
const tone = 's("sine*8")';
const voice = (source: string) => editableParts(source)[0];
const read = (source: string) => partControls(source, voice(source))!;
function apply(source: string, a: Automation | null, key: Knob = "gain") {
  const { changes, position } = editAutomation(source, voice(source), key, a);
  const state = EditorState.create({ doc: source });
  assert.equal(changes.length, 1);
  const result = state.update({ changes });
  assert.equal(result.changes.invert(state.doc).apply(result.newDoc).toString(), source);
  assert.ok(position >= 0 && position <= result.newDoc.length);
  return result.newDoc.toString();
}

test("An outer numeric control becomes editable automation without changing callbacks, routing or adjacent comments", () => {
  const source = [
    'const kick = (s("sine").sometimes(x => x.gain(.2)).gain(.25))',
    '  // keep this pan',
    '  .pan(.7)',
    'const hat = s("triangle")',
    'arrange([2, kick], [4, stack(kick, hat)])',
  ].join("\n");
  const sweep = apply(source, wave);
  assert.equal(sweep, source.replace(".gain(.25)", ".gain(tri.range(0.1, 0.9).slow(2))"));
  assert.deepEqual(read(sweep).get("gain")?.automation, wave);
  assert.throws(() => editControl(sweep, voice(sweep), "gain", .4), /pattern/);
  const curve = apply(sweep, steps);
  assert.deepEqual(read(curve).get("gain")?.automation, steps);
  assert.equal(apply(curve, null), source.replace(".gain(.25)", ""));
  const added = apply(source, { ...wave, low: 250, high: 3600 }, "lpf");
  assert.equal(apply(added, null, "lpf"), source);
  const note = tone + ".gain(/* keep me */ sine.range(.1, .9))";
  assert.equal(apply(note, wave), note.replace("sine.range(.1, .9)", "tri.range(0.1, 0.9).slow(2)"));
  assert.throws(() => apply(note, null), /comments/);
});

test("Only complete literal expressions are editable. Custom patterns and locally bound names stay in Code", () => {
  for (const arg of [
    "sine.range(.1, /* preserve */ .8)", "sine.range(.2, f())", "sine.foo(3)", "userSignal",
    "sine.range(.1, .9).fast(2).slow(3)", "tri, .4", "sequence(.1, .2, ...x)", "sequence(.3, 5)",
    "sequence(.2, .4).slow(n)", "square[op](1, 2)", "rand", "1.5", "[1, 2]", '"0.1 0.9"', "x => x",
  ]) {
    const source = tone + ".gain(" + arg + ")";
    assert.ok(!automationTargets(read(source)).includes("gain"), arg);
    assert.throws(() => apply(source, wave), /Code/);
  }
  const user = "const sine = rand\n" + tone + ".gain(sine.range(.1,.5))";
  assert.equal(read(user).get("gain")?.automation, undefined);
  assert.throws(() => apply("const sequence = x => x\n" + tone, steps), /defines/);
  assert.throws(() => apply("const tr\\u0069 = rand\n" + tone, wave), /defines/);
  assert.throws(() => apply(tone, steps, "fast"), /Code/);
  assert.throws(() => apply(tone + ".gain(.5)", null), /No automation/);
});

test("Round trip common signal chains, cycle limits, normalized steps and all supported targets", () => {
  for (const [expr, shape, cycles] of [
    ["tri.fast(3).range(.2, .9)", "tri", 1 / 3], ["sine", "sine", 1],
    ["square.slow(64)", "square", 64], ["sequence(0,.1,1).fast(64)", "steps", 1 / 64],
  ] as const) {
    const value = read(tone + ".pan(" + expr + ")").get("pan")?.automation;
    assert.equal(value?.shape, shape);
    assert.equal(value?.cycles, cycles);
    const written = tone + ".pan(" + expr + ")";
    assert.equal(apply(written, value!, "pan"), written);
    assert.deepEqual(read(apply(tone, value!, "pan")).get("pan")?.automation, value);
  }
  for (const key of automationTargets(read(tone))) {
    const value = key === "lpf" || key === "hpf" ? { ...steps, low: 250, high: 3200 } : steps;
    const source = apply(tone, value, key);
    assert.deepEqual(read(source).get(key)?.automation, value);
    assert.equal(apply(source, null, key), tone);
  }
  for (const bad of [{ low: NaN }, { high: Infinity }, { low: .9 }, { cycles: 65 }, { cycles: 0 },
    { steps: [0] }, { steps: [0, 1.01] }, { steps: Array(33).fill(.4) }, { steps: [0, NaN] }]) {
    assert.throws(() => automationCode({ ...steps, ...bad }, 0, 1));
  }
});

test("Drawing interpolates skipped columns in both directions. Step changes retain their relative positions", () => {
  const curve = [0, 0, 0, 0, 0];
  drawSteps(curve, 0, 4, 1);
  assert.deepEqual(curve, [0, .25, .5, .75, 1]);
  drawSteps(curve, 4, 2, .8);
  assert.deepEqual(curve, [0, .25, .8, .9, 1]);
  drawSteps(curve, 1, 1, -1);
  assert.equal(curve[1], 0);
  assert.deepEqual(sampleSteps("tri", [], 4), [0, .5, 1, .5]);
  assert.deepEqual(sampleSteps("steps", [0, 1], 4), [0, 0, 1, 1]);
});

test("The pinned Strudel REPL returns the graphed values at note onsets for all waves and timed steps", async () => {
  for (const a of [...Object.keys(waves).map(shape => ({ ...wave, shape: shape as Wave })), steps, { ...steps, cycles: 2 }]) {
    const result = await repl.evaluate(apply(tone, a), false);
    assert.ifError(repl.state.evalError);
    const hits = result.queryArc(0, 2);
    assert.equal(hits.length, 16);
    for (let i = 0; i < hits.length; i++) {
      const t = (i / 8 / a.cycles) % 1;
      const level = a.shape === "steps" ? a.steps[Math.floor(t * a.steps.length)] : waveAt(a.shape, t);
      const expected = a.low + level * (a.high - a.low);
      assert.ok(Math.abs(hits[i].value.gain - expected) < 1e-8, a.shape + " at " + i);
    }
  }
});

test("All enabled modulation targets reach the Strudel output, including both filter aliases", async () => {
  const keys = automationTargets(read(tone));
  let source = tone;
  for (const key of keys) {
    const filter = key === "lpf" || key === "hpf";
    source = apply(source, filter ? { ...steps, low: 250, high: 3200 } : steps, key);
  }
  const result = await repl.evaluate(source, false);
  assert.ifError(repl.state.evalError);
  const hits = result.queryArc(0, 1);
  assert.equal(hits.length, 8);
  for (const key of keys) {
    const prop = key === "lpf" ? "cutoff" : key === "hpf" ? "hcutoff" : key;
    const filter = prop.endsWith("cutoff");
    assert.equal(hits[0].value[prop], filter ? 250 : .2);
    assert.equal(hits[2].value[prop], filter ? 3200 : .8);
  }
});
