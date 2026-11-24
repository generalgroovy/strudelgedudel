# Verification record

## Configurable loops · v0.8.0

On 2026-11-24, all 220 Node tests passed on Windows. New interpreter checks verify the final note of a 128-beat pattern at cycle 31.75, the repeat at cycle 32, odd-length timing, safe maximum source length, hidden-tail recovery through registry serialization, grid quantization, range copy/paste and volume. View tests cover independent persisted zoom/ranges and absolute playhead wrap.

The packaged desktop suite exercised lengths from 4 to 512 beats, Home/End navigation, late-beat edits, coarse/fine grids, repeat/empty extension, copy/paste/clear and Undo, actual beat-eight highlights and wrap, per-voice volume, project import, registry save and restart. In a 760-pixel window, Auto zoom reduced the editing range and the Jam pane had no horizontal overflow. The full editor, Learning, Rework, player and shortcut suites also passed. Screenshots were inspected at wide and narrow widths. Electron reported active audio output; physical listening quality was not assessed.

## Jam and Rework · v0.7.0

On 2026-11-24, all 213 Node tests passed on Windows. Rework tests query the real Strudel interpreter for rhythm speed, transposition, source locations, global-effect precedence (including trailing `all()`), tempo overrides, unchanged reset source, bounded imports and serialization. Jam tests cover groove events, mute preserving stored pads, variation and echo.

The packaged Electron suite passed Jam pad/source timing, live edits, sound/tempo, saving and draft recovery; Rework transforms, Original/Your version comparison including tempo, reset/Undo, saving without leaving the tool, restart, hand-edited draft detachment and project recovery; and the existing editor, diagnostics, learning, reference, split-pane and 199 BPM player checks. The suite also verified narrow-window reading and legacy profile/layout recovery. The shortcut test passed migration, preservation of an unrelated shortcut and reinstall.

README screenshots come from the packaged Windows application and were visually inspected. Electron reported active audio output. These checks establish runtime and UI behavior; they do not assess physical speaker output or musical listening quality. CI runs the same suite on Windows and the installed Linux Debian package.

## Learning and reference · v0.6.0

The Windows packaged suite read all chapters without selecting individual steps, jumped through the chapter index, loaded a lesson example and restored the prior draft with Undo. It saved and removed favorites, kept searches independent in split panes, played an effects example and opened related function references within the list.

Favorites survived process restart and project import. A saved sheet pane reopened in Learning at its effects chapter with its search intact. A 760-pixel window kept the split Learning pane free of horizontal overflow and placed the requested chapter below the fixed search controls. All 207 Node tests passed, including imported favorite validation and old layout recovery.

## Desktop and repository rename · v0.5.1

The installed Windows shortcut opens `strudelgedudel.exe`. The new window displayed the existing handwritten draft from the previous desktop profile. The installer test replaced a shortcut created by an earlier installer, preserved an unrelated shortcut with the same old filename and verified the new shortcut after reinstall.

All 204 Node tests passed on Windows. The packaged desktop suite checked the new application name and title, reopened a saved song and split layout, and switched a previously exported edition of Breakbeat 199 to its 199 BPM drum loop. The Linux suite also relaunches without a profile override to exercise discovery of the previous configuration directory.

## Code suggestions and navigation · v0.5.0

The Windows desktop test completed `.lp`, dismissed the menu during playback, reopened it using **Suggest code**, and inserted `lpf()` with the caret at the cutoff. It repaired an existing call in the middle of an identifier while preserving its 900 Hz argument. Mouse selection completed a built-in sound. The test edited each field in the bass snippet and observed real scheduler events from the resulting pattern.

The test also followed a local declaration and returned to its use, folded and unfolded a multiline call, replaced two selected occurrences, and completed a method in a second Code pane while the first retained its fold. The suite includes 203 Node tests, with interpreter checks for all six music snippets and the proposed Strudel names. These checks cover program behavior and playback events. Physical speaker output was not measured.

## Editor and cheat sheets · v0.4.0

The Windows packaged test typed seven opening delimiters around a multiline selection, checked that the contents stayed selected, and undid each wrap. It double-clicked inside two kinds of quoted strings and on a function name outside them. It exercised automatic closing, Find/replace during playback, Go to line and independent cheat-sheet panes.

Invalid JavaScript, malformed mini-notation and an unknown method produced editor underlines in both Code panes after Play or Inspect. A delayed failure from an older draft left the new draft clear. The test loaded the example track, undid the load and played an effect comparison offline. The 191 Node tests include executable checks for the reference examples and checks that the downloadable Markdown matches the repository editions.

## Live loop builder · v0.3.0

The interpreter tests query the generated Strudel for exact kick and snare beats, offbeat hats, melody pitches, timbre, reverb and silence. They check source locations, bounded project imports and the optional editable grid in song JSON.

The packaged desktop test starts offline in Build a loop, listens to the scheduler through the visible pad and code highlights, adds a snare after bar one, and checks that the bar advances through live edits. It changes pitches, instrument and tempo, saves and reloads a loop, and checks that loading and undoing preserve a separate handwritten draft and its BPM. The same run exercises the full 199 BPM player afterward. The README images come from the packaged Windows application.

## Desktop navigation and practice · v0.2.1

The packaged UI test starts with a fresh temporary profile, switches between a narrow stacked and split workspace, browses songs and functions, restores each search and returns to the same two-pane player. It runs the full song and drum-only practice, holds source targets across a bar change, returns to the arrangement and undoes the load. It checks a space inside the editor, the transport shortcut outside it, Escape in the workspace menu, edit/apply visibility, opening the event pane, and persistence after restart. Windows and Ubuntu use the same test.

## Desktop player · 2026-11-10

The packaged Windows executable ran the bundled 199 BPM arrangement with external HTTP requests blocked. The live editor marked simultaneous voices, cleared marks on rests and stop, and selected the correct Unicode-offset source token from the player. The same test changed a running draft, updated it, split the editor, inspected events and relaunched in the same temporary profile. The screenshot in the README shows playback after the breakbeat enters. Source-range and audible deadline unit tests complement the UI checks. The CI workflow runs the packaged interaction check on both platforms. Device-level latency and listening quality are separate from these checks.

This records private development candidates. It is a source and local-browser verification record, not a public deployment claim or a listening study.

## Breakbeat revision — 2026-10-13

- The included entry is now **Breakbeat 199**, with a matching source filename, registry ID, metadata, guide, and playable link. The current project files and production bundle contain no references to the previous song or artist.
- **199 BPM** is set in both metadata and executable source. The eight-section form remains 158 four-beat cycles, lasting about **3:11**, with tempo-relative delays. The breakbeat enters at bar 9.
- `npm test`: **151 passing tests**. Real-Strudel event checks verify alternating syncopated kicks, snare backbeats on beats 2 and 4, quieter offbeat ghosts, snare rolls every fourth bar, and tom fills every eighth. Full-form ending, section loops, part isolation, bounded gains, and exact playable-link source checks also pass.
- `npm run build`: TypeScript and both production bundles passed. Runtime dependency versions are unchanged.
- In the production browser preview, selecting **Breakbeats** and loading **Breakbeat entry** produced the correct section/part source at 199 BPM and reached **Playing** without captured errors. The full song also reached **Playing**; Stop worked. Undo restored the pre-existing draft and its tempo. A project backup was exported before testing.
- The regenerated guide link loaded in a fresh official strudel.cc editor and reached its **stop** (playing) state without captured errors. Playback was stopped and the temporary tab closed. These checks confirm loading and execution, not a full-duration listening assessment.
- Repository visibility was checked through GitHub and remains **private**. No public Atlas deployment was made.

![Breakbeat 199 in the song registry](registry-preview.png)

## Song registry revision — 2026-10-13

- `npm test`: **150 passing tests**. Ten registry tests cover bounded/inert imports, exact JSON roundtrips, preservation on ID collisions and capacity errors, search, Unicode/deep links, pane persistence, bounded study controls, and the complete real-Strudel score. The playable link in `songs/README.md` is checked against the source, normalizing Windows line endings.
- Full arrangement checks query all eight sections, finite event values, sample-free sound names, gain bounds, the decreasing outro, and silence after cycle 158. All eight practice sections loop; all six isolated parts produce events in the peak. An absent part remains silent.
- `npm run build`: TypeScript and both production bundles passed. Runtime dependency versions are unchanged.
- Browser checks used the production preview on port 4173. Registry search and browsing preserved the existing draft. Loading the peak with Bass selected produced 16 bass-only events over four cycles. The complete peak reached the **Playing** transport state with no captured browser error. Stop worked.
- Creating/editing a copy, saving current source, reloading, exporting JSON, importing an ID collision, removing/restoring a song, saving a new draft, and undoing a saved source replacement were exercised in the UI. Test-only entries were removed; the pre-existing draft was exported before testing and restored afterward.
- A section opened in its own Saved song pane. **Stack** and **Split** both persisted through reload. At 395 CSS pixels, **Auto** stacked with no document horizontal overflow, while forced **Split** retained panes. The temporary viewport override was reset. These checks resolve the old Auto/Split/Stack verification gap recorded below.
- The encoded source opened in a fresh official strudel.cc editor and reached its **stop** (playing) state with no captured console error; playback was stopped and the temporary tab closed. This confirms link loading and execution, not a full-duration human listening assessment.

The repo remains private and no Atlas site deployment is part of this revision. Browser-local saved songs require a separate registry JSON export from the existing project export. The bundled arrangement has since been revised; the current entry is documented above.

## Pane workspace revision

The promotional page layouts were replaced with a resizable pane workspace. The project format and pinned interpreter versions are unchanged.

- `npm test`: **140 passing tests**, including six new layout tests for split/close behavior, geometry, saved-state validation, independent selections, and pane limits.
- `npm run build`: TypeScript checking and both production bundles passed.
- Browser QA used the production build in the in-app Chromium browser. Desktop checks used approximately 1420–1580 CSS pixels; the narrow-screen check used **395 × 802 CSS pixels**.

| Workflow | Observed result |
| --- | --- |
| Read without loading | Searching for Euclid and selecting its reference preserved the pre-existing code draft byte-for-byte. |
| Compare cards | `Open beside` kept Euclid and EuclidRot references in distinct panes. Lesson panes independently retained their first and second steps. |
| Split and change content | Nested horizontal and vertical splits added panes. A reference pane switched to Lessons through its content selector. |
| Resize | ArrowRight moved the main split from 40% to approximately 43%; mouse dragging moved it to approximately 44%. |
| Focus / restore | Focus left one visible pane; Restore returned the full layout. |
| Layout persistence | Reload retained six panes, their selected references, the function search, and the resized ratio. The code draft was unchanged. |
| Shared code | Editing one of two Code panes updated the other immediately. The original draft was restored after the test. |
| Runtime continuity | Playback reached the running state and continued while Code panes were split, closed, and resized. Local Stop returned to stopped state. |
| Song card synchronization | Editing an individual voice's pattern updated the main Song builder. A section opened beside it; building and inspecting the arrangement returned real events. |
| Local media continuity | A generated three-second WAV decoded locally. The selected loop start at 0.5 seconds, source object URL, and duration survived splitting and focusing the Reference audio pane. |
| Official editor continuity | The actual strudel.cc editor rendered in its pane. An inserted editor marker survived Focus, Restore, and Split below. Closing removed the iframe. |
| Project compatibility | The existing project was exported before testing and re-imported afterward. The original draft was restored without automatic playback. |
| Narrow layout | Panes stacked in layout order without page-wide or pane-wide horizontal overflow. Focus exposed the full Code workspace and Restore remained reachable. |

The Reference audio and Official Strudel players each use one pane. Reopening an existing player selects that pane. Multiple Code panes share a draft; they are not independent composition buffers. The official editor has its own transport and is outside the local Stop control. No physical-device listening, touch-device acceptance, or cross-browser claim is made from these checks.

**Final view-mode check:** after the workflows above, an explicit Auto / Split / Stack selector was added so narrow windows can retain side-by-side panes. That final build passed, but the browser automation connection then timed out waiting for debugger synchronization. A fresh-tab recovery also timed out; the local server continued to return HTTP 200, and Codex queued opening the preview. The new selector's browser interaction and persistence have therefore not been verified. `docs/preview.jpg` remains a historical screenshot of the initial UI and is no longer presented as the current preview.

## Original private candidate

The remaining sections describe the earlier page-based UI and its interpreter verification. Remote-font and modal references below are historical; the current UI uses system fonts and an Official Strudel pane.

## Automated checks

- `npm test`: **134 passing tests** against the installed Strudel core, mini parser, tonal functions, and transpiler.
- Includes all **96 function examples** and **27 lesson experiments**, each queried across 16 cycles, plus metadata checks and negative parser probes.
- Arrangement tests check exact section lengths, native pattern speed, voice routing, global mutes, silent scenes, all four starters, hostile imported text, and all five portable extensions.
- `npm run build`: TypeScript checking plus production host and isolated-engine bundles passed.
- `npm audit --omit=dev`: **0 vulnerabilities reported** at verification time.
- `git diff --check`: passed.
- [GitHub Actions run 38007346565](https://github.com/generalgroovy/strudel-atlas/actions/runs/38007346565) passed clean installation, all tests, and production builds on **Node 24 / Ubuntu and Windows**, for implementation commit `c61c4a33bec149d83931e421e004e8f45a953259`.

## Local browser checks

Production output was served on loopback with `npm run preview` and exercised using Codex's in-app Chromium browser.

| Workflow | Observed result |
| --- | --- |
| Start and stop playback | Runtime reached `AudioContext` running state and Playing UI; Stop returned to the stopped transport. No unexpected runtime errors during the positive audio checks. |
| Function search and real inspection | Searching `euclid` returned three matching functions; the Euclid example returned 20 events over four cycles. |
| Custom interpreter helper | `.atlasGhost` loaded from its card and returned 28 events over four cycles. |
| Invalid code | An unknown Pattern method produced a visible error; the next valid pattern could be evaluated. The expected negative probe also logs its TypeError to the developer console. |
| Pending evaluation cancellation | A 3.5-second awaited snippet was started and immediately stopped. The frame was replaced; the cancelled snippet did not restore the Playing state after its delay. |
| Song generation | The default arrangement compiled and played; inspection of its opening returned 36 events. |
| Added voice routing | Added a sixth voice and a new section, built the song, and verified `voice6` remained in the generated section's `stack` after normalization. |
| Lesson progression | Loaded the first experiment, inspected 16 events, and moved to the next lesson step. |
| Project persistence | Draft source survived page reload. Exported project JSON was imported through the file chooser and restored without automatically executing the source. |
| Source export | Exported a custom-helper pattern at 60 BPM. The file included the selected tempo and portable helper prelude. |
| Local reference file | Opened an agent-generated three-second WAV through the file chooser. Browser media metadata reported duration 3 seconds and readyState 4. Loop controls accepted 0.5–1.5 seconds and sought to the start. |
| Official embed | The real strudel.cc REPL rendered in the modal with the selected source and explicit tempo. Closing removed its frame. |
| Responsive layout | Inspected approximately 1436-pixel desktop and 389-pixel mobile CSS viewports. Neither had page-wide horizontal overflow. Navigation scrolls within its own row on mobile. Keyboard activation of categories and helper cards worked. |

## Limits

- Event queries prove pattern semantics, not that every audio effect has been individually auditioned. Physical speakers, touch devices, Safari, Firefox, MIDI hardware, and human listening quality were not independently tested.
- The reference test verifies local-file decoding and loop setup/seek. It does not establish transcription accuracy; no automatic transcription is implemented.
- The iframe separates source execution from the host's document/storage. It is not a CPU-isolated worker, and synchronous pathological JavaScript can still stall the tab. Only run code you trust.
- The optional upstream embed and fonts need external network access. The built-in synth examples use the locally bundled interpreter.
- Repository visibility is private. No public hosting configuration or deployment is part of this candidate.
