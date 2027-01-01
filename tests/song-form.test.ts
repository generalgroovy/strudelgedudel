import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { addParts } from "../src/lib/parts.ts";
import { editableParts, editPart } from "../src/lib/part-edits.ts";
import { compileLoop, normalizeLoop } from "../src/lib/loop.ts";
import { buildNewSong, songSetup } from "../src/lib/new-song.ts";
import { editForm, previewSection, songForm, type FormEdit } from "../src/lib/song-form.ts";
import { compileSong, defaultSong } from "../src/lib/song.ts";
import { songChoices } from "../src/lib/controls.ts";

// Match browser ESM resolution for the same pinned runtime used by the desktop.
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
const tonal = await import("@strudel/tonal");
const { transpiler } = await import("@strudel/transpiler");
await core.evalScope(core, mini, tonal);
const repl = core.repl({ transpiler, getTime: () => 0, defaultOutput: () => {} });
const loop = buildNewSong(songSetup({ parts: ["kick", "bass"], form: "loop", rhythm: "compact" }));
const draft = "const kick = note(36)\nconst bass = note(48)\n";
const create = { type: "create" } as const;

async function hear(source: string) {
  const pattern = await repl.evaluate(source, false);
  assert.ifError(repl.state.evalError);
  return (cycle: number) => pattern.queryArc(cycle, cycle + 1).map((hit: any) => hit.value);
}

function edit(source: string, operation: FormEdit) {
  const state = EditorState.create({ doc: source });
  const { changes, position } = editForm(source, operation);
  const transaction = state.update({ changes });
  assert.equal(transaction.changes.invert(state.doc).apply(transaction.newDoc).toString(), source);
  assert.equal(transaction.newDoc.sliceString(position, position + 1), "[");
  return transaction.newDoc.toString();
}

test("Splitting an odd section keeps total duration and allows an independent second half", async () => {
  const source = draft + "arrange([5, stack(kick, bass)] /* Main */)";
  const split = edit(source, { type: "split", index: 0 });
  assert.deepEqual(songForm(split).sections.map(s => [s.name, s.cycles]), [["Main", 3], ["Main B", 2]]);
  const routed = edit(split, { type: "toggle", index: 1, part: "bass" });
  const events = await hear(routed);
  assert.equal(events(2).length, 2);
  assert.equal(events(3).length, 1);
  assert.deepEqual(events(0), events(5));
  assert.throws(() => edit(draft + "arrange([1, kick])", { type: "split", index: 0 }), /whole bars/);
});

test("Loop to Song preserves existing routes, applies edits per section and previews while PLAY selects a voice", async () => {
  assert.equal(songForm(loop).canArrange, true);
  let source = edit(loop, create);
  assert.deepEqual(songChoices(EditorState.create({ doc: source }))[0].values, ["song", "loop", "kick", "bass"]);
  assert.deepEqual(songForm(source).sections[0].parts, ["kick", "bass"]);
  source = edit(source, { type: "add", index: 0 });
  source = edit(source, { type: "toggle", index: 0, part: "bass" });
  source = edit(source, { type: "length", index: 0, cycles: 2 });
  source = edit(source, { type: "name", index: 0, name: "Entry" });
  assert.ok(source.includes("const loop = stack(kick, bass)"));
  const events = await hear(source);
  assert.ok(events(1).length > 0);
  assert.ok(events(1).every((v: any) => v.s === "sbd"));
  assert.ok(events(2).some((v: any) => v.s === "triangle"));
  assert.deepEqual(events(0), events(6));
  const other = source.replace("PLAY = 'song'", "PLAY = 'bass'");
  assert.equal(songForm(other).playingOther, "bass");
  const preview = await hear(previewSection(other, 0));
  assert.deepEqual(preview(0), preview(2));
  assert.ok(preview(0).every((v: any) => v.s === "sbd"));
  assert.ok((await hear(other))(0).every((v: any) => v.s === "triangle"));
});

test("generated songs retain all six named sections and permit routing newly added parts", async () => {
  for (const parts of [["kick"], ["kick", "bass", "fill"]]) {
    const source = buildNewSong(songSetup({ parts, form: "song", rhythm: "steps" }));
    const rows = songForm(source).sections;
    assert.equal(rows.reduce((total, row) => total + row.cycles, 0), 28);
    assert.deepEqual(rows.map(row => row.name), ["intro", "groove", "breakdown", "return", "turnaround", "outro"]);
    assert.ok(rows.every(row => row.editable && !row.parts.includes("loop")));
    const { changes } = addParts(source, ["shaker"], "compact");
    const layered = EditorState.create({ doc: source }).update({ changes }).newDoc.toString();
    assert.ok(songForm(layered).sections.every(row => row.parts.includes("shaker")));
    const changed = edit(layered, { type: "toggle", index: 0, part: "shaker" });
    const events = await hear(changed);
    assert.ok(events(0).every((v: any) => v.s !== "pink"));
    assert.ok(events(4).some((v: any) => v.s === "pink"));
  }
});

test("the full example and visual Arrangement compile into editable sections", async () => {
  const example = (await readFile(new URL("../songs/new-song.strudel", import.meta.url), "utf8")).replace(/\r\n/g, "\n");
  for (const source of [example, compileSong(defaultSong())]) {
    const form = songForm(source);
    assert.ok(form.sections.length > 1 && form.sections.every(row => row.editable));
    const copy = edit(source, { type: "duplicate", index: 0 });
    const moved = edit(copy, { type: "down", index: 1 });
    assert.equal(songForm(moved).sections[2].name, form.sections[0].name);
    assert.equal(songForm(moved).sections[1].name, form.sections[1].name);
    const original = edit(moved, { type: "remove", index: 2 });
    assert.equal(original, source);
    if (source === example) assert.ok((await hear(previewSection(source, 1)))(0).length);
  }
});

test("inline, chained and named arrangements preserve comments and exclusive effects", async () => {
  for (const arr of [
    "arrange([2, kick], /* note, don't delete */ [1, bass]).gain(.37)",
    "arrange([2, kick], /* note, don't delete */\n  [1, bass]).gain(.37)",
    "arrange([2, kick], // One\n  [1, bass] // Two\n).gain(.37)",
    "const sheet = arrange([2, kick], [1, bass],)\nsheet.gain(.37)",
  ]) {
    let source = draft + arr;
    source = edit(source, { type: "name", index: 0, name: "Lead, part A" });
    source = edit(source, { type: "duplicate", index: 0 });
    source = edit(source, { type: "up", index: 2 });
    assert.deepEqual(songForm(source).sections.map(row => row.cycles), [2, 1, 2]);
    assert.equal(songForm(source).sections[2].name, "Lead, part A");
    const hits = await hear(previewSection(source, 1));
    assert.deepEqual(hits(0), [{ note: 48, gain: .37 }]);
    source = edit(source, { type: "remove", index: 0 });
    assert.deepEqual(songForm(source).sections.map(row => row.cycles), [1, 2]);
    if (arr.includes("don't delete")) assert.equal(source.match(/don't delete/g)?.length, 1);
    assert.ok(source.startsWith(draft));
  }
});

test("an empty section keeps its duration and can be re-enabled without changing a shared declaration", async () => {
  let source = edit(draft + "stack(kick, bass).room(.2)", create);
  source = edit(source, { type: "toggle", index: 0, part: "bass" });
  source = edit(source, { type: "toggle", index: 0, part: "kick" });
  assert.deepEqual(songForm(source).sections[0].parts, []);
  assert.equal((await hear(source))(0).length, 0);
  source = edit(source, { type: "toggle", index: 0, part: "bass" });
  assert.deepEqual((await hear(source))(0), [{ note: 48, room: .2 }]);
});

test("Create names anonymous layers once in source order without losing comments, parameters or Experiment effects", async () => {
  const generated = compileLoop(normalizeLoop({ drums: { hat: [true, false, true] }, notes: ["c4"], reverb: true }));
  const generatedForm = edit(generated, create);
  const row = songForm(generatedForm).sections[0];
  assert.ok(row.editable);
  assert.deepEqual(row.parts, ["voiceKick", "voiceHiHat", "voiceMelody"]);
  assert.ok(generatedForm.includes("// Hi-hat") && generatedForm.includes(".room(0.35)"));
  assert.deepEqual((await hear(generatedForm))(0), (await hear(generated))(0));

  const inline = [
    "const voice1 = 7",
    "const order = []",
    "stack(note((order.push(1), 36)), /* accent */ note((order.push(2), 60)) /* keep */).gain(.2)",
    "  .pan(order.join('') === '12' ? .9 : .1)",
  ].join("\n");
  const source = edit(inline, create);
  assert.ok(source.includes("/* accent */") && source.includes("/* keep */"));
  assert.deepEqual(songForm(source).choices, ["voice12", "voice2"]);
  assert.deepEqual((await hear(source))(0), (await hear(inline))(0));
  const mutable = "let hit = note(36)\nstack(hit, note((hit = note(60), 38)))";
  assert.ok(edit(mutable, create).includes("stack(hit, note((hit = note(60), 38)))"));
});

test("part edits and section checkboxes agree after commenting, restoring, duplicating and removing", async () => {
  let source = edit(edit(loop, create), { type: "duplicate", index: 0 });
  function component(op: "comment" | "restore" | "duplicate" | "remove") {
    const lane = editableParts(source).find(row => row.label === "kick")!;
    const { changes } = editPart(source, lane.id, op);
    source = EditorState.create({ doc: source }).update({ changes }).newDoc.toString();
  }
  component("comment");
  assert.ok(songForm(source).sections.every(row => row.parts.includes("kick")));
  assert.ok((await hear(previewSection(source, 0)))(0).every((v: any) => v.s !== "sbd"));
  source = edit(source, { type: "toggle", index: 0, part: "kick" });
  component("restore");
  component("duplicate");
  assert.deepEqual(songForm(source).sections.map(row => row.parts), [["bass"], ["kick", "kick2", "bass"]]);
  component("remove");
  assert.deepEqual(songForm(source).sections.map(row => row.parts), [["bass"], ["kick2", "bass"]]);
  assert.ok((await hear(previewSection(source, 1)))(0).some((v: any) => v.s === "sbd"));
});

test("a disabled named lane remains available when its final route is unchecked", async () => {
  const original = draft + "arrange([2, kick], [1, bass])";
  const lane = editableParts(original).find(row => row.label === "kick")!;
  const comment = editPart(original, lane.id, "comment");
  const disabled = EditorState.create({ doc: original }).update({ changes: comment.changes }).newDoc.toString();
  const toggle = { type: "toggle", index: 0, part: "kick" } as const;
  const empty = edit(disabled, toggle);
  assert.ok(songForm(empty).choices.includes("kick"));
  assert.deepEqual(songForm(empty).disabled, ["kick"]);
  const reconnected = edit(empty, toggle);
  assert.equal(reconnected, disabled);
  assert.deepEqual((await hear(previewSection(reconnected, 0)))(0), []);
  const restore = editPart(reconnected, lane.id, "restore");
  const live = EditorState.create({ doc: reconnected }).update({ changes: restore.changes }).newDoc.toString();
  assert.equal(live, original);
});

test("live bar position is shown only when the outer clock matches the section lengths", () => {
  const song = draft + "arrange([2, kick], [1, bass])";
  assert.equal(songForm(song + ".slow(2)").timed, false);
  assert.equal(songForm("all(x => x.slow(2))\n" + song).timed, false);
  assert.equal(songForm("each(fast(3))\n" + song).timed, false);
  assert.equal(songForm(song.replace("[2,", "[9007199254740991,")).timed, false);
  assert.equal(songForm(song.replace("[2,", "[1000000,")).timed, false);
  assert.notEqual(songForm(song.replace("[2,", "[999999,")).timed, false);
  assert.notEqual(songForm("// all(fast(3))\n" + song).timed, false);
  assert.equal(songForm(song.replace("[2,", "[1.25,")).timed, false);
  assert.equal(songForm(draft + "const sheet = arrange([1, bass]).fast(3)\nsheet.gain(.2)").timed, false);
  assert.notEqual(songForm(song + ".room(.4).gain(.2)").timed, false);
  assert.notEqual(songForm(song.replace("[1, bass]", "[1, bass.slow(2)]")).timed, false);
});

test("unsupported routing, custom patterns, disabled source, invalid input and oversized edits stay protected", () => {
  for (const source of ["", "arrange(", "$: note(60)", "const ref = arrange([4, kick])\n0", "arrange(...list)",
    "arrange([duration, voice])", "stack(arrange([1, a]), arrange([2,b]))"]) {
    assert.equal(songForm(source).sections.length, 0);
    assert.throws(() => editForm(source, create));
    assert.throws(() => previewSection(source, 0));
  }
  for (const pattern of ["stack(kick, /* keep */ bass)", "note(50).gain(.2)", "silence /* @off note: note(60) */"]) {
    const source = draft + "arrange([1, " + pattern + "])";
    assert.equal(songForm(source).sections[0].editable, false);
    assert.throws(() => editForm(source, { type: "toggle", index: 0, part: "kick" }));
    assert.ok(edit(source, { type: "length", index: 0, cycles: 8 }).includes(pattern));
  }
  const hidden = draft + "const loop = stack(kick, silence /* @off note: note(60) */)\narrange([2, loop])";
  assert.equal(songForm(hidden).sections[0].editable, false);
  assert.throws(() => editForm(hidden, { type: "toggle", index: 0, part: "kick" }));
  const single = draft + "arrange([1, kick])";
  assert.throws(() => editForm(single, { type: "remove", index: 0 }));
  assert.throws(() => editForm(single, { type: "length", index: 0, cycles: .2 }));
  assert.throws(() => editForm(single, { type: "name", index: 0, name: "*/ ; foo(); /*" }));
  assert.throws(() => editForm(single, { type: "name", index: 0, name: "intro\nnext" }));
  assert.throws(() => editForm(single, { type: "toggle", index: 0, part: "missing" }));
  assert.throws(() => editForm(single.padEnd(60000, " "), { type: "duplicate", index: 0 }), /60,000/);
});
