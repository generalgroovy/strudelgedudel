# Recording a passage and following a reference

[Try the workflow](../README.md#record-a-region) · [Study the code](../LEARNING.md#punch-and-compare-a-passage) · [Trace the clocks](ARCHITECTURE.md#reference-timing)

A useful test for this release is a four-beat repair across a section change. Keep the new mute, borrow the earlier pan movement and hear both against the same source passage. The arrangement on either side must survive.

## What changed

| Task | 0.23 | 0.24 |
| --- | --- | --- |
| Replace beats 7–10 | Join playback and time the finish by hand. | Drag 7 to 11, prepare during four beats and stop automatically. Both limits accept 1/16-beat steps. |
| Keep one part of another pass | Load the earlier performance or reconstruct its control points. | Compare in place. Copy a control, the mix, sections or all lanes. Undo once. |
| Return to an older version | Find a recent take by its time. | Rename it and reopen its region. The previous performance survives a successful punch, even after importing it through Code. |
| Play against local audio | Schedule the first beat and set a manual offset. | Track the playback clocks throughout the pass. Optionally fit clearly counted beats inside the loop. |
| Launch a partial section | Edit the attached take in the timeline. | Use the section pads for up to 64 segments on the recording grid. |

## Decisions

**Keep the draft safe.** The performance stays in the existing editable table. A name and last region live with a shelf entry. Comparing versions cannot substitute a different song or tempo. A staged edit can be performed before it is sent to Code. The six-slot shelf is intentionally small. Save important versions as projects or songs before they rotate out.

**Keep the controls close to the work.** Dragging the existing ruler opens the same controls as Region. Comparison appears only with a matching performance. The dashed control overlay shares the vertical scale of the current lane. Existing point handles stay available. Fit beats appears with a linked reference. Both features use the existing panes.

**Protect both boundaries.** At In, a value already held by the other take must be heard even if there is no event on that beat. At Out, restore what the original would be doing there, including any intervening section jump. The scheduler clips requests that look ahead through Out. Already sounding notes and effect tails can still decay. See [the merge](../src/lib/take-comp.ts) and [the query wrapper](../src/lib/punch-playback.ts).

**Separate clock error from performance timing.** The [clock follower](../src/lib/clock-follow.ts) rejects unstable estimates and schedules short, bounded corrections. The signed manual offset remains useful for equipment delay. [Beat fitting](../src/lib/reference-fit.ts) changes the timing of the reference only when requested. A weak fit leaves the passage alone. Listen with fitting off when checking swing or intentional rubato. Fitting cannot infer a missing downbeat or correct a wrong beat count reliably.

## Verification

- The Windows source suite passed 470 tests, up from 441. TypeScript and the production build passed. The main renderer bundle was 365.92 kB gzipped. Vite still warns about large chunks. The feature adds no runtime dependency.
- [Region tests](../tests/take-comp.test.ts) exercise held controls, resets, missing lanes, explicit boundary events, source phase and repeated Strudel queries. [Overdub tests](../tests/overdub.test.ts) check the count-in, early finish and restoration. [Ruler tests](../tests/take-region.test.ts) cover reverse drags and partial final bars.
- The [Electron exercise](../scripts/check-punch.mjs) used a generated local eight-beat timing signal. It found eight attacks with a 48 ms maximum correction, checked reference start positions during lead-in and preview, replaced only pan, verified undo and protected the original. It also checked a 1/16-beat punch at the start. In a separate 760 × 590 check the open editor measured 712 × 486 with no horizontal overflow.
- [Clock simulation](../tests/clock-follow.test.ts) adds 300 parts per million of drift for three minutes. The uncorrected difference would reach 54 ms. The corrected elapsed time finished within 2 ms of the target. [Fit tests](../tests/reference-fit.test.ts) exercise uneven and missing attacks, opposing stereo signals, ambiguity, noise, phase wrap and cancellation.
- [Verification runs](https://github.com/generalgroovy/strudelgedudel/actions) identify the exact revision tested on Windows and Linux. [Release manifests](https://github.com/generalgroovy/strudelgedudel/releases/tag/v0.24.0) identify each archive and its application content. Automated timing tests cannot establish acoustic latency, physical controller response or listening quality on real mixes.

## Next work in order

1. Allow one suspect beat marker to be moved or locked by ear. Judge it on syncopated and sparse passages, with a reversible return to the detected map.
2. Keep several named regions for repeated practice and let a player retain a preferred version per region. Preserve the single editable take on export.
3. Measure end-to-end delay with an optional hardware loopback check. Keep measured device delay separate from musical offset and clock tracking.
