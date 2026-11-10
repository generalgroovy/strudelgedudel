import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { functions, categories } from "../src/data/catalog.ts";
import { lessons } from "../src/data/lessons.ts";
import { globals, methods, trackSnippets } from "../src/data/code-assist.ts";
import { EXTENSION_PRELUDE } from "../src/lib/extensions.ts";
import { snippet } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";

// Match Vite's browser ESM selection without changing installed dependencies.
// These upstream packages have UMD or missing `main` files, but usable `module` entries.
const kabelsalatEsm = import.meta.resolve("@kabelsalat/web/dist/index.mjs");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@kabelsalat/web")
      return nextResolve(kabelsalatEsm, context);
    if (/^@tonaljs\/[^/]+$/.test(specifier))
      return nextResolve(`${specifier}/dist/index.mjs`, context);
    return nextResolve(specifier, context);
  },
});

const core = await import("@strudel/core");
const mini = await import("@strudel/mini");
const tonal = await import("@strudel/tonal");
const { evaluate } = await import("@strudel/transpiler");
await core.evalScope(core, mini, tonal);

async function queryExample(code: string) {
  const result = await evaluate(code);
  assert.equal(
    typeof result.pattern?.queryArc,
    "function",
    "example must return a real Strudel Pattern",
  );
  // Sixteen cycles include longer alternatives and conditional changes, not just their first cycle.
  const events = result.pattern.queryArc(0, 16, { _cps: 0.5 });
  assert.ok(events.length > 0, "example should produce audible events");
  assert.ok(
    events.length <= 8192,
    "teaching examples should have a bounded event count",
  );
  for (const event of events) {
    const start = Number(event.part.begin);
    const end = Number(event.part.end);
    assert.ok(
      Number.isFinite(start) && Number.isFinite(end),
      "event times must be finite",
    );
    assert.ok(
      start >= 0 && end <= 16 && end > start,
      "queried events should stay inside the requested arc",
    );
    const value = event.value;
    assert.equal(
      typeof value,
      "object",
      "example should produce audio control objects",
    );
    assert.ok(value !== null);
    assert.ok(
      typeof value.s === "string" &&
        [
          "sine",
          "triangle",
          "sawtooth",
          "square",
          "white",
          "pink",
          "brown",
        ].includes(value.s),
      "examples should use built-in sample-free sounds",
    );
    assert.ok(
      typeof value.gain === "number" &&
        Number.isFinite(value.gain) &&
        value.gain >= 0 &&
        value.gain <= 1,
      "each teaching voice must have an explicit bounded gain",
    );
    for (const [name, control] of Object.entries(value)) {
      if (typeof control === "number")
        assert.ok(
          Number.isFinite(control),
          `numeric control ${name} must be finite`,
        );
    }
  }
  return events;
}

test("catalog navigation and lesson metadata have unique stable IDs and complete destinations", () => {
  assert.ok(functions.length >= 96, "retain the researched catalog breadth");
  assert.ok(
    lessons.reduce((count, lesson) => count + lesson.steps.length, 0) >= 27,
    "retain the guided learning path",
  );
  const functionIds = new Set(functions.map((entry) => entry.id));
  assert.equal(functionIds.size, functions.length);
  assert.equal(
    new Set(lessons.map((lesson) => lesson.id)).size,
    lessons.length,
  );
  assert.equal(new Set(categories).size, categories.length);
  for (const entry of functions) {
    assert.ok(
      entry.name &&
        entry.summary &&
        entry.signature &&
        entry.explanation &&
        entry.challenge,
    );
    assert.ok(categories.includes(entry.category));
    assert.ok(entry.tags.length > 0);
    const docs = new URL(entry.docs);
    assert.equal(docs.protocol, "https:");
    assert.equal(docs.hostname, "strudel.cc");
    for (const related of entry.related)
      assert.ok(
        functionIds.has(related),
        `${entry.id} links to existing ${related}`,
      );
  }
  for (const lesson of lessons) {
    assert.ok(lesson.title && lesson.subtitle && lesson.steps.length > 0);
    for (const step of lesson.steps)
      assert.ok(step.title && step.body && step.code && step.task);
  }
});

for (const entry of functions) {
  test(`catalog ${entry.id}: source evaluates to finite sample-free audio events`, async () => {
    await queryExample(entry.example);
  });
}

test("proposed globals and pattern methods exist in the bundled interpreter", async () => {
  // setcpm/setcps belong to the live scheduler. The package test exercises its tempo.
  const checks = Array.from(globals.values()).filter(h => !["setcps", "setcpm"].includes(h.name)).map(help =>
    `typeof ${help.name}${help.signature.includes("(") ? "" : ".queryArc"} === 'function'`);
  for (const name of methods.keys()) checks.push(`typeof silence.${name} === 'function'`);
  const guards = checks.map(check => `if (!(${check})) throw new Error('Unavailable proposal: ${check.split(" ")[1]}')`);
  await evaluate(EXTENSION_PRELUDE + "\n" + guards.join("\n") + '\nnote("c4")');
});

for (const item of trackSnippets) {
  test("code proposal plays with its default fields · " + item.label, async () => {
    let state = EditorState.create({ doc: item.member ? `note("c3 g3").s('sine').gain(0.2).` : "" });
    snippet(item.template)({ state, dispatch: tr => { state = tr.state; } }, null, state.doc.length, state.doc.length);
    assert.ok(!state.selection.main.empty);
    await queryExample(state.doc.toString());
  });
}

for (const lesson of lessons) {
  lesson.steps.forEach((step, index) => {
    test(`lesson ${lesson.id}, step ${index + 1}: source evaluates to finite sample-free audio events`, async () => {
      await queryExample(step.code);
    });
  });
}

test("the real parser and evaluator reject invalid JavaScript, invalid mini-notation, and unknown methods", async () => {
  await assert.rejects(() => evaluate('note("c4")..gain(.2)'));
  await assert.rejects(() => evaluate('note("[c4").s("sine").gain(.2)'));
  await assert.rejects(() =>
    evaluate('note("c4").atlasMethodThatDoesNotExist()'),
  );
  await assert.rejects(() => queryExample("42"), /real Strudel Pattern/);
});
