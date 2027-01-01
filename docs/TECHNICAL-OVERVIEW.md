# strudelgedudel technical breakdown

Start with the [rebuild guide](../LEARNING.md) for a reading order and exercises. The [design study](WORKBENCH-RESEARCH.md) follows a note through playback and inspection. The [0.18 review](REVIEW-0.18.md) covers practice, media timing, recovery and mixer behavior.

| Layer | Implementation |
| --- | --- |
| Desktop | Electron with a local application protocol. Windows and Linux packaging. |
| Interface | TypeScript, HTML and CSS built by Vite. CodeMirror 6 provides completion, diagnostics and live source marks. |
| Interpreter | Bundled Strudel runs in a persistent iframe. Strudel's scheduler sends scheduled events to Web Audio. |
| Timing | The renderer aligns events with the audio clock to highlight the active beat, pad and source token. |
| Recording | Record sections, mix and controls. Overdub a passage with a four-beat lead-in. Compare versions and keep a single lane or the full region. Preview, undo, inspect or render the result. |
| Transcription | Open local audio, select a loop and count beats. Sync automatically follows the Code clock. Fit beats can even out a drifting performance while preserving the original file and average tempo. |
| Experiment | Drum and melody controls generate ordinary Strudel. One cycle is four beats at the app's tempo setting. The 4–512 beat loop uses a bounded editing window and a full overview. |
| Storage | One autosaved project plus transactional local revision history. The registry, six local takes, layout and preferences stay independent. Export project and saved songs separately for portable backups. |
| Controllers | Standard gamepad buttons and triggers, MIDI notes and CCs, and native USB input for the X1 Mk1. Transport, section, take and tempo actions share the same command paths as the interface. |

The audio path is **controls or Code → Strudel source → interpreter → scheduler → Web Audio**. Scheduled events also carry source locations back to the editor. Compile errors are tied to the submitted source so past failures cannot mark a newer draft.

The main entry points are **Learn**, **Transcribe** and **Experiment**. Learn opens lessons, effects examples and function reference. Learn and Functions scroll their results separately from controls. Learn keeps a chapter sidebar at wide pane widths and uses Chapter and Section selectors at narrow widths. Both jump inside the same lesson scroll area. Code groups proposals by use by default and offers a local A–Z preference. Transcribe pairs reference audio and Code. Experiment gives you a visual grid. Arrange track writes each active voice once, reuses those patterns through Strudel’s arrange function, and keeps the original loop in the project. Play, BPM, Undo and Save are shared.

| Source | Responsibility |
| --- | --- |
| desktop/main.cjs | Native window and application protocol |
| src/main.ts | Commands, workspace and persistence |
| src/lib/audio.ts and src/engine.ts | Interpreter messages and playback |
| src/lib/live.ts | Audio clock and live event mapping |
| src/ui/transport.ts and src/ui/events.ts | Shared play position, independent example highlights, polyphonic event roll and source jumps |
| src/lib/navigate.ts and src/ui/navigator.ts | Search, draft outline, keyboard navigation and grouped results |
| src/lib/runtime-index.ts, scripts/language-notes.ts and scripts/language-source.ts | Installed globals and Pattern members, offline notes and source definitions loaded on demand |
| src/lib/controls.ts and src/lib/format-code.ts | Editor parameter controls, template options and syntax-aware formatting |
| src/lib/loop.ts and src/lib/rework.ts | Pattern generation and transformations |
| src/ui/editor.ts, src/lib/code-assist.ts, src/lib/editor-semantics.ts | Independently scrolling editor views, contextual proposals and semantic colors |
| src/ui/performance.ts | Canvas view of scheduled musical events |
| src/ui/controllers.ts and src/lib/controllers.ts | Device connections, input decoding, monitor, saved assignments and per-binding slider calibration |
| src/ui/practice.ts and src/ui/learning.ts | Session-only exercise edits and the chapter reader |
| src/lib/parts.ts, src/lib/mix.ts and src/ui/parts.ts | Static part discovery, source mapping and live mute/solo gates |
| src/lib/part-edits.ts and src/lib/part-controls.ts | Reversible source operations and numeric control edits |
| src/lib/automation.ts, src/ui/automation.ts and src/ui/automation-plot.ts | Signal parsing, source generation, gesture editing and draft audition |
| src/lib/edit-preview.ts and src/ui/edit-preview.ts | Context lines and confirmation for structural edits |
| src/lib/song-form.ts and src/ui/code-form.ts | Code section routing, changes to order and duration, independent auditions |
| src/lib/section-clock.ts and src/ui/section-launch.ts | Beat and bar cues, loop boundaries, cancellation and device-time display |
| src/ui/takes.ts, src/ui/take-dock.ts, src/ui/take-editor.ts | Session, recording controls, timeline, preview and local undo |
| src/ui/take-region.ts | Snap a ruler selection, edit In and Out, compare lanes and audition a version |
| src/lib/take-live.ts and src/lib/take-capture.ts | Schedule writes, timestamp them, track elapsed time across jumps and collect changes |
| src/lib/take.ts and src/lib/take-store.ts | Validate rows, attach or read the source table and retain named versions with optional region bounds |
| src/lib/take-pattern.ts and src/lib/take-portable.ts | Map queries onto source sections, apply mixes and controls by onset and expand standalone exports |
| src/lib/overdub.ts and src/lib/overdub-player.ts | Current-lap capture, mixing of touched parts, source routing, layer merge and restoration |
| src/lib/punch-playback.ts and src/lib/take-comp.ts | Count-in, clipping of scheduler queries, preview slices and restoration at the boundaries |
| src/lib/take-automation.ts | Range selection, linear and eased ramps, smoothing and point reduction |
| src/lib/reference-sync.ts | Beat-count tempo, presentation clock conversion, offset and linked transport lifetime |
| src/lib/clock-follow.ts and src/lib/reference-fit.ts | Correct playback clock drift, locate counted attacks, stretch beat intervals and map back to source frames |
| src/lib/song.ts and src/ui/arrangement.ts | Visual voice-by-section grid, project data, preview and compilation |
| src/ui/export-wav.ts, src/lib/render-audio.ts and src/lib/wav.ts | One-shot engine frame, chronological scheduling and stereo WAV encoding |
| src/lib/stem-zip.ts | One aligned PCM file per selected voice in a ZIP archive |
| src/ui/reference.ts and src/lib/reference.ts | Local media lifecycle, A–B operations and tempo estimates |
| src/ui/waveform.ts and src/lib/waveform.ts | Canvas, time scale, peak cache, selection and navigation |
| src/lib/recording.ts and src/lib/stretch.ts | Audio-clock loops, pitch correction and streaming fallback |
| src/lib/project.ts and src/ui/project-files.ts | Document validation, import, export, storage and Undo |
| src/lib/history.ts and src/ui/history.ts | IndexedDB transactions, scheduling, preview, restore and reset |
| src/lib/engine-program.ts | Loop budget and original source positions |
| src/lib/registry.ts | Saved song validation and transfer |

Built-in synthesized material works offline. External samples and the official Strudel REPL may need a network. Play, Apply, Preview, Inspect and Export WAV execute JavaScript inside engine frames. Use trusted patterns. See the [production workflow and evidence](REVIEW-0.20.md).
