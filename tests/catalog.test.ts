import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";
import { functions, categories } from "../src/data/catalog.ts";
import { notation } from "../src/data/notation.ts";
import { runtimeIndex } from "../src/lib/runtime-index.ts";
import { allParts, buildNewSong, drums, rhythms, songSetup, type SongSetup } from "../src/lib/new-song.ts";
import { songChoices } from "../src/lib/controls.ts";
import { addParts, songLanes } from "../src/lib/parts.ts";
import { prepareMix } from "../src/lib/mix.ts";
import { sourceRanges } from "../src/lib/live.ts";
import { lessons } from "../src/data/lessons.ts";
import { globals, methods, scaleValues, chordValues, trackSnippets } from "../src/data/code-assist.ts";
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
const { evaluate, transpiler } = await import("@strudel/transpiler");
await core.evalScope(core, mini, tonal);
const repl = core.repl({ transpiler, getTime: () => 0, defaultOutput: () => {} });
const template = (await readFile(new URL("../songs/new-song.strudel", import.meta.url), "utf8")).replace(/\r\n/g, "\n");

function layer(code: string, parts: SongSetup["parts"]) {
  const { changes, position } = addParts(code, parts, "compact");
  const before = EditorState.create({ doc: code });
  const edit = before.update({ changes });
  edit.changes.iterChangedRanges((a, b) => assert.equal(a, b));
  assert.equal(edit.changes.invert(before.doc).apply(edit.newDoc).toString(), code);
  assert.equal(edit.newDoc.sliceString(position, position + 6), "const ");
  return edit.newDoc.toString();
}

async function mixSong(code: string) {
  const mix = prepareMix(code);
  const prefix = EXTENSION_PRELUDE + "\n";
  Object.assign(globalThis, { [mix.helper]: mix.gate });
  const pattern = await repl.evaluate(prefix + mix.code, false);
  assert.ifError(repl.state.evalError);
  const lanes = songLanes(code);
  return {
    lanes,
    hear: (...labels: string[]) => mix.set(lanes.filter(lane => !labels.includes(lane.label)).map(lane => lane.id)),
    hits: (bar = 0): any[] => pattern.queryArc(bar, bar + 1),
    targets: (h: any) => sourceRanges(h, prefix.length, code.length, mix.position).map(r => code.slice(r.from, r.to)),
  };
}

test("insertion keeps existing comments, names, selection content and return paths in playable Strudel", async () => {
  for (const draft of ["", "// notes only", "setcps(.6);", "const kick = 1", "s('bd')",
    'const kick = s("sbd");\n(kick); // end',
    'stack(s("sbd"), /* tail */ ); // keep', 's("sbd").gain(.2); // keep',
    'const kick = s("sbd")\n$: kick\n$: note(60)', 'lead: note(60)\nall(x => x.gain(.2))',
    "note(60).p('keys')", 'const beats = [s("sbd"), s("pink")]\nstack(...beats)']) {
    const next = layer(draft, ["kick", "melody"]);
    assert.ok(next.includes(draft.includes("const kick") ? "const kick2 =" : "const kick ="));
    const song = await mixSong(next);
    assert.ok(song.hits().length);
    song.hear("melody");
    assert.deepEqual(new Set(song.hits().map(h => h.value.s)), new Set(["sine"]));
    song.hear();
    assert.equal(song.hits().length, 0);
  }
  assert.throws(() => addParts('s("unfinished', ["hat"], "grid"), SyntaxError);
  assert.throws(() => addParts("//" + "a".repeat(59990), ["hat"], "steps"), /60,000/);
});

test("dynamic gates distinguish identical sounds, shared and numeric notes and retain exact beat offsets", async () => {
  for (const code of [
    'const base = s("sine")\nstack(base.note(60), base.note(67))',
    '$: note(60).s("sine")\n$: note(67).s("sine")',
    'stack(note(60), note(67)).gain(.25)',
    'stack(note(60), note(67),).slow(1)',
  ]) {
    const { lanes, hits, hear } = await mixSong(code);
    assert.equal(lanes.length, 2);
    hear(lanes[1].label);
    assert.deepEqual(hits().map(h => h.value.note), [67]);
    hear(lanes[0].label);
    assert.deepEqual(hits().map(h => h.value.note), [60]);
    hear(...lanes.map(lane => lane.label));
    assert.equal(hits().length, 2);
  }
  const { hits, targets, hear } = await mixSong('stack(s("sbd [white pink]"), note("c3").s("sine"))');
  assert.deepEqual(hits().flatMap(targets).sort(), ["sbd", "white", "pink", "c3", "sine"].sort());
  hear("note");
  assert.deepEqual(hits().flatMap(targets).sort(), ["c3", "sine"]);
  assert.equal(prepareMix("s(").code, "s(");
});

test("mixer bindings avoid local names, escapes and comments while retaining exact source locations", async () => {
  for (const prefix of [
    "// __sgPart appears in this comment",
    "const __sgPart = 1, __sgPart2 = 2",
    "const __sgPa\\u0072t = 3",
  ]) {
    const song = await mixSong(prefix + '\nstack(note("c3"), note("g3"))');
    song.hear("note 2");
    assert.deepEqual(song.hits().flatMap(song.targets), ["g3"]);
    song.hear();
    assert.equal(song.hits().length, 0);
  }
  const code = layer("const k\\u0069ck = note(60)\nkick", ["kick"]);
  assert.match(code, /const kick2 =/);
  const song = await mixSong(code);
  song.hear("kick");
  assert.deepEqual(song.hits().map(hit => hit.value.note), [60]);
  const example = "/*\nconst PLAY = 'loop' // loop, kick\n*/";
  const next = layer(template.replace("\n", "\n" + example + "\n"), ["pad"]);
  assert.ok(next.includes(example));
  assert.equal(songChoices(EditorState.create({ doc: next }))[0].values.at(-1), "pad");
});

test("mix follows registered labels, muted names, hush and the actual final return on insertion", async () => {
  for (const [source, label] of [
    ["bass: note(60)\nbass: note(61)", "bass"],
    ["const x = note(61).p('bass')\nnote(60)", "bass"],
    ["_: note(60)\nnote(61)", "note"],
    ["note(60).p('muted_')\nnote(61)", "note"],
    ["bass: note(60)\nhush()\nnote(61)", "note"],
    ["note(60), note(61)", "Pattern"],
  ] as const) {
    const before = await mixSong(source);
    assert.deepEqual(before.lanes.map(lane => lane.label), [label], source);
    assert.deepEqual(before.hits().map(hit => hit.value.note), [61], source);
    const song = await mixSong(layer(source, ["kick"]));
    song.hear(label);
    assert.deepEqual(song.hits().map(hit => hit.value.note), [61], source);
    song.hear("kick");
    assert.deepEqual(new Set(song.hits().map(hit => hit.value.s)), new Set(["sbd"]), source);
  }
  assert.equal(songLanes("await samples('local')").length, 0);
});

test("mixer gates the receiver at .p() and adds audible parts to native Strudel solos", async () => {
  for (const [source, active, note, solo] of [
    ["note(60).p('keys').gain(.1)", "keys", 60, false],
    ["const x = note(60).p('keys').gain(.1)\nx", "keys", 60, false],
    ["$: note(60)\nS$: note(61)\n$: note(62)", "note", 61, true],
    ["note(60).p('chords')\nnote(61).p('Skeys').gain(.1)", "Skeys", 61, true],
    ["S: note(63)", "S", 63, false],
  ] as const) {
    const next = layer(source, ["kick"]);
    assert.ok(next.endsWith(solo ? "\nS$: kick" : "\n$: kick"));
    const song = await mixSong(next);
    assert.deepEqual(song.lanes.map(lane => lane.label), [active, "kick"]);
    assert.ok(song.hits().some(hit => hit.value.s === "sbd"));
    song.hear(active);
    assert.deepEqual(song.hits().map(hit => hit.value.note), [note]);
    song.hear("kick");
    assert.deepEqual(new Set(song.hits().map(hit => hit.value.s)), new Set(["sbd"]));
    song.hear();
    assert.equal(song.hits().length, 0);
  }
});

test("mixer leaves unsupported numeric REPL getters unchanged and offers a working alternative", async () => {
  const voice = await repl.evaluate("note(60)", false);
  for (const getter of ["d1", "p1"]) {
    const source = "note(60)." + getter;
    assert.throws(() => voice[getter], /includes is not a function/);
    assert.deepEqual(songLanes(source), []);
    assert.equal(prepareMix(source).code, source);
    assert.throws(() => addParts(source, ["kick"], "compact"), /\.p\('name'\)/);
  }
});

test("mixer disambiguates derived parts and repeated inline voices without executing the draft", async () => {
  const song = await mixSong('const base = note(60)\nstack(base, base.gain(.2))');
  assert.deepEqual(song.lanes.map(lane => lane.label), ["base", "base 2"]);
  song.hear("base 2");
  assert.deepEqual(song.hits().map(hit => hit.value.gain), [.2]);
  const source = "throw Error('do not run')\nstack(" + "s('a'),".repeat(4800) + ")";
  const lanes = songLanes(source);
  assert.equal(new Set(lanes.map(lane => lane.id)).size, 4800);
  assert.equal(lanes.at(-1)?.label, "a 4800");
  assert.ok(prepareMix(source).code.length > source.length);
});

test("the full example keeps drum voices separate across drum styles, including the intro hat", async () => {
  for (const style of Object.keys(rhythms)) {
    const song = await mixSong(template.replace("DRUMS = 'grid'", "DRUMS = '" + style + "'"));
    song.hear("hat");
    for (const bar of [0, 4]) assert.deepEqual(new Set(song.hits(bar).map(h => h.value.s)), new Set(["pink"]));
    song.hear("kick");
    assert.equal(song.hits(0).length, 0);
    assert.deepEqual(new Set(song.hits(4).map(h => h.value.s)), new Set(["sbd"]));
  }
});

test("layering each template twice keeps the loop, individual selectors and all song sections independent", async () => {
  for (const draft of [template, ...["loop", "song", "live"].map(form =>
    buildNewSong(songSetup({ form, parts: ["kick", "bass", "hat"] })))]) {
    const next = layer(layer(draft, ["clap"]), ["clap", "pad"]);
    const options = songChoices(EditorState.create({ doc: next }))[0];
    if (options) assert.deepEqual(options.values.slice(-3), ["clap", "clap2", "pad"]);
    for (const part of options ? options.values.filter(p => ["loop", "song", "bass"].includes(p)) : ["live"]) {
      const code = options ? next.slice(0, options.from) + part + next.slice(options.to) : next;
      const song = await mixSong(code);
      song.hear("clap2");
      for (const bar of [0, 4, 12, 16, 23, 24, 28]) {
        assert.equal(song.hits(bar).length, part === "bass" ? 0 : 3, part + " at " + bar);
      }
    }
  }
});

test("identifiable arrangement parts share one mute across repeated sections and preserve the practice song ending", async () => {
  const input = 'const a = note(60)\nconst b = note(72)\nconst both = stack(a, b)\narrange([1, a], [1, both])';
  const song = await mixSong(layer(input, ["pad"]));
  song.hear("b");
  assert.equal(song.hits(0).length, 0);
  assert.deepEqual(song.hits(1).map(h => h.value.note), [72]);
  const practice = (await readFile(new URL("../songs/breakbeat-199.strudel", import.meta.url), "utf8")).replace(/\r\n/g, "\n");
  const added = await mixSong(layer(practice, ["clap"]));
  added.hear("clap");
  assert.equal(added.hits(0).length, 3);
  assert.equal(added.hits(158).length, 0);
});

test("notation cards produce events in the installed interpreter", async () => {
  for (const [symbol, , , code] of notation) {
    const pattern = await repl.evaluate(code, false);
    assert.ifError(repl.state.evalError);
    assert.ok(pattern.queryArc(0, 4).length > 0, symbol);
  }
});

test("technical index covers the scope, aliases, getters and evaluation-time names", async () => {
  await repl.evaluate(EXTENSION_PRELUDE + "\nsilence", false);
  const index = runtimeIndex(core.strudelScope, core.Pattern.prototype, core.isControlName, core.getControlName);
  const byName = new Map(index.map(row => [row.name, row]));
  for (const name of Object.keys(core.strudelScope)) assert.ok(byName.get(name)?.global, name);
  for (const name of Object.getOwnPropertyNames(core.Pattern.prototype))
    if (name !== "constructor") assert.ok(byName.get(name)?.member, name);
  assert.equal(byName.get("queryArc")?.member, "function");
  assert.equal(byName.get("p1")?.member, "getter");
  assert.equal(byName.get("cutoff")?.control, true);
  assert.equal(byName.get("lpf")?.canonical, "cutoff");
  assert.equal(byName.get("setcpm")?.origin, "REPL");
  assert.equal(byName.get("atlasGhost")?.member, "function");
});

async function newSongPattern(choices: Record<string, string> = {}) {
  const source = Object.entries(choices).reduce((code, [key, value]) =>
    code.replace(new RegExp("^const " + key + " = '[^']+'", "m"), "const " + key + " = '" + value + "'"), template);
  const pattern = await repl.evaluate(source, false);
  assert.ifError(repl.state.evalError);
  return pattern;
}

test("new-song drum lanes use even 32nds including pickups and consecutive last slots", async () => {
  for (const style of ["grid", "steps"]) {
    const pattern = await newSongPattern({ PLAY: "drums", DRUMS: style });
    const events = pattern.queryArc(0, 1);
    const slots = (sound: string) => events.filter((event: any) => event.value.s === sound)
      .map((event: any) => Number(event.part.begin) * 32).sort((a: number, b: number) => a - b);
    assert.deepEqual(slots("sbd"), [0, 14, 16, 28]);
    assert.deepEqual(slots("white"), [8, 24]);
    assert.deepEqual(slots("pink"), [0, 4, 8, 11, 12, 16, 20, 24, 28, 30, 31]);
    assert.ok(events.every((event: any) => Number(event.part.end) - Number(event.part.begin) === 1 / 32));
  }
});

test("new-song alternatives all produce usable events and the full form repeats after 28 bars", async () => {
  for (const [part, control, choices] of [
    ["drums", "DRUMS", ["compact", "euclid"]],
    ["bass", "BASS", ["notes", "degrees"]],
    ["chords", "CHORDS", ["symbols", "notes", "voices"]],
    ["melody", "MELODY", ["notes", "degrees", "midi", "frequency", "generated", "chordTones"]],
  ] as const) {
    for (const choice of choices) {
      const pattern = await newSongPattern({ PLAY: part, [control]: choice });
      for (let bar = 0; bar < 4; bar++) {
        const events = pattern.queryArc(bar, bar + 1);
        assert.ok(events.length && events.every((event: any) => Number.isFinite(event.value.gain)), `${part} ${choice}, bar ${bar + 1}`);
      }
    }
  }
  const song = await newSongPattern();
  const sounds = (bar: number) => new Set(song.queryArc(bar, bar + 1).map((event: any) => event.value.s));
  for (let bar = 0; bar < 28; bar++) assert.ok(sounds(bar).size, `bar ${bar + 1}`);
  assert.deepEqual(sounds(0), new Set(["pink", "triangle"]));
  assert.ok(sounds(4).has("sbd"));
  assert.ok(sounds(16).has("sine"));
  assert.deepEqual(sounds(28), sounds(0));
});

async function starterPattern(config: Partial<SongSetup>) {
  const code = buildNewSong(songSetup(config));
  const pattern = await repl.evaluate(EXTENSION_PRELUDE + "\n" + code, false);
  assert.ifError(repl.state.evalError);
  return pattern;
}

test("custom song setup filters unknown or repeated parts and supports a blank editor", () => {
  assert.deepEqual(songSetup({ parts: ["clap", "kick", "clap", "unknown"] }).parts, ["kick", "clap"]);
  assert.deepEqual(songSetup({ parts: ["invalid"], bpm: -1, form: "toString", rhythm: "constructor" }), songSetup());
  assert.equal(buildNewSong(songSetup({ parts: [] })), "");
  const code = buildNewSong(songSetup({ parts: ["clap", "bass", "melody"] }));
  assert.doesNotMatch(code, /kick|snare|chords|arp|pad|hat|fill/);
  assert.deepEqual(songChoices(EditorState.create({ doc: code }))[0].values, ["loop", "clap", "bass", "melody"]);
  const full = buildNewSong(songSetup({ parts: allParts, form: "song" }));
  assert.deepEqual(songChoices(EditorState.create({ doc: full }))[0].values, ["song", "loop", ...allParts]);
});

test("each instrument works alone and every selected drum grid matches its numbered positions", async () => {
  for (const id of allParts) {
    const solo = await starterPattern({ parts: [id] });
    const notes = solo.queryArc(0, 1);
    assert.ok(notes.length && notes.every((e: any) => e.value.s && e.value.gain > 0), id);
    if (!drums.some(d => d === id)) continue;
    const slots = (events: any[]) => events.map(e => Number(e.part.begin) * 32).sort((a, b) => a - b);
    const steps = await starterPattern({ parts: [id], rhythm: "steps" });
    assert.deepEqual(slots(notes), slots(steps.queryArc(0, 1)), id);
    if (id === "kick") assert.deepEqual(slots(notes), [0, 14, 16, 28]);
    if (id === "clap") assert.deepEqual(slots(notes), [8, 23, 24]);
    for (const rhythm of ["compact", "euclid"] as const) {
      const alt = await starterPattern({ parts: [id], rhythm });
      assert.ok(alt.queryArc(0, 1).length, id + rhythm);
    }
  }
});

test("sparse and full custom arrangements have a playable part in every bar", async () => {
  for (const selected of [["clap"], ["fill"], ["bass", "melody"], ["arp", "openHat"], allParts] as const) {
    const song = await starterPattern({ parts: [...selected], form: "song" });
    for (let bar = 0; bar <= 28; bar++) assert.ok(song.queryArc(bar, bar + 1).length, selected.join() + " bar " + bar);
  }
});

test("custom live layers and loops play the same selected instruments", async () => {
  for (const rhythm of Object.keys(rhythms) as SongSetup["rhythm"][]) {
    const layers = async (form: SongSetup["form"]) => {
      const pattern = await starterPattern({ parts: allParts, rhythm, form });
      return pattern.queryArc(0, 4).map((e: any) => [Number(e.part.begin), e.value.s, e.value.note, e.value.gain]).sort();
    };
    const live = await layers("live");
    assert.ok(live.length > 50);
    assert.deepEqual(live, await layers("loop"));
  }
});

test("proposed scale and chord spellings produce Strudel notes", async () => {
  const modes = scaleValues.filter(value => value.startsWith("F#4:"));
  const kinds = chordValues.filter(value => value.startsWith("Eb"));
  for (const [source, count] of [
    [`n(0).scale("<${modes.join(" ")}>")`, modes.length],
    [`chord("<${kinds.join(" ")}>").voicing()`, kinds.length],
  ] as const) {
    const pattern = await repl.evaluate(source, false);
    assert.ifError(repl.state.evalError);
    for (let cycle = 0; cycle < count; cycle++) {
      const events = pattern.queryArc(cycle, cycle + 1);
      assert.ok(events.some((event: any) => event.value.note !== undefined), source);
    }
  }
});

async function queryExample(code: string) {
  const pattern = await repl.evaluate(code, false);
  if (repl.state.evalError) throw repl.state.evalError;
  assert.equal(
    typeof pattern?.queryArc,
    "function",
    "example must return a real Strudel Pattern",
  );
  // Sixteen cycles include longer alternatives and conditional changes, not just their first cycle.
  const events = pattern.queryArc(0, 16, { _cps: 0.5 });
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
    assert.ok(lesson.title && lesson.subtitle && (lesson.steps.length > 0 || lesson.reading?.length));
    for (const step of [...lesson.steps, ...(lesson.reading ?? [])])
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

test("the capstone ending emits events only in the first four cycles", async () => {
  const lesson = lessons.find(lesson => lesson.id === "finish-a-track")!;
  const events = await queryExample(lesson.steps[1].code);
  assert.ok(events.some((event: { part: { begin: unknown } }) => Number(event.part.begin) >= 3));
  assert.ok(events.every((event: { part: { begin: unknown } }) => Number(event.part.begin) < 4));
});

test("the real parser and evaluator reject invalid JavaScript, invalid mini-notation, and unknown methods", async () => {
  await assert.rejects(() => evaluate('note("c4")..gain(.2)'));
  await assert.rejects(() => evaluate('note("[c4").s("sine").gain(.2)'));
  await assert.rejects(() =>
    evaluate('note("c4").atlasMethodThatDoesNotExist()'),
  );
  await assert.rejects(() => queryExample("42"), /audible events/);
});
