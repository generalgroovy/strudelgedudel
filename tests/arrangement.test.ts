import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import {
  arrangementTimeline, arrangementVoices, compileSong, defaultSong, editArrangement,
  normalizeSong, SONG_LIMITS, type Song,
} from "../src/lib/song.ts";
import { songLanes } from "../src/lib/parts.ts";

let lastCps = 0;
// This upstream browser package exposes its UMD bundle as `main`, its ESM as
// `module`. Vite selects the ESM correctly; Node needs the same explicit choice.
const browserPackageEsm = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(
      specifier === "@kabelsalat/web" ? browserPackageEsm : specifier,
      context,
    );
  },
});
const core = await import("@strudel/core");
const mini = await import("@strudel/mini");
const { evaluate } = await import("@strudel/transpiler");
await core.evalScope(core, mini, {
  setcps: (value: number) => {
    lastCps = value;
  },
});

async function patternFor(code: string) {
  const { pattern } = await evaluate(code);
  assert.equal(
    typeof pattern.queryArc,
    "function",
    "source returns a real Strudel Pattern",
  );
  return pattern;
}

const voice = (id: string) => ({ kind: "track" as const, id });
const section = (id: string) => ({ kind: "section" as const, id });

function fixture() {
  return normalizeSong({
    bpm: 120,
    tracks: [
      { id: "a", name: "Soft pulse", pattern: "c2*2", sound: "sine", gain: 0.3, pan: 0.2 },
      { id: "b", name: "Bass", pattern: "d3", sound: "triangle", gain: 0.22, pan: 0.8 },
      { id: "c", name: "Held lead", pattern: "e4", sound: "square" },
    ],
    sections: [
      { id: "intro", name: "Intro", cycles: 2, tracks: ["a"] },
      { id: "groove", name: "Groove", cycles: 3, tracks: ["a", "b", "c"] },
      { id: "outro", name: "Outro", cycles: 1, tracks: ["b"] },
    ],
  });
}
const notes = (pattern: any, from: number, to: number) =>
  pattern.queryArc(from, to).map((hap: any) => hap.value.note).sort();

test("legacy tracks default to center, pan is bounded, mute takes precedence and malformed solo is ignored", () => {
  const song = normalizeSong({
    bpm: 30,
    tracks: [{}, { pan: -1 }, { pan: 2, solo: "yes" }, { muted: true, solo: true, pan: NaN }],
  });
  assert.equal(song.bpm, 30);
  assert.deepEqual(song.tracks.map(t => t.pan), [.5, 0, 1, .5]);
  assert.ok(song.tracks.every(t => !t.solo));
  assert.deepEqual(normalizeSong(song), song);
});

test("arrangement mix, section preview and isolated voice preview query actual Strudel events", async () => {
  const song = fixture();
  song.tracks[0].muted = true;
  song.tracks[1].solo = true;
  song.tracks[2].solo = true;
  const before = structuredClone(song);
  assert.deepEqual(arrangementVoices(song).map(t => t.id), ["b", "c"]);
  const songPattern = await patternFor(compileSong(song));
  assert.equal(lastCps, .5);
  assert.deepEqual(notes(songPattern, 0, 2), []);
  assert.deepEqual(notes(songPattern, 2, 3), ["d3", "e4"]);
  assert.deepEqual(notes(songPattern, 5, 7), ["d3"]);
  const preview = await patternFor(compileSong(song, section("groove")));
  assert.deepEqual(notes(preview, 0, 1), ["d3", "e4"]);
  assert.deepEqual(notes(preview, 3, 4), ["d3", "e4"]);
  assert.equal(preview.queryArc(0, 1).find((hap: any) => hap.value.note === "d3").value.pan, .8);
  const isolated = await patternFor(compileSong(song, voice("a")));
  const hits = isolated.queryArc(0, 1);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].value.gain, .3);
  assert.equal(hits[0].value.pan, .2);
  assert.deepEqual(notes(await patternFor(compileSong(song, section("missing"))), 0, 1), []);
  assert.deepEqual(song, before);
});

test("moving and copying sections retains independent membership and exact bar offsets", async () => {
  const original = fixture();
  const copy = editArrangement(original, { action: "duplicate", target: section("intro") });
  assert.deepEqual(original, fixture());
  assert.equal(copy.song.sections.length, 4);
  const duplicate = copy.song.sections[1];
  assert.notEqual(duplicate.id, "intro");
  assert.deepEqual(copy.selected, section(duplicate.id));
  duplicate.tracks.push("b");
  assert.deepEqual(copy.song.sections[0].tracks, ["a"]);
  const later = editArrangement(copy.song, { action: "later", target: section(duplicate.id) });
  const earlier = editArrangement(later.song, { action: "earlier", target: section(duplicate.id) });
  assert.deepEqual(earlier.song, copy.song);
  const { rows, bars, seconds } = arrangementTimeline(later.song);
  assert.deepEqual(rows.map(row => [row.start, row.end]), [[0, 2], [2, 5], [5, 7], [7, 8]]);
  assert.equal(bars, 8);
  assert.equal(seconds, 16);
  const pattern = await patternFor(compileSong(later.song));
  assert.deepEqual(notes(pattern, 5, 6), ["c2", "c2", "d3"]);
  assert.deepEqual(notes(pattern, 8, 9), ["c2", "c2"]);
  const inserted = editArrangement(original, { action: "add-section", after: "intro" });
  assert.equal(inserted.song.sections[1].id, inserted.selected?.id);
  assert.deepEqual(inserted.song.sections[1].tracks, ["a", "b", "c"]);
  const removed = editArrangement(inserted.song, { action: "remove", target: inserted.selected! });
  assert.deepEqual(removed.song, original);
});

test("splitting an odd section preserves total bars, routing and independent edits", () => {
  const song = fixture();
  const { song: split, selected } = editArrangement(song, { action: "split", target: section("groove") });
  assert.deepEqual(split.sections.map(s => s.cycles), [2, 2, 1, 1]);
  assert.deepEqual(split.sections[1].tracks, split.sections[2].tracks);
  assert.equal(selected?.id, split.sections[2].id);
  split.sections[2].tracks.pop();
  assert.deepEqual(split.sections[1].tracks, ["a", "b", "c"]);
  assert.equal(arrangementTimeline(split).bars, arrangementTimeline(song).bars);
  assert.throws(() => editArrangement(split, { action: "split", target: selected! }), /two bars/);
});

test("voice duplicates are independent, keep every route, and removal leaves no dangling ID", () => {
  const original = fixture();
  const { song, selected } = editArrangement(original, { action: "duplicate", target: voice("b") });
  assert.equal(selected?.id, song.tracks[2].id);
  assert.deepEqual(song.sections.map(s => s.tracks.includes(selected!.id)), [false, true, true]);
  song.tracks[2].pan = .2;
  assert.equal(song.tracks[1].pan, .8);
  const moved = editArrangement(song, { action: "earlier", target: selected! });
  assert.equal(moved.song.tracks[1].id, selected!.id);
  const clean = editArrangement(moved.song, { action: "remove", target: selected! });
  assert.deepEqual(clean.song, original);
  const added = editArrangement(original, { action: "add-track", starter: "snare", section: "intro" });
  assert.deepEqual(added.song.sections.map(s => s.tracks.includes(added.selected!.id)), [true, false, false]);
  assert.deepEqual(original, fixture());
});

test("voice and section limits reject edits before changing the project", () => {
  const song: Song = normalizeSong({
    tracks: Array.from({ length: SONG_LIMITS.tracks }, () => ({})),
    sections: Array.from({ length: SONG_LIMITS.sections }, () => ({})),
  });
  const saved = structuredClone(song);
  assert.throws(() => editArrangement(song, { action: "duplicate", target: voice(song.tracks[0].id) }), /voices/);
  assert.throws(() => editArrangement(song, { action: "add-section" }), /sections/);
  assert.throws(() => editArrangement(song, { action: "remove", target: section("unknown") }), /existing/);
  assert.deepEqual(song, saved);
});

test("compiled names are readable, safe, unique and discoverable by Code parts", async () => {
  const song = fixture();
  song.tracks[1].name = "soft PULSE";
  song.tracks[2].name = "💡";
  const code = compileSong(song);
  assert.ok(code.includes("// Groove"));
  assert.deepEqual(songLanes(code).map(t => t.label), ["voiceSoftPulse", "voiceSoftPULSE", "voicePart"]);
  song.tracks[1].name = "soft pulse";
  const other = compileSong(song);
  assert.deepEqual(songLanes(other).map(t => t.label), ["voiceSoftPulse", "voiceSoftPulse2", "voicePart"]);
  assert.deepEqual(notes(await patternFor(other), 2, 3), ["c2", "c2", "d3", "e4"]);
});

test("Code preserves section names and can comment, restore or remove a generated voice", async () => {
  const { editPart } = await import("../src/lib/part-edits.ts");
  const { songForm } = await import("../src/lib/song-form.ts");
  const source = compileSong(fixture());
  const id = songLanes(source)[0].id;
  const apply = (code: string, operation: "comment" | "restore" | "remove") =>
    editPart(code, id, operation).changes.slice().reverse()
      .reduce((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), code);
  const commented = apply(source, "comment");
  assert.equal(apply(commented, "restore"), source);
  const removed = apply(source, "remove");
  assert.ok(!removed.includes("Soft pulse"));
  const sections = songForm(removed).sections;
  assert.deepEqual(sections.map(s => s.name), ["Intro", "Groove", "Outro"]);
  assert.deepEqual(sections.map(s => s.parts), [[], ["voiceBass", "voiceHeldLead"], ["voiceBass"]]);
  assert.deepEqual(notes(await patternFor(removed), 0, 3), ["d3", "e4"]);
});
