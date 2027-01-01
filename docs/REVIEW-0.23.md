# Performance editing and reference timing in 0.23

[Try the workflow](../README.md#overdub-a-take) · [Study the code](../LEARNING.md#layer-a-second-performance) · [Previous review](REVIEW-0.22.md)

## What changed

| Task | 0.22 | 0.23 |
| --- | --- | --- |
| Fix a filter pass while the drums keep changing | Edit individual points or record a new performance | Record over an attached take, touch the filter, then Resume |
| Practice against a short phrase | Set a tempo and start two transports by hand | Mark A–B, count beats, enable Sync to Code and use one transport |
| Stop at the end of the phrase | Finish by hand and trim | Choose 1 loop during a new linked recording |
| Clean up a noisy gesture | Drag or remove individual points | Select a range, then use Smooth or Thin |
| Map a short fader or reversed trigger | Use its reported travel | Teach the endpoints and direction for that binding |

The strongest part of the existing design is that a performance can be read, edited and exported with the source. It also makes an accidental replacement costly. Each pass therefore opens as a separate editable result. **Send to Code** is the point at which the draft changes. **Undo** restores the previous version. The toolbar still has one record button.

## Design decisions

- **Write only what changed.** The [overdub](../src/lib/overdub.ts) tracks touched parts and part/control pairs. Earlier lanes advance underneath. Releasing a control restores the value at that beat, including a return to the original code. The merge produces one ordinary event table. Existing replay, timeline, project and export paths can read it.
- **Keep two time coordinates.** A jump changes the passage heard. The [live reader](../src/lib/overdub-player.ts) applies the mix and gestures at the current take position. Starting late uses the current lap. A pass ends at its original length. Finishing early restores held lanes on the next grid tick.
- **Schedule sound on the audio clocks.** The [reference link](../src/lib/reference-sync.ts) turns beat count and duration into tempo. The [engine](../src/engine.ts) reports the expected presentation time of the first cycle. The [reference deck](../src/lib/recording.ts) schedules relative to that instant. A late start joins the current phase. Speed changes practice tempo, while a linked take saves the original tempo. Only timing crosses the boundary. Reference audio stays outside the engine and exports.
- **Keep gestures editable.** [Range operations](../src/lib/take-automation.ts) produce ordinary points. Ramps follow the selected spacing, smoothing accounts for elapsed time, and thinning preserves direction changes. A return to code separates ranges. Notes sample values on onset.
- **Keep setup optional.** A learned slider works across its default travel until the player calibrates it. The endpoints and reversal belong to that control. A reset leaves the assignment in place.

## Verification

- **441 Node tests**, up from 416 in 0.22. [Overdub cases](../tests/overdub.test.ts) exercise overlapping changes, early release, repeated laps and bounds. [Pattern tests](../tests/take-pattern.test.ts) compare live routing with flattened replay through the pinned Strudel interpreter. [Reference timing](../tests/reference-sync.test.ts) covers late starts, cancellation, frame rounding and practice tempo. [Gesture tests](../tests/take-automation.test.ts) cover resets, ranges and limits.
- **Windows x64** passed TypeScript, production builds, packaging, shortcut upgrade, reinstall and the installed Electron suite using temporary profiles. The [overdub scenario](../scripts/check-overdub.mjs) exercises live unmute, resume, launch, untouched controls, all four shaping tools, undo, linked preview and stopping on timing changes.
- **Timing fixture.** A generated three-second file supplies a two-second passage starting at 0.25 s. Four beats at half speed schedule one four-second loop. The app plays at 60 BPM, stores four beats at 120 BPM and replays at 120 BPM after unlinking, even when the source sets a different tempo. These checks cover scheduled playback and saved state. They cannot establish speaker latency or perceived alignment.
- **Startup timing.** An extra test of repeated starts found a stale output timestamp. At zero offset the reported playheads could differ by about 50 ms. The [clock test](../tests/live.test.ts) reproduces the stale reading. The studio now estimates presentation from device latency when that timestamp is stale. The [audio client test](../tests/audio.test.ts) checks that the visible window requests playhead updates during playback and stops requesting them on Stop.
- **Local timing comparison.** A separate Windows probe used a one-second, two-beat loop at zero offset. It compared the take clock in each incoming playhead message with the reference source's elapsed output time, modulo the loop period. Over five starts of six loops each at 1×, 1×, 0.65×, 1.25× and 1×, the largest absolute median per start fell from 45.8 ms to 9.6 ms. The final installed build provided 250 readings, up from 37 before the playhead change. These figures include message delivery and display sampling. They describe this machine and run only.
- **Controllers** used [simulated gamepad, MIDI and X1 events](../scripts/check-controllers.mjs). No matching physical control was available. Listening quality and physical response remain unverified.
- **Build size.** The local production main JavaScript chunk grew from 351.94 to 358.73 kB gzip. No dependency was added. The existing large-chunk warning remains. Bundle size alone does not measure responsiveness.

## Limits and next work

Transcription is manual. Sync requires a decoded loop with a valid beat count and a source tempo of 30–240 BPM. An incorrectly marked downbeat or a recording with tempo drift needs a new selection or timing adjustment. The offset shifts the reference by a fixed amount. Streaming remains approximate.

An overdub creates a single merged take. The previous draft and local take shelf provide recovery. The shelf holds six recent takes on this device. The take still shares the draft's character budget and allows up to 4,096 events and 512 bars. If a pass reaches a limit, the app warns and keeps a fitting portion without cutting the earlier take short.

1. Add an explicit punch range and compare alternate passes for the same phrase.
2. Measure loop alignment and input response with real audio interfaces, MIDI faders and triggers at several tempos.
3. Profile long gestures and large arrangements near the event ceiling before increasing it.
