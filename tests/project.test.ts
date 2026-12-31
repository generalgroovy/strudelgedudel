import assert from "node:assert/strict";
import test from "node:test";
import {
  exportProject, importProject, openDocument, PROJECT_FILE_BYTES,
  readProject, readSnapshots,
} from "../src/lib/project.ts";
import { PLAY_LIMIT } from "../src/lib/audio.ts";
import { normalizeRecord, parseRegistry, registryDocument, REGISTRY_LIMITS } from "../src/lib/registry.ts";

test("exports near the import limit compact without losing source or miscounting Unicode", () => {
  const project = readProject({ code: "// 音符\nsilence" });
  const raw = JSON.stringify({ version: 1, ...project });
  const bytes = Buffer.byteLength(raw);
  assert.ok(exportProject(project).text.includes("\n"));
  const compact = exportProject(project, bytes);
  assert.deepEqual(compact, { text: raw, oversized: false });
  assert.deepEqual(importProject(compact.text, []), project);
  assert.deepEqual(exportProject(project, bytes - 1), { text: raw, oversized: true });
});

test("draft storage accepts oversized code and normalizes only line endings", () => {
  const code = "// " + "x".repeat(PLAY_LIMIT) + "\r\n\r  silence  \n";
  assert.ok(readProject({ code }).code === code.replace(/\r\n?/g, "\n"));
  assert.equal(readProject({ code: "" }).code, "");
  assert.equal(readProject({ code: "", bpm: 149.5 }).bpm, 149.5);
});

test("snapshot migration reads the old tempo without modifying stored source", () => {
  const legacy = { name: "Old", code: "setcps(123.5 / 60 / 4)\r\nsilence" };
  const exact = { name: "Exact", code: " ".repeat(PLAY_LIMIT), bpm: 143 };
  const newer = { ...legacy, bpm: 99 };
  const snapshots = readSnapshots([null, {}, { name: "Bad", code: 4 }, legacy, exact, newer]);
  assert.deepEqual(snapshots, [{ ...legacy, bpm: 123.5 }, exact, newer]);
  assert.deepEqual(readSnapshots(snapshots), snapshots);
  assert.equal(readSnapshots(Array(9).fill(legacy)).length, 8);
});

test("valid multilingual project and registry exports fit their byte limits and round-trip", () => {
  const code = "//" + "あ".repeat(59970);
  const snapshots = Array.from({ length: 8 }, (_, i) => ({ name: String(i), code, bpm: 100 + i }));
  const project = readProject({ code, snapshots });
  const raw = JSON.stringify({ version: 1, ...project }, null, 2);
  assert.ok(Buffer.byteLength(raw) > 1_000_000 && Buffer.byteLength(raw) <= PROJECT_FILE_BYTES);
  assert.deepEqual(importProject(raw, []), project);

  const songs = Array.from({ length: REGISTRY_LIMITS.songs }, (_, i) =>
    normalizeRecord({ id: "song-" + i, code, notes: "  count in\n\n" }));
  const saved = JSON.stringify(registryDocument(songs), null, 2);
  assert.ok(Buffer.byteLength(saved) > 4_000_000 && Buffer.byteLength(saved) <= REGISTRY_LIMITS.file);
  const restored = parseRegistry(JSON.parse(saved));
  assert.equal(restored[0].notes, "  count in\n\n");
  assert.deepEqual(restored, songs);
});

test("imports reject invalid documents and distinguish omitted favorites from explicit empty lists", () => {
  const original = ["lesson:first-loop:1"];
  const valid = { version: 1, song: {}, code: "silence" };
  for (const data of [{}, { ...valid, version: 2 }, { ...valid, code: null }, { ...valid, song: [] }])
    assert.throws(() => importProject(JSON.stringify(data), original));
  const result = importProject(JSON.stringify(valid), original);
  assert.deepEqual(result.favorites, original);
  assert.notEqual(result.favorites, original);
  assert.deepEqual(importProject(JSON.stringify({ ...valid, favorites: [] }), original).favorites, []);
});

test("an unreadable storage slot cannot be overwritten, even if a later document would be valid", () => {
  for (const raw of ["", "broken {", "null", '{"version":2,"code":"newer format"}']) {
    let writes = 0;
    const slot = openDocument({ getItem: () => raw, setItem: () => { writes++; } }, "project", readProject);
    assert.equal(slot.protectedData, true);
    assert.equal(slot.backup, raw);
    assert.equal(slot.write({ code: "silence" }), false);
    assert.equal(writes, 0);
  }
  const denied = openDocument({ getItem() { throw Error("denied"); }, setItem() { assert.fail("Blocked storage must stay intact"); } }, "project", readProject);
  assert.equal(denied.protectedData, true);
  assert.equal(denied.backup, null);
  assert.equal(denied.write({ code: "" }), false);
});

test("an empty slot remains writable after a transient quota failure", () => {
  const data = new Map<string, string>();
  let full = true;
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (full) throw Error("quota");
      data.set(key, value);
    },
  };
  const slot = openDocument(storage, "project", readProject);
  assert.equal(slot.protectedData, false);
  assert.equal(slot.write({ code: "silence" }), false);
  full = false;
  assert.equal(slot.write({ code: "silence" }), true);
  assert.equal(openDocument(storage, "project", readProject).value?.code, "silence");
});
