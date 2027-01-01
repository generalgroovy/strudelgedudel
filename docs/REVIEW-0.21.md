# Live arrangement and automation in 0.21

[User guide](../README.md#switch-sections-while-playing) · [Implementation exercises](../LEARNING.md#follow-the-playing-bar) · [Previous review](REVIEW-0.20.md)

## What changed in a session

| Task | Starting point in 0.20 | Current workflow |
| --- | --- | --- |
| Try a different section live | Select a section or start an isolated preview | Launch a full-song section on the next beat or bar. Queue, replace, cancel, repeat or return while the same pattern runs. |
| Vary a parameter over time | Edit numeric controls and write the modulator in Code | Pick a wave, draw steps, audition the song and commit the exact generated call. Open it again from the part. |
| Check a structural change | Apply and undo to compare | Turn on **Review edits** in that pane. Inspect the changes to declarations and routes before applying. |
| Move a draft into a DAW | Solo and export one voice at a time, up to three minutes | Choose voices and render a ZIP with identical file lengths, up to six minutes per pass within the memory limit. |
| Switch from a controller | Transport and tempo assignments | Previous, next and cancel/return with optional gamepad, MIDI or X1 input. |

The initial check used the installed Windows 0.20.0 build with an empty disposable profile. A generated Starter song exposed six sections over 28 bars. The row had a destination for editing and a separate audition. The bass editor exposed static controls. The new actions fit the same rails and the existing export dialog. The learning view and transport require no additional persistent toolbar.

## Design decisions

**Time the sound in the engine.** Ableton Live supports a quantization setting for launching clips. Here the most useful launch target is the whole section already described by the program. The selector and countdown sit beside that list. A press goes to the first boundary beyond audio already scheduled. Redrawing a button never schedules a note. [Live launch settings](https://www.ableton.com/en/live-manual/12/launching-clips/) · [Web Audio sequencing and lookahead](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Advanced_techniques)

**Keep the audible position distinct from the pending change.** In the pinned Strudel core, the scheduler supplies the requested span and its exclusive query end. [SectionClock](../src/lib/section-clock.ts) uses this end even across rests. It keeps one pending transition. The scheduler can query both sides of that transition before [the device clock](../src/lib/live.ts) reaches it. The launch becomes non-cancellable in this interval. Return follows the unshifted clock. Effects already sounding can ring out.

**Keep modulation visible in the language.** A clip envelope can repeat with a period different from the underlying phrase. A Strudel signal supplies values where a pattern samples it. A curve therefore has a range, repetition period and expression. It can be sampled into steps, then edited with the keyboard or pointer. The graph shows one period. The cursor in Preview draft is song phase at transport resolution, independent of the target voice's note density. It hides below a quarter cycle per repeat. [Live clip envelopes](https://www.ableton.com/en/live-manual/12/clip-envelopes/) · [Strudel signals](https://strudel.cc/learn/signals/) · [Strudel time modifiers](https://strudel.cc/learn/time-modifiers/)

**Make source changes inspectable.** The visual editor recognizes a constrained set of complete syntax trees. It refuses to overwrite custom modulation. A trial playback runs a temporary string. A structural diff displays escaped source with line numbers. Both check the draft again before committing. A single undo restores all affected sites. There is no new song format or migration.

**Make offline work predictable.** Each pass uses the same range and evaluates trusted source in its own disposable engine. Eight-bar query windows bound the normal working set. The export can retain a silent part beside active voices. Per-pass normalization, randomness and shared effects can change recombination. A stereo render remains the reference mix. [Range and memory checks](../src/lib/wav.ts) · [ZIP writer](../src/lib/stem-zip.ts)

## Verification

- **Node 24** passed 397 tests. [Section clock tests](../tests/section-clock.test.ts) exercise actual Strudel events, including partial queries, loop edges, queued edits and changes to a running arrangement. [Automation tests](../tests/automation.test.ts) check onset values, the six waves, targets, step drawing, source preservation and invalid input.
- **Windows Electron** ran in temporary profiles. [Launch test](../scripts/check-section-launch.mjs) uses a pattern that throws on a second evaluation. It checks the scheduler's event timestamps at 120 BPM against half-second beats and two-second bars, a repeated section, highlights, return and an edited draft. A first development run timed out waiting for a visible mark. The repeat passed and the final check combines split CodeMirror marks. Two fast interactions also exposed the delay between updating the document and refreshing a pane. The desktop checks now wait for the replacement section name and the new step count before clicking. This preserves the guard against commands aimed at a previous draft.
- [Automation](../scripts/check-automation.mjs), [edit review](../scripts/check-edit-preview.mjs) and [export](../scripts/check-wav.mjs) exercise real dialogs, cancel, undo, keyboard and pointer changes, stereo PCM, aligned voices and interrupted batches. [Controller tests](../scripts/check-controllers.mjs) inject simulated events. No physical input or listening-quality claim follows from these checks.
- **Bundle cost** on the Windows production build was 339.45 kB gzip for the main JavaScript chunk, up from 330.46 kB in 0.20. The engine bundle was 254.50 kB gzip. Vite still reports a large main chunk. The dependency list is unchanged.

## Remaining limitations and next work

1. Measure end-to-end switch latency and audible tails on real audio hardware under load. Validate gamepad, MIDI and X1 mappings with physical input. The transport currently uses four beats per cycle and launches only reliably timed full arrangements.
2. Keep hand-written transformations safe. Extend visual editing with more signal shapes or linked parameters only where parsing, editing and undo can preserve the original source. Recording real-time control gestures into an arrangement remains separate work.
3. Profile long renders before increasing the ceiling. Six minutes of raw stereo float audio plus the encoded file can exceed 180 MiB before instrument buffers. The maximum-duration, maximum-size ZIP case was not stress-tested on the local machine. Dynamic tempo changes and external hardware remain outside the offline model.
4. Split infrequently used UI code when measurements show a startup benefit. Keep the player and edit paths synchronous where a delay would lose a control gesture.
