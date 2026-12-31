import assert from "node:assert/strict";
import test from "node:test";
import {
  capture, createSchedule, HISTORY_BYTES, HISTORY_LIMIT, planWrite, readIndex, RECOVERY, resetIndex, retain,
} from "../src/lib/history.ts";
import { importProject, readProject } from "../src/lib/project.ts";

const draft = (code = "silence") => readProject({
  code, bpm: 121.5, snapshots: [{ name: "Keep", code: "// take", bpm: 118 }],
  song: { reference: { notes: "Count in\n  倒数" } },
  completed: ["first-loop"], favorites: ["lesson:first-loop:1"],
});

test("capture freezes the whole normalized project without session or media data", () => {
  const project = draft("// First revision\r\n  silence \n");
  const original = structuredClone(project);
  const local = Object.assign(project, { learnDraft: "temporary", audio: "session.wav" });
  Object.assign(local.song.reference, { path: "session.wav" });
  const { entry, raw } = capture(local, "Before load");
  local.loop.title = "Changed";
  local.song.reference.notes = "";
  local.snapshots.length = local.favorites.length = 0;
  assert.equal(entry.title, "First revision");
  assert.equal(entry.bytes, Buffer.byteLength(raw));
  assert.equal(entry.bpm, original.bpm);
  assert.doesNotMatch(raw, /temporary|session\.wav/);
  assert.deepEqual(importProject(raw, []), original);
  assert.equal(capture(draft(""), "Automatic").entry.title, "Blank draft");
});

test("history retains newest revisions up to both limits and rejects oversized writes intact", () => {
  const sample = capture(draft(), "Automatic").entry;
  const rows = Array.from({ length: HISTORY_LIMIT }, (_, n) => ({ ...sample, id: String(n) }));
  assert.deepEqual(retain(rows, sample), [sample, ...rows.slice(0, -1)]);
  const large = { ...sample, bytes: HISTORY_BYTES - sample.bytes };
  assert.deepEqual(retain(rows, large), [large, rows[0]]);
  assert.deepEqual(retain(rows, { ...sample, bytes: HISTORY_BYTES }).length, 1);
  assert.throws(() => retain(rows, { ...sample, bytes: HISTORY_BYTES + 1 }), /budget/);
  assert.equal(rows.length, HISTORY_LIMIT);
  assert.equal(rows[0].id, "0");
});

test("only consecutive identical projects deduplicate, including across restart", () => {
  const before = capture(draft(), "Automatic");
  const index = { enabled: true, rows: [before.entry] };
  const duplicate = capture(draft(), "Before undo");
  assert.equal(planWrite(index, before.raw, duplicate).rows, undefined);
  assert.equal(planWrite(index, before.raw, duplicate, true).rows, undefined);
  const changed = draft();
  changed.song.reference.notes += "!";
  const after = capture(changed, "Automatic");
  const rows = planWrite(index, before.raw, after).rows!;
  assert.deepEqual(rows, [after.entry, before.entry]);
  assert.deepEqual(planWrite({ enabled: true, rows }, after.raw, duplicate).rows, [duplicate.entry, ...rows]);
  assert.equal(planWrite({ ...index, enabled: false }, undefined, after).rows, undefined);
});

test("a stale or unreadable local draft cannot supersede a newer recovery on restart", () => {
  const older = capture(draft(), "Previous session");
  const recovery = capture(draft("// recovered"), RECOVERY);
  const index = { enabled: true, rows: [recovery.entry, older.entry] };
  for (const startup of [older, undefined]) {
    assert.deepEqual(planWrite(index, recovery.raw, startup, true), { enabled: true, recovery: true });
  }
  assert.equal(planWrite(index, recovery.raw, recovery, true).recovery, false);
  assert.equal(planWrite(readIndex(undefined), undefined, undefined, true).rows, undefined);
  assert.deepEqual(planWrite(index, recovery.raw, older).rows, [older.entry, ...index.rows]);
  assert.throws(() => planWrite(index, undefined, older), /missing/);
});

test("corrupt indexes fail closed, while an empty store starts enabled", () => {
  const row = capture(draft(), "Automatic").entry;
  assert.deepEqual(readIndex(undefined), { enabled: true, rows: [] });
  assert.throws(() => readIndex(null));
  for (const rows of [[row, row], [null], {}, [{ ...row, id: "index" }], [{ ...row, bytes: -5 }],
    [{ ...row, reason: 17 }], [{ ...row, at: Number.MAX_SAFE_INTEGER }]]) {
    assert.throws(() => readIndex({ enabled: true, rows }), /unreadable/);
  }
  assert.deepEqual(readIndex({ enabled: false, rows: [row] }), { enabled: false, rows: [row] });
});

test("confirmed reset ignores corrupt rows and defaults to off for unreadable preferences", () => {
  for (const raw of [null, undefined, "invalid", { enabled: "yes" }, { enabled: false, rows: [null] }])
    assert.deepEqual(resetIndex(raw), { enabled: false, rows: [] });
  const damaged = { enabled: true, rows: { bad: "index" } };
  assert.throws(() => readIndex(damaged));
  assert.deepEqual(resetIndex(damaged), { enabled: true, rows: [] });
});

test("typing pauses, continuous edits, failed saves, explicit flush and cancel have separate deadlines", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let count = 0;
  const timer = createSchedule(() => count++);
  const tick = (ms: number) => t.mock.timers.tick(ms);
  timer.change(false);
  tick(2999);
  timer.change(false);
  tick(2999);
  assert.equal(count, 0);
  tick(1);
  assert.equal(count, 1);
  for (let n = 0; n < 15; n++) { timer.change(false); tick(2000); }
  assert.equal(count, 2);
  timer.change(true);
  tick(500);
  assert.equal(count, 3);
  for (let n = 0; n < 20; n++) { timer.change(true); tick(250); }
  assert.equal(count, 4);
  timer.change(false);
  timer.run();
  timer.run();
  timer.change(true);
  timer.cancel();
  tick(60000);
  assert.equal(count, 5);
});
