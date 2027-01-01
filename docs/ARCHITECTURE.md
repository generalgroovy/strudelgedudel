# strudelgedudel architecture

## Desktop playback

CodeMirror handles selection wrapping and quote-aware double clicks in each Code pane. A single editor transaction wraps the selection and preserves its direction. The JavaScript syntax tree provides string boundaries for double clicks, including escaped quotes and multiline templates.

The engine sends compilation problems with their request ID. It subtracts the extension prelude from parser offsets and reuses Strudel’s mini parser when a mini-notation report supplies only a line. An unknown name can be marked when there is one matching identifier in the source. Other failures keep an inline explanation. The host applies the diagnostic to the submitted draft and clears it from all Code panes when the draft changes.

The desktop executable opens a sandboxed Electron window at `atlas://studio/index.html`. A protocol handler serves assets from the packaged renderer. The engine runs in an opaque-origin child frame with its own content security policy. The window uses its own per-user persistent profile. It needs no loopback port.

The loop builder compiles drum and melody grids spanning 4–512 beats to ordinary Strudel. Project data holds the controls, draft and BPM. Song records can carry the same controls when their generated source matches the saved song. Loading one restores its editable grid. A hand edit disconnects the grid from the draft until the sources and tempo match again or the user explicitly loads the loop.

Edits to the playing loop replace the pattern on the running scheduler. The host coalesces successive changes during evaluation and cancels them on Stop. The engine discards old source locations at each revision and retains the audio clock. The bar ruler, drum pads and code highlights use the same stream of scheduled events.

Strudel mini-notation atoms carry UTF-16 source locations through pattern operations. The engine observes scheduled onsets through a non-dominant Pattern trigger, preserving the original audio output. Subtracting the exact extension prelude length maps each location to the user's draft. Source ranges come from the interpreter for that revision. [Strudel REPL internals](https://strudel.cc/technical-manual/repl/)

Each onset carries its scheduled Web Audio time and a duration in cycles. strudelgedudel converts that duration using the scheduler's cycles per second at the onset. The player samples the audio device presentation clock and retains the tempo segments spanning the scheduler's lookahead. Source marks span the nominal event interval, and the four-beat ruler keeps moving through rests. Reverb, delay and release tails may continue beyond a source mark. Events without source locations still appear in voice activity. Stopping or switching evaluations clears the visual stream. An edited draft only receives source ranges when it matches the playing revision.



The desktop studio bundles the pinned interpreter and a web-based renderer. See [Strudel research](RESEARCH.md) for upstream details and [the production review](REVIEW-0.20.md) for observed behavior and verification limits.

## Song registry (2026-10-13)

`src/lib/registry.ts` defines portable, bounded song records and atomic append imports. A record holds source code, attribution, tempo/pitch notes, tags, sources, a documented section map, and optional part controls. Included data in `songs/` feeds `src/data/registry.ts`; the `.strudel` source is imported by Vite as text and is also evaluated directly in interpreter tests.

Browser-local records use `strudel-atlas-registry-v1`, independently of the existing project, draft, and layout keys. Existing project exports remain backward compatible; the registry has its own JSON export with format `strudel-atlas-registry`, version 1. Imports validate every record before committing, reject over-capacity documents, and assign fresh IDs on collisions with saved or included songs. Code remains inert until Play or Inspect. Local-storage writes happen before the in-memory list is replaced, so quota failures do not silently report success.

Registry and Saved song are regular split-pane views. Each pane retains its own query/selection. Browsing and `#song=<id>` links preserve code; loading explicitly replaces the shared draft and records the previous code and BPM for Undo load. Included songs require an editable copy before saving changes. Metadata autosaves separately from explicit code saves. A one-step code undo and removal undo are session-only. Local entry links require the corresponding JSON in another browser; they are not cloud storage.

Marked `SECTION` and `PART` assignments are optional source-level practice controls. The UI validates selected section/part IDs and substitutes only those assignments, preserving the rest of the portable source. Ordinary JavaScript string comparisons use single-quoted strings because Strudel's transpiler turns double-quoted strings into patterns. The included full arrangement uses `filterWhen` to stop future events after its form; section practice repeats natively through `arrange`. The transport remains running after a finite score becomes silent, so the user can still press Stop. Event tests cover every section, each part, the fade, and post-ending silence.

## Product surfaces

| Surface | User intent | Underlying behavior |
| --- | --- | --- |
| Explore | Find a capability and hear a focused example | Searchable, categorized catalog with source links and editable examples |
| Learn | Understand one concept through a small change | Guided lessons tied to examples and actual event inspection |
| Song | Build a longer musical form | Normalized project data, track patterns, section structure and native source export |
| Reference | Reconstruct a part by listening | User-selected local audio, looping, notes and tapped tempo |
| Research | Understand the platform and available integrations | Original research, capability boundaries and primary documentation links |

The first session should move quickly from an example to sound, then from sound to a meaningful edit. Deeper explanations belong next to the relevant concept. The reference workflow assists listening and manual reconstruction; it does not automatically identify chords, separate stems, transcribe audio, or fetch copyrighted recordings.

## Resizable workspace

`src/lib/workspace.ts` represents the layout as a binary tree of split nodes and pane leaves. Splits have a column/row axis and a bounded ratio; panes have an independent view, reference subject, search query, and category. `normalizeLayout` validates saved data, repairs duplicate identifiers, bounds depth and pane count, and falls back to the default layout if necessary. Closing a pane promotes its sibling without losing other panes.

`src/main.ts` keeps pane DOM elements keyed by identifier as siblings inside one positioned container. Geometry from the tree sets their rectangles; pointer and keyboard resizing update those rectangles without removing media elements. Focus temporarily hides sibling panes. Layout presets reuse matching pane identifiers. Auto view uses a vertical stack in narrow viewports, while the explicit Split and Stack options work at any width. Stacking uses tree order and retains the desktop ratios. The view preference has its own `strudel-atlas-display-v1` storage key.

Every view can be placed next to another. Function and extension details, lesson steps, documentation topics, individual song voices, and individual song sections can be opened separately. Reference and lesson subjects are pane-local. Code panes share one explicit draft; song/voice/section panes share the normalized song document and synchronize edits. Selecting documentation never loads source automatically.

`strudel-atlas-layout-v1` persists layout separately from the existing `strudel-atlas-v1` project storage. Existing projects and exports remain compatible. The Reference audio and Official Strudel players each have one pane. Splitting a player adds a Code pane for comparison; requesting an already open player returns to it. Closing a player unloads its media, while resizing and focusing preserve it.

`src/ui/views.ts` contains escaped view templates. `src/lib/audio.ts` owns the persistent parent-side engine client, request cancellation, tempo messages, recovery, and lifecycle callbacks. Its iframe lives in the application header, outside all workspace panes. The official REPL remains a separate external interpreter with its own transport; strudelgedudel's local stop control cannot control that external transport.

## Host and engine separation

```mermaid
flowchart LR
    User[User edit or explicit Play / Inspect] --> Host[TypeScript host UI]
    Host --> Store[Versioned local project data]
    Host --> Ref[Local reference audio]
    Host -->|validated command + channel nonce| Frame[Opaque sandboxed iframe]
    Frame --> Bundle[Locally bundled Strudel engine]
    Bundle --> Evaluate[Transpile and evaluate]
    Evaluate --> Pattern[Real Pattern]
    Pattern --> Query[Bounded event display query]
    Pattern --> Scheduler[Strudel scheduler]
    Scheduler --> Audio[WebAudio synthesis]
    Query -->|serializable event data| Host
    Bundle -->|status and error data| Host
    Store --> Export[Project JSON and portable .strudel]
```

The host is vanilla TypeScript with Vite. The engine has a separate build entry and produces a classic IIFE script. The frame loads that bundled script without depending on the user's ability to fetch a third-party CDN at playback time. A classic script is used because an opaque-origin frame makes module-loading CORS behavior more complicated.

The engine frame uses `sandbox="allow-scripts"` without `allow-same-origin`. Its bundled `engine.html` URL fragment carries a randomly generated channel identifier. Parent and child validate `event.source` and the channel nonce before accepting a message. Because the child has an opaque origin, ordinary same-origin checks are not sufficient and target-origin assumptions must not replace source/channel validation.

The host keeps project storage and UI state outside the evaluator's origin. The child returns plain data: status, normalized error messages, and a bounded list of event values and timings. It does not return executable strings for the host to evaluate or insert source text as unescaped HTML.

### What isolation does and does not establish

Opaque-origin sandboxing blocks ordinary direct access from evaluated code to the parent document and its storage. This improves separation between learner code and saved projects. It does not make arbitrary JavaScript harmless. Code can consume resources and may initiate network activity allowed to the frame. This version is a local/private workspace for code the user chooses to run, not a multi-tenant untrusted-code service.

An iframe is not guaranteed to run on a separate operating-system thread. A synchronous infinite loop can prevent the parent's recovery timer from running promptly in some browser process arrangements. Source-length checks and timeouts are practical limits, not proof of CPU confinement. A future public snippet service would need a stronger isolation design and explicit threat model before claiming safe execution of hostile programs.

## Runtime lifecycle

The browser engine is initialized once per frame. `initStrudel` supplies the actual transpiler, synth registration, evaluator and scheduler. strudelgedudel prepends its extension definitions to each evaluated program and retains the returned REPL instance for state inspection and transport control.

Evaluation is explicit. Editing or loading a project does not itself execute its JavaScript. Play evaluates with playback enabled; inspection evaluates without starting playback and queries the returned Pattern. This distinction is visible in the UI. Evaluation still executes JavaScript, even when audio playback is disabled, so “Inspect” must not be described as static parsing.

The interpreter catches some failures itself. The adapter therefore reports `onEvalError`/REPL state rather than assuming that a resolved evaluation promise proves success. It also checks that a usable pattern was returned. Syntax errors, missing functions, initialization failures and asynchronous audio failures should produce actionable state instead of a permanently active play indicator.

The host waits up to 45 seconds for startup and 12 seconds for an evaluation. Startup failure releases queued playback and lets Play or Inspect start a fresh frame. Stop during evaluation also replaces the frame. The source remains in the host editor.

Those timers depend on event delivery. [Program preparation](../src/lib/engine-program.ts) also checks explicit JavaScript loop bodies in the evaluated copy. A budget of 500 ms or two million entries resets when a timer can run. Mixer and loop insertions map back to editor offsets. Long intentional loops may be stopped. Blocking operations, recursion, generated code, worklet bodies and code that swallows errors can evade these checks. Execute trusted code only.

Stop invalidates the current request number. If evaluation is still pending, Stop replaces the frame so an older asynchronous continuation cannot later restart sound. A newer evaluation arriving during a pending one also replaces the frame and queues the newest action until the replacement engine is ready. Frame identity, channel nonce and request IDs together distinguish current results from obsolete ones.

Playback and inspection accept up to 60,000 characters. Draft recovery and snapshots preserve longer source. Display data is capped at 512 haps. A full query still runs before slicing. Future engine budgets should separately address query duration, event generation and audio polyphony.

## Timing and event inspection

The event visualization uses the returned Pattern's `queryArc`, with the scheduler's cycles-per-second value included in query controls when needed. It shows a selected musical-time window, not a reconstruction of source syntax. Timing values are converted from fractions to numbers only for the data boundary and display.

The current message format carries each event's visible `part` span, onset status and control values. A future detailed view can also expose `whole` when available. Continuous patterns may lack a whole event span, so a renderer must handle that case without treating it as corrupt data. Haps intersecting the query window can be fragments of events that began earlier.

The grid explains rhythm and control values. It is not an audio waveform, spectrum, exact effect tail display, or proof of what was heard from the speakers. Ties, legato, release and samples can extend or shorten audible output relative to structural events. The app should label truncation when its display cap is reached.

Transport rendering is subordinate to Strudel's scheduler. Visual animation must never drive sound timing. Upstream supports replacing a running pattern, but strudelgedudel's initial evaluation path stops and restarts playback for a predictable lesson and inspection origin. UI state tracks the engine's acknowledged state rather than predicting success from a click.

### Live section switching

[The launcher](../src/ui/section-launch.ts) derives a shared list from the current source or the bundled section metadata. It accepts known whole-bar arrangements and attached takes with up to 64 segments on the 1/64-cycle grid. The latter can begin between bars after a region edit. The scheduler clock remains monotonic. Each [move](../src/lib/section-clock.ts) maps that clock to song time by an offset. Looping advances the offset at each wrap. A queued move can be changed until the scheduler has queried across its boundary. The last query end covers rests as well as notes.

Only the live scheduler goes through the mapping. A request crossing a launch or wrap is split at that edge. Each piece runs against the original pattern, with its controls and fractional endpoints preserved. Mapping both whole and part back to the original clock preserves onset checks. The host sees the new bar when its audio is due. Inspection, render and the isolated preview retain their original coordinates. A new play clears the mapping. Apply releases the loop and clears any still-cancellable jump.

### Editable performances

The [recorder](../src/ui/takes.ts) snapshots the draft, tempo and active mix at the start. The [dock](../src/ui/take-dock.ts), Parts and controller bindings share one path for effect values. A source change or new evaluation finalizes the current take before switching contexts. Recording has no microphone permission or audio buffer.

| Stage | Invariant |
| --- | --- |
| Schedule | The [live mixer](../src/lib/take-live.ts) receives writes for the active engine request. It rounds the scheduler's exclusive query end up to a 1/64-cycle tick and acknowledges that position. It keeps only the current and pending states. The per-part tag travels on the Strudel event context. |
| Capture | The [capture clock](../src/lib/take-capture.ts) uses elapsed cycles for recording and adds the audible offset to locate the source. A new audible boundary establishes a section row. Natural section crossings, wraps and returns follow the same rule. A queued jump that is cancelled leaves no trace. The last write to a destination on one tick wins. Finish closes on a beat and drops still-pending writes. |
| Edit | The [timeline](../src/ui/take-editor.ts) edits a copy and keeps 32 undo steps. One pointer drag commits once. A move onto an occupied point is rejected. Preview runs the same attached source as playback. Sending it checks the draft again and uses the normal reversible load. |
| Persist | [Rows](../src/lib/take.ts) use one-based beats for both timeline and source positions. A mix is a complete mute and solo snapshot. A control contains a voice ID, key and value, with null returning to the pattern. Parsing uses JSON, validation and bounds checks. Code retains its original line offsets above the table. [Recent takes](../src/lib/take-store.ts) keep source and BPM independently. A failed store leaves a session copy and a warning. |
| Replay | [The pattern adapter](../src/lib/take-pattern.ts) splits arbitrary queries across source jumps and the take end. Each hit retains its whole and partial span. The most recent mix and per-voice settings are found by binary search at the note onset. A seek therefore works without replaying prior gestures. The normal live section clock can still wrap the resulting pattern. |
| Export | Preview, inspection and offline audio share the replay transformation. [Standalone export](../src/lib/take-portable.ts) emits the same function and voice tagging code with Strudel's `all()`. The normal project and registry store the editable source table. WAV length allows multiples of 1/64 cycle. |

Recording follows the app's four-beat cycle. There is one attached take per draft. A part rename can invalidate stored voice IDs. Playback and export report missing references so the user can reassign or remove those events. Gestures affect future note onsets. Existing audio tails can continue.

### Overdubs and automation ranges

An attached take becomes the immutable input to [a pass](../src/lib/overdub.ts). Punching into a playing take subtracts the current lap's origin. Passes stop at the existing end. Pending gestures after the playhead are excluded. An early Finish restores any held controls and mix at the next tick. A pass that exceeds the editor or event limit keeps a fitting prefix and warns the user.

The [overdub player](../src/lib/overdub-player.ts) routes the previous take's sections through the live launch clock. The outer query applies automation and mix at elapsed take time. A jump changes the source position while an untouched control keeps following its original timeline. If the mix or a gesture changed, the next scheduler query rebuilds the affected score once, including all pending changes. The final pass flattens section moves back to source offsets, avoiding nested take tables.

The merger tracks the original value and the manual override independently for every voice and parameter. Resume restores the original value at that tick. A mix carries the set of touched voice IDs until Resume mix. The saved take uses ordinary control events and complete mix snapshots. [Gesture tools](../src/lib/take-automation.ts) edit only an interval on one control and part. Original resets divide intervals. A range operation is a single undo entry.

### Punch regions and alternatives

[The region control](../src/ui/take-region.ts) translates the one-based beat fields and ruler into a half-open interval of take cycles. A one-cycle lead-in starts at `from − 1`. [The query wrapper](../src/lib/punch-playback.ts) clips each scheduler request to nonnegative take time and the first excluded instant. It moves event spans back to the scheduler’s time axis. A delayed host repaint cannot add a note at Out. Controls touched during lead-in are queued for In. Early Finish discards future gestures.

The editor holds a working copy. A punch stages it for playback while the draft remains intact. A completed pass saves independently. The six-slot shelf accepts optional names and region bounds with old entries still readable. [Alternatives](../src/lib/take-store.ts) require identical underlying source and duration, skip duplicates and contribute event data only. The current edit supplies tempo.

[The region merger](../src/lib/take-comp.ts) reconstructs the incoming state at In and the prior version’s state at Out. It handles a control held across either edge, a release back to Code, a full mix snapshot and the source phase inside a section. Unselected lanes stay intact. The same operation provides the preview and a single undoable replacement. A preview slice keeps absolute section offsets. A linked preview uses the matching A–B phase once, while an unlinked preview can repeat freely.

### Reference timing

The [reference link](../src/lib/reference-sync.ts) runs in the host. A valid decoded loop supplies the engine with cycles per second from `beats × speed / (4 × (B − A))`. The interpreter sends the projected presentation time of cycle zero after the first scheduler tick. Both contexts use their own output timestamps relative to a shared performance time origin. A stale wall timestamp can shift an entire pass. When the device provides latency estimates, [the clock reader](../src/lib/live.ts) uses them to estimate presentation during that gap. The visible window requests playhead updates while playing so the engine frame's timer throttling during silence does not stall the display. The [decoded player](../src/lib/recording.ts) schedules one looping buffer, applies a signed offset, and skips to the correct phase if preparation finished late. Stretching compensates for rounding to a whole output frame. A session token prevents cancelled starts from reviving a stopped link.

During linked playback the engine sends a cycle-zero estimate about every 90 ms. [Calibration](../src/lib/clock-follow.ts) projects each estimate onto the deck’s clock. It takes the median of five readings, requires three to agree within 6 ms and ignores errors within 1.5 ms. A temporary rate change of at most 0.5% returns to nominal after 250 ms on the audio thread. The playhead integrates these changes. The signed user offset stays in the target. Restarting creates a fresh calibration.

[Beat fitting](../src/lib/reference-fit.ts) handles variation in the recording itself. It compares short energy rises on the first two channels inside the circular A–B window. The search radius is 22% of a beat, capped at 130 ms. At least three clear attacks and 70% coverage are required. The fitter interpolates at most two missing beats in a row and rejects adjacent timing changes over a quarter of a beat. Shifts under 2 ms leave the loop alone. Each accepted interval is stretched to its share of the original beat count. The waveform maps output time back to the input frames. Fitting is optional and bounded to 60 seconds and a 64 MiB buffer budget.

Linked Code playback and take preview use the practice rate. The saved take retains the original tempo. The optional `// @project-tempo` line before the table tells the app to restore project BPM after evaluation, including during rendering. Standalone export sets the same tempo after source setup. Removing the take removes the marker. Audio data and file paths stay out of engine messages and take storage. Reference sync is session-only. Streaming files retain manual playback.

## Transcription and recovery

[Reference audio](../src/ui/reference.ts) stages a selected local file before disposing of the previous one. [Waveform navigation](../src/ui/waveform.ts) maps between recording time, sample frames and canvas pixels. Peak summaries cover all channels. The playhead updates separately from the graph. [The player](../src/lib/recording.ts) uses a looping buffer source on the audio thread or a clearly labelled streaming fallback. A generation counter invalidates pending work when the user pauses, seeks or changes the playback configuration.

[Project files](../src/ui/project-files.ts) owns the previous in-memory document and immediate draft save. A second store keeps [local revisions](../src/lib/history.ts) in IndexedDB. It writes one metadata index and separate serialized projects in the same transaction. The renderer freezes the outgoing state before a load can change mutable objects. The history dialog reads one full revision at a time. Restore follows the same explicit document transition as import, including Stop and Undo. See [the review](REVIEW-0.19.md) for timing, retention and failure cases.

## Song project and persistence

`src/lib/song.ts` owns the composition model, import normalization, source generation and the related helper functions. The persisted format has an explicit version and consists of data. Project import validates expected shapes and applies bounded defaults before the UI consumes it. It does not evaluate imported pattern strings.

### Source editing and visual Arrangement

Code owns a string. The visual Arrangement owns structured data. It accepts explicit pitch patterns, a restricted synth list, gain, pan, routing, mute and solo. [The compiler](../src/lib/song.ts) produces a declaration per included voice and ordered section pairs for `arrange`. Names and patterns are encoded separately from executable syntax. Previews leave the document intact. Sending to Code is an explicit load with Undo. No reverse import of arbitrary JavaScript into the visual model is attempted.

[Parts](../src/lib/part-edits.ts) and [Sections](../src/lib/song-form.ts) work directly on Code. Both use Acorn to identify safe source ranges. Commenting a voice retains its expression in a reversible marker with a silent placeholder. Shared dependencies and unknown routing can require hand edits. [Parameter controls](../src/lib/part-controls.ts) edit numeric literals and supported wave or step expressions on the outer method chain. The editor compares the current source, applies the change set as a unit and synchronizes splits. These operations never need to evaluate the draft. The session mixer changes future queries in the running engine independently.

[Automation](../src/lib/automation.ts) uses a small grammar for signal names, numeric sequences, range and speed. It declines shadowed names, unsupported expressions and embedded comments. [The dialog](../src/ui/automation.ts) stages changes in memory. An explicit audition evaluates a temporary edited string. Only Apply or Remove commits text. The graph cursor follows transport sixteenths and hides for periods below a quarter cycle. The optional [source review](../src/ui/edit-preview.ts) renders text from validated edit plans and checks the draft again on confirmation.

### Outputs

| Output | Contents |
| --- | --- |
| Project JSON | Editable project state and typed notes |
| Saved songs JSON | Named versions independent of the current project |
| Native `.strudel` | Portable text from the current draft with tempo and needed helpers |
| WAV | A selected range of scheduled audio from the trusted draft |

[Export WAV](../src/ui/export-wav.ts) starts another isolated frame with a separate channel. [Range rendering](../src/lib/render-audio.ts) evaluates Code there, selects note onsets, initializes SuperDough on an offline context and renders two channels. [The encoder](../src/lib/wav.ts) caps duration and uses a common scale for peaks above full scale. Only the result buffer crosses back to the host. Discarding the entire frame on completion, cancellation or error avoids changing the live engine's audio context. The six-minute and 12,000-onset limits constrain each pass. For stems the host evaluates the same source with a different temporary set of muted voices in each fresh frame. [The ZIP writer](../src/lib/stem-zip.ts) adds aligned PCM files and a central directory with checksums. The batch limit is 16 voices and 256 MiB of WAV data. These limits cannot bound the cost of arbitrary JavaScript or a large query before the events return.

Source export can include the portable helper definitions. A custom program may depend on external samples or devices that stay separate.

Pattern export and official-editor handoff prepend the selected tempo before the source. User tempo calls can override that default. Snapshots save editor text and tempo as separate fields. Older snapshots retain their original tempo instructions. See [the project model](../src/lib/project.ts) and [the lifecycle guide](../LEARNING.md).

Local persistence is scoped to this app's browser origin. A JSON export is a useful portable backup. Reference audio uses a user-selected local file and an object URL; project metadata cannot embed a durable pointer to an arbitrary file on another machine. Object URLs must be released when the reference is replaced or the UI is disposed.

## Extension contract

strudelgedudel adds compositional helpers through Strudel's registration API rather than changing the upstream parser. The first extension set is:

| Name | Role |
| --- | --- |
| `atlasEuclid` | A chainable Euclidean rhythm convenience method |
| `atlasGhost` | A chainable way to add quieter displaced events |
| `atlasDust` | A chainable short filtered pink-noise percussion recipe |
| `atlasScene` | A standalone scene-composition helper |
| `atlasArrange` | A standalone arrangement helper |

The source and tests are authoritative for exact signatures and parameter bounds. These names are intentionally separate from native Strudel vocabulary. Catalog labels must say when an example requires strudelgedudel. Portable exports use expanded native operations where the arranger generates them.

Registration occurs against the engine's own Pattern constructor. Mixing a separately bundled core instance with the engine instance can produce confusing prototype and registration behavior, so the integration should import and register coherently within the engine build. Tests should use the same version family as production.

The Node test harness resolves `@kabelsalat/web` to its ESM entry with `registerHooks`, matching the bundler's intended entry. This addresses the upstream package's separate `main` and `module` entry behavior without editing installed dependencies.

Useful extension tests inspect event semantics: onset positions, count, offsets, gains, spans and preservation of source patterns. A test that only checks the generated string repeats the implementation. Musical listening remains a separate acceptance check from event correctness.

## Audio and dependency policy

Initial examples favor oscillator and noise synthesis. This keeps the first-run path independent of external sample maps and makes errors easier to diagnose. The engine is pinned at `@strudel/web@1.3.0`; associated core packages are `1.2.6`, matching the published dependency graph.

Network-loaded samples are an advanced user-code capability rather than a promised built-in asset library. Future sample support should expose loading and failure state, asset provenance, license, source URL and cache behavior. It should avoid presenting strudel.cc's preloaded banks as if they are automatically available in this custom runtime.

The host and engine build separately, but their versions travel in one application release. Updating Strudel requires checking the catalog examples, extensions, event snapshots and browser audio flow together. Package resolution success does not prove behavioral compatibility.

## Accessibility and recovery design

Playback starts only from an intentional action. Play, Stop and engine recovery stay reachable by keyboard. Search, examples, lesson navigation, file selection and arrangement controls need visible labels and focus states. Editing errors should keep the source intact. Local save failures should surface rather than appearing as successful persistence.

The timeline is a visual aid with equivalent textual event information. Color should indicate grouping without being the only carrier of meaning. Narrow screens need a usable editor and transport before secondary documentation panels. Reduced motion can suppress decorative movement without disabling musical timing.

## Verification layers

| Layer | What it can establish | What it cannot establish |
| --- | --- | --- |
| Type check and production build | Source compatibility and bundle creation | Audible output or browser behavior |
| Composition unit tests | Normalization, arranging semantics, export behavior | Whether a song is musically satisfying |
| Real Pattern queries | Interpreter/event semantics for tested examples | Audio rendering, physical device output |
| Browser interaction | UI flow, frame messaging, errors, persistence, audio-context state | Listener perception or all browsers/devices |
| Recorded performance | [Punch and comparison](../scripts/check-punch.mjs), [overdub and sync](../scripts/check-overdub.mjs), [packaged capture and export](../scripts/check-takes.mjs), [MIDI and gamepad simulation](../scripts/check-controllers.mjs), [WAV samples and duration](../scripts/check-wav.mjs) | Physical controller or sound-card latency, acoustic output and listener judgement |
| Human listening | Audible behavior on the tested setup | Universal timing/performance guarantees |
| Remote repository verification | Repository identity, source revision and visibility | Passing builds and correct release contents |

The public repository distributes desktop releases. Check both platforms, the release target and the asset digests before marking the version latest. Package availability and human listening checks are separate evidence.

## Future integration order

1. Broaden lesson and runtime compatibility tests before increasing optional runtime surface.
2. Add sample loading with asset provenance and explicit failures.
3. Add richer code editing and source-location feedback if it improves learning enough to justify editor weight.
4. Measure longer offline passes and shared effects before extending the stem or memory budgets.
5. Add MIDI and OSC as separately testable adapters with actual device/bridge checks.
6. Add Hydra, Xen and Csound as opt-in labs with their experimental boundaries visible.
7. Consider transcription assistance only after defining its privacy, model, cost and quality contract.

These are design opportunities, not an implied backlog already completed. The extension-friendly architecture keeps them possible while making the initial learning and composition path useful on its own.
