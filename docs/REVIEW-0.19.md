# Engineering review for 0.19

## What changed for a musician

Transcribe opens beside Code. Drag a bar, press Space on the waveform, trim the downbeats, enter the number of beats and apply the original tempo. Use **[** and **]** to transcribe neighboring bars without measuring the length again. History in Tools or Draft tools can bring back a previous edit with its notes and tempo. Neither feature requires a new panel in the main toolbar.

The baseline was [v0.18.0](https://github.com/generalgroovy/strudelgedudel/tree/564647574cbd90a0df706d8d671de694429cf05a). See [the previous measurements](REVIEW-0.18.md#verification) and [the implementation guide](../LEARNING.md).

| Area | 0.18 | 0.19 |
| --- | --- | --- |
| Navigation | Native seek bar and millisecond fields | Waveform, zoom and pan, draggable edges, single-frame trim, adjacent passages |
| Repetition | Timer woke the UI to seek the media element | A decoded source loops on the audio thread. Streaming keeps the timer as an explicit fallback. |
| Tempo | Tap four beats | Taps or a known beat count divided by the recorded duration, with Undo |
| Recovery | Immediate draft, eight manual snapshots, one previous load | Same controls plus up to 40 local revisions within 32 MiB, preview, restore, opt-out and reset |
| Runtime | A host timeout could only run when JavaScript yielded | Explicit loop checks in the evaluated program and bounded startup with retry |
| Node checks | 310 passing | 341 passing |
| Main renderer bundle | About 305 kB compressed | About 315 kB compressed, no new dependencies |

## Decisions and limits

### Recording time stays independent of speed

The [waveform](../src/ui/waveform.ts) draws a time ruler and a separate overview. The [peak cache](../src/lib/waveform.ts) starts with 128-frame channel extrema and repeatedly halves the block count. Using both extrema retains brief peaks and opposing stereo signals. The renderer scans partial blocks at high zoom. It moves the playhead separately, yields during cache construction and cancels work on unmount.

[Decoding](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData) resamples to the audio context. The frame controls therefore refer to decoded sample frames. [The player](../src/lib/recording.ts) snaps A and B to those frames. It follows [Web Audio loop semantics](https://www.w3.org/TR/webaudio/#looping), including A and excluding B. Playback starts at an explicit offset. UI animation reads the presentation clock when available. Moving or pausing invalidates pending work. A timer or a stalled animation cannot delay the automatic wrap in a running buffer source.

The default mode limits encoded files to 96 MiB and estimates a 240 MiB stereo decode budget at the context rate. It checks the resulting channel count too. These are admission limits. Transient allocations during decoding, especially for multichannel audio or staged replacements, can be higher. Files beyond the budget or unavailable to the decoder can still use native media playback with approximate seeking.

### Slowing a passage

[Changing buffer playback rate](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/playbackRate) also changes pitch. For ordinary listening the media element can [preserve pitch](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preservesPitch). For precise slowed loops, [the stretch routine](../src/lib/stretch.ts) aligns overlapping windows of the chosen passage and crossfades them. The implementation uses a sparse error search and one common offset across channels. See Driedger and Müller's [review of time-scale modification](https://www.mdpi.com/2076-3417/6/2/57) for the principles and audio-quality trade-offs.

The processed buffer has `round(selectedFrames / speed)` frames and loops at normal speed. Only one result is cached. Preparing audio yields to input, and a superseded request cannot restart playback. This works from 80 ms through 60 seconds with a 64 MiB output budget. Shorter loops keep precise timing and change pitch. For larger selections the app labels approximate streaming. Disabling **Keep pitch** uses direct decoded looping. Percussive attacks can smear and mismatched loop endpoints can still click.

### Revisions are local and optional

[Project files](../src/ui/project-files.ts) keeps the existing immediate draft save path and old profile keys. This avoids an irreversible change of storage format. [History](../src/ui/history.ts) freezes an outgoing project before loads, imports, restores, toolbar Undo and destructive arrangement edits. While editing it waits three seconds after the last change or 30 seconds during continuous edits. A failed draft write triggers immediate recovery capture followed by shorter retry intervals. Startup can announce an unsaved recovery without replacing the open document.

[The archive](../src/lib/history.ts) compares consecutive serialized snapshots, retains a newest-first index and reads only one full project per preview. New data, evictions and the index commit in one [IndexedDB transaction](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction). The 32 MiB budget counts serialized project data. Index and database overhead are additional. Confirmed reset can clear orphaned records after index damage. An unreadable preference resets to off.

The file itself, its filename and transport settings never enter the project automatically. Manually entered notes, titles and links are project data and may appear in revisions. Clearing history leaves the live draft and manual snapshots intact. An abrupt shutdown can interrupt an asynchronous checkpoint. Both stores can run out of space. Use separate project and song exports as portable backups.

### Runtime recovery

[Program preparation](../src/lib/engine-program.ts) instruments explicit loops after the part mixer transforms the evaluation copy. A budget stops work after 500 ms or two million loop entries without a timer reset. Source positions map back through both transforms. The 45-second startup timeout releases queued actions and lets the user retry. The evaluation timeout remains 12 seconds.

An intentional CPU-heavy loop can trip the limit. The check cannot stop an individual blocking call, recursion, generated programs, certain worklet code or code that catches the exception. This remains a trusted-code instrument. The next containment experiment should measure a process boundary against real-time audio and source mapping.

## Verification

- [Waveform](../tests/waveform.test.ts), [recording](../tests/recording.test.ts) and [marker](../tests/reference.test.ts) tests cover reversed drags, stereo extrema, final frames, decimal wrap, cancellation, memory thresholds and repeated stepping. A one-second synthetic 440 Hz signal stayed within 1 Hz by rising zero-crossing measurement at 0.5×, 0.65×, 0.75×, 0.9× and 1.25×.
- [The packaged audio check](../scripts/check-reference.mjs) uses a generated low-level PCM fixture. It captures the actual source and observes the running context across a wrap. An [offline context](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext/startRendering) then renders three repetitions with the captured buffer, offset, speed and boundaries. On Windows at 48 kHz, the 0.25–0.75 s selection yielded 24,000 frames per repeat at 1× and 48,000 at 0.5×. Maximum absolute sample error relative to each selected or prepared buffer was zero in both cases. This tests repetition separately from pitch fidelity and speaker latency.
- [History checks](../scripts/check-history.mjs) use a disposable profile to exercise reload, escaped previews, restore, Undo, failed capture, quota exhaustion, transaction abort, opt-out and corrupt-index reset. [Engine recovery](../scripts/check-engine-recovery.mjs) stops an excessive finite loop, marks its keyword and plays a corrected draft. Existing checks cover the independent registry and draft import paths.
- Windows checks used the actual packaged app, a temporary profile, and wide and narrow windows. Controller exercises simulate input. No physical input event, human listening assessment, novice study or assistive technology session was observed. The main bundle still triggers Vite's size warning.

## Next evidence to collect

1. Listen to dense percussion, sustained chords and vocals at several rates. Compare transient accuracy and loop clicks before considering optional seam treatment. Observe real keyboard-only transcription and screen reader use.
2. Measure peak memory and first-waveform latency with long multichannel files. Consider incremental decoding if the streaming fallback is common.
3. Exercise real controller events on target hardware and compare isolated evaluation approaches against scheduling, startup latency and Stop behavior.
