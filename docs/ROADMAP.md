# strudelgedudel roadmap

This roadmap describes proposed work after the private v0.1 implementation. Items below are not shipped features or delivery promises. The baseline is a functioning synth-first learning workspace, a curated atlas, manual reference study, scene arrangement, and five portable helpers. [RESEARCH.md](RESEARCH.md) records the upstream capabilities behind these proposals.

## v0.2 — Deeper learning and safer iteration

| Proposal | Intended benefit | Evidence needed before calling it complete |
| --- | --- | --- |
| A/B pattern comparison with cycle-aligned switching | Compare one musical change without losing the original | State survives navigation and reload; switching preserves tempo and never leaves both versions playing |
| Event-aware exercises | Check observable rhythm or pitch properties while allowing multiple valid solutions | Acceptance rules query real patterns, explain mismatches, and accept musically equivalent answers |
| Song track and scene editing | Add, delete, reorder, and duplicate material without editing exported code | Import/export round trips preserve routing, scene order, mute state, and duration; undo restores destructive edits |
| Richer event inspection | Distinguish whole events, visible fragments, rests, and envelopes | Fractional-time cases and continuous patterns are represented correctly; display limits are explicit |
| Dependency and capability checks | Make the atlas reflect the pinned runtime as Strudel evolves | Every example runs against each proposed upgrade, broken aliases are identified, and research dates remain visible |

## v0.3 — A documented extension API

Provide a strudelgedudel extension contract over Strudel's existing `register`, parameter, and output interfaces. An extension should declare its name, purpose, compatible runtime, examples, and required capabilities. Keep exported patterns usable outside strudelgedudel by supplying their required source prelude.

Start with reusable arrangement transforms, bounded generative variation, and musical control macros. Test each helper's event timing and parameter patternification. Establish collision handling, lifecycle cleanup, versioned project references, and a way to inspect extension source. Loading arbitrary remote extension code is a separate trust decision and should require a stronger execution model before becoming a sharing feature.

## v0.4 — Instruments, MIDI, and portable musical data

| Proposal | Intended benefit | Evidence needed before calling it complete |
| --- | --- | --- |
| Web MIDI output and controller mapping | Play hardware/software instruments and map performance controls | Explicit device selection and permission flow; physical-device tests; disconnect recovery; correct timing, channel selection, and all-notes-off behavior |
| Standard MIDI file export | Move a bounded pattern passage into a DAW | Defined cycle range, tempo map, note duration and velocity policy; overlapping notes and microtonal limitations documented; round-trip checks in an independent MIDI parser and DAW |
| Local sample slicer | Turn a user-selected sound into playable slices | Local decoding, transient/manual markers, stable slice references, memory limits, import/export policy, and no implicit upload |
| Synth and effect controls tied to code | Learn a parameter by moving one meaningful control | Changes produce readable source, preserve unrelated code, and remain synchronized after manual editing |

Native Strudel support does not prove a strudelgedudel integration works. Web MIDI and audio APIs differ across browsers, so supported combinations need actual browser and device receipts.

## v0.5 — Composition, notation, and reference analysis

- **Score and piano-roll views:** show a selected finite passage using an explicit meter and quantization policy. Preserve ties, simultaneous notes, tuplets where supported, and uncertainty when algorithmic or microtonal material cannot map cleanly to conventional notation. A visualization should never silently rewrite the original pattern.
- **Recording and offline rendering:** investigate the upstream rendering path, export a defined range with effect tails, and verify duration, clipping, cancellation, and repeatability. A functioning scheduler is not evidence of a correct audio export.
- **Reference analysis assistance:** begin with optional waveform display, beat marking, and user-confirmed tempo candidates. Pitch tracking, chord inference, and transcription would be separate experimental features with uncertainty shown to the learner. Manual notes and source provenance remain first-class project data.
- **Larger musical forms:** add scene transitions, controlled automation, and arrangement-level variation. Define whether local pattern phase restarts or continues at each boundary and test both behaviors explicitly.

## Public release work

A future public release needs a deliberate hosting decision, source availability and retained dependency notices, accessibility and responsive-browser verification, storage migration tests, and tested recovery from audio initialization failures. Public snippet sharing also needs an explicit policy for code execution and reference media; the current opaque-origin iframe is not a complete untrusted-code service.

Keep “implemented locally,” “automatically tested,” “browser/device verified,” and “deployed” as separate states. Public release, accounts, and hosting are not part of the current CI workflow.
