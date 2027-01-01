import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { EditorState } from "@codemirror/state";
import { editPart, editableParts, type PartOp } from "../src/lib/part-edits.ts";
import { addParts, songLanes } from "../src/lib/parts.ts";
import { buildNewSong, songSetup, type SongSetup } from "../src/lib/new-song.ts";
import { prepareMix } from "../src/lib/mix.ts";

// Mirror the browser's ESM resolution for the pinned interpreter.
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

async function play(source: string) {
  const mix = prepareMix(source);
  Object.assign(globalThis, { [mix.helper]: mix.gate });
  const result = await repl.evaluate(mix.code, false);
  assert.ifError(repl.state.evalError);
  const hits = (cycle: number) => result.queryArc(cycle, cycle + 1) as { value: { s: string; note: number } }[];
  return {
    sounds: (cycle = 0) => hits(cycle).map(h => h.value.s).sort(),
    notes: (cycle = 0) => hits(cycle).map(h => h.value.note).sort(),
  };
}

function edit(source: string, label: string, op: PartOp) {
  const part = editableParts(source).find(l => l.label === label);
  assert.ok(part, label);
  const state = EditorState.create({ doc: source });
  const { changes, position } = editPart(source, part.id, op);
  const result = state.update({ changes });
  assert.equal(result.changes.invert(state.doc).apply(result.newDoc).toString(), source);
  assert.ok(position >= 0 && position <= result.newDoc.length);
  return result.newDoc.toString();
}

function add(source: string) {
  const state = EditorState.create({ doc: source });
  const next = state.update({ changes: addParts(source, ["clap"], "compact").changes });
  next.changes.iterChangedRanges((a, b) => assert.equal(a, b));
  return next.newDoc.toString();
}

test("all generated forms support exact restore, independent copies, route removal and adding again", async () => {
  for (const form of ["loop", "song", "live"] as const) {
    for (const parts of [["kick"], ["kick", "hat", "bass"]] as SongSetup["parts"][]) {
      const source = buildNewSong(songSetup({ form, parts }));
      const inactive = edit(source, "kick", "comment");
      assert.match(inactive, /const kick = silence \/\* @off kick: /);
      assert.equal(editableParts(inactive).find(p => p.label === "kick")?.disabled, true);
      assert.equal(songLanes(inactive).some(p => p.label === "kick"), false);
      assert.equal(edit(inactive, "kick", "restore"), source);
      const copy = edit(source, "kick", "duplicate");
      assert.match(copy, /const kick2 = s\("sbd"\)/);
      const changed = copy.replace('const kick2 = s("sbd")', 'const kick2 = s("square")');
      const removed = edit(inactive, "kick", "remove");
      assert.doesNotMatch(removed, /\bkick\b/);
      const original = await play(source), duplicated = await play(changed);
      const without = await play(removed), disabled = await play(inactive), added = await play(add(removed));
      for (const bar of [0, 4, 12, 16, 23, 24]) {
        const sounds = original.sounds(bar);
        assert.deepEqual(without.sounds(bar), sounds.filter(s => s !== "sbd"));
        assert.deepEqual(disabled.sounds(bar), without.sounds(bar));
        assert.deepEqual(duplicated.sounds(bar), [...sounds, ...sounds.filter(s => s === "sbd").map(() => "square")].sort());
        assert.deepEqual(added.sounds(bar), [...without.sounds(bar), "white", "white", "white"].sort());
      }
    }
  }
});

test("repeated arrange rows and named aliases preserve length, effects and separate mix controls", async () => {
  const source = [
    "const v2 = 1", "const v = note(60)", "const pad = note(62)",
    "const both = stack(v, pad)", "arrange([2, v], [1, both], [1, stack(pad)]).gain(.2)",
  ].join("\n");
  const duplicate = edit(source, "v", "duplicate");
  assert.match(duplicate, /const v3 = note\(60\)/);
  assert.match(duplicate, /const both = stack\(v, v3, pad\)/);
  assert.match(duplicate, /\[2, stack\(v, v3\)\]/);
  const copy = await play(duplicate.replace("v3 = note(60)", "v3 = note(64)"));
  assert.deepEqual(copy.notes(0), [60, 64]);
  assert.deepEqual(copy.notes(2), [60, 62, 64]);
  assert.deepEqual(copy.notes(3), [62]);
  const removed = await play(edit(source, "v", "remove"));
  assert.deepEqual(removed.notes(0), []);
  assert.deepEqual(removed.notes(2), [62]);
  assert.deepEqual(removed.notes(3), [62]);
});

test("inline edits keep unrelated comments, syntax, quoted markers and repeated lane ids", async () => {
  const source = [
    "const example = 'silence /* @off note: note(63) */'",
    "stack(note(60), /* keep, please */ note(61) /* nested */.gain(.2), note(62),).slow(1)",
  ].join("\n");
  const off = edit(source, "note 2", "comment");
  assert.deepEqual(songLanes(off).map(l => l.label), ["note", "note 3"]);
  assert.deepEqual((await play(off)).notes(), [60, 62]);
  assert.equal(edit(off, "note 2", "restore"), source);
  assert.match(edit(off, "note 2", "remove"), /\/\* keep, please \*\//);
  assert.deepEqual((await play(edit(source, "note 2", "duplicate"))).notes(), [60, 61, 61, 62]);
  assert.equal(edit(edit(source, "note", "comment"), "note", "restore"), source);
});

test("last, first or repeated stack items can be removed without deleting a neighbor", async () => {
  for (const list of ["a,a,b", "a,b,a", "a,a,b,a", "b,a,a", "a,a,a", "a,b", "b,a", "a"]) {
    const source = "const a = note(60)\nconst b = note(61)\nstack(" + list + ",).gain(.2)";
    const next = edit(source, "a", "remove");
    assert.deepEqual((await play(next)).notes(), list.includes("b") ? [61] : []);
    assert.match(next, /\.gain\(\.2\)$/);
  }
});

test("live registrations and solo labels keep their active table with one-step edits", async () => {
  for (const source of ["$: note(60)\n$: note(61)", "S$: note(60)\nS$: note(61)", "keys: note(60)\nlead: note(61)"]) {
    const label = editableParts(source)[0].label;
    const inactive = edit(source, label, "comment");
    assert.equal(edit(inactive, label, "restore"), source);
    assert.deepEqual((await play(inactive)).notes(), [61]);
    assert.deepEqual((await play(edit(source, label, "duplicate"))).notes(), [60, 60, 61]);
    assert.deepEqual((await play(edit(source, label, "remove"))).notes(), [61]);
  }
});

test("a disabled final argument survives a new part, including when editing individual arrangement rows", async () => {
  for (const source of ["note(60)", "stack(note(61), note(60))", "arrange([2, note(60)], [2, note(61)])"]) {
    const label = source.startsWith("stack") ? "note 2" : "note";
    const next = add(edit(source, label, "comment"));
    const restored = edit(next, label, "restore");
    assert.deepEqual((await play(restored)).notes().filter(Boolean), source.startsWith("stack") ? [60, 61] : [60]);
    if (source.startsWith("arrange")) assert.match(restored, /arrange\(\[2, stack\(note\(60\), clap\)\], \[2, stack\(note\(61\), clap\)\]\)/);
  }
});

test("template selectors remain usable after removing a selected part and adding a new one", async () => {
  const song = buildNewSong(songSetup({ form: "song", parts: ["kick", "hat"] }));
  const without = edit(song.replace("PLAY = 'song'", "PLAY = 'kick'"), "kick", "remove");
  assert.match(without, /const PLAY = 'song' \/\/ song, loop, hat/);
  const added = add(without);
  assert.match(added, /const parts = \{ song, loop, hat, clap \}/);
  assert.match(added, /const loop = stack\(hat, clap\)/);
  assert.deepEqual((await play(added.replace("PLAY = 'song'", "PLAY = 'clap'"))).sounds(), ["white", "white", "white"]);
  const loop = buildNewSong(songSetup({ parts: ["kick", "hat"] }));
  const empty = edit(edit(loop, "hat", "remove"), "kick", "remove");
  assert.deepEqual((await play(empty)).notes(), []);
  assert.deepEqual((await play(add(empty))).sounds(), ["white", "white", "white"]);
});

test("the full tutorial kit can be disabled and restored across all drum styles", async () => {
  const raw = await readFile(new URL("../songs/new-song.strudel", import.meta.url), "utf8");
  const source = raw.replace(/\r\n/g, "\n");
  for (const part of ["kick", "snare", "hat"]) {
    const inactive = edit(source, part, "comment");
    assert.ok(!songLanes(inactive).some(l => l.label === part));
    assert.equal(edit(inactive, part, "restore"), source);
    assert.throws(() => edit(source, part, "duplicate"), /custom routing/);
  }
});

test("adding to a named arrangement places voices inside rows and preserves master effects", async () => {
  const source = "const hit = note(60)\nconst a = arrange([2, hit], [1, silence])\na.gain(.2)";
  const next = add(source);
  assert.match(next, /const clap = [\s\S]+const a = arrange\(\[2, stack\(hit, clap\)\], \[1, stack\(silence, clap\)\]\)\na\.gain\(\.2\)$/);
  const pattern = await play(next);
  for (const bar of [0, 1, 2]) assert.equal(pattern.sounds(bar).filter(s => s === "white").length, 3);
  assert.deepEqual((await play(edit(next, "clap", "remove"))).notes(), [60]);
});

test("the caret moves to an independent copy for standalone expressions and declarations", () => {
  for (const source of ["note(60)", "stack(note(60), note(64))", "const lead = note(60)\nlead"]) {
    const { changes, position } = editPart(source, editableParts(source)[0].id, "duplicate");
    const next = EditorState.create({ doc: source }).update({ changes }).newDoc.toString();
    const at = next.includes("const lead2") ? next.indexOf("const lead2") : next.lastIndexOf("note(60)");
    assert.equal(position, at);
  }
});

test("unknown dependencies, stale controls, invalid markers and oversize edits fail before mutation", () => {
  const shared = "const a = note(60)\nconst b = a.fast(2)\nstack(a,b)";
  assert.throws(() => edit(shared, "a", "remove"), /Another expression/);
  assert.throws(() => edit(shared, "a", "comment"), /Another expression/);
  assert.throws(() => editPart("silence", "name/missing", "comment"), /changed/);
  assert.throws(() => edit("silence /* @off note: note(60); note(62) */", "note", "restore"), /one expression/);
  assert.throws(() => edit("note(60)\n//" + "x".repeat(59990), "note", "duplicate"), /60,000/);
  assert.throws(() => edit("note(60).p('keys')", "keys", "duplicate"), /custom routing/);
  const sideEffect = "throw Error('do not run')\nstack(note(60), note(61))";
  assert.ok(edit(sideEffect, "note", "comment").startsWith("throw Error"));
});
