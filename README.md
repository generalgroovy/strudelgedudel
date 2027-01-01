# strudelgedudel

A Windows and Linux desktop studio for learning [Strudel](https://strudel.cc/), transcribing by ear and writing songs. You can start with a grid, a lesson, a local recording or an empty editor. The instrument patterns and song structure are visible as editable code. The bundled lessons, synths and songs work offline.

[Download the desktop app](https://github.com/generalgroovy/strudelgedudel/releases/latest) · [First song](#make-a-first-song) · [Keyboard](#code-and-keyboard) · [Implementation](#how-it-works) · [Engineering review](docs/REVIEW-0.20.md)

## Open the app

- **Windows x64** — Extract the complete ZIP and run `strudelgedudel.exe`. Keep the files together.
- **Linux x64** — Install the Debian package and open **strudelgedudel** from Applications. The tar archive is also available.
- **From source** — [Install the desktop shortcut](#build-and-install-from-source) with Node 24. Upgrades keep the local desktop profile. Quit and reopen to use the new version.

A fresh profile opens **Learn**. Returning users resume their local draft. **Ctrl+K** searches tools, lessons, functions, runtime names and songs. Type `>` for commands or `@` for names in the draft.

## Make a first song

1. Press **Ctrl+N**. Choose **Starter**, **Loop** and a tempo. **Create song** writes the parts to Code. Press **Ctrl+Enter** to hear them.
2. Open **Parts**. Solo the kick and bass with **S**. Use **Reset** to hear everything again. Click the bass name to find the code, or **⋯** to adjust gain and add a filter.
3. Choose **Apply** to hear an edit on the running clock. **Ctrl+Enter** starts at bar one. **Esc** stops playback after any open editor popup closes.
4. Open **Sections → Create sections**. Duplicate the four-bar section. Name the first one *Intro* and turn off a few parts there. Use **▶** to hear a section on repeat. Press **Ctrl+Enter** to play the full draft.
5. Press **Save** for a named version in **Songs**. Use **Tools → Export WAV…** to render an audio file. [Export the project](#save-undo-and-recover) to move the editable work to another computer.

![Code with a six-section song, bar ranges and the instrument choices for one section](docs/code-sections.png)

One cycle is one bar of four beats at the studio tempo. At 120 BPM one bar takes two seconds. A Strudel program can set its own tempo.

### Choose a starting point

| Start in | Use it for | How it reaches Code |
| --- | --- | --- |
| **Learn** | Edit a short example in **Try**. Preview it and follow the sounding words. | **Load** copies the edit. **Load ▶** also plays it. |
| **Experiment** | Build a 4–512 beat loop on the drum and melody grid. Use the overview to move through a long pattern. | Use the linked loop or **Arrange track** for an intro, full section, breakdown and return. The project keeps the loop. |
| **Code** | Type a pattern, work in splits or press **Ctrl+N** to choose components. | Edits update the shared draft immediately. Playback changes on an explicit play or apply. |
| **Transcribe** | Loop a local file, find the pulse and write what you hear. | The waveform and Code open together. Enter the notes by ear. |
| **Songs** | Browse versions, practice parts or open the bundled **Breakbeat 199** at 199 BPM. | Load a version explicitly. **Undo** restores the earlier draft and tempo. |
| **Tools → Arrangement** | Plan song form in a voice-by-section grid. | **Preview** plays the plan. **Send to Code** replaces the draft and tempo with editable Strudel. |
| **Tools → Rework** | Compare speed, pitch, filter, room and echo settings. | Keep an idea in Code, then save a version. |

In **New song**, **Beat** selects kick, snare and closed hat. **Starter** adds bass, chords and melody. **Clear** lets you choose any combination or create a blank draft. The setup is remembered after creation.

- **Loop** plays the selected parts together. **Song** lays out 28 bars. **Live layers** gives each instrument a separate `$:` line.
- Choose **32nd-note grid** for eight slots per beat, **Numbered steps** for hit positions, **Compact** for short patterns or **Euclidean** for distributed hits.
- **Open full example** loads the [commented tutorial song](songs/new-song.strudel) at 120 BPM. Use its selectors to compare rhythm, bass, chord and melody techniques.
- Set a saved version as **Default song** to access it from **Songs → Open default**. The latest draft takes precedence at startup.

## Edit parts in Code

Choose **Parts** or put the cursor on a voice and press **Ctrl+.**. Each Code split can show a different side panel.

| Control | Result |
| --- | --- |
| **+ Add** | Choose several instruments at once. The editor keeps selected text, chooses available names and connects the new parts to supported outputs. Check **Sections** to limit where they play. |
| Part name | Jump to its source. Use **⋯** for controls, effects, duplication and removal. |
| **M**, **S**, **Reset** | Mute, solo one or more voices, or clear the temporary mix. Only future events change. Already scheduled sounds and tails can finish. |
| **//**, **Restore** | Save the original expression in a comment beside `silence`. Other voices and the disabled part’s connections stay intact. Restore brings the expression back. |
| **Duplicate** | Make a separate copy of the voice and its supported routes. Edit its sound or rhythm without changing the original. |
| **Remove** | Delete a part and its recognized routes. **Ctrl+Z** in the editing pane reverses the operation. |
| **+ Control or effect** | Add gain, pan, filters, reverb, delay, envelope stages or speed changes. Use the slider or enter a value. **×** removes a simple call. |

A control such as `.gain(.4)` edits the number in Code. A patterned value such as `.gain(sine.range(.1,.4))` opens at that expression for manual editing. This keeps modulation and comments intact. Each completed change is one editor undo step. Apply it when ready.

**What persists** — Code edits, including disabled parts, travel with the source. Code **M** and **S** are shared session switches and clear on load. Solo still respects the currently playing section and the template’s **Part** selector. Previews use their own source and bypass the temporary Code mix.

The editor recognizes common `stack()`, `arrange()`, labeled layers, named registrations such as `.p('keys')` and generated songs. Very large mixes show 64 parts per page. For stable identity, name repeated layers. With complex shared dependencies a voice can appear as one group, or the editor can ask you to edit the source directly. Mute is useful for trying a change there.

## Arrange sections

### Work on the current draft

**Code → Sections** reads the actual program. On a supported loop, **Create sections** wraps the existing material in an arrangement. It can name inline voices so they become individually selectable.

- Select a row to jump to the section and see its parts. **▶** plays that section without loading it. **End** stops the preview.
- Set **Name** and **Bars**. Change inclusion by clicking the part names. A crossed-out name is disabled in **Parts**. Excluding a part in one section leaves its declaration available elsewhere.
- Use **↑ / ↓** to move a section. **Duplicate** copies its pattern references. **Split** divides its time in two. An odd extra bar stays in the first half. **+ Section** inserts a new section after the selection. **Remove** keeps at least one.
- The bar marker follows an unchanged playing draft when timing is known. In a template set **Part** to **song** to hear the order. The editor supports up to 64 sections and new lengths of 1–512 whole bars. Existing fractional lengths remain readable.

A duplicated section shares named voices. To vary a single instrument in a later section, duplicate the **part**, edit the copy, then use **Sections** to choose where each version plays. Some expressions can only be moved or timed here. Edit custom routing in Code.

### Plan visually

![The visual Arrangement with section lengths, voice routing and an inspector](docs/arrangement.png)

Open **Tools → Arrangement**. The ruler shows relative section lengths. Rows are voices, columns are sections. Click a cell to include a voice, or use **Arrow keys** and **Space**. **Home / End** move to the first or last section in the row.

Select a name to edit the voice or section below the grid. Set the pattern, sound, gain and pan. Add, duplicate, move, split or remove material. Preview one voice, one section or the whole plan. The duration follows the section lengths and tempo. Visual arrangements support 12 voices, 32 sections and 1–64 bars per section.

**Arrangement is a separate project model.** Its mute and solo choices are saved and influence the generated song. Use **Reset mix** before sending if you want every routed voice. **Send to Code** creates a program you can continue editing with **Parts** and **Sections**. Later hand edits stay in Code. Sending again replaces those edits. Use **Undo** to recover the previous draft.

## Render a WAV

Open **Tools → Export WAV…** or **Draft tools & snapshots → Export WAV…**. Choose the first bar, number of bars and optional effect tail. If Code has a temporary mix, choose whether to include it. For one instrument, solo it and render with the mix enabled. The renderer runs the current Code draft, including edits you have yet to play.

- Stereo PCM, 44.1 kHz, 16-bit. The exporter only reduces the level if a peak exceeds full scale. Both channels receive the same adjustment.
- Up to 512 bars per request, three minutes including the tail, and 12,000 onsets. Choose a shorter passage for dense or long songs. **Cancel** discards the render.
- Bars are one-based. The range includes notes starting inside it. Sounds from earlier bars do not carry in. Add 1, 2 or 4 seconds to hear releases, delays and reverb after the last bar.
- The estimate uses the toolbar tempo. The render uses the initial evaluated tempo. Random patterns can vary on each run. External devices, the reference recording and the official editor are outside the render. Start with bundled sounds when checking a silent result.

## Code and keyboard

Choose **Development** for editing or **Performance** for larger type and event-driven visuals. **Split right** and **Split below** show the same draft with independent cursors, scroll positions, modes and **Follow playback** settings. Typing reveals your cursor. Playback follows sounding words when the editor is unfocused.

| Keys | Action |
| --- | --- |
| **Ctrl+Enter** / **Ctrl+Shift+Enter** | Play from the beginning / apply on the current draft clock. From stopped playback or a preview, either starts the draft. |
| **Space** / **Esc** | Play or stop outside an input or button / dismiss the current popup or stop. On a focused waveform, Space controls that recording. |
| **Ctrl+N** / **Ctrl+K** | New song / search the studio. Page Up and Page Down browse results. Hold Ctrl to change search category. |
| **Ctrl+Shift+K** | Open the draft outline. |
| **Ctrl+.** / **Ctrl+Shift+/** | Open part controls at the cursor / comment or restore the part. Alternatively, search **Ctrl+K** for **Edit part at cursor** or **Comment or restore part**. |
| **Ctrl+/** / **Ctrl+D** | Toggle ordinary line comments / add the next matching selection. |
| **Ctrl+Space** / **Tab**, **Shift+Tab** | Show proposals / move through snippet fields. Confirm with Enter. |
| **F12** / **Alt+Left** | Jump to a local definition or open a function reference beside Code / return from a local jump. |
| **Ctrl+F** / **Ctrl+Shift+F** | Find with an empty selection or format selected code / format the selection or entire draft. **F3** finds the next match. |
| **Ctrl+Z** | Undo text, formatting or a part or section edit in the active editor. The toolbar **Undo** handles loads and project transitions. |

**Writing faster** — Try `bassline`, `drumloop`, `layers` or `songform` on an empty line. Type a dot after a pattern for methods grouped **By use** or choose **A–Z**. Inside `sound()` and `s()`, proposals include built-ins and literal sample names declared in the draft. Other contexts offer pitches, chords, scales, cutoff values, local properties and methods. Hover for a signature. The strip below Code marks the active argument.

**Editing patterns** — Double-click a word inside quotes to select the phrase. Type brackets, parentheses, braces, angle brackets, quotes or backticks to wrap a selection. Gutter arrows fold multiline calls. **Draft tools & snapshots → Formatting** controls spacing, grouping and indentation depth by function type.

**Playback and debugging** — Click the clock for **Player**. Watch the highlighted tokens, hold the live list and select a token to jump to Code. A changed draft hides the old highlights. **Inspect events** stops playback and queries the first four cycles, displaying up to 512 events with timings, parameters and source links. It executes the program. Compile errors with a location get a gutter mark, underline and **Go to error**.

**Workspace** — Use the pane menu to split, focus, restore or close. Drag dividers or focus one and use arrows, with Shift for larger steps. **Tools → Workspace** controls theme, density, font size, presets and display. **Auto** stacks narrow layouts. **Split** retains resizable panes. **Stack** uses one scrollable column. Up to 12 panes share the workspace. Reference audio and Official Strudel each use one pane.

## Learn the language

- **Learn** keeps the chapter list or the Chapter and Section selectors visible. Start with cycles and notes, then move through rhythm, harmony, synthesis, form, polymeter, generative variation and transcription. Star a lesson or function to find it in **Favorites**.
- **Try** opens an editable example. **Ctrl+Enter** previews it here. **Reset** reverts it and **Done** collapses it. Practice edits live in that pane until you close it or quit. Load an edit into Code to keep it.
- **Functions** groups signatures and playable examples by purpose. Expand the arrow next to an entry for notes. In **Effects**, compare plain and processed bars with **Preview**. Download the [track](docs/TRACK-CHEAT-SHEET.md) and [effects](docs/EFFECTS-CHEAT-SHEET.md) guides as Markdown.
- **Tools → Language** searches mini-notation, globals, Pattern members, controls and helpers from the installed runtime. **Implementation** shows the local definition or generator. Try `parse`, `samples` and `_fast`. Aliases can share a definition and some functions lack parameter notes.
- **Songs → Breakbeat 199 → Load full song** opens the eight-section study at 199 BPM. In **Player**, compare the drum loop with the full song. Choose **Play full song** to return from practice.
- Five optional helpers extend the language. `atlasScene` and `atlasArrange` combine named voices and scenes. `.atlasEuclid`, `.atlasGhost` and `.atlasDust` transform patterns. Source export includes the helper definitions when needed.

## Transcribe a recording

1. Open **Transcribe → Open local audio**. Click the waveform to seek. Drag between downbeats to loop a passage. Drag either edge to trim. **Play from A** restarts at the first marker. Seeking outside the loop keeps both markers and disables looping.
2. **Fit A–B** magnifies the passage. Zoom with **+**, **−** or **Ctrl+wheel**. Pan in the overview. **0** shows the file. **[** and **]** step through adjacent passages.
3. On the waveform, **← / →** seek 50 ms, or 1 ms with **Shift**. Press **A** or **B** to set a boundary. In a time field **↑ / ↓** adjust 1 ms and **Shift+↑ / ↓** adjust one decoded sample frame.
4. Slow playback and enter the beat count. **Use … BPM** sets Code tempo from the original passage. You can also tap four beats. Write one layer at a time and switch between the recording and your draft.

Decoded loops use the audio clock. **Keep pitch** precomputes passages from 80 ms to 60 seconds within a 64 MiB output budget. For precise speed changes outside that range, turn it off and expect pitch to change with speed. Large files or unsupported decoders use a labeled streaming fallback with approximate looping. Transcription is manual. The app does not identify songs or separate stems.

## Save, undo and recover

| What you need | Use |
| --- | --- |
| Resume on this computer | Autosave stores the project locally. If **Unsaved** appears, use **Export a copy** before closing. A failed read protects the original document and offers a backup. |
| Save a named version | **Save** records Code and tempo in **Songs**. Transfer these versions using **Songs → Import, export, and storage → Export saved songs**. Import appends versions and handles ID collisions. |
| Save a quick checkpoint | **Draft tools & snapshots → Save snapshot** keeps up to eight code and tempo snapshots in the project. |
| Recover an older project | **Tools → History** shows local revisions. Review code and notes, then **Restore project**. Toolbar **Undo** returns to the previous project. |
| Move editable work | **Tools → Workspace → Export project** includes Code, BPM, loop, Arrangement, Rework, notes, snapshots, favorites and lesson progress. Import the registry separately. Reopen local audio on the other device. |
| Share one pattern | **Draft tools & snapshots → Export .strudel** saves the source. External samples and devices remain separate dependencies. |

History checkpoints can occur before structural edits and loads, after a three-second pause or every 30 seconds during continuous edits. Consecutive identical states are skipped. History retains up to 40 projects within 32 MiB. Disable or clear it from its dialog. History, registry and workspace preferences stay separate. Audio buffers, filenames and loop markers stay in memory. Notes you type are part of the project.

Drafts above 60,000 characters can be reopened and exported. Shorten them to play, inspect, render or save a named song. JSON imports accept up to 32 MiB each. Available local storage can be smaller.

## Connect a controller

Open **Tools → Controllers**, enable an input and watch **Last input**. Choose **Learn** beside an action and press the physical control. Mappings are saved on this device.

- **Gamepad** uses the standard Xbox-style mapping. A toggles playback, B stops, X applies edits, and LB/RB change tempo by one BPM.
- **MIDI** accepts notes and button CCs. For a Traktor F1 or X1, select [MIDI mode](https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode) and check the port.
- **X1 USB** targets the Traktor Kontrol X1 Mk1 through WinUSB on Windows or an accessible USB interface on Linux. Close other software using the device first. Physical support depends on firmware, drivers and the input port.

## How it works

The editable draft, the program playing and the saved song are separate states. Browsing or typing can leave the last submitted pattern playing. An explicit load changes the draft and tempo. A linked Experiment loop can also revise its own running pattern.

| Layer | Responsibility and entry points |
| --- | --- |
| Desktop | [Electron main process](desktop/main.cjs) serves bundled files over the local `atlas` protocol. [Host](src/main.ts) routes commands and connects the [workspace tree](src/lib/workspace.ts) to views. |
| Code | [CodeMirror editor](src/ui/editor.ts) broadcasts a change set to sibling editors. [Proposals](src/lib/code-assist.ts), [semantic roles](src/lib/editor-semantics.ts) and [formatter](src/lib/format-code.ts) work on source without playing it. |
| Structural edits | [Parts](src/lib/parts.ts), [voice edits](src/lib/part-edits.ts), [controls](src/lib/part-controls.ts) and [section edits](src/lib/song-form.ts) use Acorn syntax ranges. Each plan targets the current source, declares replacements and sets a new cursor. One editor transaction applies it. |
| Visual tools | [New song](src/lib/new-song.ts), [Experiment](src/lib/loop.ts), [Arrangement model](src/lib/song.ts) and [grid](src/ui/arrangement.ts) compile bounded inputs to ordinary Strudel. The project saves the visual models alongside Code. |
| Evaluation | [Audio client](src/lib/audio.ts) sends source, tempo and request identity to a persistent [engine](src/engine.ts). [Program preparation](src/lib/engine-program.ts) instruments loops and [mix gates](src/lib/mix.ts) in an evaluation copy. Source maps point back to the original text. |
| Sound and feedback | The bundled interpreter queries pattern events and schedules Web Audio. [Live timing](src/lib/live.ts) maps the audio clock to beats and token ranges. Frame, channel and request checks discard stale results. |
| Render | [Export dialog](src/ui/export-wav.ts) starts a separate engine frame. [Renderer](src/lib/render-audio.ts) queries the range, sorts onsets and schedules SuperDough on an offline audio context. [WAV encoder](src/lib/wav.ts) interleaves PCM. The frame is discarded after success, cancellation or failure. |
| Local audio | [Waveform](src/ui/waveform.ts) draws cached peaks. [Recording](src/lib/recording.ts) owns clock and loop boundaries. [Stretch](src/lib/stretch.ts) prepares bounded pitch-preserved loops. |
| Persistence | [Project](src/lib/project.ts), [file operations](src/ui/project-files.ts), [revision history](src/lib/history.ts) and [song registry](src/lib/registry.ts) keep independent recovery and transfer paths. |

See the [source reading guide and exercises](LEARNING.md), [architecture](docs/ARCHITECTURE.md), [technical overview](docs/TECHNICAL-OVERVIEW.md), [DAW and IDE comparison](docs/REVIEW-0.20.md) and [Strudel research](docs/RESEARCH.md).

## Build and install from source

Use Node 24 and the committed lockfile. On Windows PowerShell, `npm.cmd` works when script execution is restricted.

```sh
git clone https://github.com/generalgroovy/strudelgedudel.git
cd strudelgedudel
npm run desktop:install
```

This installs locked dependencies, builds for the current platform, copies a standalone version to a per-user folder and creates the shortcut. Linux also gets an Applications entry. The installer upgrades the previous Strudel Atlas shortcut. To develop instead, run `npm ci` in the checkout, then choose a command below.

| Command | Purpose |
| --- | --- |
| `npm run desktop` | Build and open the desktop window from the checkout |
| `npm run dev` | Build the engine and run the local Vite server. Restart after engine changes |
| `npm run check` / `npm test` | Check TypeScript / run domain, interpreter, learning and project tests |
| `npm run build` / `npm run preview` | Bundle both engine and host / serve the production bundle locally |
| `npm run desktop:package` | Build a standalone executable for this platform |
| `node scripts/check-desktop.mjs` | Test shortcut installation and upgrades in a disposable location |
| `node scripts/test-player.mjs` | Launch the packaged desktop with isolated data and test editing, audio, persistence and recovery |

[GitHub Actions](https://github.com/generalgroovy/strudelgedudel/actions) checks Windows and Linux. The [release workflow](.github/workflows/release.yml) prepares archives, a Debian package and manifests for a draft release. See [HANDOFF.md](HANDOFF.md) for continuation and verification.

## Runtime, privacy and trust

**Play, Apply, Preview, Inspect and Render execute JavaScript. Only run code you trust.** Loading and importing are separate from execution. The opaque-origin iframe limits access to the project, but arbitrary code can use available browser APIs, make network requests or consume CPU and memory. Loop checks and engine replacement cannot contain every blocking program.

Local drafts and recordings stay on this device. The app has no analytics or server-side project store. User programs can add network behavior. **Ctrl+K → Official Strudel → Load current draft** opens a third-party online editor with source in the URL fragment. It has its own runtime and playback. Unload or close the pane to remove it. To migrate from an older browser profile, export and import the project and saved songs separately.

The runtime pins `@strudel/web` 1.3.0 and the core, mini, tonal and transpiler packages at 1.2.6. Tests select the ESM builds used by Vite. External documentation can describe a different version.

## Attribution and license

strudelgedudel builds on the work of the [Strudel contributors](https://codeberg.org/uzu/strudel), including Alex McLean and Felix Roos, and the wider TidalCycles community. It is an independent project. Original explanations, exercises and helper code are provided under **AGPL-3.0-or-later**. See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md) for details and dependency licenses.

The Beethoven study uses newly entered notes from a public-domain composition excerpt and a teaching accompaniment. It includes no recording or modern score edition. Rights to reference recordings and imported material remain separate.
