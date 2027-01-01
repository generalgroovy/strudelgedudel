import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { prepareMix } from "../src/lib/mix.ts";
import { knobs } from "../src/lib/part-controls.ts";
import { attachTake, normalizeTake, takeKeys, type Take, type TakeControl, type TakeEvent } from "../src/lib/take.ts";
import { LiveDesk } from "../src/lib/take-live.ts";
import { takePattern } from "../src/lib/take-pattern.ts";
import { portableTake } from "../src/lib/take-portable.ts";
import { overdubPlayer } from "../src/lib/overdub-player.ts";
import { layerTake } from "../src/lib/overdub.ts";
import { punchQuery } from "../src/lib/punch-playback.ts";
import { SectionClock } from "../src/lib/section-clock.ts";
import { collectOnsets } from "../src/lib/wav.ts";

const kabel = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({ resolve: (name, context, next) => next(name === "@kabelsalat/web" ? kabel : name, context) });
const core = await import("@strudel/core");
const { evaluate, transpiler } = await import("@strudel/transpiler");
await core.evalScope(core, await import("@strudel/mini"));

const section = (at: number, start: number): TakeEvent => ({ type: "section", name: "Jump", at, start });
const mix = (at: number, mute: string[], solo: string[]): TakeEvent => ({ type: "mix", at, mute, solo });
const control = (at: number, key: TakeControl, value: number | null, id = "lead"): TakeEvent =>
  ({ type: "control", at, key, value, id });
const tagged = (pattern: any, id: string) => pattern.withHaps((hits: any[]) =>
  hits.map(h => h.setContext({ ...h.context, sgVoice: id })));
const onsets = (pattern: any, start: number, end: number, opts = {}) =>
  pattern.queryArc(start, end, opts).filter((h: any) => h.hasOnset());
const row = (h: any) => [Number(h.whole.begin), Number(h.duration), h.value];

test("overdub playback and flat replay match in a later lap, including unmute, live jump and release", () => {
  const voice = (s: string) => core.pure({ s }).fast(8);
  const pattern = tagged(core.arrange([1,voice("A")],[1,voice("B")]), "lead");
  const base: Take = { length: 2, events: [
    section(0,0), mix(0,["lead"],[]), control(.25,"pan",.2),
    section(1,1), control(1,"pan",.75),
  ] };
  const clock = new SectionClock();
  const live = overdubPlayer(pattern, base, clock, 4);
  const writes = [
    live.write({ type:"mix", mute:[], solo:[], touched:["lead"] }, 4.12)!,
    live.write({ type:"control", key:"pan", id:"lead", value:.6 }, 4.5)!,
    live.write({ type:"control", key:"pan", id:"lead", value:null }, 5.25)!,
  ];
  assert.equal(live.write({ type:"control", key:"pan", id:"lead", value:.8 },6),undefined);
  assert.ok(clock.schedule({ grid:"beat",to:{ start:1,bars:1,loop:false } },4.5));
  const replay = layerTake(base, writes.map(e => ({ ...e, at:e.at - 4 })), 2, [{ at:.5,offset:-3.5 }]);
  const events = onsets(new core.Pattern((state: any) => live.query(state)),4,6,{cyclist:"cyclist"});
  assert.deepEqual(events.map(row),onsets(takePattern(pattern,replay),4,6).map(row));
  assert.equal(events.length,15);
  assert.equal(events.find((e: any) => Number(e.whole.begin) === 4.5).value.s,"B");
  assert.equal(events.find((e: any) => Number(e.whole.begin) === 5.25).value.pan,.75);
});

test("take jumps and repeats agree across negative windows, scheduler slices, inspect and WAV queries", () => {
  const song = core.arrange([4, core.pure("A").fast(4)], [2, core.pure("B").fast(4)], [2, core.pure("C").fast(4)]);
  const take = takePattern(song, { length: 1.5, events: [section(.5, 4), section(1, 6)] });
  assert.ok(take instanceof core.Pattern);
  assert.deepEqual(onsets(take, -.5, 2).map(row), ["C","C","A","A","B","B","C","C","A","A"]
    .map((name, i) => [i / 4 - .5, .25, name]));
  const slices = [];
  for (let i = 0; i < 400; i++) slices.push(...onsets(take, i / 100, (i + 1) / 100, { cyclist: "cyclist" }));
  assert.deepEqual(slices.map(row), onsets(take, 0, 4).map(row));
  const wav = collectOnsets(3, 21, (start, end) => take.queryArc(start, end, { _cps: .5 }));
  assert.deepEqual(wav.map(row), onsets(take, 3, 21).map(row));
});

test("fractional edges preserve whole, part, onset, locations, step count and the caller's controls", async () => {
  const source = 'note("a3 b3 c4").s("sine")';
  const gates = prepareMix(source);
  gates.tagVoices();
  Object.assign(globalThis, { [gates.helper]: gates.gate });
  const { pattern } = await evaluate(gates.code);
  const observed: number[] = [];
  const wrapped = new core.Pattern((state: any) => {
    observed.push(state.controls._cps);
    return pattern.query(state);
  }, 3);
  const take = takePattern(wrapped, { length: 2, events: [section(3 / 8, 4), control(3 / 8, "gain", .3, gates.lanes[0].id)] });
  const hits = take.queryArc(core.Fraction("3/10"), core.Fraction("4/5"), { _cps: .7 });
  assert.equal(Number(take._steps), 3);
  assert.deepEqual(observed, [.7, .7]);
  assert.deepEqual(hits.map((h: any) => h.hasOnset()), [false, true, true, true]);
  assert.ok(hits[0].part.begin.equals(core.Fraction("3/10")));
  assert.ok(hits[1].part.end.equals(core.Fraction("3/8")));
  assert.ok(hits[1].whole.end.equals(core.Fraction("2/3")));
  assert.ok(hits[3].part.end.equals(core.Fraction("4/5")));
  assert.ok(hits[3].whole.begin.equals(core.Fraction("17/24")));
  assert.ok(hits[3].duration.equals(core.Fraction("1/3")));
  assert.equal(hits[3].value.gain, .3);
  assert.equal(hits[3].context.sgVoice, gates.lanes[0].id);
  assert.ok(hits[3].context.locations.length);
  assert.deepEqual(hits[3].context.locations, hits[1].context.locations);
});

test("the shortest take accepts point queries and wraps without double starts", () => {
  const take = takePattern(core.pure(4), { length: 1 / 64, events: [] });
  assert.deepEqual(onsets(take, -4 / 64, 4 / 64).map(row), Array.from({ length: 8 }, (_, i) => [(i - 4) / 64, 1, 4]));
  assert.deepEqual(onsets(take, 1 / 64, 1 / 64).map(row), [[1 / 64, 1, 4]]);
});

test("mix follows take time across source jumps, leaves untagged haps intact and resets on wrap", () => {
  const song = core.stack(tagged(core.pure("A"), "a"), tagged(core.pure("B"), "b"), core.pure("X")).fast(4);
  const take = takePattern(song, { length: 2, events: [
    section(0, 3.5), mix(.25, ["a"], []), mix(.5, [], ["a"]), mix(1, [], ["a", "b"]),
    section(1, 11), mix(1.25, ["b"], ["a"]),
  ] });
  const sound = (t: number) => onsets(take, t, t + .25).map((h: any) => h.value).join("");
  assert.deepEqual([0, .25, .5, 1, 1.25, 2, -.25].map(sound), ["ABX", "BX", "AX", "ABX", "AX", "ABX", "AX"]);
});

test("every desk control matches playback, including aliases, simultaneous null resets and zero", () => {
  const source = tagged(core.pure({ note: "c4", cutoff: 900, hcutoff: 80, gain: .6, size: 2 }).fast(4), "lead");
  const desk = new LiveDesk({ solo: [], mute: [] });
  const events = takeKeys.map(key => desk.write({
    type: "control", id: "lead", key, value: key === "gain" ? 0 : knobs[key][4],
  }, .24));
  const audition = desk.apply(source.queryArc(.25, .5));
  const resets = takeKeys.map(key => desk.write({ type: "control", id: "lead", key, value: null }, .74));
  const take = takePattern(source, normalizeTake({ length: 1, events: [...events, ...resets] }));
  const original = source.queryArc(0, .25)[0].value;
  const value = (t: number) => onsets(take, t, t + .25)[0].value;
  assert.deepEqual(value(0), original);
  assert.deepEqual(value(.25), (audition[0] as any).value);
  for (const key of takeKeys) assert.equal(value(.5)[core.getControlName(key)], key === "gain" ? 0 : knobs[key][4]);
  assert.deepEqual(value(.75), original);
  assert.deepEqual(value(1), original);
  assert.equal(original.gain, .6);
});

test("a held note keeps its onset state; a primitive pitch gets the same note field as the live desk", () => {
  const source = tagged(core.pure("c4"), "lead");
  const desk = new LiveDesk({ mute: [], solo: [] });
  const initial = desk.write({ type: "control", key: "gain", id: "lead", value: .4 }, 0);
  const take = takePattern(source, { length: 3, events: [
    initial, mix(.25, ["lead"], []), control(.5, "gain", .8), mix(1.5, [], []), control(2, "gain", null),
  ] });
  const [held] = take.queryArc(.75, 1);
  assert.equal(held.hasOnset(), false);
  assert.deepEqual(held.value, { note: "c4", gain: .4 });
  assert.deepEqual(held.value, (desk.apply(source.queryArc(.75, 1))[0] as any).value);
  assert.deepEqual(take.queryArc(1.5, 2), []);
  assert.equal(onsets(take, 2, 3)[0].value, "c4");
});

test("seeking through 4096 control points does not depend on prior queries", () => {
  const events = Array.from({ length: 4096 }, (_, i) => control(i / 64, "pan", i / 4096));
  const take = takePattern(tagged(core.pure({ note: "a3" }).fast(64), "lead"), { length: 64, events });
  for (const i of [4095, 0, 171, -1, 8194, 1, -814, 256]) {
    const [hit] = onsets(take, i / 64, (i + 1) / 64);
    assert.equal(hit.value.pan, ((i % 4096 + 4096) % 4096) / 4096);
  }
});

test("the serialized wrapper runs inside Strudel all() without any module-scope helpers", async () => {
  const data: Take = { length: 1.5, events: [
    section(0, 4), control(0, "lpf", 420), mix(1, ["lead"], []),
  ] };
  const source = [
    "/* mini-off */ all(p => (" + takePattern.toString() + ")(p," + JSON.stringify(data) + ")) /* mini-on */",
    'note("c4 d4 e4").s("sine").withHaps(xs => xs.map(h => h.setContext({...h.context, sgVoice: \'lead\'})))',
  ].join("\n");
  const repl = core.repl({ transpiler, getTime: () => 0, defaultOutput() {} });
  const pattern = await repl.evaluate(source, false);
  assert.equal(repl.state.evalError, undefined);
  const hits = onsets(pattern, -1.5, 1.5);
  assert.deepEqual(hits.map((h: any) => h.value.note), ["c4", "d4", "e4", "c4", "d4", "e4"]);
  assert.ok(hits.every((h: any) => h.value.cutoff === 420));
});

test("standalone exports match desktop routing after native registrations, all() and hush()", async () => {
  const repl = core.repl({ transpiler, getTime: () => 0, defaultOutput() {} });
  for (const source of [
    'const a = note("a3")\nconst b = note("b4")\narrange([1, stack(a,b)], [2,b])',
    'all(p => p.gain(.2))\n$: note("c3")\n$: note("d4")',
    'hush();\nall(p => p.gain(.2));\n(note("a3"))',
    "note('a3').p('bass')\nnote('a4').p('lead')",
  ]) {
    const gates = prepareMix(source);
    gates.tagVoices();
    Object.assign(globalThis, { [gates.helper]: gates.gate });
    const pattern = await repl.evaluate(gates.code, false);
    const id = gates.lanes[0].id;
    const take = { length: 1.75, events: [section(0, 0), control(0, "gain", .6, id), mix(.25, [id], [])] };
    const desktop = takePattern(pattern, take);
    const standalone = await repl.evaluate(portableTake(attachTake(source, take)), false);
    assert.equal(repl.state.evalError, undefined);
    const read = (p: any) => p.queryArc(-1.5, 2).map((h: any) => [...row(h), h.context.sgVoice]);
    assert.ok(read(desktop).some((entry: any[]) => entry[2].gain === .6));
    assert.deepEqual(read(standalone), read(desktop));
  }
});

test("a punch queries only the lead and selected interval even across the scheduler lookahead", () => {
  const base: Take = { length: 8, events: [section(0, 0), section(2, 3), control(0, "pan", .25)] };
  const song = tagged(core.pure({ s: "sine" }).fast(8), "lead");
  const punch = { from: 2.5, to: 3.25 };
  const live = overdubPlayer(song, base, new SectionClock(), 0, punch);
  const move = { type: "control", id: "lead", key: "pan", value: .75 } as const;
  assert.equal(live.write(move, 1.8)?.at, punch.from);
  assert.equal(live.write(move, punch.to - .001), undefined);
  const wrapped = new core.Pattern((state: any) => punchQuery(state, punch, arc => live.query(arc)));
  const hits = onsets(wrapped, 0, 4, { cyclist: "cyclist" });
  assert.equal(hits.length, 14);
  assert.deepEqual(hits.map((h: any) => Number(h.whole.begin)), Array.from({ length: 14 }, (_, i) => i/8));
  assert.deepEqual(hits.map((h: any) => h.value.pan), [...Array(8).fill(.25), ...Array(6).fill(.75)]);
  assert.deepEqual(onsets(wrapped, 1.75, 4, { cyclist: "cyclist" }), []);
});

test("a silent count-in shifts the first onset exactly and a one-shot preview never wraps", () => {
  const source = tagged(core.pure({ s: "sine" }).fast(8), "lead");
  const punch = { from: 0, to: 1/64 };
  const play = (offset: number) => new core.Pattern((state: any) =>
    punchQuery(state, punch, arc => source.query(arc), offset));
  assert.deepEqual(onsets(play(-1), 0, .9), []);
  assert.deepEqual(onsets(play(-1), .9, 2).map((h: any) => Number(h.whole.begin)), [1]);
  assert.deepEqual(onsets(play(0), 0, 4).map((h: any) => Number(h.whole.begin)), [0]);
});
