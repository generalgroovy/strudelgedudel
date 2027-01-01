import assert from "node:assert/strict";
import test from "node:test";
import { atCursor, editControl, partControls, type Knob } from "../src/lib/part-controls";
import { editableParts, editPart } from "../src/lib/part-edits";

const source = [
  'const kick = s("sine")',
  '    .sometimes(x => x.gain(.1))',
  '    .gain(.35).pan(.25)',
  'const high = s("triangle").gain(sine.range(.1, .2)).lpf(800)',
  'stack(kick, high)',
].join("\n");
const [kick, high] = editableParts(source);
function apply(code: string, key: Knob, value: number | null) {
  const { changes: [edit] } = editControl(code, editableParts(code)[0], key, value);
  return code.slice(0, edit.from) + edit.insert + code.slice(edit.to);
}

test("A numeric control edits the outer method only, and adding and removing a control round trips", () => {
  const knobs = partControls(source, kick)!;
  assert.equal(knobs.get("gain")?.value, .35);
  assert.equal(knobs.size, 2);
  assert.equal(apply(source, "gain", .6), source.replace(".35", "0.6"));
  const changed = apply(source, "room", .2);
  assert.match(changed, /\.pan\(\.25\)\.room\(0\.2\)\nconst high/);
  assert.equal(apply(changed, "room", null), source);
  assert.equal(apply(source, "pan", null), source.replace(".pan(.25)", ""));
});

test("Pattern and comment safety, numeric limits and disabled voices", () => {
  const knobs = partControls(source, high)!;
  const gain = knobs.get("gain")!;
  assert.equal(gain.value, undefined);
  assert.equal(source.slice(gain.from, gain.to), "sine.range(.1, .2)");
  assert.throws(() => editControl(source, high, "gain", .4), /pattern/);
  const noted = source.replace(".gain(.35)", ".gain(/* keep */ .35)");
  assert.throws(() => apply(noted, "gain", null), /comments/);
  assert.equal(apply(noted, "gain", .5), noted.replace(".35","0.5"));
  for (const n of [NaN, Infinity, -1, 10]) assert.throws(() => apply(source, "pan", n), /Choose/);
  const off = editPart(source, kick.id, "comment").changes.reduceRight((s, edit) =>
    s.slice(0, edit.from) + edit.insert + s.slice(edit.to), source);
  assert.equal(partControls(off, editableParts(off)[0]), undefined);
});

test("Cursor actions understand declarations, multiline voices and ambiguous positions", () => {
  const lanes = editableParts(source);
  assert.equal(atCursor(source, lanes, source.indexOf("kick"))?.id, kick.id);
  assert.equal(atCursor(source, lanes, source.indexOf("sometimes"))?.id, kick.id);
  assert.equal(atCursor(source, lanes, source.indexOf("triangle"))?.id, high.id);
  const both = 'stack(s("sine"), s("triangle"))';
  assert.equal(atCursor(both, editableParts(both), 0), undefined);
});
