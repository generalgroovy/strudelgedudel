# Engineering review for 0.18

## Product direction

The best reason to use this studio is continuity. A learner can hear a concept, change it in a safe practice space, inspect the resulting events and bring it into a real song. A working musician needs to keep the current take while comparing versions, finding voices and transcribing by ear. A maintainer needs to be able to trace those operations back to source text.

The existing split views, pinned interpreter, offline synthesizers, source-linked playback and explicit Load are strong foundations. The highest cost failures were lost work and misleading feedback. This pass prioritized those over another layout or another synthesis engine. No new runtime or build dependencies were added. See [the reconstruction guide](../LEARNING.md) and [the earlier study](WORKBENCH-RESEARCH.md).

## Decisions and sources

| Evidence | Decision in this application |
| --- | --- |
| The [Strudel workshop](https://strudel.cc/workshop/getting-started/) teaches with inline editors. Its [Pattern manual](https://strudel.cc/technical-manual/patterns/) explains queries. | Let each playable step become an editor. Keep the actual pinned interpreter, query events in tests and give practice its own source, errors and highlights. Use a single lazy editor per Learn pane. |
| [VS Code Hot Exit](https://code.visualstudio.com/docs/editing/codebasics#_hot-exit) makes unsaved state recoverable. [JetBrains Local History](https://www.jetbrains.com/guide/tips/local-history/) gives edits a second recovery path. | Autosave the current document, keep explicit snapshots with independent tempo and provide one undo for the entire project import. Keep file exports portable. A full edit journal would require a storage migration and retention controls. |
| [Web storage quota behavior](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) includes failed writes. [WCAG status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) covers announcing state changes without taking focus. | Protect unreadable raw data. Give a failed save a persistent warning and a direct export action. Avoid announcing every media tick. Preserve draft text independently of the evaluation budget. |
| [Ableton's arrangement loop](https://www.ableton.com/en/live-manual/12/arrangement-view/) makes a passage directly repeatable. [MDN on pitch preservation](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preservesPitch) documents the native control. | Mark A and B at the playhead, refine the times numerically, repeat from A and slow down. Convert taps back to recording tempo. Defer waveform decoding to keep the local player lightweight. |
| [MDN on media updates](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/timeupdate_event) describes a load-dependent event cadence. [Web Audio clock scheduling](https://web.dev/articles/audio-scheduling) explains why a UI timer is a poor audio clock. | Use media updates for the position display. Schedule a wake-up at B, recheck media time after stalls, seeks and rate changes. Keep Strudel timing tied to the audio clock. Native A–B seeking has no sample-accuracy guarantee. |
| [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security) covers isolation, navigation, permissions and external URLs. | Keep the local asset allowlist, isolated preload, restricted links, controller permissions and separate execution frame. Read documents as data. Audio URLs are revoked on replacement or close. Play, Preview and Inspect still run JavaScript. |

For runtime-specific behavior, the lockfile and direct queries through the installed REPL were decisive. In particular, native solo registration, repeated labels and chained `.p('name')` calls determine the audible output. The pinned numeric registration getters can throw. The editor preserves the source and suggests named registration. [Regression tests](../tests/catalog.test.ts) exercise the interpreter.

## Verification

Baseline was a clean export of [ac925ed](https://github.com/generalgroovy/strudelgedudel/commit/ac925ed4ec157550466dc452c955ccb7bb52e2d5), the source on main after the 0.17.0 release. Node 24, locked dependencies and isolated Electron profiles were used. Fixtures were synthetic. Personal recordings and user drafts were excluded.

| Workflow and pass condition | Baseline | Result |
| --- | --- | --- |
| Reload an editor comment of 60,004 characters with no source loss | 105-character starter reopened | All 60,004 recovered. A second 60,776-character fixture covers snapshot and reload. |
| Save exact editor text and its BPM | Prepended a tempo instruction | Exact text and separate BPM. Legacy snapshot text stays intact. |
| Undo a project import | Partial draft recovery | Full project equality, including learning state, arrangement, notes, snapshots and loop. |
| Preview a lesson and star it | Active button reverted to Preview | Active button and timed token marks survive redraw. |
| Press Escape inside Tools while playing | Transport stopped | Menu closes, transport stays active. |
| Change a playable lesson without loading it | Required a draft change | Inline edit, preview, error and reset leave the draft alone. Explicit Load and Undo round-trip. |
| Large repeated lane names | Scanned previous names per lane | Per-label counters and a 64-row view. A 130-voice test checks 64, 64 and 2 rows across independent splits. |
| Tests | 294 passing | 310 passing. No skipped tests. |

### Cost and reproducibility

Two local trials compared both revisions in one Node 24 process. With 4,800 copies of one voice, the baseline took 2,044 and 1,502 ms. The final implementation took 50 and 38 ms. Each trial returned all 4,800 lanes. These measurements cover parsing and lane discovery only. Memory pressure and process scheduling varied. Treat the results as evidence of the removed quadratic scan. They do not measure app startup, GUI latency or sound quality.

Run this after installing dependencies at each revision, in separate checkouts. Print the lane count as well as elapsed time.

```js
// node --import tsx --input-type=module
import { songLanes } from "./src/lib/parts.ts"
const input = "stack(" + "s('a'),".repeat(4800) + ")"
for (let i = 0; i < 2; i++) {
  const start = performance.now()
  const lanes = songLanes(input)
  console.log(lanes.length, performance.now() - start)
}
```

A slow initial CodeMirror parse exposed a formatting race. The immutable editor snapshot could still contain a partial tree after parsing finished. [The regression](../tests/editor-format.test.ts) forces an initial yield and checks the exact whitespace. Formatting now uses the completed tree for indentation and chaining, and cancels both steps on a parse timeout. Test-file concurrency is capped at two to reduce peak load on small workstations.

An intermittent Windows release check revealed another race. A queued dialog close could erase the next Ctrl+K search. The desktop regression reopens the navigator and submits a search before the close event arrives. The earlier build lost the selected row. The [navigator](../src/ui/navigator.ts) now skips cleanup while open. The same suite checks the rendered foreground and background of a sounding note in Learn.

### Checks and limits

The local Windows x64 package passed TypeScript, both Vite builds, shortcut migration and reinstall, and the complete isolated Electron suite. Electron reported active audio output and the 199 BPM arrangement advanced with live source marks. An initial run caught shared state between a loaded loop and its saved version. Loading now creates a working copy. The test edits the grid, reloads the named song and compares its original rows before checking Undo and restart.

- [Workbench](../scripts/check-workbench.mjs) covers practice, shortcut focus, search, events and performance feedback. [Parts](../scripts/check-parts.mjs) covers selected text, source-preserving additions, live switching, unapplied renames and independent pages.
- [Project tests](../tests/project.test.ts) exercise malformed or denied reads, retryable write failure, legacy snapshots and multibyte exports. [Desktop recovery](../scripts/check-project.mjs) deliberately ends with corrupt local state in an isolated profile.
- [Reference audio](../scripts/check-reference.mjs) uses a generated silent WAV to observe a backward seek and exercise invalid file recovery. [Timing tests](../tests/reference.test.ts) cover boundaries, clock conversion and rate changes. A successful property check cannot establish pitch quality.
- Visual inspection included 1360×820 and 760×560 windows. Keyboard paths are tested. Human learning outcomes, screen reader acceptance, listening quality and physical controller response still need direct evidence. Controller checks simulate inputs.
- The Vite host bundle grew from about 301 to 305 kB compressed. Its uncompressed size of about 905 kB still exceeds the default 500 kB warning threshold. Offline runtime notes and implementation data already load on demand. A future split should be justified by measured launch and first-use times.

## Next work in priority order

1. **Recovery under quota pressure.** Trial a transactional project store with versioned migration, a visible storage budget and fault-injected recovery tests. Keep the previous document until read-back succeeds.
2. **Usability and listening.** Observe a novice changing a lesson and an experienced musician transcribing a short passage. Measure time to first audible edit, wrong-draft loads, keyboard-only completion and loop return error. Add a waveform or buffer-based loop only if the evidence supports it.
3. **Runtime containment and maintenance.** Prototype a disposable evaluation boundary for non-yielding code. Confirm audio scheduling, latency and Stop behavior before adopting it. Continue extracting cohesive controllers from the host as their lifecycle becomes independently testable.
