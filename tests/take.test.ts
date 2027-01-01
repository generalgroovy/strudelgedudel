import test from "node:test";
import assert from "node:assert/strict";
import { TakeCapture } from "../src/lib/take-capture.ts";
import { LiveDesk } from "../src/lib/take-live.ts";
import { attachTake, normalizeTake, readTake, takeLanesMatch, takeSections, type Take, type TakeEvent } from "../src/lib/take.ts";
import { alternativesFor, keepTake, readTakes, TAKE_SLOTS } from "../src/lib/take-store.ts";
import { songLanes } from "../src/lib/parts.ts";

const sections = [{ name: "One", start: 0, bars: 2 }, { name: "Two", start: 2, bars: 1 }];
const mix = { mute: [], solo: [] };
const clock = (cycle: number, since = 0, offset = 0) => ({ cycle, since, offset });
const voice = "name/pulse";
const control = (at: number, value: number | null): TakeEvent => ({ type: "control", at, key: "gain", id: voice, value });
const input = "const pulse = s('sine').fast(4)\nstack(pulse)";
const source = attachTake(input, { length: 1.25, events: [control(0, .1), control(.5, null)] });

test("record actual switch, repeat, return and a natural transition on a monotonic timeline", () => {
  const recorder = new TakeCapture(sections, mix);
  recorder.advance(clock(.19));
  recorder.advance(clock(.36, .25, 1.75));
  recorder.advance(clock(1.39, 1.25, .75));
  recorder.advance(clock(1.55, 1.5, 0));
  recorder.advance(clock(2.07, 1.5, 0));
  const take = recorder.finish();
  assert.equal(take.length, 2.25);
  assert.deepEqual(take.events.map(e => e.type === "section" && [e.at, e.start]), [[0, 0], [.25, 2], [1.25, 2], [1.5, 1.5], [2, 2]]);
  assert.deepEqual(takeSections(take).map(s => s.bars), [.25, 1, .25, .5, .25]);
});

test("punch in under an existing offset with initial mix, deduplicate controls and discard inaudible lookahead", () => {
  const capture = new TakeCapture(sections, { mute: [], solo: [voice] }, clock(8.634, 8.5, -6.5));
  capture.write(control(8.75, .2));
  capture.write(control(8.75, .75));
  capture.write(control(9, null));
  capture.advance(clock(8.86, 8.5, -6.5));
  assert.deepEqual(capture.finish(), { length: .25, events: [
    { type: "section", name: "Two", start: 2.125, at: 0 },
    { type: "mix", mute: [], solo: [voice], at: 0 },
    control(.125, .75),
  ] });
});

test("the desk schedules coalesced writes on the next 64th of a cycle and returns to a dynamic original", () => {
  const desk = new LiveDesk(mix);
  const hits = (at: number) => desk.apply([{
    context: { sgVoice: voice }, whole: { begin: at }, part: { begin: at },
    withValue(f: any) { return { value: f({ gain: at / 2 }) } as any; },
  }]) as any[];
  assert.equal(desk.write({ type: "control", id: voice, key: "lpf", value: 1320 }, .251).at, 17 / 64);
  desk.write({ type: "control", id: voice, key: "gain", value: 0 }, .251);
  assert.equal(hits(.26)[0].value, undefined);
  assert.deepEqual(hits(17/64)[0].value, { gain: 0, cutoff: 1320 });
  desk.write({ type: "control", id: voice, key: "gain", value: null }, .49);
  assert.deepEqual(hits(.5)[0].value, { gain: .25, cutoff: 1320 });
  desk.write({ type: "mix", mute: [], solo: ["other"] }, .67);
  assert.deepEqual(hits(.75), []);
  desk.write({ type: "mix", ...mix }, .88);
  assert.deepEqual(hits(1)[0].value, { gain: .5, cutoff: 1320 });
});

test("take comments round trip beat positions, CRLF, unusual names and the original source", () => {
  const take: Take = { length: 2, events: [
    { type: "section", name: "verse </script>\n\u2028*/", at: 0, start: 3.25 },
    { type: "mix", at: 0, mute: [voice], solo: [] },
    control(.25, .125), control(.5, null),
  ] };
  const attached = attachTake(input + "\n", take);
  assert.equal(attached.split("\n").slice(-6).every(line => line.startsWith("//")), true);
  assert.deepEqual(readTake(attached.replaceAll("\n", "\r\n")), { source: input + "\n", take });
  assert.equal(takeLanesMatch(take, songLanes(input)), true);
  assert.equal(takeLanesMatch(take, []), false);
  assert.equal(readTake(input), undefined);
  assert.deepEqual(readTake(attachTake(input, { events: [], length: 1 }))!.take.events, []);
});

test("invalid inputs do not accidentally play unmodified code or inject data as program text", () => {
  for (const invalid of [source.replace("5 beats", "five beats"), source.replace("// @end-take", ""),
    source.replace("0.1]", "1.1]"), source.replace('"gain"', '"constructor"'), source + "\nfoo()",
    source.replace('"gain"', "alert(1)")]) assert.throws(() => readTake(invalid), /take/);
  assert.throws(() => normalizeTake({ length: 1, events: [control(1, .5)] }));
  assert.throws(() => normalizeTake({ length: 512.1, events: [] }));
  assert.throws(() => normalizeTake({ length: 1, events: Array(4097).fill(control(.5, 1)) }));
  assert.throws(() => normalizeTake({ length: 1, events: [{ type: "mix", mute: [voice], solo: [voice], at: .125 }] }));
});

test("a full take remains recoverable and a corrupt take shelf cannot be overwritten", () => {
  const capture = new TakeCapture(sections, mix, undefined, 120);
  for (let i = 0; i < 10; i++) capture.write(control(i / 16, .5));
  assert.ok(capture.full);
  assert.ok(capture.finish().events.length);
  let value: string | null = null;
  const store = { getItem: () => value, setItem(key: string, text: string) { value = text; } };
  const item = { when: 50, code: source, bpm: 115 };
  for (let when = 1; when < 10; when++) keepTake(store, { ...item, when });
  assert.equal(readTakes(store).length, TAKE_SLOTS);
  keepTake(store, { ...item, when: 9, bpm: 126 });
  assert.deepEqual(readTakes(store).slice(0, 2).map(i => [i.when, i.bpm]), [[9, 126], [8, 115]]);
  value = "{damaged";
  assert.throws(() => keepTake(store, item));
  assert.equal(value, "{damaged");
});

test("named passes and punch bounds survive reopening and never suggest a different song", () => {
  const song = 's("sine")';
  const base = { length: 4, events: [] };
  const make = (when: number, position: number, source = song, length = 4) => ({
    code: attachTake(source, { length, events: [
      { type: "control", at: position, id: "lead", key: "gain", value: .4 },
    ] }), when, bpm: 120,
  });
  const a = make(1, 1), b = make(2, 1.5);
  const c = { ...make(3, 2), label: "Low pass", region: { from: 1, to: 3 } };
  let text: string | null = null;
  const store = { getItem: () => text, setItem: (_: string, value: string) => { text = value; } };
  for (const row of [a, b, c, make(4, 1, song, 2), make(5, 1, 's("other")')]) keepTake(store, row);
  const options = alternativesFor(a, b.code, readTakes(store));
  assert.equal(options.length, 2);
  assert.equal(options[0].label, "In Code");
  assert.match(options[1].label, /^Low pass/);
  assert.deepEqual(options[1].take, readTake(c.code)?.take);
  assert.equal(alternativesFor(a, attachTake(song, base), []).length, 1);
  assert.throws(() => keepTake(store, { ...c, label: "x".repeat(65) }));
  text = JSON.stringify([{ ...c, region: { from: 2, to: 6 } }]);
  assert.throws(() => keepTake(store, a));
  assert.equal(JSON.parse(text)[0].region.to, 6);
});
