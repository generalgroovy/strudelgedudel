# Rebuild strudelgedudel

This desktop studio helps a musician learn Strudel, transcribe a recording by ear and turn an experiment into an editable song. The main design constraint is that a musician should be able to browse, audition, edit and listen without accidentally replacing a draft.

## Start with one pattern

In **Code**, set 120 BPM. Enter the following exercise, then choose **Inspect events**.

```js
const pulse = note("c3 ~ e3 ~").s("sine").gain(.08)
const answer = note("~ a3 ~ g3").s("triangle").gain(.06)
stack(pulse, answer)
```

A Strudel Pattern answers time interval queries. A returned event, or *hap*, has a value, timing and potentially several source locations. In these strings spaces divide one cycle into quarters. A tilde consumes a slot without sounding. The two voices share the same interval. At four beats per cycle, 120 BPM gives 0.5 cycles per second. Inspect queries cycles 0 through 4, excluding the right endpoint. Expect 16 note onsets. Solo **pulse** and inspect again for eight. Play and watch each token. Alter the note names while playing to see why a highlight needs a source revision.

Double-quoted strings and backtick patterns pass through Strudel mini-notation. Use single quotes for ordinary JavaScript keys such as `'verse'`. A pattern can override the toolbar clock. Imported code can run JavaScript when you play, preview or inspect it. Use trusted exercises.

## Architecture and reading order

```text
Electron main ── app assets, permissions, native menu
   │ preload commands
   ▼
Renderer ── layout tree ── pane views, CodeMirror, practice, reference audio
   │  └── current project, independent song registry, local preferences
   │ postMessage with channel + request
   ▼
Engine frame ── prepareMix → Strudel evaluation → Pattern
   │                                             ├─ queryArc → events
   │                                             └─ scheduler → Web Audio
   └── result, diagnostic or timed frame ──→ renderer
```

Read in this order. Follow one action through the files before exploring the other tools.

| Stop | Start here | Question to answer |
| --- | --- | --- |
| 1 | [Project](src/lib/project.ts), [registry](src/lib/registry.ts), [workspace](src/lib/workspace.ts) | Which fields belong to a project, a saved song and a pane? |
| 2 | [Main process](desktop/main.cjs), [preload](desktop/preload.cjs), [host](src/main.ts) | Who serves the assets, owns the state and handles a native command? |
| 3 | [Editor](src/ui/editor.ts), [practice](src/ui/practice.ts), [assistance](src/ui/code-assist.ts) | How can views share editing behavior while keeping separate histories? |
| 4 | [Client](src/lib/audio.ts), [engine](src/engine.ts), [live timing](src/lib/live.ts) | What happens between pressing Play and painting a token? |
| 5 | [Parts](src/lib/parts.ts), [gates](src/lib/mix.ts), [mixer](src/ui/parts.ts) | How does a mute change future queries without rewriting text? |
| 6 | [Experiment](src/lib/loop.ts), [song generator](src/lib/new-song.ts), [arrangement](src/lib/song.ts), [Rework](src/lib/rework.ts) | When may visual controls regenerate the draft? |
| 7 | [Runtime index](src/lib/runtime-index.ts), [navigation](src/lib/navigate.ts), [lessons](src/data/lessons.ts), [course](src/data/course.ts) | How do runtime discovery, documentation and search differ? |
| 8 | [Waveform](src/lib/waveform.ts), [recording](src/lib/recording.ts), [pitch](src/lib/stretch.ts) | Which clock repeats a loop when painting is delayed? |
| 9 | [Project actions](src/ui/project-files.ts), [revisions](src/lib/history.ts), [dialog](src/ui/history.ts) | When is a project frozen, committed and restored? |
| 10 | [Interpreter tests](tests/catalog.test.ts), [packaged workflow](scripts/test-player.mjs), [release](.github/workflows/release.yml) | Which claims require the actual interpreter or desktop? |

**Directory conventions.** TypeScript domain logic lives in `src/lib/`. Views, browser event handlers and adapters live in `src/ui/`. Static teaching material and proposals live in `src/data/`. CSS is in `src/`. Bundled programs and their metadata are in `songs/`. Vite builds the engine separately, then the host and the on-demand offline language resources. `public/engine.js` and `dist/` are generated. Packaging, installation and end-to-end checks live in `scripts/`. Start with [the pinned dependencies](package.json) and retain the lockfile.

### Startup, editing and shutdown

1. Electron registers the internal `atlas` scheme, resolves the existing profile, acquires the single-instance lock, installs asset and permission handlers and opens a sandboxed window. The preload bridge carries menu commands. Ordinary page code has no Node integration.
2. The renderer reads the draft and registry independently. A recovered draft takes precedence over startup choices. The host builds the toolbar, normalizes the layout and mounts panes. A layout is a binary tree of panels and ratio splits, limited to 12 leaves. Geometry assigns rectangles to stable sibling DOM nodes, so resizing keeps editors and frames alive.
3. The audio client mounts an opaque-origin frame. The engine initializes the pinned Strudel runtime, describes globals and Pattern members and reports readiness. The host indexes these for completions and Language. The official online editor is a separate, optional frame with its own transport.
4. A CodeMirror transaction updates the shared draft through `editSource`. The host maps changes into sibling editors without adding duplicate undo entries. Selection, scroll, display mode and playback following belong to the pane. Normal editing saves locally and invalidates stale event links. The active engine revision continues until a playback command.
5. On page exit, playback stops and reference media is released. The next launch reads persisted documents. Practice buffers, mix switches, undo state and recording handles are session data.

### What gets stored

| Owner | Lifetime and invariant |
| --- | --- |
| Project, `strudel-atlas-v1` | Draft text and BPM, loop, optional Rework source/settings, arrangement with reference notes, favorites, completed chapters and up to eight snapshots. Snapshot text and tempo are separate. |
| Songs, `strudel-atlas-registry-v1` | Up to 32 named versions. Imports validate before merging, preserve existing records and assign fresh IDs on collisions. The bundled records stay separate. |
| Workspace and preferences | Separate device keys for pane tree, theme, editor defaults, controller bindings and new-song choices. Project transfer leaves them alone. |
| History, IndexedDB `strudelgedudel-history` | One index of revision metadata and separate project JSON records. Local only. The index, insertion and evictions commit together. |
| Takes, localStorage `strudelgedudel-takes-v1` | Six newest performances, each with a timestamp, source including the take, and tempo. Attaching a take to Code includes it in project backups. |
| In memory | One previous draft or full project for toolbar Undo. CodeMirror handles typing undo. Each Learn pane remembers edited examples until closed. The selected audio file, loop markers and playback speed live in the reference pane. |

`openDocument` distinguishes missing state from an unreadable document. A failed read blocks automatic replacement of that document. Export the original bytes with the recovery control when available and export current work separately. A quota failure leaves the current edit in memory with a warning. A restart loses unsaved edits. A project import is reversible until the next action that replaces toolbar Undo. Local storage is synchronous and finite. For much larger libraries, move validated documents into versioned IndexedDB transactions and test migrations before changing this contract.

## Trace the important algorithms

### Play, stop and diagnose

```text
evaluate(source, bpm, play, preview)
  reject oversized evaluation, retain source
  if engine is starting, keep the pending request
  otherwise send the revision with the current mix or an empty preview mix
engine
  set cycles per second to bpm / 240
  evaluate extension prelude + instrumented copy
  query [0, 4), report total and serialize up to 512 events
  if playing, resume audio and start the scheduler
host
  accept responses from the matching frame, channel and request
  display diagnostics and event positions only for the matching text
```

A fresh channel identifies a replacement frame. A monotonically increasing request identifies work inside it. Stopping a pending evaluation invalidates the request and boots a new frame. A 12-second watchdog covers stalled evaluation. Synchronous JavaScript can still stall the renderer. The frame, content policies and navigation restrictions reduce exposure but cannot make arbitrary code safe.

The trigger hook records scheduler time, duration and token locations. The engine keeps up to 2,048 hits. `draw` samples the audio output clock, chooses the tempo segment audible now and computes `cycle = segment.cycle + elapsedSeconds × cps`. An event is active on `[at, until)`. The 16-step display and source highlights derive from that result. The draw interval only refreshes the UI. Actual scheduling belongs to Strudel and Web Audio. A transport label alone cannot establish that an output device produced sound.

### Add a voice, then mute it

Acorn parses complete JavaScript for source-preserving changes. CodeMirror's incremental Lezer tree serves editing while the document is incomplete. In **Parts → + Add**, the generator allocates unused names and calculates insertions. CodeMirror applies them as one undoable edit. Selection text survives.

`analyzeMix` follows recognized output expressions to lane IDs and disjoint source spans. For evaluated code only, `prepareMix` wraps each span in a uniquely named gate. The gate filters future haps against a mutable blocked-ID set. A mix message updates that set without running a pending edit. A table of cumulative inserted lengths maps transformed offsets back in constant time after subtracting the prelude. Memory is linear in source length. A per-label counter avoids scanning earlier lanes for each repeated name. The pane displays 64 rows per page.

Native Strudel registrations decide which voices exist. Repeated names replace earlier registrations and native solo labels restrict the result. Dynamic control flow, computed labels and nested registration side effects can defeat static analysis. Prefer explicit names and a final `stack(...)` for independent switches. Already scheduled sound and effect tails may continue.

### Trace a structural edit

Follow one operation from [the Parts rail](src/ui/parts.ts) or [Sections](src/ui/code-form.ts) to [applySongEdit](src/ui/editor.ts). The UI reads the draft, plans replacements, checks the editor still has the same source, checkpoints the project and dispatches one isolated transaction. Peers receive a change set. Only a transport action compiles the new text.

1. In a new Loop, select a part and press **Ctrl+Shift+/**. [Part edits](src/lib/part-edits.ts) replace an expression with `silence` and an escaped block comment. Restore it and compare the entire source. Distinguish a changed declaration from a temporary gate in the evaluation copy.
2. Open **⋯**. [Parameter controls](src/lib/part-controls.ts) walk the outer chain and retain exact argument positions. Compare `.gain(.2)` with `.gain(sine.range(.1,.2))`. The first gives a slider and the second opens a curve. An expression with a comment inside the range stays in Code.
3. Create two sections. [Song form](src/lib/song-form.ts) recognizes the output, keeps the section pairs and label offsets and validates the result by parsing again. Split a five-bar section. Verify 3 + 2 bars, change routing in the second half, then undo twice. The original source should return byte for byte.
4. In [visual Arrangement](src/ui/arrangement.ts), inspect [editArrangement and compileSong](src/lib/song.ts). A voice has a stable ID. A section stores the IDs it includes. Duplicating a section shares voices. Duplicating a voice makes a new ID. Send to Code and check that mute and solo have affected the compiled routes. The model stays available after later edits in Code.

Study [part regressions](tests/part-edits.test.ts), [section semantics](tests/song-form.test.ts) and [round trips](tests/arrangement.test.ts). An exact text test proves preservation. A real Pattern query proves which events play. Both matter.

Enable **Review edits** and duplicate a part in two sections. [The diff](src/lib/edit-preview.ts) calculates the affected lines from the original offsets. Cancel and check both the declaration and routing. Repeat with Apply. One Ctrl+Z should revert both.

### Follow the playing bar

1. Set 120 BPM. In **Sections**, select **Next beat**, enable **Loop** and launch a section during playback. Its first bar becomes the local downbeat. In [the controls](src/ui/section-launch.ts), trace what the host sends to the engine. A launch carries the start cycle, duration, repeat flag and grid.
2. Read [SectionClock](src/lib/section-clock.ts). If the scheduler has queried through cycle 1.12, the first available beat is 1.25. For a destination at cycle 8, the offset becomes 6.75. Split a request for 1.20–1.30 into two pieces. The first reads the existing song through 1.25, the second reads 8–8.05. Subtract the offset from both event spans so the new onset is scheduled at 1.25.
3. Try **Return**. The song rejoins the unshifted clock. Check [the tests](tests/section-clock.test.ts) for a request crossing a loop edge. A queued move becomes current when sound reaches the device. Changing the display earlier would make the highlighted words lead the audio.

### Trace a curve from pointer to event

Open **Automation** on a part with a regular pulse. Pick a triangle and switch to eight steps. [The plot](src/ui/automation-plot.ts) edits normalized levels. [The generator](src/lib/automation.ts) scales them to the selected range and period. The text below the graph is the complete method call.

Try moving straight across several cells. Compare interpolated levels with the step values in Code. Preview the temporary draft, then cancel. Confirm no source changed. Repeat and Apply. Reopen, verify the bounds and step count, undo and compare the old source. [These tests](tests/automation.test.ts) also evaluate the curves with the pinned interpreter. Changes in a control only reach an instrument at the onsets where the pattern reads that value.

### Record a performance and follow one event

1. Open a starter arrangement. Press **Ctrl+Shift+R**, switch sections, solo one voice and move **Pan**. Choose **Use code** and finish. Keep the editor open. The song draft should still match its initial text.
2. Follow [the recording strip](src/ui/take-dock.ts) through [the session](src/ui/takes.ts) to [the engine mixer](src/lib/take-live.ts). Why use the last queried time? A note might already be scheduled even when its beat still looks far away. Moving that note during replay would change the performance.
3. In [capture](src/lib/take-capture.ts), distinguish elapsed time from source position. If you jump at bar 3 to bar 9, the take stores the jump at beat 9 with source beat 33. A repeat gets another row even when its destination stays the same.
4. Drag a point up, then use **Undo**. Move it one beat later and preview. **Send to Code** adds an [event table](src/lib/take.ts). Check that its beat and value match the inspector. A null value releases a control. Clear a solo and inspect the next mix snapshot.
5. Find the [query transformation](src/lib/take-pattern.ts). It splits across jumps, keeps the original note onset and looks up the control values at that onset. Compare the same range in a [standalone export](src/lib/take-portable.ts) and in Code. [The packaged check](scripts/check-takes.mjs) compares sound, start time and pan.
6. Reopen through **Code → Sections → Edit take**. Detach it. Verify the original code, undo the load and check that the take is back. A separate copy remains available in **Tools → Takes**.

### Layer a second performance

1. Attach a take with pan on two voices. Press **Ctrl+Shift+R**. Move one pan, hold it across an earlier change and press **Resume**. Listen to the second voice. Its timing and values should match the first pass.
2. Follow [Overdub](src/lib/overdub.ts). The underlying lane still advances while a knob is held. Resume writes the previous lane's **current** value. Finish restores the lane after the last heard tick. A mix override records the IDs you touched so an earlier mute on a different part can still change.
3. In [live overdub playback](src/lib/overdub-player.ts), identify the inner section mapping and outer mix query. Launch a section halfway through the pass. The source position jumps while the take position advances. Watch how the final merger translates the jump into ordinary source beat positions.
4. Predict what happens if two events target the same lane and tick. Check [the merge tests](tests/overdub.test.ts), then follow the live versus replay comparison in [the pattern tests](tests/take-pattern.test.ts). After an early Finish, **Undo** in the toolbar should restore the entire earlier draft once you send the edit to Code.

### Punch and compare a passage

1. Pick a take with a pan change on beat 8. Drag from 7 to 11 in the ruler and record a new pan during the count-in. Predict its value on beats 6, 7, 8 and 11. The old beat-8 value becomes audible again on 11 unless a later point has replaced it.
2. In [the region control](src/ui/take-region.ts), find the conversion from beat 7 to cycle 1.5. [Playback](src/lib/punch-playback.ts) starts one cycle earlier. Query a window across Out. Onsets there belong to the protected side, even when the audio engine asks for them in advance.
3. Choose **Compare → In Code** and just **Pan**. Use the region, then Undo. Read [the merge](src/lib/take-comp.ts) and [the tests](tests/take-comp.test.ts). Look for a control held across In, a reset inside the cut and an event exactly at Out. Explain why copying just the rows inside the cut would lose information.
4. Repeat with a section returning to an earlier bar. Trace the source offset at either edge. The [desktop exercise](scripts/check-punch.mjs) also checks the smallest possible region starting on beat 1 and preservation of the original after applying an edit.

### Match a reference to the scheduler

1. Select two seconds in a local recording and enter four beats. At normal speed that is 120 BPM. At half speed the same four beats occupy four seconds, so Code runs at 60 BPM. Record **1 loop**. The take spans four beats at the original 120 BPM.
2. Compare the time origin in [the interpreter](src/engine.ts) with the offset calculation in [reference sync](src/lib/reference-sync.ts). The audio contexts have different clocks. The common value is the projected presentation time of cycle zero. A late start joins the current loop phase. Positive offset delays A.
3. In [the decoded player](src/lib/recording.ts), find the playback-rate correction for a stretched buffer rounded to whole frames. Check [the clock tests](tests/reference-sync.test.ts) and [the desktop flow](scripts/check-overdub.mjs). Confirm that changing speed or closing the file stops both transports, while a volume change leaves the pass running.
4. Release the audio file, apply the take and inspect the `// @project-tempo` marker. Compare playback and a standalone export with an embedded `setcps()`. Detach to recover the original program.

### Follow two audio clocks

1. A player running 300 parts per million fast gains 54 ms in three minutes. [Simulate that drift](tests/clock-follow.test.ts), then inspect the [five-sample median](src/lib/clock-follow.ts). Locate the scheduled return to normal speed. It runs on the audio thread even if the UI stalls.
2. For a different problem, look at [an uneven recorded beat](tests/reference-fit.test.ts). Count eight beats over four seconds and expect 500 ms per beat. With **Fit beats** the host can move a late hit to its counted position without changing the saved BPM. [Beat fitting](src/lib/reference-fit.ts) maps playback back to the original sample positions for the waveform.
3. Compare steady, sparse and ambiguous hits. Explain why a constant **Offset** cannot fix one beat arriving late, and why forcing a fit on ambiguous percussion would be risky. The recording stays local and unchanged.

### Shape automation

Select two filter points in **Edit take** using Shift+click. Change **Step**, apply **Ease**, then **Thin**. Inspect the new rows after **Send to Code**. [The algorithm](src/lib/take-automation.ts) samples ramps into ordinary control points. Smooth uses the timing of neighboring points. Thin preserves turns and plateau edges. Test a reset in the middle. Neither operation should cross it or affect a different part. Compare the outputs in [the gesture tests](tests/take-automation.test.ts).

### Compare playback and rendering

**Ctrl+Enter** starts a fresh performance. **Apply** sends the draft with `keepClock` when the live engine is playing Code. Follow [the client](src/lib/audio.ts) through [the engine](src/engine.ts). Old token offsets are invalid after the source changes, even when the clock is continuous. A preview has its own source and starts a new timeline.

For a file, [the dialog](src/ui/export-wav.ts) creates a disposable frame. [The renderer](src/lib/render-audio.ts) queries the initial pattern at cycles per second, sorts onsets and schedules them on an offline clock. [The encoder](src/lib/wav.ts) converts two float channels to little-endian 16-bit samples. Try one bar at 120 BPM and a one-second tail. Expect 132,300 stereo frames and 529,244 bytes including the header. Check a silent range, cancel during a render and ensure the main engine remains usable. See [the desktop test](scripts/check-wav.mjs).

For **Separate voices (ZIP)**, trace one render per selected part. The renderer gates other voices and writes identically sized files into [a ZIP](src/lib/stem-zip.ts). Check the first nonzero frame of a voice that enters in bar two. Its leading silence is what keeps the parts aligned.

### Practice, experiment and transcribe

- **Learn → Try.** The pane creates one lightweight CodeMirror instance on demand. Ctrl+Enter previews the local text. Preview errors and positions stay attached to that lesson. Redrawing a favorite rebinds the button and marks. Load transfers the example explicitly to the draft. Reset restores the lesson.
- **Experiment.** The model generates normal Strudel text. Source and BPM equality determine whether editing the grid may still update Code. Hand edits detach the model. A linked tempo change uses the same path for toolbar, tap and controller input. A bounded grid window handles loops up to 512 beats.
- **Transcribe.** [The pane](src/ui/reference.ts) owns the file and stages replacements. [The waveform](src/ui/waveform.ts) maps pointer positions to sample frames using the visible time window. [The player](src/lib/recording.ts) repeats the half-open interval from A up to B. The audio context keeps time. Animation reads that clock to paint the playhead. Streaming uses a timer and checks the media clock again.
- **Slow down.** At 48 kHz, a passage from 0.25 to 0.75 seconds contains 24,000 frames. At half speed with pitch correction, [overlapping grains](src/lib/stretch.ts) fill 48,000 frames and play at normal sample spacing. One shared alignment preserves the relationship between channels. Four original beats in two seconds give 120 BPM regardless of listening speed.

### Follow a revision

1. Edit code or recording notes. The existing document store immediately attempts a save. [Project files](src/ui/project-files.ts) reports success or failure to [History](src/ui/history.ts).
2. A quiet period or maximum interval captures a normalized project. Immediately before a load, the app freezes the outgoing state synchronously. A failed draft write accelerates the separate revision save.
3. [The archive](src/lib/history.ts) reads the latest record, skips exact duplicates and commits the new record, index and eviction list in a single transaction. An aborted transaction preserves the old revisions. A quota recovery remains discoverable when the saved draft reopens.
4. The preview reads one revision at a time as plain text. Restore records the outgoing project, stops playback and applies the selection. Undo uses an independent in-memory copy. A revision cannot start its own code.

### Trace a runaway loop

Start in [prepareProgram](src/lib/engine-program.ts). It inserts checks into explicit loop bodies in the evaluated copy and composes its offsets with the mixer map. The original source stays unchanged. Test a finite loop over budget and a corrected draft. A single blocking call can still occupy the renderer.

## Build, inspect and debug

Use Node 24 and the checked-in lockfile. On Windows use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
npm ci
npm test
npm run desktop:package
node scripts/check-desktop.mjs
node scripts/test-player.mjs
```

The package command type-checks and builds both bundles before creating the standalone app. The desktop checks use temporary profiles. On headless Linux prefix the player command with `xvfb-run -a`. For daily work use `npm run desktop`, or `npm run dev` for fast renderer edits. Restart the dev server after engine edits. Use `npm run check` for TypeScript only and `node --import tsx --test tests/project.test.ts` for one suite. Install a real user shortcut only when intended, with `npm run desktop:install`.

Debug with a disposable project. Set renderer breakpoints in `editSource`, `submit` and `paintPlayback`. Select the engine frame in development tools to inspect `activeRequest`, `mix.position` and `pattern.queryArc`. For a missing mark, check the event's locations, mapped range, active request, source equality, then audible time. For a wrong tempo, check the source for an explicit clock call. For persistence, compare the export and the relevant storage key before reloading. Never commit a personal profile or recording.

## Rebuild in stages

Each row is a small implementation exercise with a testable exit condition.

| Stage | Implement | Acceptance check |
| --- | --- | --- |
| 1 | Headless Strudel evaluation and interval queries | The opening exercise produces 16 onsets. Querying the halves gives the same onsets as the full interval. |
| 2 | A single CodeMirror view, Play, Inspect and a request counter | Inspect returns the same haps without starting audio. Stop a pending asynchronous evaluation and verify it cannot restart playback. |
| 3 | Scheduled hits, source ranges and diagnostics | At 120 BPM the cycle spans two seconds. A rest has no active token. A bad quote points to the submitted source and editing clears it. |
| 4 | Project storage, export, import and Undo | Restore a 60,004-character comment after restart. Keep its snapshot text unchanged. Undo a different project and compare the entire prior document. |
| 5 | Split panes and a practice buffer | Scroll two editors independently. Edit one and see the other update. Preview an altered lesson, star it, then verify the draft has not changed. |
| 6 | Visual generator and source-aware mixer | Add a voice over a selection, undo once and compare bytes. Solo a voice without evaluating a deliberately failing pending edit. |
| 7 | Local audio and packaging | In [the audio check](scripts/check-reference.mjs), compare three offline repeats against the captured buffer. Then force a decoder failure and observe a streaming seek. Verify no file name in the project. |
| 8 | Transactional recovery | Run [the history check](scripts/check-history.mjs) in a disposable profile. Simulate a full draft store, abort a revision transaction, restore and undo. Confirm the original project and previous revisions survive. |
| 9 | Editable takes | Run [capture checks](tests/take.test.ts), [timeline edits](tests/take-editor.test.ts) and [pattern checks](tests/take-pattern.test.ts). Record a switch, loop and release. Check replay after seeking, exporting and reopening the app. |
| 10 | Layering and sync | [Record over an existing take](scripts/check-overdub.mjs). Verify untouched lanes, a half-speed reference, a single-loop finish, preview, detached tempo and undo. |
| 11 | Regions and timing | [Punch the opening beat](scripts/check-punch.mjs). Check both edges, lane-only comparison, restoration and the phase of a fitted reference. |

## Where to extend it

- Add a playable exercise to [the course](src/data/course.ts). Give it one observable change. Keep stable IDs and step order because favorites use them. Check the real REPL in [catalog tests](tests/catalog.test.ts) and click Try, Load and Undo.
- Add a command to [the index](src/lib/navigate.ts) and route it in `navigate` through the same action as the button. Verify exact search, keyboard activation, Escape and focus return in [the workbench check](scripts/check-workbench.mjs).
- Add an instrument generator in [new-song.ts](src/lib/new-song.ts). Exercise both a blank setup and insertion into existing code. Assert unique names, no source loss and the expected queried events.
- Change a file format by keeping old fixtures, adding explicit version handling and round-trip tests, then migrating only after a successful read. Project and registry imports have different semantics.

The renderer still coordinates many tools in [main.ts](src/main.ts). Extract a controller when it can own a lifecycle and be tested in isolation, as with practice and reference audio. For the evidence behind the current choices, see [the engineering review](docs/REVIEW-0.24.md).
