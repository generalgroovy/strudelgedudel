import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { editDiff, type EditPlan } from "../src/lib/edit-preview.ts";
import { buildNewSong, songSetup } from "../src/lib/new-song.ts";
import { editPart } from "../src/lib/part-edits.ts";
import { editForm } from "../src/lib/song-form.ts";

/** Reconstruct the document from only the displayed lines, then compare with
 * the real editor transaction and its inverse. No pattern evaluation. */
function verify(source: string, plan: EditPlan) {
  const state = EditorState.create({ doc: source });
  const tx = state.update(plan);
  const lines = source.split("\n");
  const groups = editDiff(source, plan);
  let shift = 0;
  for (const group of groups) {
    const old = group.find(b => b.side === "before"), next = group.find(b => b.side === "after");
    const start = old ? old.line + shift - 1 : next!.line - 1;
    if (next) assert.equal(start + 1, next.line);
    const removed = old?.text.split("\n") ?? [], added = next?.text.split("\n") ?? [];
    assert.deepEqual(lines.splice(start, removed.length, ...added), removed);
    shift += added.length - removed.length;
    for (const block of group) {
      for (const mark of block.marks) {
        assert.ok(mark.from >= 0 && mark.to <= block.text.length && mark.from < mark.to);
      }
    }
  }
  assert.equal(lines.join("\n"), tx.newDoc.toString());
  assert.equal(tx.changes.invert(state.doc).apply(tx.newDoc).toString(), source);
  return groups;
}

test("review aligns distant changes with original and proposed line numbers", () => {
  const source = "const kick = note(36 /* <i>keep</i> */)\nconst bass = note(48)\narrange(\n  [2, kick],\n  [2, stack(kick, bass)]\n)";
  const groups = verify(source, editPart(source, "name/kick", "duplicate"));
  assert.deepEqual(groups.map(group => group.map(row => row.line)), [[2], [4, 6], [5, 7]]);
  assert.match(groups[0][0].text, /<i>keep<\/i>/);
  const { text, marks } = groups[2][1];
  assert.deepEqual(marks.map(({ from, to }) => text.slice(from, to)), [", kick2"]);
  verify(source, editPart(source, "name/kick", "remove"));
  verify(source, editPart(source, "name/kick", "comment"));
});

test("review uses the same offsets as section edits, including two inserts at a row's end", () => {
  const source = "const hit = note(42)\narrange([2, hit])";
  for (const type of ["duplicate", "add", "split"] as const) {
    const groups = verify(source, editForm(source, { type, index: 0 }));
    assert.equal(groups.length, 1);
    assert.equal(groups[0].length, 2);
  }
  const loop = buildNewSong(songSetup({ parts: ["kick", "bass"], form: "loop" }));
  const converted = verify(loop, editForm(loop, { type: "create" }));
  assert.ok(converted.flat().some(row => row.text.includes("const song = arrange(")));
  assert.ok(converted.flat().some(row => row.text.includes("PLAY = 'song'")));
});

test("review preserves blank and repeated lines, Unicode and literal comments", () => {
  for (const source of ["", "\n", "a\na\n", "a\n\nb\nc", "// 🥁\nx"]) {
    for (let from = 0; from <= source.length; from++) {
      for (let to = from; to <= source.length; to++) {
        for (const insert of ["", "a\n", "\n", "a", "\nb", "/* ok */\n\nc"]) {
          verify(source, { changes: [{ from, to, insert }] });
        }
      }
    }
  }
  assert.deepEqual(editDiff("a\na", { changes: [{ from: 0, to: 0, insert: "a\n" }] })[0].map(row => row.line), [1]);
  assert.deepEqual(editDiff("abc", { changes: [{ from: 1, to: 2, insert: "b" }] }), []);
});
