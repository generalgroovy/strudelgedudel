import assert from "node:assert/strict";
import test from "node:test";
import {
  panel,
  split,
  presetLayout,
  panels,
  splitPanel,
  closePanel,
  normalizeLayout,
  setRatio,
  geometry,
  MAX_PANELS,
} from "../src/lib/workspace.ts";
test("splitting preserves the original panel and independently selected reference cards", () => {
  const original = panel("detail", "fast");
  let root = splitPanel(original, original.id, "detail", "columns", "slow");
  root = splitPanel(
    root,
    panels(root)[1].id,
    "lessons",
    "rows",
    "first-loop:1",
  );
  assert.deepEqual(
    panels(root).map((p) => [p.view, p.subject]),
    [
      ["detail", "fast"],
      ["detail", "slow"],
      ["lessons", "first-loop:1"],
    ],
  );
  assert.equal(panels(root)[0], original);
});
test("closing a nested panel promotes its sibling and retains every other panel", () => {
  const root = presetLayout(),
    before = panels(root);
  const next = closePanel(root, before[1].id);
  assert.deepEqual(
    panels(next).map((p) => p.id),
    before.filter((_, i) => i !== 1).map((p) => p.id),
  );
  const only = panel("editor");
  assert.equal(closePanel(only, only.id), only);
});
test("layouts survive JSON roundtrip with positions, subjects and searches intact", () => {
  const a = panel("functions");
  a.query = "filter";
  a.category = "Filters";
  const original = split(a, panel("detail", "lpf"), "rows", 0.37);
  assert.deepEqual(
    normalizeLayout(JSON.parse(JSON.stringify(original))),
    original,
  );
});
test("reopening a saved extension search after the rename restores the same filter", () => {
  const previous = { ...panel("functions"), category: "Atlas extensions", query: "ghost" };
  assert.deepEqual(normalizeLayout(previous), { ...previous, category: "Studio extensions" });
});
test("mixed editor splits retain their own modes and playback follow choices", () => {
  const a = { ...panel("editor"), editorFollow: true };
  const b = { ...panel("editor"), editorFollow: false, editorMode: "performance" as const };
  const root = split(a, split(b, panel("editor"), "rows"), "columns");
  assert.deepEqual(normalizeLayout(JSON.parse(JSON.stringify(root))), root);
});
test("layout imports reject pathological trees, fix duplicate IDs and bound ratios", () => {
  const bad = split(panel("editor"), panel("events"));
  bad.b.id = bad.a.id;
  bad.ratio = Infinity;
  const clean = normalizeLayout(bad);
  assert.equal(clean.type, "split");
  assert.equal(new Set(panels(clean).map((p) => p.id)).size, 2);
  if (clean.type === "split") assert.equal(clean.ratio, 0.5);
  for (const value of [
    null,
    [],
    { type: "panel", view: "constructor" },
    { type: "panel", view: "__proto__" },
  ])
    assert.deepEqual(
      panels(normalizeLayout(value)).map((p) => p.view),
      ["functions", "editor"],
    );
  let deep: any = panel("editor");
  for (let i = 0; i < 100; i++) deep = split(deep, panel("events"));
  assert.equal(panels(normalizeLayout(deep)).length, 2);
});
test("pane limits and resize bounds prevent an unusable or unbounded saved layout", () => {
  let root = presetLayout();
  while (panels(root).length < MAX_PANELS)
    root = splitPanel(root, panels(root)[0].id, "detail", "rows");
  assert.equal(splitPanel(root, panels(root)[0].id, "detail", "rows"), root);
  const next = setRatio(root, root.id, -2);
  assert.equal(next.type === "split" && next.ratio, 0.15);
  assert.equal(setRatio(root, root.id, NaN), root);
});
test("nested geometry tiles the workspace exactly and places dividers on shared boundaries", () => {
  const root = split(
    panel("functions"),
    split(panel("editor"), panel("events"), "rows", 0.7),
    "columns",
    0.4,
  );
  const g = geometry(root);
  assert.deepEqual(
    g.leaves.map((l) => l.rect),
    [
      { x: 0, y: 0, w: 0.4, h: 1 },
      { x: 0.4, y: 0, w: 0.6, h: 0.7 },
      { x: 0.4, y: 0.7, w: 0.6, h: 1 - 0.7 },
    ],
  );
  assert.equal(
    g.leaves.reduce((sum, l) => sum + l.rect.w * l.rect.h, 0),
    1,
  );
  assert.deepEqual(
    g.dividers.map((d) => d.position),
    [0.4, 0.7],
  );
});
