import assert from "node:assert/strict";
import test from "node:test";
import { matchesQuery, normalizeFavorites } from "../src/lib/library.ts";
import { normalizeLayout, panel } from "../src/lib/workspace.ts";

test("favorites accept current references and survive JSON export without duplicates or unknown IDs", () => {
  const favorites = ["function:note", "lesson:first-loop:1", "sheet:effects:delay"];
  assert.deepEqual(normalizeFavorites(JSON.parse(JSON.stringify(favorites))), favorites);
  assert.deepEqual(normalizeFavorites([...favorites, favorites[0], null, {}, "lesson:missing:99", "__proto__"]), favorites);
  assert.deepEqual(normalizeFavorites(undefined), []);
  assert.deepEqual(normalizeFavorites({ favorites }), []);
});

test("learning search matches words across explanation and code regardless of case", () => {
  assert.equal(matchesQuery("LOW filter", "Low-pass filter", ".lpf(500)"), true);
  assert.equal(matchesQuery("filter 500", "Low-pass filter", ".lpf(500)"), true);
  assert.equal(matchesQuery("filter 1000", "Low-pass filter", ".lpf(500)"), false);
});

test("saved sheet panes reopen at their chapter with their search and favorites filter", () => {
  const previous = { ...panel("sheets", "effects"), query: "delaytime", favoritesOnly: true };
  assert.deepEqual(normalizeLayout(previous), { ...previous, view: "lessons", subject: "sheet:effects" });
  const oldLesson = { ...panel("lessons", "first-loop:1"), favoritesOnly: false };
  assert.deepEqual(normalizeLayout(oldLesson), oldLesson);
});
