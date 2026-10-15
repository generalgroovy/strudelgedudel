import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import {
  normalizeRecord, parseRegistry, mergeRegistry, registryDocument, searchSongs,
  sectionTimeline, studySource, supportsStudy, officialSongUrl, songFragment,
  songIdFromFragment, safeSourceUrl,
} from "../src/lib/registry.ts";
import { normalizeLayout, panel, panels, presetLayout } from "../src/lib/workspace.ts";

const metadata = JSON.parse(readFileSync(new URL("../songs/breakbeat-199.json", import.meta.url), "utf8"));
const code = readFileSync(new URL("../songs/breakbeat-199.strudel", import.meta.url), "utf8");
const song = normalizeRecord({ ...metadata, code });

test("registry exports round-trip exact source and all learning metadata", () => {
  assert.deepEqual(parseRegistry(JSON.parse(JSON.stringify(registryDocument([song])))), [song]);
  assert.equal(song.id, "breakbeat-199");
  assert.equal(song.bpm, 199);
  assert.equal(song.sections.length, 8);
  assert.equal(song.parts.length, 6);
  assert.ok(Math.abs(sectionTimeline(song).at(-1)!.endSeconds - 158 * 240 / 199) < 1e-8);
  assert.deepEqual(sectionTimeline(song).map(s => s.startCycle), [0, 8, 32, 56, 72, 88, 112, 144]);
});
test("hostile metadata is bounded, links are safe, and code remains inert", () => {
  const result = normalizeRecord({
    id: "<img>", title: "x".repeat(500), code: "globalThis.registryExecuted = true",
    kind: "__proto__", bpm: Infinity, sources: [null, { url: "javascript:alert(1)" }, { url: "https://user:secret@example.com" }, { url: "https://example.com", title: "Ref" }],
    tags: ["x", "x", null, "y"], sections: [{ cycles: Infinity }, { cycles: 999 }],
    parts: [{ id: "all" }, { id: "part" }, { id: "part" }, { id: 'x";alert(1)' }],
  }, "safe-id");
  assert.equal(result.id, "safe-id");
  assert.equal(result.title.length, 120);
  assert.equal(result.bpm, 108);
  assert.equal(result.kind, "original");
  assert.deepEqual(result.tags, ["x", "y"]);
  assert.equal(result.sources.length, 1);
  assert.equal(result.sections[1].cycles, 256);
  assert.deepEqual(result.parts.map(p => p.id), ["part"]);
  assert.equal((globalThis as any).registryExecuted, undefined);
  assert.equal(safeSourceUrl("data:text/html,evil"), "");
});
test("invalid imports reject atomically, including long code and capacity overflow", () => {
  for (const input of [null, {}, { version: 2, songs: [] }, { ...registryDocument([]), songs: [{ code: "" }] }, registryDocument(Array(33).fill(song))])
    assert.throws(() => parseRegistry(input));
  assert.throws(() => normalizeRecord({ code: "a".repeat(60001) }));
  const existing = [song];
  assert.throws(() => mergeRegistry(existing, Array(32).fill(song)));
  assert.deepEqual(existing, [song]);
});
test("import collisions make independent copies without overwriting saved or included entries", () => {
  const merged = mergeRegistry([song], [song, song], [song.id]);
  assert.equal(new Set(merged.map(s => s.id)).size, 3);
  merged[1].sections[0].name = "Changed";
  merged[1].parts[0].name = "Changed";
  assert.notEqual(song.sections[0].name, "Changed");
  assert.notEqual(song.parts[0].name, "Changed");
  assert.equal(mergeRegistry([], [song], [song.id])[0].id.startsWith("song-"), true);
});
test("search combines title, artist, metadata, and tags without changing source", () => {
  assert.deepEqual(searchSongs([song], "breakbeat plucks"), [song]);
  assert.deepEqual(searchSongs([song], "something missing"), []);
  assert.equal(song.code, code);
});
test("entry links and official links preserve IDs and Unicode source", () => {
  assert.equal(songIdFromFragment(songFragment(song.id)), song.id);
  assert.equal(songIdFromFragment("#song=..%2Fevil"), undefined);
  const source = "// 日本語 — ♫\nnote('c4')";
  const encoded = decodeURIComponent(officialSongUrl(source).split("#")[1]);
  assert.equal(Buffer.from(encoded, "base64").toString("utf8"), source);
  const guide = readFileSync(new URL("../songs/README.md", import.meta.url), "utf8");
  const playable = guide.match(/https:\/\/strudel\.cc\/#([^\s)]+)/)![1];
  assert.equal(Buffer.from(decodeURIComponent(playable), "base64").toString("utf8"), code.replace(/\r\n/g, "\n"), "published play link matches the tested source");
});
test("registry and saved song panes survive split-layout normalization", () => {
  assert.equal(normalizeLayout(panel("recording", song.id)).type, "panel");
  const layout = normalizeLayout(presetLayout("registry"));
  assert.deepEqual(panels(layout).map(p => p.view), ["registry", "recording", "editor"]);
  assert.equal(panels(layout)[1].subject, song.id);
});
test("section/part controls reject unsupported edits rather than injecting source", () => {
  assert.equal(supportsStudy(song), true);
  assert.match(studySource(song, 2, "bass"), /const SECTION = 2;/);
  assert.match(studySource(song, 2, "bass"), /const PART = 'bass';/);
  for (const section of [-2, 8, NaN, 0.5]) assert.throws(() => studySource(song, section));
  assert.throws(() => studySource(song, 0, 'all";evil()'));
  assert.equal(supportsStudy({ ...song, code: 'note("c4")' }), false);
});

const kabelsalatEsm = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({ resolve(specifier, context, next) { return next(specifier === "@kabelsalat/web" ? kabelsalatEsm : specifier, context); } });
const core = await import("@strudel/core");
const mini = await import("@strudel/mini");
const { evaluate } = await import("@strudel/transpiler");
let cps = 0;
await core.evalScope(core, mini, { setcps: (value: number) => { cps = value; } });

test("breakbeat full form evaluates at 199 BPM in real Strudel and ends after 158 cycles", async () => {
  const { pattern } = await evaluate(song.code);
  assert.equal(cps, 199 / 60 / 4);
  for (const section of sectionTimeline(song)) {
    const events = pattern.queryArc(section.startCycle, section.startCycle + section.cycles);
    assert.ok(events.length > 0, section.name);
    for (const event of events) {
      assert.ok(Number.isFinite(Number(event.part.begin)));
      assert.ok(Number.isFinite(Number(event.part.end)));
      assert.ok(["sine", "triangle", "sawtooth", "white"].includes(event.value.s));
      assert.ok(Number.isFinite(event.value.gain) && event.value.gain >= 0 && event.value.gain <= 0.5);
    }
  }
  assert.equal(pattern.queryArc(158, 320).length, 0, "one-shot arrangement does not restart");
  const fade = pattern.queryArc(144, 158).filter((event: any) => event.value.pan === 0.24)
    .sort((a: any, b: any) => Number(a.part.begin) - Number(b.part.begin)).map((event: any) => event.value.gain);
  assert.ok(fade.every((value: number, i: number) => !i || value <= fade[i - 1] + 1e-8), "outro fades without an unexpected level jump");
});
test("every practice section loops; parts isolate without leaking other instruments", async () => {
  for (const [index, section] of song.sections.entries()) {
    const { pattern } = await evaluate(studySource(song, index));
    assert.ok(pattern.queryArc(0, section.cycles).length > 0);
    assert.ok(pattern.queryArc(section.cycles, section.cycles * 2).length > 0);
  }
  for (const part of song.parts) {
    const { pattern } = await evaluate(studySource(song, 6, part.id));
    const events = pattern.queryArc(0, 8);
    assert.ok(events.length > 0, part.name);
    if (part.id === "bass") assert.ok(events.every((e: any) => e.value.s === "triangle" && e.value.cutoff === 480));
    if (part.id === "right") assert.ok(events.every((e: any) => e.value.s === "sine" && e.value.pan === 0.76));
  }
  const { pattern } = await evaluate(studySource(song, 0, "drums"));
  assert.equal(pattern.queryArc(0, 16).length, 0, "drums are intentionally absent from introduction");
});

test("breakbeats enter after eight bars with syncopation, quieter ghosts, and scheduled fills", async () => {
  const { pattern: full } = await evaluate(studySource(song, -1, "drums"));
  assert.equal(full.queryArc(0, 8).length, 0);
  assert.ok(full.queryArc(8, 9).length > 0, "beat enters at bar 9");
  const { pattern } = await evaluate(studySource(song, 1, "drums"));
  const bar = (index: number) => pattern.queryArc(index, index + 1);
  const onsets = (events: any[], index = 0) => events.map(e => Number(e.whole.begin) - index).sort((a, b) => a - b);
  const kicks = (index: number) => onsets(bar(index).filter((e: any) => e.value.cutoff === 160), index);
  assert.notDeepEqual(kicks(0), kicks(1), "kick placement alternates between bars");
  assert.deepEqual(kicks(0), kicks(2), "the two-bar groove repeats");
  assert.ok(kicks(0).some(time => time * 4 % 1 !== 0), "kicks include offbeat hits");
  const accents = bar(0).filter((e: any) => e.value.cutoff === 6200);
  assert.deepEqual(onsets(accents), [0.25, 0.75], "main snare accents beats 2 and 4");
  const ghosts = bar(0).filter((e: any) => e.value.cutoff === 5200);
  assert.ok(ghosts.length > 0);
  assert.ok(ghosts.every((e: any) => e.value.gain < accents[0].value.gain), "ghost snares are quieter than accents");
  assert.ok(onsets(ghosts).some(time => time * 4 % 1 !== 0), "ghosts sound between beats");
  for (let index = 0; index < 8; index++) {
    assert.equal(bar(index).some((e: any) => e.value.cutoff === 7600), index % 4 === 3, "snare roll every fourth bar");
    assert.equal(bar(index).some((e: any) => e.value.s === "sine" && e.value.gain === 0.16), index === 7, "tom fill every eighth bar");
  }
});
