import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import {
  compileSong,
  defaultSong,
  normalizeSong,
  presets,
  SONG_LIMITS,
} from "../src/lib/song.ts";
import { EXTENSION_PRELUDE, extensionCards } from "../src/lib/extensions.ts";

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

test("imports enforce document limits, finite values, sound whitelist, and valid track routing", () => {
  const hostile = JSON.parse(
    `{"__proto__":{"polluted":true},"title":"   ","bpm":"999","key":"<script>","scale":"__proto__","reference":{"url":"javascript:alert(1)","notes":"ok"}}`,
  );
  hostile.tracks = Array.from({ length: 100 }, (_, index) => ({
    id: index < 2 ? "duplicate" : `bad id ${index}`,
    name: "x".repeat(1000),
    role: "run()",
    sound: 'fetch("evil")',
    gain: index === 0 ? Infinity : 99,
    muted: "true",
    pattern: "c4 ".repeat(1000),
  }));
  hostile.sections = Array.from({ length: 100 }, () => ({
    id: "same",
    cycles: 999,
    tracks: ["duplicate", "duplicate", "missing", {}, null],
  }));
  const song = normalizeSong(hostile);
  assert.equal(song.title, "Untitled study");
  assert.equal(song.bpm, 110);
  assert.equal(song.key, "C");
  assert.equal(song.scale, "minor");
  assert.equal(song.tracks.length, SONG_LIMITS.tracks);
  assert.equal(
    new Set(song.tracks.map((track) => track.id)).size,
    SONG_LIMITS.tracks,
  );
  assert.equal(song.tracks[0].gain, 0.25);
  assert.equal(song.tracks[1].gain, 1);
  assert.equal(song.tracks[0].sound, "sine");
  assert.equal(song.tracks[0].role, "Melody");
  assert.equal(song.tracks[0].muted, false);
  assert.ok(
    song.tracks.every((track) => track.pattern.length <= SONG_LIMITS.pattern),
  );
  assert.equal(song.sections.length, SONG_LIMITS.sections);
  assert.equal(
    new Set(song.sections.map((section) => section.id)).size,
    SONG_LIMITS.sections,
  );
  assert.ok(song.sections.every((section) => section.cycles === 64));
  assert.deepEqual(song.sections[0].tracks, ["duplicate"]);
  assert.equal(song.reference.url, "");
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test("null and malformed structures normalize without sharing starter arrays", () => {
  for (const value of [
    null,
    undefined,
    true,
    "text",
    [],
    { tracks: [null, 3, []], sections: [null] },
  ]) {
    const normalized = normalizeSong(value);
    assert.equal(typeof normalized.title, "string");
    assert.ok(Array.isArray(normalized.tracks));
  }
  const first = defaultSong();
  first.tracks[0].pattern = "changed";
  first.sections[0].tracks.length = 0;
  assert.notEqual(defaultSong().tracks[0].pattern, "changed");
  assert.ok(defaultSong().sections[0].tracks.length > 0);
  assert.deepEqual(
    normalizeSong(defaultSong()),
    defaultSong(),
    "normalization is stable",
  );
});

test("arrangement preserves scene durations, native speed, routing, mutes, and silent scenes", async () => {
  const song = normalizeSong({
    title: "Timing proof",
    bpm: 120,
    tracks: [
      { id: "a", name: "A", pattern: "c4*2", sound: "sine", gain: 0.2 },
      { id: "b", name: "B", pattern: "d4", sound: "triangle", gain: 0.3 },
      { id: "muted", pattern: "e4*8", sound: "square", gain: 0.4, muted: true },
    ],
    sections: [
      { id: "first", cycles: 2, tracks: ["a", "muted"] },
      { id: "second", cycles: 3, tracks: ["b"] },
      { id: "space", cycles: 1, tracks: [] },
    ],
  });
  const output = compileSong(song);
  assert.equal(output, compileSong(song), "export is deterministic");
  const pattern = await patternFor(output);
  assert.equal(lastCps, 0.5);
  assert.equal(
    pattern.queryArc(0, 2).length,
    4,
    "two notes per cycle over two cycles",
  );
  assert.ok(
    pattern.queryArc(0, 2).every((hap: any) => hap.value.note === "c4"),
  );
  assert.equal(pattern.queryArc(2, 5).length, 3);
  assert.ok(
    pattern.queryArc(2, 5).every((hap: any) => hap.value.note === "d4"),
  );
  assert.equal(pattern.queryArc(5, 6).length, 0, "empty routing is silence");
  assert.equal(
    pattern.queryArc(6, 8).length,
    4,
    "arrangement repeats at the correct cycle",
  );
  assert.ok(!output.includes("e4*8"), "muted voice is not generated");
});

test("a document with no scenes plays active voices; a document with no voices is silent", async () => {
  const song = normalizeSong({ tracks: [{ id: "a", pattern: "c4" }] });
  assert.equal((await patternFor(compileSong(song))).queryArc(0, 1).length, 1);
  assert.equal(
    (await patternFor(compileSong(normalizeSong(null)))).queryArc(0, 1).length,
    0,
  );
});

test("imported text cannot escape generated strings or single-line comments", async () => {
  const marker = "__atlasInjected";
  const injected = normalizeSong({
    title: `x\nglobalThis.${marker}=true;\u2028globalThis.${marker}=true`,
    tracks: [
      { id: "a", name: `x\r\nglobalThis.${marker}=true;`, pattern: "c4" },
    ],
    sections: [
      {
        id: "a",
        name: `x\nglobalThis.${marker}=true;`,
        cycles: 1,
        tracks: ["a"],
      },
    ],
  });
  await patternFor(compileSong(injected));
  assert.equal((globalThis as any)[marker], undefined);
  injected.tracks[0].pattern = `c4");globalThis.${marker}=true;//`;
  try {
    await patternFor(compileSong(injected));
  } catch {
    /* Invalid mini-notation may reject. */
  }
  assert.equal((globalThis as any)[marker], undefined);
});

test("every starter compiles and produces events throughout its complete arrangement", async () => {
  assert.equal(presets.length, 4);
  for (const preset of presets) {
    const pattern = await patternFor(compileSong(preset.song));
    const duration = preset.song.sections.reduce(
      (sum, section) => sum + section.cycles,
      0,
    );
    for (let cycle = 0; cycle < duration; cycle++) {
      const events = pattern.queryArc(cycle, cycle + 1);
      assert.ok(events.length > 0, `${preset.name}, cycle ${cycle} has music`);
      assert.ok(
        events.every((hap: any) => Number.isFinite(hap.value.gain)),
        `${preset.name} has finite gain`,
      );
    }
  }
});

test("all extension examples execute with the portable prelude against the installed Strudel core", async () => {
  for (const card of extensionCards) {
    const pattern = await patternFor(`${EXTENSION_PRELUDE}\n${card.code}`);
    assert.ok(pattern.queryArc(0, 1).length > 0, card.name);
  }
});

test("registered Euclidean method supports patterned arguments; ghost and dust alter real events", async () => {
  const rhythm = await patternFor(
    `${EXTENSION_PRELUDE}\nnote("c4").atlasEuclid("3 5", 8, 0)`,
  );
  assert.ok(rhythm.queryArc(0, 1).length > 0);
  const ghost = await patternFor(
    `${EXTENSION_PRELUDE}\nnote("c4").gain(.3).atlasGhost(.08)`,
  );
  const voices = ghost
    .queryArc(0, 1)
    .filter((hap: any) => Number(hap.whole.begin) >= 0);
  assert.deepEqual(
    voices.map((hap: any) => hap.value.gain).sort(),
    [0.08, 0.3],
  );
  assert.ok(voices.some((hap: any) => Number(hap.whole.begin) === 1 / 8));
  const dust = await patternFor(
    `${EXTENSION_PRELUDE}\nnote("c4*4").atlasDust()`,
  );
  assert.ok(
    dust
      .queryArc(0, 1)
      .every((hap: any) => hap.value.s === "pink" && hap.value.sustain === 0),
  );
});

test("named scenes reuse voices and named arrangements retain exact timing including missing scenes", async () => {
  const pattern = await patternFor(`${EXTENSION_PRELUDE}
const voices = { a: note("c4*2"), b: note("d4") };
const scenes = { intro: atlasScene(voices, ['a']), all: atlasScene(voices) };
atlasArrange(scenes, [[2, 'intro'], [1, 'missing'], [3, 'all']])`);
  assert.equal(pattern.queryArc(0, 2).length, 4);
  assert.equal(pattern.queryArc(2, 3).length, 0);
  assert.equal(pattern.queryArc(3, 6).length, 9);
  assert.equal(
    (await patternFor(`${EXTENSION_PRELUDE}\natlasArrange({}, [])`)).queryArc(
      0,
      1,
    ).length,
    0,
  );
});
