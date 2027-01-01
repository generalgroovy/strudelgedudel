# Song editing review · 0.20

The core task is to hear an idea, change one instrument, turn a loop into sections and take the result out of the studio. The best existing feature is the connection between the sound, the highlighted source and the explanation of a function. Keep that connection visible during production.

## Method

I compared documented operations in widely used DAWs and IDEs with the installed 0.19 Windows desktop and the 0.20 candidate. The desktop checks used disposable profiles, a generated Starter project, the built-in visual arrangement and synthetic audio probes. The comparisons below describe specific product workflows. They are not rankings or timed usability studies.

## What to borrow and what to keep

| Reference workflow | Friction observed in 0.19 | Change in this build |
| --- | --- | --- |
| [Ableton Live Session View](https://www.ableton.com/en/live-manual/12/session-view/) organizes clips around tracks and scenes. [Bitwig](https://www.bitwig.com/userguide/latest/one_daw_two_sequencers/) supports experimenting in a launcher alongside linear arrangement. | Each visual voice and section needed a separate card. Checking which voices enter together required scrolling between them. | A single matrix shows voices against sections. Preview a voice, a section or the plan. The ruler communicates relative duration. Explicit Send to Code keeps experimentation separate from the current program. |
| [Logic Pro arrangement markers](https://support.apple.com/en-ae/guide/logicpro/lgcpf7c0a3d7/mac) move and copy whole song regions. | Reordering a draft involved moving complete source pairs with labels and commas. Changing duration required recalculating the following bar numbers. | Select a named section, split or duplicate it, move it and change its length. The sidebar derives each span from preceding durations. The marker follows playback only with reliable timing. |
| [FL Studio Playlist](https://www.image-line.com/fl-studio-learning-content/fl-studio-online-manual/html/playlist.htm) distinguishes reused patterns from independent copies. | A copied reference could still share the original voice. The editor gave little help making a new variation. | Duplicate a section to reuse its named parts. Duplicate a voice to make an independently editable definition. Select where each plays. Direct edits keep both decisions legible in the source. |
| [VS Code code actions](https://code.visualstudio.com/docs/editing/refactoring) and [IntelliJ intentions](https://www.jetbrains.com/help/idea/intention-actions.html) offer operations at the current expression. | A general line comment can leave a missing binding. Removing one voice can affect several lists, a selector and a shared stack. | [Ctrl+.](https://code.visualstudio.com/docs/reference/default-keybindings) opens actions at a part. One transaction updates supported references. A reversible comment preserves routing and uses a silent placeholder. Unknown dependencies get a manual fallback. |
| [Strudel pattern factories](https://strudel.cc/learn/factories/) and [audio effects](https://strudel.cc/learn/effects/) let patterns feed controls. | A fixed set of sliders for every voice would compete with the program and could flatten modulation. | Only the expanded part shows controls. Numeric edits target one literal. Pattern arguments jump directly to their source. Function help, examples and the running language index remain available beside the edit. |
| [Ableton Arrangement View](https://www.ableton.com/en/live-manual/12/arrangement-view/) makes time position central to auditioning a change. | Applying an edit restarted the performance, forcing a long wait to hear a later section. | Apply can keep the live draft clock. Ctrl+Enter still starts at the beginning. A section preview is a separate loop. Editing a previewed section stops its stale preview. |
| [Live audio export](https://www.ableton.com/en/live-manual/12/managing-files-and-sets/) includes track and time-range choices. [OfflineAudioContext](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext/startRendering) produces an audio buffer from scheduled Web Audio nodes. | Source and project transfer existed, but there was no audio deliverable. | Export a range of Code, optionally with the current mix and tail. A disposable engine owns the offline context. Solo provides a straightforward path to one instrument. |

## Keep the learning workflow small

The first screen remains Learn. Parts and Sections share one optional rail per editor. Two splits can show both. Search, cursor actions and direct buttons reach the same operations. A separate visual arrangement remains useful for musicians who start from form. It has a bounded data model and an explicit conversion into Code. Treating every JavaScript program as a reversible grid would obscure custom functions, conditionals, effects and generative voices.

The project already supports waveform navigation, pitch-preserved looping, project revisions, controller mapping, a live event list and local runtime documentation. The production tools reuse those systems. No new runtime dependency, network service, project store or media upload was added. The visual track fields accept older projects with centered pan and inactive solo.

## Verification

| Check | Observation |
| --- | --- |
| Same generated 28-bar Starter song | 0.19 exposed jump, M and S on a lane. 0.20 adds a direct reversible comment and a detail control. Sections shows six labeled ranges and the component choices for each. |
| Same five-voice, four-section visual study | Nine separate voice and section cards became one matrix of 20 routing cells with one active inspector. Arrow keys move between cells, Space toggles a route. |
| Source integrity | Tests apply the change sets to CodeMirror states and query actual Strudel events. Cases include disabled parts, duplicate names, aliases, labels, shared dependencies, section moves, blank sections, fractional durations, odd splits and undo. |
| Playback | A desktop test waits for bar two, splits a section and applies the draft. It checks the marker returns on the running clock, then verifies undo selection and removal. Scheduled tails can continue. Timing is not a guarantee of gapless output under load. |
| Audio file | One bar starting at bar three at 120 BPM plus one second of tail gives 132,300 stereo frames at 44.1 kHz. The probe reads PCM and checks a nonzero peak. It also checks silent input and cancellation. |
| Size | The minified host entry grew from approximately 315 kB to 330 kB gzip. The larger Vite chunk warning remains. Documentation and implementation indexes stay separate. |

The initial narrow split check revealed a pinned column intercepting clicks. At very small widths it now scrolls with the matrix. Pressing Enter to confirm a numeric change initially leaked a newline into Code. Input handling now consumes the key. Undoing a split exposed a selection mismatch. The editor now uses the restored cursor to locate the section. These checks complement [the packaged suite](../scripts/test-player.mjs), [Code workflow](../scripts/check-production.mjs), [Arrangement workflow](../scripts/check-arrangement.mjs) and [render workflow](../scripts/check-wav.mjs).

The Windows candidate passed all 376 Node tests, the production build, shortcut upgrade and reinstall checks, and the complete packaged Electron suite. One earlier full run timed out waiting for a Rework highlight while a second window was being exercised. The same packaged binary passed the unchanged suite in isolation. This does not establish a cause or a maximum latency on other computers.

## Remaining limitations and next work

1. **Audition transitions.** Add a quantized jump to a section within the complete playing arrangement, with an explicit return to the previous clock. Current previews start a standalone pattern. Earlier tails and stateful transformations can differ.
2. **Finish longer recordings.** Test dense scores, long releases, stateful effects, repeatability of random voices and memory use before increasing the three-minute bound. A range includes only new onsets. Separate solo exports can interact differently with shared effects. There is no batch stem or mastering pipeline.
3. **Make complex edits easier to verify.** Offer a proposed diff for shared helpers or unusual routing. Use named layers when mixing repeated anonymous patterns because ordinal identity can change when a copy is inserted. Keep manual Code editing available.
4. **Check with musicians and devices.** Measure task completion and error rates with new learners and experienced live coders. Compare exported audio by ear with live playback on target systems. Simulated controller dispatch and nonzero PCM cannot establish physical device compatibility or listening quality.
