# Strudel language and runtime research

Research date: **2026-10-10**. This document is an original synthesis of official Strudel documentation and direct inspection of published npm source archives. It separates upstream capabilities from features implemented by strudelgedudel. The public documentation is a moving target; the reproducible runtime baseline is the exact dependency set in `package-lock.json`.

## Findings that determined the implementation

1. Strudel is a general pattern system with an audio output, so an educational app can inspect genuine events independently of its visual presentation.
2. `@strudel/web` supplies the interpreter and browser audio without imposing an editor. strudelgedudel can build guided lessons and a song workspace around the real interpreter.
3. The npm browser bundle starts with synthesized sounds. Sample libraries preloaded by strudel.cc are a separate website choice. A synth-first starter experience avoids a misleading dependency on remote drum samples.
4. JavaScript evaluation is powerful enough to access browser globals. strudelgedudel therefore evaluates in a sandboxed frame with an opaque origin and explicit user actions, rather than evaluating code in the document that stores projects.
5. Upstream extension hooks are sufficient for useful new pattern functions. An interpreter fork would add maintenance cost without being needed for the first version.
6. Cycles, event structure, control patterns, and sound duration must be taught separately. Their interactions explain many apparently surprising outcomes.
7. Advanced outputs, recording, audio transcription, and every feature of the official editor are separate integration projects. They are researched below, not claimed as shipped functionality.

## 1. Evidence and version baseline

Live npm registry queries and downloaded tarballs on the research date reported:

| Package | Version examined | Purpose in this investigation |
| --- | --- | --- |
| `@strudel/web` | `1.3.0` | Browser initialization, integrated evaluation, playback |
| `@strudel/core` | `1.2.6` | Pattern algebra, events, scope, evaluator, REPL state, scheduler |
| `@strudel/mini` | `1.2.6` | Mini-notation grammar binding and pattern construction |
| `@strudel/transpiler` | `1.2.6` | JavaScript AST transformation and editor metadata |
| `@strudel/tonal` | `1.2.6` | Pitch, scales, chord voicings |
| `@strudel/webaudio` | `1.3.0` | Event-to-audio adapter and offline rendering entry point |
| `superdough` | `1.3.0` | Synthesis, sample playback, effects and audio routing |

The version numbers are intentionally different. The published `@strudel/web@1.3.0` manifest depends on the `1.2.6` core family and `1.3.0` WebAudio package. Matching all package version numbers would be incorrect. See [browser package metadata](https://registry.npmjs.org/@strudel/web/1.3.0), [core metadata](https://registry.npmjs.org/@strudel/core/1.2.6), and [package organization](https://strudel.cc/technical-manual/packages/).

Source archives were fetched with `npm pack`, unpacked outside this repository, and inspected directly. This was necessary because Codeberg rejected the research browser's automated fetch. Upstream source links below identify the corresponding modules, but the factual implementation observations refer to the **published versions above**, not an unverified current `main` branch. The core manifest records upstream `gitHead` `0e26d4e741500f5bae35b023608f062a794905c2`.

Two documentation inconsistencies matter. Some embedding examples still mention older versions. The conceptual Patterns page describes a one-second default cycle, whereas the Cycles lesson and published `Cyclist` implementation use `0.5` cycles per second. strudelgedudel sets tempo explicitly. Documentation and code should be triangulated instead of treating every example as a versioned specification. [Embedding guide](https://strudel.cc/technical-manual/project-start/), [Cycles](https://strudel.cc/understand/cycles/), [Patterns](https://strudel.cc/technical-manual/patterns/).

## 2. Language model: JavaScript, patterns, and mini-notation

Strudel combines normal JavaScript expressions with a pattern library and a compact rhythmic language. Function calls such as `note(...)` construct or transform values. Chained methods operate on a pattern. JavaScript variables and functions support reusable musical ideas; the musical time structure lives in the pattern rather than in a manually maintained playback loop. [Coding syntax](https://strudel.cc/learn/code/).

In transpiled editor code, double-quoted strings and ordinary backtick pattern literals receive mini-notation treatment. Single quotes are useful for ordinary strings. Direct library calls differ: the browser bundle enables automatic string conversion in pattern arguments, but it does not make a raw JavaScript string into an object with pattern methods. The integrated `evaluate` path supplies the expected editor semantics. [Published browser README](https://www.npmjs.com/package/@strudel/web?activeTab=readme).

For example, a learner should distinguish three layers:

```js
// JavaScript constructs the call; mini-notation distributes the notes.
note("d3 [f3 a3] c4").s("triangle").gain(0.3)

// A signal supplies changing control values over musical time.
note("d3 [f3 a3] c4").s("triangle").gain(sine.range(0.1, 0.4))

// A higher-order pattern function receives a JavaScript transformation.
note("d3 [f3 a3] c4").lastOf(4, p => p.rev())
```

These examples are original teaching material. The first changes values and structure; the second changes a control parameter; the third changes when a transformation applies. A UI should not present all three as interchangeable knobs.

### Mini-notation reference map

| Construct | Meaning | Original small example |
| --- | --- | --- |
| Spaces | Share the enclosing interval among sequential children | `"d f a"` |
| `[...]` | Nest subdivisions inside a parent slot | `"d [f a]"` |
| `<...>` | Select successive alternatives over successive cycles | `"<d f a>"` |
| `,` | Overlay simultaneous branches | `"[d,f,a]"` |
| `~` or `-` | Rest | `"d ~ a -"` |
| `*n` | Increase the rate | `"[d a]*3"` |
| `/n` | Stretch across more cycles | `"[d a]/3"` |
| `@n` | Give a child relative duration weight | `"d@2 f a"` |
| `!n` | Replicate an item within its surrounding sequence | `"d!2 f"` |
| `?p` | Remove events with probability `p` | `"d*8?0.2"` |
| `|` | Choose an alternative | `"d | f | a"` |
| `(pulses,steps,rotation)` | Euclidean subdivision | `"d(5,12,1)"` |

The critical learning distinction is between dividing a fixed cycle and extending a sequence across cycles. A denser space-separated pattern fits more events into the same interval. Nesting creates a hierarchy of subdivisions. Replication, weighting, and rate changes therefore deserve audible comparison exercises. [Mini-notation](https://strudel.cc/learn/mini-notation/).

The mini package converts its grammar result into core pattern operations. In inspected `mini.mjs`, alternatives, stacking, rhythmic speed changes, Euclidean forms, degradation, and numeric ranges are translated into combinations of pattern constructors and transforms. Source positions are retained for feedback. It is a real parser, not whitespace splitting; a custom UI should never attempt to infer the final rhythm by splitting the source string. [Mini source](https://codeberg.org/uzu/strudel/src/branch/main/packages/mini/mini.mjs).

## 3. Time, events, and pattern algebra

A pattern maps a requested time span to events, called **haps**. Querying `pattern.queryArc(0, 1)` asks about one cycle. The query can be repeated or moved without maintaining a sequencer cursor. Transformations create new query behavior around existing patterns. This is why the same pattern can power audio, a timeline, an event table, and future external outputs. [Pattern model](https://strudel.cc/technical-manual/patterns/), [queryArc reference](https://strudel.cc/technical-manual/internals/).

Published `Hap` objects contain:

| Field | Interpretation for a visual inspector |
| --- | --- |
| `value` | Scalar value or combined controls such as note, sound and gain |
| `whole` | Original event span; absent for some continuous signals |
| `part` | Portion intersecting the current query |
| `context` | Source locations, trigger hooks and other contextual data |
| `hasOnset()` | Whether this queried fragment contains the original start |

`whole` and `part` must not be collapsed into one concept. A held event crossing a viewport boundary has a visible fragment without a new onset. The scheduler triggers onsets; an inspector may show fragments. Fraction-valued boundaries preserve rational rhythm, while numeric conversion is appropriate at the final display boundary. The inspected `duration` getter also accounts for duration and clip controls; a rectangle's structural span is not necessarily its audible envelope. [Hap implementation](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/hap.mjs).

strudelgedudel adopts four beats per cycle as an explicit arranging convention. The relation is `cps = bpm / (60 * beatsPerCycle)`; at 120 BPM and four beats per cycle, one cycle is two seconds. Strudel itself does not require a conventional bar length. Educational labels must state the app's convention, especially when users experiment with odd meters or unequal rhythmic groups. [Cycle and tempo guide](https://strudel.cc/understand/cycles/).

### Pattern combination and structure

Control patterns align in time, not simply by array index. Combining three note events with two gain events does not mean zipping two arrays and discarding a value. The pattern algebra examines overlapping spans, preserving structure according to the operation. Consequently, changing which pattern provides structure changes the onsets. The inspector is valuable precisely because it can reveal those overlaps. [Alignment](https://strudel.cc/technical-manual/alignment/).

`appLeft`, `appRight`, and `appBoth` expose different rules for taking event structure from the function side, value side, or intersection. Bind/join variants flatten patterned patterns with different relationships between inner and outer timing. These are extension-author tools; beginner lessons should demonstrate the audible distinction before teaching their names. [Internal combinators](https://strudel.cc/technical-manual/internals/).

### Families worth learning together

| Family | Main capabilities | Learning experiment |
| --- | --- | --- |
| Construction | `seq`, `cat`, `stack`, `arrange`, `polymeter`, `run` | Put the same motif in series, in parallel, then in a longer form |
| Time | `fast`, `slow`, `early`, `late`, `rev`, `ply`, `zoom`, `compress`, `ribbon`, `swingBy` | Compare more events, shorter sounds, and a shifted rhythm |
| Conditions | `firstOf`, `lastOf`, `when`, `mask`, `struct`, `reset`, `restart` | Add a fill on a known cycle and inspect its onset positions |
| Accumulation | `superimpose`, `layer`, `off`, `echo`, `echoWith` | Turn a monophonic motif into a canon with controlled density |
| Random transformations | `choose`, `wchoose`, `chooseCycles`, `degradeBy` | Compare per-event variation with per-cycle choice |

Construction functions choose how whole patterns relate. Time functions transform queries or results. Conditional functions gate or selectively transform. Accumulation creates additional branches and therefore affects density and polyphony. These distinctions guide strudelgedudel's categories and exercises. [Constructors](https://strudel.cc/learn/factories/), [Time modifiers](https://strudel.cc/learn/time-modifiers/), [Conditions](https://strudel.cc/learn/conditional-modifiers/), [Accumulation](https://strudel.cc/learn/accumulation/), [Random modifiers](https://strudel.cc/learn/random-modifiers/).

### Signals and randomness

`sine`, `saw`, `tri`, `square`, `rand`, and `perlin` can supply values across time. `range` maps their values into useful control ranges; `segment` creates discrete sampling points. A signal is not necessarily a stream of note onsets until structure samples it. [Signals](https://strudel.cc/learn/signals/).

The inspected core signal implementation computes random values from musical time and seed controls, with a configurable random-generator mode. This supports repeatable queried variation. Ordinary JavaScript `Math.random()` in user code does not acquire that property. For stable exercises, keep generator mode, seed, query window, and runtime version fixed; compare events rather than claiming all audio rendering will be bit-identical. [Signal implementation](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/signal.mjs).

Stepwise patterning adds a metrical step count alongside cycles. `stepcat`, `pace`, and `expand` can preserve relative step pacing when joining unequal phrases. Nested groups do not imply one step per emitted event. The official documentation marks this area experimental; strudelgedudel should use core cycle semantics for durable introductory material and identify stepwise lessons separately. [Stepwise patterning](https://strudel.cc/learn/stepwise/).

## 4. Interpreter and scheduling internals

The source-inspected path is:

```text
Code text
  -> Acorn JavaScript parse
  -> Strudel AST transforms + mini locations + widget metadata
  -> generated JavaScript
  -> asynchronous evaluation
  -> Pattern or labeled stack of Patterns
  -> scheduler query windows
  -> onset haps with absolute audio times
  -> WebAudio adapter -> SuperDough
```

The transpiler parses ECMAScript 2022 with top-level await enabled. It rewrites pattern literals, translates labeled statements into pattern registration, recognizes supported widgets and language literals, awaits bare sample-loading calls, and returns the final expression. It also carries editor metadata independently of the resulting pattern. The inspected version includes Kabelsalat-related transformations. Replacing it with `eval(source)` would lose language behavior and diagnostics. [Transpiler module](https://codeberg.org/uzu/strudel/src/branch/main/packages/transpiler/transpiler.mjs), [REPL explanation](https://strudel.cc/technical-manual/repl/).

The core evaluator dynamically executes generated JavaScript through `Function` with an async wrapper. `evalScope` assigns imported symbols into both its registry and globals. A function named `safeEval` in this module is not a security boundary. Source can access browser APIs available in its execution environment; parsing is not sanitization. strudelgedudel's frame isolation is therefore an architectural requirement. [Evaluator source](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/evaluate.mjs).

The REPL injects tempo helpers and pattern registration methods. It collects named and anonymous labeled patterns, handles solo/mute naming conventions, applies `each` before stacking and `all` to the assembled result, then sets the scheduler pattern. A non-pattern result becomes silence. Evaluation errors are caught internally and exposed through callbacks/state; a caller cannot rely only on rejected promises. [Core REPL source](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/repl.mjs).

The browser initializer returns this REPL object after registering the core, mini, tonal, and WebAudio scope and synth sounds. Its exported `evaluate(code, autoplay)` delegates to the REPL. `.play()` uses the shared initialized scheduler. This gives strudelgedudel direct access to the real pattern without needing CodeMirror. [Browser entry module](https://codeberg.org/uzu/strudel/src/branch/main/packages/web/web.mjs).

The published single-instance `Cyclist` starts at `0.5` cps. It queries successive spans with `_cps` in the controls, selects haps containing onsets, converts cycle durations into seconds, and supplies absolute target audio times. Tempo changes reset its timing reference rather than rewriting source events. `setPattern` can replace the active pattern without restarting an already running transport. [Scheduler source](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/cyclist.mjs).

Its underlying clock uses lookahead, not a claim that timer callbacks themselves are sample accurate. In the examined code, query duration defaults to 50 ms, the timer loop to 100 ms, and overlap to 100 ms; `Cyclist` adds its own latency offset. Browser load still matters. These source details supersede treating the documentation's simplified latency example as a measured guarantee. The synchronized alternative uses a SharedWorker when available. [Clock source](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/zyklus.mjs), [REPL scheduler selection](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/repl.mjs).

## 5. Synthesis, samples, and effects

`s`/`sound` selects a source; `note` or `freq` supplies pitch. Browser synthesis covers ordinary oscillators, colored noise, harmonic partials and phases, FM controls, wavetable sources, and ZZFX variants. Some sources require sample data even though they are presented as synthesis techniques. The reliable baseline for first-run lessons is oscillator/noise synthesis with a short envelope. [Sounds](https://strudel.cc/learn/sounds/), [Synths](https://strudel.cc/learn/synths/).

Sample maps associate names with audio URLs. Loading a map does not mean all audio has already been downloaded, and initial playback can reveal loading latency. Banks provide name grouping; sample indices choose variants. Slicing, begin/end selection, speed, chopping and fitting loops are a second learning track after timing and pitch. Remote availability, CORS, and individual sample licenses need their own evidence. The default website's maps are not part of the custom-UI bundle's initialization. [Samples](https://strudel.cc/learn/samples/), [Browser package usage](https://www.npmjs.com/package/@strudel/web?activeTab=readme).

The ordinary audio-control chain sets parameters that SuperDough uses to construct a graph. Repeated ordinary `lpf` calls overwrite a control value rather than create two serial low-pass filters. The documented ordinary path includes source/envelope, filters, distortion and dynamics, panning, then dry/delay/reverb routing through orbits. Explicit `FX(...)` supports more deliberate effect ordering, so the fixed-order rule should not be generalized to every advanced API. [Audio effects](https://strudel.cc/learn/effects/), [LFO and FX documentation](https://strudel.cc/learn/lfo/).

There are two modulation levels. Pattern signals choose event-level values. Audio LFOs can continue changing a parameter while an event sounds, with explicit target, rate or cycle synchronization, depth, shape and other controls. An event inspector shows the instructions that were scheduled; it is not a plot of every audio-rate parameter sample. [LFOs](https://strudel.cc/learn/lfo/).

The inspected engine has a maximum-polyphony mechanism that retires old sound sources, per-event node lifecycle management, and shared orbit effects. More layers or long releases can change the result by consuming voices even when the source parses successfully. Mixer headroom and short default releases are practical teaching defaults. [SuperDough implementation](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs).

`@strudel/webaudio` also exposes an offline rendering function that swaps the global audio context, schedules queried onsets into an `OfflineAudioContext`, encodes a WAV, and resets global audio state afterward. This is promising for a future export feature, but requires lifecycle, sample, effect-tail, memory and browser verification. It is not enabled merely because the dependency contains it. [WebAudio adapter](https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/webaudio.mjs).

## 6. Harmony and song reconstruction

Pitch can be expressed as named notes, MIDI-style numbers, or frequency. The representation should be explicit in lessons: changing a scale degree differs from adding semitones after pitch conversion. Chord voicing changes register and spacing while retaining harmonic identity; it can affect the perceived arrangement as much as an instrument change. [Pitch](https://strudel.cc/understand/pitch/), [Tonal functions](https://strudel.cc/learn/tonal/).

`chord` and `voicing` support chord-symbol workflows. Voicing dictionaries, anchors, modes, and selecting individual chord voices allow one harmonic plan to generate pads, bass and melodic material. The official examples also show custom dictionaries. strudelgedudel's source export should preserve explicit harmonic decisions so the result remains editable in ordinary Strudel. [Voicings](https://strudel.cc/understand/voicings/).

The product's reconstruction workflow is deliberately manual and analytical:

1. Load a reference the user can access locally, then select a short loop.
2. Tap a pulse and refine BPM; decide the beats-per-cycle convention.
3. Mark phrase lengths and section boundaries before chasing timbre.
4. Rebuild kick and accent positions, then bass roots and harmonic rhythm.
5. Add a short melody fragment, compare contour and rhythm, then refine notes.
6. Approximate synthesis, envelope, filtering, stereo placement and ambience.
7. Compare one layer at a time and save a version before each major change.

This is a proposed learning method, not an upstream automatic transcription capability. A compact pattern may approximate a musical part without reproducing a recording's performance, production, samples or exact sound. Store reference notes and source attribution separately from authored patterns. Musical source metadata conventions exist in Strudel, but a metadata field does not establish rights to a composition or recording. [Music metadata](https://strudel.cc/learn/metadata/).

## 7. Optional integrations and their actual boundaries

| Area | Upstream capability | What a future strudelgedudel integration must provide |
| --- | --- | --- |
| MIDI | Notes, channels, CC maps, transport, program changes, input patterns | Browser/device permission flow, port selector, note-off recovery, loopback and physical-device checks |
| OSC | Pattern events can drive SuperDirt or other OSC software | Local bridge and server configuration; browser-only hosting is insufficient |
| MQTT | Patterned outgoing messages through a WebSocket broker | Explicit endpoint configuration and clear delivery status |
| Hydra | Pattern-driven visuals, optional audio detection, visual feedback input | Separate initialization, canvas lifecycle, permissions and GPU budget |
| Csound | Experimental browser instrument loading and event parameter mapping | Optional heavy runtime, instrument assets, limitations surfaced in UI |
| Xen | Experimental alternative tuning and frequency-oriented patterns | Tuning selector, reference pitch, frequency visualization and version tests |
| Input devices | Mouse, gamepad and motion-oriented control patterns | Feature detection, user gesture/permissions and a keyboard fallback |

MIDI and OSC are alternative outputs rather than mere audio effects. The documented MIDI keyboard path has fixed note duration limitations; OSC requires additional local software. MQTT documentation describes send-only support. [MIDI, OSC and MQTT](https://strudel.cc/learn/input-output/).

Hydra can consume pattern values through `H`, initialize audio detection optionally, and process Strudel visualizations. It is not imported by the examined web entry module. Csound is also separate and experimental; its documented mapping exposes a limited set of event fields and does not automatically apply ordinary WebAudio effects. [Hydra](https://strudel.cc/learn/hydra/), [Csound](https://strudel.cc/learn/csound/).

Xenharmonic functions can turn scale indices into nonstandard tuning ratios/frequencies, with named or user-specified tunings. They deserve frequency-based visual feedback rather than a piano-only view. Motion and gamepad inputs introduce permissions and device-specific behavior, which require physical testing. [Xen](https://strudel.cc/learn/xen/), [Input devices](https://strudel.cc/learn/input-devices/), [Device motion](https://strudel.cc/learn/devicemotion/).

The upstream editor already offers mini-location highlighting, pianorolls, punchcards, scopes and spectrum views. A strudelgedudel event grid is complementary: it explains queried timing and controls. It should not claim to reproduce every CodeMirror widget or measure rendered audio. [Visual feedback](https://strudel.cc/learn/visual-feedback/).

## 8. Embedding options and chosen approach

| Option | Strength | Cost or limit |
| --- | --- | --- |
| Official website iframe | Fastest access to the complete hosted editor | Upstream version and availability; cross-origin control/inspection limits |
| `@strudel/embed` | Convenient wrapper for the website iframe | Still relies on the remote editor |
| `@strudel/repl` | Integrated editor component and more complete editing UI | Larger UI dependency and widget/editor lifecycle |
| `@strudel/web` | Interpreter, patterns and audio with a custom UI | Host must implement editing, error display, visualization and lifecycle |
| Individual packages | Maximum control and smaller feature selection | More integration responsibilities and dependency coordination |

The first version chooses a locally bundled, pinned `@strudel/web` engine in an isolated frame. It can also provide an explicit handoff to the official editor for exploration. The custom runtime provides event data to lessons and the song builder while preserving ordinary Strudel source as the portable output. [Official integration guide](https://strudel.cc/technical-manual/project-start/).

The package guide marks legacy React, eval, Tone and WebDirt packages as unmaintained. New work should follow the current core/transpiler/WebAudio path. Offline support on the official website is a separate PWA implementation; installing the browser package does not confer its cache behavior on strudelgedudel. [Packages](https://strudel.cc/technical-manual/packages/), [Official offline behavior](https://strudel.cc/learn/pwa/).

## 9. Extension strategy

Upstream `register` adds a chainable method and returns a standalone curried function. Its final function argument is the current pattern; arity comes from the JavaScript function's declared parameter count. Pattern arguments are lifted into the pattern algebra unless an extension deliberately uses the lower-level mode. This enables new compositional vocabulary without patching the parser. [Registration source](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/pattern.mjs), [Custom chain guide](https://strudel.cc/learn/code/).

strudelgedudel extensions use names beginning with `atlas` to avoid replacing native semantics. They combine existing operators, stay queryable, are documented as strudelgedudel additions, and have examples that distinguish the new helper from its expanded native form. The initial themes are Euclidean rhythm, quieter displaced events, synthesized percussion recipes, and section composition. Native source export expands arrangements; freeform Pattern lab exports include the helper prelude when required.

Further original directions, intentionally future work:

- **Transformation microscope:** query before and after one operator and connect corresponding events by source location.
- **Arrangement lens:** switch between a whole-song section view and one-cycle rhythmic detail without rewriting source.
- **Constraint exercises:** ask for a specified onset count, interval contour or fill placement, then inspect the actual pattern to assess it.
- **Variation notebook:** save a seed, query window and code snapshot for a discovered random phrase.
- **Audio graph explorer:** show parameter assignment separately from explicit `FX` graph ordering.
- **Interoperability labs:** add one optional output at a time with its own capability and device tests.

## 10. Licensing and publication

The examined packages declare **AGPL-3.0-or-later**. strudelgedudel uses that license and retains upstream attribution. Strudel's own integration guide emphasizes compatible licensing and corresponding source availability when an integrated web application is shared. A private repository is the requested starting point for development; it is not a substitute for handling source obligations when offering a later hosted service. Consult the license text and the exact deployment arrangement before public release. [Strudel integration/licensing guidance](https://strudel.cc/technical-manual/project-start/), [GNU AGPL text](https://www.gnu.org/licenses/agpl-3.0.html).

Code, samples, authored compositions and reference recordings have distinct provenance. Bundling the interpreter does not settle the rights of an imported recording. strudelgedudel's starter material uses authored patterns and synthesized sources; a later sample catalog should record each library's source and license separately.

## 11. Verification limits and next research targets

This report verifies APIs and architecture through official documentation and published source, not through every physical output device. The app's build, unit tests and browser checks are recorded separately. The catalog is a curated learning map; it is not a promise that every current upstream export is covered or enabled.

A direct Node.js 24.18.0 ESM probe against the installed `@strudel/core` failed before evaluation because its `@kabelsalat/web` dependency did not expose the requested `SalatRepl` export through Node's selected entry point. The dependency manifest has separate `main` (`dist/index.js`) and bundler-oriented `module` (`dist/index.mjs`) entries. This is an observed package-resolution boundary, not evidence that the browser bundle fails. strudelgedudel's Node test harness explicitly selects the ESM entry with `registerHooks`; browser verification remains a separate check.

Future verification should focus on browser audio startup and recovery, repeated evaluation while playing, long notes across query windows, sample failure reporting, narrow-screen editing, keyboard control, multi-minute scheduling under load, and version upgrades. Before adding audio export, test context restoration and effect tails. Before adding external outputs, exercise the actual hardware or local bridge. Before adding automatic transcription, define the model, privacy path, input limits and quality benchmark explicitly.

## Source archive fingerprints

These SHA-256 values identify the exact npm archives inspected. They do not establish end-user audio quality or completeness of the integration.

| Archive | SHA-256 |
| --- | --- |
| `strudel-web-1.3.0.tgz` | `8243690c87483e27816b7210316ded3908acb0f373c7e439e73c6d19e8eca032` |
| `strudel-core-1.2.6.tgz` | `c6cfcfba8d8254d467bc826ed1fd39ffe9b8021d116e0c32278087341cf90012` |
| `strudel-mini-1.2.6.tgz` | `b09e2529deb2d9febc28d36338451dbac9fbaaedbebce7fb431a124f7583d2fc` |
| `strudel-transpiler-1.2.6.tgz` | `b3a7f327e55899b0ad9d98efcdaf0db55334e482758fa3b021f35831efb97445` |
| `strudel-tonal-1.2.6.tgz` | `9585d10271eb1f38d14556fc8a624d01867fe9c5da0b1796f634fc6ffcba16f7` |
| `strudel-webaudio-1.3.0.tgz` | `bd77087767719d3a60e79f0c53b5bfdfcc06cd6aaaf4e526bca7a7f75961fc60` |
| `superdough-1.3.0.tgz` | `e70937391c28fae22f18d1d8fbc5493476cd29de00b53f3500b02582183cc62a` |
