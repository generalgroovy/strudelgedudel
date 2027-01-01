# strudelgedudel desktop handoff

The public source repository is [generalgroovy/strudelgedudel](https://github.com/generalgroovy/strudelgedudel). The app runs in its own Electron window on Windows and Linux. It serves bundled assets over an internal application protocol. The installed executable launches directly from the shortcut.

## Current source (0.24.0)

Start with [the first song workflow](README.md#make-a-first-song), [record a region](README.md#record-a-region), [compare takes](README.md#compare-takes) and [fit uneven beats](README.md#fit-uneven-beats). See [the implementation walkthrough](LEARNING.md#punch-and-compare-a-passage), [design and verification](docs/REVIEW-0.24.md) and [the DAW and IDE comparison](docs/REVIEW-0.21.md).

**Record and finish** with ● or Ctrl+Shift+R. The transient strip lives in `src/ui/take-dock.ts`. Preserve the source snapshot, tempo, initial mutes and solos. Record the audible section boundary, including returns and loop wraps. A cancelled cue must never produce a row. `src/lib/take-live.ts` timestamps the next writable mix or control state. `src/lib/take-capture.ts` converts those acknowledgements and playback positions to elapsed cycles.

**Edit take** works on a copy. Tools → Takes keeps the six most recent takes locally. Send to Code loads an editable table at the end of the source. Code → Sections → Edit take opens the attached version. Detach removes only the performance and is undoable. Keep voice IDs stable. Never overwrite unreadable take storage.

**Overdub** automatically uses the attached take. Keep its original length, limit a pass to the current lap, and merge by part and control. Preserve the difference between source section time and take time. `src/lib/overdub-player.ts` routes sections before applying the mix and controls. `src/lib/overdub.ts` returns the earlier lane to its current value on Resume or after an early finish. A pass stays separate until Send to Code. `src/lib/take-automation.ts` shapes a bounded gesture between points. Preserve reset boundaries and one undo per edit.

**Record region** starts one bar early. Keep the In boundary inclusive and Out exclusive in both the scheduler and captured events. The reference wraps during any count-in before beat one. The take stays silent there. Preserve the starting version on the shelf, including imported takes. Compare only takes with matching source and length. Use `src/lib/take-comp.ts` for preview and application. A replacement must restore the original state at Out, including resets, full mixes and section phase. Keep the existing take format and local storage key.

**Sync to Code** uses a decoded A–B loop. `src/lib/reference-sync.ts` derives the recording BPM from the unscaled duration. Send the playback rate in cycles per second to the engine. Receive the absolute presentation time of cycle zero and schedule on the reference deck's own clock. Never send the audio or filenames to the engine. Stop both transports on changes to timing and invalidate pending starts. Keep the project tempo marker on a linked take so a conflicting source tempo cannot change replay. Detach restores the original source.

**Clock calibration** uses absolute cycle-zero estimates and short rate corrections on the reference. Keep Offset independent. **Fit beats** adjusts local playback only when explicitly selected. Keep original sample positions for waveform navigation and the duration of A–B for tempo. Exercise missing, ambiguous and stereo attacks, late callbacks and changed loop settings. See [the timing design](docs/ARCHITECTURE.md#reference-timing).

**Replay and export** share `src/lib/take-pattern.ts`. Keep the query transform self-contained because `src/lib/take-portable.ts` emits it for standalone Strudel. The packaged test compares events after bundling. Code, project JSON and registry versions retain the editable table. A WAV export uses the take duration by default. Fractional bars use 1/64-cycle units. Keep the existing six-minute memory bound.

**Code → Parts** has reversible comment, restore, duplicate, removal, numeric controls and Automation. Ctrl+. opens the current voice. Ctrl+Shift+/ toggles its comment. Keep the silent placeholder and stored expression together. `src/lib/part-controls.ts` binds controls by source position. `src/lib/automation.ts` recognizes six signals and numeric steps. Custom expressions stay in Code. The modal auditions a temporary song and writes one undoable change when committed.

**Code → Sections** reads `arrange` and recognized loops in `src/lib/song-form.ts`. Preserve comments, templates and nontrivial effects. Review edits is an opt-in diff for part and section operations. Apply only against the original draft. Test undo in a split.

**Section launches** share settings between Code and Player. `src/ui/section-launch.ts` sends timing alone. `src/lib/section-clock.ts` maps scheduler arcs across jumps and wraps. Keep live queries distinct from inspection and export. The earliest change is limited by the last query end, including rests. Advance the display using device time. Ctrl+Shift+Enter retains the clock and releases looping. Ctrl+Enter starts over.

**Tools → Arrangement** edits a separate model. `src/ui/arrangement.ts` displays a voice-by-section matrix, timeline and inspector. `src/lib/song.ts` owns normalization, edits and compilation. Keep old projects readable with centered pan and inactive solo. Its mix affects the emitted source. Send to Code is an explicit load.

**Tools → Export WAV** creates a second engine frame with its own channel. `src/lib/render-audio.ts` only changes audio context there. `src/lib/wav.ts` handles bounds and encoding. The render runs trusted code and accepts onsets inside the requested range. ZIP export gates each voice in a separate pass and writes aligned files with `src/lib/stem-zip.ts`. Retain the duration, event and timeout guards. See the [limits and opportunities](docs/REVIEW-0.21.md#remaining-limitations-and-next-work).

### Preserved workflows

Ctrl+K includes Parts, Edit part at cursor, Sections, Add parts, Reset mix, Export WAV and Inspect events. Page Up and Page Down navigate batches. Hold Ctrl to cycle categories without clearing the search.

**Learn → Try** mounts one temporary CodeMirror editor per Learn pane. Edits survive reader redraws in that pane. Only explicit Load changes the project. Keep preview diagnostics separate from Code.

**Transcribe** stages local audio and keeps filenames and buffers out of project storage. The waveform uses a multilevel peak cache. Dragging commits A–B on release. The bracket keys move one passage, and Shift+Up/Down in either field trims a decoded frame. `src/lib/recording.ts` owns the audio clock and streaming fallback. `src/lib/stretch.ts` time-stretches one bounded selection. Keep the display in source seconds and route beat-count and tap estimates through `changeTempo` so linked models and Undo stay synchronized.

**Recovery** lives in `src/lib/project.ts`. Preserve the legacy storage keys. The playback cap is independent of draft storage. Snapshots keep tempo separately and old prefixes remain intact. Undo restores the previous full project after import. A failed read protects the raw document. A failed write must remain visible until saved. Project and registry exports stay separate.

**History** is available from Tools, Code and Ctrl+K. Keep `src/ui/project-files.ts` as the entry point for project-level transitions. Checkpoint before replacing mutable project data. The separate IndexedDB archive is limited to 40 revisions and 32 MiB of serialized projects. A failed draft write accelerates the separate recovery save. Restore is explicit. Do not copy the registry, preferences, files or generated recording metadata into history.

**Engine recovery** adds loop checkpoints in the evaluation copy via `src/lib/engine-program.ts`. Preserve the source map through the mix wrapper. The budget catches common non-yielding loops. It cannot interrupt arbitrary blocking JavaScript.

**Code → Parts** opens a mixer per pane with shared, session-only switches. `src/lib/parts.ts` reads output expressions with Acorn and plans insertions for a single CodeMirror undo step. The part picker reuses the New song generators. Adding parts leaves tempo, existing text and starter preferences intact. Custom expressions can remain a single lane.

`src/lib/mix.ts` wraps recognized pattern outputs in the evaluation copy and translates mini-notation offsets back to the draft. The engine applies mute and solo on subsequent pattern queries. Switching the mix never evaluates edits. Scheduled notes and effect tails can finish. Loading a draft clears the mix, and lesson previews bypass it. Keep this separate from source-level routing and saved songs.

Ctrl+K searches tools, lessons, saved songs, functions and runtime names. Ctrl+Shift+K jumps to a name in the draft. Preview uses the shared transport and keeps the draft intact. Tools → Workspace saves theme, density and code size. See the [design prompt](docs/STUDIO-BRIEF.md) and [research and runtime analysis](docs/WORKBENCH-RESEARCH.md).

Tools → Language reads descriptors from the running Strudel engine. The Vite plugins in `scripts/language-notes.ts` and `scripts/language-source.ts` build separate offline resources for documentation and implementation. The source index includes aliases, generator registrations, the mini-notation grammar and SuperDough. Some entries share a definition or lack individual parameter notes. In Code, a slider edits a supported numeric literal. Inspect events shows up to 512 events across the first four cycles. Editing the draft disables old source jumps.

**Ctrl+N**, Songs → New song, the navigator and the desktop File menu open `src/ui/new-song.ts`. On creation it remembers parts, rhythm, form and BPM under `strudelgedudel-new-song`. The generator in `src/lib/new-song.ts` emits only selected parts, with a choice of loop, 28-bar song, live layers or a blank editor. Open full example keeps the original tutorial in `songs/new-song.strudel` accessible at 120 BPM. The draft, default song and saved songs remain separate. Autosave still takes priority at launch.

Local input transactions in `src/ui/editor.ts` scroll the active caret into view. Shared changes have no input annotation. CodeMirror uses the bottom panel rectangle to calculate scroll margins, so the empty function-help wrapper must keep its position at zero height in `src/reference.css`.

`src/lib/format-code.ts` formats whitespace through the CodeMirror syntax tree. Ctrl+F formats the selection or opens Find at a single cursor. Ctrl+Shift+F and Format can format the complete draft. Formatting settings control call grouping, indent width and chain depth by function type. The operation preserves literal and comment contents and uses one undo transaction.

Code offers Split right and Split below in the pane header. Split editors start at the same source location and then scroll separately. Follow playback saves per pane, and new splits open with it off. Edits still synchronize through the single project draft. Functions and the cheat sheets use a Notes toggle before each title. Argument proposals cover sound names, declared sample names, pitches, scales, chords and common effect values. F12 opens a function reference beside Code when the cursor is on a documented Strudel call.

Tools → Controllers has a monitor and learnable transport, section, take and tempo assignments. `src/lib/controllers.ts` decodes MIDI notes, continuous CC values and X1 Mk1 reports. `src/ui/controllers.ts` handles Gamepad, Web MIDI and WebUSB in the studio window. The desktop permission handlers limit controller access to that window. The packaged test uses simulated gamepad, MIDI and X1 events to exercise learning and dispatch. Physical device checks depend on connection, driver mode and a control event. Take slider calibration is stored per learned control. Test both endpoints, reversal and reset.

Run `npm ci`, `npm test` (470 checks), `npm run desktop:package`, `node scripts/check-desktop.mjs`, then `node scripts/test-player.mjs` on Node 24. [Take checks](scripts/check-takes.mjs) exercise real scheduler events and exported code. [Overdub checks](scripts/check-overdub.mjs) cover independent parts, editing, reference speed and tempo restoration. [Punch checks](scripts/check-punch.mjs) cover region recording, alternatives, a fitted loop and calibration messages. [Controller checks](scripts/check-controllers.mjs) use simulated input. The final project test intentionally corrupts a disposable profile. Preserve its position at the end. Use normal audio scheduling for playback tests. See [verification](docs/REVIEW-0.24.md#verification) for the scope of the checks.

The window uses one toolbar. In Code, By use preserves the grouped suggestions and A–Z alphabetizes the same contextual choices. Suggestion order saves locally for all Code panes. Development and Performance modes remain per pane. The existing editor stays mounted on a mode change, so source, history and playback survive. src/lib/editor-semantics.ts infers roles from the JavaScript tree. Completion groups and semantic colors use the existing function catalog. The stage in src/ui/performance.ts draws timed Strudel events and respects reduced motion.

Learn opens on a fresh profile. Its chapter picker groups Start, Build, Master and Reference. The course in src/data/lessons.ts and src/data/course.ts has 66 offline examples and three recipes for external setups. The catalog suite evaluates playable examples using the pinned REPL. Learn scrolls the lesson content independently from the chapter list and selectors. In narrow panes, Chapter and Section stay above the scroller. Functions shares the fixed-filter layout and groups commands in a right-hand column. Load opens a lesson in Code. Load ▶ also plays it. Arrange track uses the active loop voices to build an editable intro, full section, breakdown and return while retaining the loop model. Transcribe opens local reference audio beside Code. Experiment opens the loop grid. See [technical breakdown](docs/TECHNICAL-OVERVIEW.md). The transcription pane lives in `src/ui/reference.ts`. The top bar is the single entry point for saving a named song. The installation and release history below describes 0.8.0 and earlier.

## Continue on Linux

For an existing clone, run `git remote set-url origin https://github.com/generalgroovy/strudelgedudel.git` before pulling. The repository was renamed in place.

With Node 24 and a graphical desktop, run these commands in the checkout.

    npm run desktop:install
    npm test
    codex "$(cat CONTINUE_PROMPT.md)"

Open **strudelgedudel** from the desktop or Applications. A fresh profile opens Learn. Experiment opens a stopped two-hit loop at 120 BPM. Code opens the editor beside the active tool. Press **Play** and click the suggested snare pad. Existing profiles keep their draft, tempo and layout. Open **Songs → Breakbeat 199 → Load full song**, then **Tools → Player** for the eight-section 199 BPM arrangement. Choose **Play drum loop** for immediate percussion and **Play full song** to return.

The earlier browser workspace has its own storage. Use the project and registry JSON exports to transfer user work. Avoid importing or altering a browser profile. The original private [source repository](https://github.com/generalgroovy/strudel-atlas) remains provenance. Push continuation changes to this handoff repository.

## Configurable loops (0.8.0)

Jam supports 4–512 beats, 1/2/4 drum steps per beat, repeat/empty growth, copy/paste/clear of the shown range, C1–B7 melody pitches and per-voice volume. The overview shows the complete loop, with bounded editing windows and Auto/4/8/16-beat zoom. Follow advances with the real scheduler but pauses while the pane owns keyboard focus. Each split persists its own view in layout data.

The loop model stores `beats`, `storedBeats` and `stepsPerBeat`. Shortening limits playback without deleting the stored tail. Grid changes resample the stored data; decreasing precision rounds hits and Undo restores the previous model. Compilation uses `.slow(beats / 4)` to preserve beat duration. Legacy four-beat source remains unchanged at default controls, retaining saved-loop linkage. Source stays below the existing 60,000-character bound even at the densest supported length.

`tests/loop.test.ts` checks late events, odd lengths, loop wrap, storage/registry recovery, grid quantization, copy/paste and levels against the interpreter. `scripts/check-loop-length.mjs` exercises the actual desktop controls and narrow-pane scaling. The engine protocol still uses four beats per Strudel cycle; the UI converts absolute cycles into positions within the configured loop.

## Jam and Rework (0.7.0)

Jam shows the drum grid, four melody beats, instrument, mute buttons, groove presets, variation, reverb and echo together. Rework captures a saved song or the current draft, changes rhythm speed/pitch/tone/space/echo, compares original and version, and resets changes. Play, BPM, Undo and Save version stay in the toolbar; the other tools are under More. Save version appends a named song without leaving the current tool.

`src/lib/rework.ts` inserts a final `all()` transform while preserving the last expression and multiple `$:` voices. Tempo overrides are inserted at the same point. Generated code is portable Strudel. Rework state travels with project v1; old projects and saved loop metadata remain compatible. Undo restores code, tempo, loop and Rework state. The current implementation keeps one control/load Undo step; CodeMirror retains its own edit history. Reference audio remains manual, local and singleton.

`tests/rework.test.ts` verifies real interpreter events, source marks, effect precedence, tempo, import bounds, grooves and mute behavior. `scripts/check-rework.mjs` covers the packaged UI. The existing editor, learning, player and profile tests use `scripts/studio-navigation.mjs` to reach tools through More.

## Player and navigation update

**Learning** combines both cheat sheets and all lessons in one scrollable page with a chapter index and search. **Functions** shows full references inline. Star buttons and Favorites filters work in both tools. Favorites save with project v1, and each split retains its own search, filter and scroll. Previous sheet panes migrate to the corresponding Learning chapter. Browsing keeps the shared draft, and examples use explicit load and Undo.

**Suggest code** and **Ctrl+Space** offer Strudel functions, pattern methods, local names, named object properties and editable music snippets. String proposals offer pitches in `note` and bundled sounds in `s` or `sound`. Hover displays the reference, and the parameter strip follows the current call. **F12** jumps to a local declaration, **Alt+Left** returns, and **Ctrl+D** adds the next occurrence to a selection. Fold gutter arrows work on multiline calls as well as JavaScript blocks. Each editor owns its cursor, assistance and folds.

**Code** wraps selected regions, selects quoted phrases on double-click, and offers Find/replace and Go to line. **Play** and **Inspect** deliver diagnostics for the submitted revision to every Code pane. JavaScript offsets, mini-notation groups and unambiguous unknown names can be underlined. Failures without a source position retain their inline message. Track basics and effects are available offline in **Learning**. Each effects example alternates a plain bass bar with its processed counterpart.

**Jam** keeps controls linked to matching generated source. Hand editing detaches the controls. Loading a loop is explicit and reversible. Project and song JSON preserve the grid and sound settings.

Songs, Learning and Functions share the companion pane beside Code. Browsing retains the draft. Each tool remembers its search within the pane. Explicit splits open another tool. Playback, BPM, Undo and Save version stay in the top toolbar, and Apply edits appears when the draft differs from the playing source. Workspace contains the layout and project controls. The versioned installer updates the existing shortcut.

## Desktop implementation

- Windows v0.8.0 passed 220 Node tests, the production build, full packaged UI suite (including 4–512-beat edits, true late-beat/wrap highlighting, copy/paste, volume, narrow-pane scaling and restart), and shortcut migration/reinstall checks on 2026-11-24. Wide and narrow screenshots were inspected.

- Windows v0.7.0 passed 213 Node tests, the production build, the full packaged player/editor/learning/Jam/Rework suite, and shortcut migration/reinstall checks on 2026-11-24. README screenshots were inspected from the packaged app. The suite uses temporary profiles and checks legacy profile recovery; physical speaker quality was not assessed.

- Windows v0.6.0 passed 207 Node tests and the packaged desktop suite. Reading checks cover all chapters, favorites across split panes and restart, project import, previous sheet layouts, draft recovery and navigation in a 760-pixel window.
- Windows v0.5.1 passed all 204 Node tests and the packaged UI and shortcut suites. Opening the new installed executable restored the existing handwritten draft. The [verification record](docs/VERIFICATION.md) covers the shortcut and project upgrade checks.
- Existing desktop profiles use their original directory and `atlas://studio` storage origin. New installations use a `strudelgedudel` profile. Keep the v1 storage keys, registry JSON format, and callable `atlas*` helpers compatible with exported projects.
- `desktop/main.cjs` and `desktop/preload.cjs` provide the window, native menus, local asset protocol and user-selected external documentation links. The renderer has context isolation and no Node integration.
- `src/engine.ts` observes the actual Strudel scheduler. It sends bounded event spans and source locations for the current evaluation. `src/lib/live.ts` aligns them with the audio output clock. `src/ui/editor.ts` and `src/ui/player.ts` present the same event stream in every visible split.
- `scripts/package-desktop.mjs` stages the renderer and native shell in an Electron archive. `scripts/install-desktop.mjs` installs a versioned application and migrates the previous shortcut. `scripts/archive-desktop.mjs` creates portable archives and a Debian package.
- `scripts/test-player.mjs` drives the actual packaged executable with its sandbox enabled and a temporary profile. `scripts/check-desktop.mjs` exercises shortcut creation and reinstall. On Debian or Ubuntu CI, the package is installed before the graphical smoke test.
- Play and Inspect execute entered JavaScript in an opaque-origin frame. The studio profile holds projects, registry and layout. External sample URLs and the optional official REPL require network access.

## Architecture and file map

| Area | Files and purpose |
| --- | --- |
| Host UI and persistence | `src/main.ts`, `src/ui/views.ts`, `src/style.css` |
| Jam | `src/lib/loop.ts` compiles the controls to Strudel. `src/ui/loop.ts` shows suggested hits and marks actual playback. |
| Split-pane structure | `src/lib/workspace.ts`: bounded binary layout tree, selections, sizing, presets |
| Audio boundary | `src/lib/audio.ts`: host/frame protocol; `src/engine.ts`: real Strudel evaluation and transport |
| Song builder | `src/lib/song.ts`: bounded import normalization, voice/section routing, native source generation |
| Song registry | `src/lib/registry.ts`, `src/ui/registry.ts`, `src/data/registry.ts`: records, import/export, UI, included entries |
| Current song | `songs/breakbeat-199.strudel` and `.json`; `songs/GUIDE.md`; generated `songs/README.md` |
| Learning content | `src/data/catalog.ts`, `src/data/lessons.ts` |
| Learning and favorites | `src/ui/learning.ts` combines lessons and sheets. `src/lib/library.ts` validates favorites and matches searches. Previous sheet panes migrate in `src/lib/workspace.ts`. |
| Cheat sheets | `src/data/cheatsheets.ts` supplies Learning, Markdown downloads and their copies under `docs/`. Tests check the copies and run the examples. |
| Editor diagnostics | `src/lib/diagnostics.ts` maps compiler reports to the submitted draft. `scripts/check-editor.mjs` exercises the editing gestures, diagnostics and references through the packaged application. |
| Editor suggestions | `src/data/code-assist.ts` reuses the atlas and defines music snippets. `src/lib/code-assist.ts` and `draft-symbols.ts` read JavaScript syntax and local declarations. `src/ui/code-assist.ts` provides the completion menu, hover, parameter strip and folding. |
| Portable extensions | `src/lib/extensions.ts`: `atlasScene`, `atlasArrange`, `atlasEuclid`, `atlasGhost`, `atlasDust` |
| Verification | `tests/*.test.ts`, `.github/workflows/ci.yml`, `docs/VERIFICATION.md` |
| Deeper context | `docs/ARCHITECTURE.md`, `docs/RESEARCH.md`, `docs/ROADMAP.md` |

The runtime pins `@strudel/web` 1.3.0 and core/mini/tonal/transpiler 1.2.6. Node tests use `node:module.registerHooks` to select the `@kabelsalat/web` ESM entry, matching the browser bundler. Use Node 24; older Node releases without that hook will fail.

One cycle means four beats in the app's tempo controls. Tempo-setting user code can override the displayed default. Ordinary routing strings in Strudel source must use single quotes; double quotes are patternified by its transpiler. `SECTION = -1` plays the full bundled form, `0..7` loops a section, and `PART` chooses a named voice. Keep the `@atlas-section` and `@atlas-part` marker comments.

## Release delivery

Routine CI checks both platforms without retaining large Actions artifacts. To prepare a release, create a draft for the package version targeting the exact main commit, then dispatch `.github/workflows/release.yml`. It repeats the checks and uploads packages plus checksum manifests directly to that draft. `scripts/upload-release.mjs` checks the repository identity and rejects published releases and commit mismatches, verifies the archive payload, and records the tested application hash. Publish only after both jobs pass and the manifests match. This avoids the Actions artifact storage quota encountered during v0.7.0 delivery without deleting prior evidence.

## Verification and continuation

For 0.5.0, 203 Node tests passed locally. They check suggestion contexts, shadowed names, nested arguments, fold ranges, the proposed Strudel vocabulary and real events from all six snippet defaults. The packaged Windows app passed keyboard and mouse completion, existing-call repair, hover, parameter hints, snippet fields through playback, definitions and return, multiple selections, and editing beside a folded peer. The shortcut installation and reinstall check also passed. CI runs the same desktop flows on Windows and the installed Debian package.

For 0.4.0, 191 Node tests passed locally, including the track and effects examples, source mapping and quote boundaries. The packaged Windows interaction test passed scope wrapping and undo, automatic pairs, double-click selection, Find/replace, Go to line, both compilation entry points, split diagnostics, stale failures and the cheat sheets. GitHub Actions runs the same packaged flows on Windows and Ubuntu.

The 0.3.0 suite contains 160 passing Node tests. The Windows packaged check exercised the suggested snare with the keyboard, continued past bar one through live edits, changed melody and tempo, and restored a handwritten draft and its separate grid after loading a saved song. The same checks run against the installed Debian package in CI.

The local Windows desktop checks cover clean installation, packaging, real Strudel events during playback, simultaneous voices, rests, clickable source ranges, stale draft suppression, split editors, inspect, stop and restart persistence. The screenshot in the README comes from the packaged application. GitHub Actions runs the same application tests on Ubuntu and Windows. Exact run results are available in the repository’s Actions history. Physical speaker response and a full-length listening session require a listener.

Keep the split-pane tools, explicit load and undo behavior, private registry, official REPL and bundled 199 BPM song intact. Read the relevant section of [verification history](docs/VERIFICATION.md) when changing these behaviors. For a development window use `npm run desktop`. For installation from source or portable downloads see [README.md](README.md).
