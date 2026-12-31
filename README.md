# strudelgedudel

A standalone Windows and Linux music studio for learning Strudel, playing patterns and building songs. The desktop window contains the editor, interpreter, synthesizers, song registry and resizable workspace. Included songs play offline.

[Desktop downloads](https://github.com/generalgroovy/strudelgedudel/releases/latest) · [Learn the implementation](LEARNING.md) · [Engineering review](docs/REVIEW-0.19.md)

## Use the app

Open **strudelgedudel** from your desktop or Applications menu.

Press **Ctrl+K** to find a tool, lesson, function, language entry or song. Type **@** to jump to a draft name or **>** for commands. **Ctrl+Shift+K** opens the draft outline.

Use **Page Up** and **Page Down** to browse results. Hold **Ctrl** with either key to switch search categories and keep your search text.

- **Learn** keeps chapters in view. **Try** opens an example for editing. **Ctrl+Enter** previews it here. **Load** puts it in Code. **Load ▶** also plays it. **Undo** brings back your draft.

  - **Start:** cycles, notes, subdivisions, and a first beat you can save.
  - **Build:** drum grooves, synthesis, harmony, mixing, and track recipes.
  - **Master:** section form, transcription, generative variation, polymeter, voicing, live debugging, and a finished track.
  - **Reference:** track and effects cheat sheets and a searchable function catalog. The sample, MIDI and other output recipes link to the official REPL for external setups.
- **Transcribe** opens local audio beside **Code**. Click the waveform to seek, drag to loop and press **Space** on the waveform to listen. **Fit A–B** magnifies the passage. Drag the A and B edges to trim it.
- **History** in Tools or Draft tools lets you preview earlier code and recording notes. **Restore project** brings back that revision. **Undo** returns to the project you were just editing.
- **Experiment** opens the drum and melody grid. Pick a groove, add notes, and press **Arrange track** to hear an intro, full section, breakdown and return. Edit the sections in Code, then **Save** a named version. The original loop stays in Experiment.

In Code, choose **Development** for editing and inspection or **Performance** for larger code and live event visuals. Use **Split right** and **Split below** to work on several parts of the same draft. Each editor keeps its own cursor, scroll, coding mode and Follow playback setting. Drag a divider to resize.

Type a dot after a pattern for methods grouped by job. Inside `sound()` or `s()`, choose a built-in synth, percussion sound or sample named in a literal `samples({…})` call in the draft. Known JavaScript values and local object methods get their own proposals.

**Play**, **BPM**, **Undo** and **Save** are shared. Click the bar and beat display for the live player. **Songs** opens saved versions. **Code** opens beside the current tool. **Tools → Workspace** sets the layout, theme, code size and spacing.

### Add and mix parts

Open **Code → Parts → + Add**. Pick instruments and click **Add to song**. The editor keeps your selection’s text, gives each new part its own name and connects it to the song. **Ctrl+Z** undoes the entire addition. Press **Ctrl+Enter** to hear the edit.

Click a name to jump to its code. **M** mutes a part. **S** solos it. Solo several to hear them together. **Reset** clears the mix. These switches affect upcoming notes across all Code panes and leave the saved song unchanged. Loading a draft clears the switches.

The mixer follows live labels, stacks, arrangements and the song templates. A custom expression can appear as one part. To control its layers separately, give them their own `$:` lines or `stack()` arguments. Solo respects the current section and the template’s **Part** selector.

**Ctrl+K** also finds **Parts**, **Add parts**, **Reset mix** and **Inspect events**. Very large mixes have 64 parts per page. Native Strudel solo labels such as `S$:` limit the active parts. Additions join the active group. For named registrations use `.p('keys')`.

### Start a song

Press **Ctrl+N** or choose **Songs → New song**. Use **Clear** to start with nothing, then select the parts you want. **Beat** selects kick, snare and closed hat. **Starter** adds bassline, chords and melody. Set the tempo and choose a drum pattern. The 32nd-note grid uses four brackets per bar, one for each beat.

![New song with the starter parts selected](docs/new-song.png)

| Form | What you get |
| --- | --- |
| Loop | Selected parts playing together. Use **Part** to solo an instrument. |
| Song | A 28-bar arrangement built from the selected parts. |
| Live layers | One `$:` line per instrument. **Parts** lets you mute or solo while playing. |

**Create song** remembers the setup on this device. With no parts selected, **Create blank** opens an empty editor. **Cancel** leaves playback and your draft alone. **Undo** restores the previous draft and tempo.

**Open full example** loads the [commented reference song](songs/new-song.strudel) at 120 BPM. Use its controls to compare ways of writing drums, bass, chords and melodies.

Open a saved song's details and choose **Default song** to make it available from **Songs → Open default**. The app resumes your last draft on startup and uses the default when there is no draft to resume.

[Technical breakdown](docs/TECHNICAL-OVERVIEW.md) · [Design prompt](docs/STUDIO-BRIEF.md) · [IDE, DAW and Strudel research](docs/WORKBENCH-RESEARCH.md)

[Windows and Linux downloads](https://github.com/generalgroovy/strudelgedudel/releases/latest)

## Architecture and design

The studio keeps the code being edited, the pattern playing and the saved song as separate states. You can try an edit in one pane, compare it in another and keep listening to the last working pattern until you apply the change.

| Boundary | How it works |
| --- | --- |
| Desktop and workspace | [Electron](desktop/main.cjs) serves bundled assets over the internal `atlas` protocol. [Workspace operations](src/lib/workspace.ts) split and resize a tree of panes. [The host](src/main.ts) synchronises their [editors](src/ui/editor.ts) with one draft while preserving pane-specific views. |
| Evaluation and playback | [The audio bridge](src/lib/audio.ts) sends code, tempo and a request ID to [the Strudel engine](src/engine.ts) in an iframe. The engine evaluates the pattern and queries events. A play request also starts or updates playback. |
| Local audio | [Waveform](src/ui/waveform.ts) draws the recording. [Playback](src/lib/recording.ts) owns the audio clock, pitch and loop boundaries. |
| Library and recovery | [Project files](src/ui/project-files.ts) handles import, export and Undo. [History](src/lib/history.ts) stores full local revisions. The [registry](src/lib/registry.ts) holds named songs independently. |

**Why the request ID matters.** Pressing Stop during an evaluation invalidates the pending request and replaces the engine frame. Late messages must match the current frame and channel, and playback results must match the current request. The host can recover without closing the editor or losing the draft.

Both Play and Inspect execute JavaScript. Only run code you trust. See [runtime and code trust](#runtime-privacy-and-code-trust) and the [editor checks](scripts/check-editor.mjs).

## Use the player

### Work in Code

Typing brings the cursor back into view in the editor you are using. The other splits keep their own scroll positions. **Follow playback** tracks sounding notes while the editor is unfocused.

Type `bassl` on an empty line and accept **bassline** with **Enter**. The editor inserts a playable bass pattern with the notes selected. Type your own notes or keep the defaults. **Tab** moves through the sound and gain, **Shift+Tab** moves back, and **Ctrl+Enter** plays the draft.

| While writing a track | What to do |
| --- | --- |
| Find a function or a snippet | Start typing, press **Ctrl+Space**, or click **Suggest code**. Use the arrow keys and **Enter** to insert. Try `drumloop`, `layers`, or `songform` on an empty line. |
| Add an effect | Type `.lp` after a pattern and choose `lpf`. **Ctrl+Space** inside the empty call offers starting cutoff values. `filterSweep` and `echoSend` insert editable effect chains. |
| Adjust a value | Click inside `.lpf(900)` and move the slider. It edits one number. **Ctrl+Z** restores the old value. **Ctrl+Enter** applies the edit to playback. |
| Pick a musical value | Suggest instruments in `sound()`, pitches in `note()`, scales in `.scale()` and chord symbols in `chord()`. Empty calls insert quotes for these values. In a pattern string the editor completes the current token. |
| Understand an unfamiliar call | Hover to read its signature or press **F12** on the Strudel function to open its reference beside Code. Inside a call, the strip below the code marks the current parameter. |
| Find a part in a long track | Place the cursor on a local variable or a property of a named object literal. **F12** selects its declaration, and **Alt+Left** returns. Both actions also appear in **Draft tools & snapshots**. |
| Edit repeated words | Select a word, then press **Ctrl+D** to add each next match. Type to replace the selections together. Click a gutter arrow to fold or unfold a multiline `stack(...)`, arrangement, or block. |

Suggestions work offline using the function atlas, strudelgedudel helpers, built-in synths and names in your draft. Next to **Suggest code**, choose **By use** for grouped results or **A–Z** for a flat alphabetical list. The choice is saved on this device. **Esc** dismisses the suggestion list first during playback.

- Double-click a note inside `"c4 e4 g4"` to select the phrase. Type `[` to turn it into `"[c4 e4 g4]"`. The inner text stays selected. Parentheses, square brackets, braces, angle brackets, both quotes and backticks work on selections, including multiple lines. **Ctrl+Z** unwraps the selection. With an empty selection, typing `note(` supplies the closing parenthesis. Typing the closer moves the cursor past it.
- **Ctrl+F** formats selected code. With an empty selection it opens Find. **Format** or **Ctrl+Shift+F** formats the selection or the whole draft. Search for **Formatting settings** to choose a layout, spacing and chain depth. **Indent by function type** overrides the depth for individual groups such as Filters or Envelopes. **Ctrl+Z** undoes a format.
- **Find / replace** opens search at any time. **F3** finds the next match. **Esc** closes search. **Draft tools & snapshots → Go to line** jumps within longer tracks.
- Press **Ctrl+Enter** to compile and play, or choose **Inspect events** to compile silently. If the draft fails, the Code pane displays the reason. A gutter marker and underline identify the source when a position is available. **Go to error** selects the relevant text. Editing clears the old diagnostic.
- Select a block in **Events** to see its timing and parameters. Choose a token under **In code** to locate the note. Inspect again after a source edit.

### Learn beside the code

Open **Learn** and use the chapter list or the Chapter and Section selectors to jump. Search filters explanations and code. The action column beside each example holds its star and load controls. **Undo** restores your draft after a load.

Choose **Try** on a playable step. Edit the example with the same suggestions as Code. **Preview** plays that edit and marks active notes. **Reset** returns to the lesson text. **Done** collapses the editor. Edits stay in that Learn pane until you close it or quit. Use **Load** to keep an edit in your song.

Click **☆** to save an item, then **Favorites** to find it again. Favorites work in Learning and Functions and travel with project JSON files. Split panes keep separate searches and scroll positions.

**Functions** groups entries by category and shows the signature and example together. The arrow before a function or cheat sheet example opens its **Notes**. **Load**, **Beside**, the star and the docs link stay in the slim column to the right.

**Tools → Language** searches mini-notation, global names, Pattern members, controls and internal helpers in this build. Expand an entry for its form, event field and available parameter notes. **Implementation** shows the local definition or the code that generates it. Search for `parse` to see the mini-notation grammar, `samples` for loading audio or `_fast` for a method that takes plain values. Some names share definitions or lack individual parameter notes.

In **Effects**, press **Preview** to compare plain and processed bars. **Download guide** saves either cheat sheet as Markdown.

[Track basics](docs/TRACK-CHEAT-SHEET.md) · [Effects](docs/EFFECTS-CHEAT-SHEET.md)

![Learning beside the code editor](docs/learning.png)

### Follow playback

Open **Songs → Breakbeat 199 → Load full song**, then choose **Tools → Player** to explore the original 199 BPM arrangement.

1. Press **Play** to hear the full song, or **Play drum loop** to hear the percussion immediately. The player shows which section is sounding. **Play full song** returns from practice to the arrangement.
2. Watch the amber words in the code as the notes play. Choose **Hold list** under **Playing code** to keep the current words available. Select one to jump to its line. **Resume list** follows the music again.
3. Edit a note in the code. **Apply edits** appears in the toolbar when the playing version differs from your draft. Click it or press **Ctrl+Enter** to play your change from the beginning. **Stop** and **Esc** stop playback. Outside the editor and other controls, **Space** toggles playback.
4. Browse **Songs**, **Learning** or **Functions** beside the editor. Use **Open beside** for another pane. **Undo** restores the previous code and tempo after loading a pattern.

**Inspect events** stops playback and opens the first four cycles below the editor. **Workspace** contains pane layouts, split/stack settings, and project import/export.

![Breakbeat 199 during desktop playback](docs/desktop-player.png)

### Use a controller

Open **Tools → Controllers** and select the input you use. Press a button to check **Last input**.

- **Gamepad** uses the standard mapping for an Xbox-style controller. A plays or stops, B stops, X applies edits, and LB/RB change the tempo by one BPM.
- **MIDI** accepts notes and button CCs from an input port. For a Traktor F1 or X1, switch to MIDI mode and check that the port appears. [Native Instruments MIDI mode instructions](https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode)
- **X1 USB** connects to a Traktor Kontrol X1 Mk1 exposed by WinUSB on Windows or an accessible USB interface on Linux. Right Play, Cue, Sync and Browse have starting assignments. Close any other app using the X1 interface before connecting.

Select **Learn** beside an action, then press the desired control. The assignments save on this device. Enable the input when you want to use it.

## Transcribe a recording

1. **Open local audio** and drag from one downbeat to the next. Press **Play from A** to hear the start again. Dragging a new region enables the loop. Seeking outside it turns looping off and keeps both markers.
2. Zoom with **+**, **−** or **Ctrl+wheel**. Drag the overview to pan. **0** shows the whole file. Press **[** or **]** on the waveform to move by one complete passage. The arrows beside **Loop A–B** do the same.
3. For precise edits, use **← / →** on the waveform for 50 ms or hold **Shift** for 1 ms. **A** and **B** mark the playhead. The fields use seconds. Use **↑ / ↓** there to adjust 1 ms or **Shift+↑ / ↓** to adjust one decoded sample frame.
4. Choose a slower speed. Enter the number of beats in the passage and click **Use … BPM** to set Code tempo, or tap four beats while listening. Both use the original tempo. **Esc** stops playback.

**Keep pitch** is on by default. Decoded loops use the audio clock. Pitch correction precomputes passages from 80 ms to 60 seconds within a 64 MiB output budget. Shorter loops follow the speed in pitch. For longer selections, turn off **Keep pitch** for precise slowed loops. Large files or unsupported decoders use the streaming slider with approximate looping. The player labels this fallback.

## Protect your work

- **Tools → History** or **Ctrl+K → History** opens automatic local revisions. Editing pauses of three seconds, continuous edits every 30 seconds and major replacements can create revisions. Identical consecutive states are skipped. The newest 40 fit within a 32 MiB budget. Turn off automatic history or clear it in that dialog.
- Restoring a revision replaces the project, including Code, BPM, loop, arrangement, notes, snapshots, favorites and lesson progress. The saved song registry and workspace stay separate. Audio, filenames, A–B and playback controls stay in memory. Details you type are part of the project.

- **Draft tools & snapshots → Save snapshot** keeps the exact editor text and tempo separately. Click a snapshot to restore it. The project keeps the last eight.
- **Tools → Workspace → Export project** includes the draft, arrangement, loop, reference notes, snapshots and learning progress. **Undo** after project import restores the previous project. Use **Export saved songs** separately for the registry.
- Drafts over 60,000 characters reopen and can be exported. Shorten them to play, inspect or save a named song. Each JSON import accepts up to 32 MiB. Available local storage may be smaller.
- If **Unsaved** appears, use **Export a copy** before closing. If an existing document cannot be read, use the backup button to preserve the original too. Automatic saving to that document stays blocked to prevent accidental replacement.

## Install a desktop shortcut from source

Upgrading from Strudel Atlas uses the existing desktop profile, including drafts, saved songs and pane layouts. The installer replaces its previous desktop shortcut with **strudelgedudel**. Open the new shortcut after closing the older version.

Use Node 24 in a Windows or Linux checkout. To install or update the application for the current user, run the following command. Windows PowerShell also accepts `npm.cmd`.

```sh
npm run desktop:install
```

The installer builds and copies an independent executable and its runtime to a per-user application directory. It creates the desktop shortcut, adds a Linux Applications entry and upgrades the earlier Strudel Atlas shortcut. Each build has its own directory, so a running version can finish safely. Quit and reopen after upgrading. The installed app works with the checkout closed or moved.

Clone this repository and follow [HANDOFF.md](HANDOFF.md) to continue on Linux.

```sh
gh repo clone generalgroovy/strudelgedudel
cd strudelgedudel
npm run desktop:install
```

To bring work over from the earlier browser version, use **Export project** and **Songs → Import, export, and storage → Export saved songs** there. Import those two JSON files separately in the desktop app. The native app keeps its own profile and remembers the layout independently. Select any local reference audio again.

## What you can do

- **Arrange your workspace.** Every pane has a content selector, **Split right**, **Split below**, **Focus / Restore**, and **Close**. Drag dividers or focus them and use the arrow keys (Shift for larger steps). Up to 12 panes can show different references or tools. Presets provide function, lesson, song, reference, and six-tool layouts; the pane layout is saved separately from your project.
- **Compare individual cards.** Function and extension references, saved songs, documentation topics, song voices, and song sections can open in adjacent panes. Browsing does not overwrite the code draft. Individual song cards edit the same arrangement as the main Song builder. All Code panes intentionally share one draft; function and lesson panes keep their own selections.
- **Find functions by name or purpose.** Search patterns, rhythm, pitch, signals, synthesis, envelopes, filters, space, and transformations. Each entry includes example code, an explanation, an experiment, related techniques, and an official documentation link.
- **Follow guided lessons.** Learn through small edits, from the first loop to harmony, musical form, and manual reconstruction of a reference passage.
- **Hear and inspect actual Strudel patterns.** The bundled interpreter drives Web Audio. A four-cycle event grid and raw event data show real queried haps; the display is capped at 512 events and is separate from the sound's envelope and effect tails.
- **Arrange a song.** Edit note patterns, built-in synths, gains, and mutes; select voices for scenes and set their lengths. Four starter projects include three original studies and a short public-domain *Ode to Joy* melody study. One cycle means four quarter-note beats at the selected BPM. Key and scale are reference metadata; track notes specify the actual pitches.
- **Extend patterns with five portable helpers.** `atlasScene` and `atlasArrange` reuse named voices and scenes. `.atlasEuclid`, `.atlasGhost`, and `.atlasDust` are registered Pattern methods. Source exports include the helper prelude when needed and can be edited in Strudel's official REPL.
- **Study a reference by ear.** Open a local audio file, loop a passage, tap its pulse, and keep listening notes beside the code. This is a manual reconstruction workspace; it does not identify songs, separate stems, or transcribe recordings automatically.
- **Keep your work.** Local drafts, lesson progress, snapshots, project JSON import/export, and `.strudel` source export support iteration. Local reference audio is played through an object URL, never uploaded by strudelgedudel, and is not included in project exports. Export JSON before changing devices or clearing storage.
- **Compare with the official editor.** The optional Official Strudel pane loads strudel.cc with the current source in its URL fragment after you choose **Load current draft**. It has its own interpreter and transport. Resizing and focusing keep it loaded; closing the pane or choosing **Unload** removes it. The Reference audio and Official Strudel players each have one pane to avoid duplicate transports.

The **Tools → Workspace → Display** selector offers **Auto**, **Split**, and **Stack**. Auto stacks panes on narrow screens; Split keeps the resizable layout at any width, including a narrow in-app browser; Stack puts every pane in one scrollable column. **Focus** gives one tool the available workspace; **Restore** returns to the layout. Desktop split ratios are retained when changing view modes. The UI uses system fonts and concise labels, without promotional banners or remote font requests.

## Commands and verification

| Command | Purpose |
| --- | --- |
| `npm run desktop` | Build and launch the desktop application from source |
| `npm run desktop:package` | Build the standalone executable for this platform |
| `npm run dev` | Build the engine and start the local development server |
| `npm run check` | Type-check the application and tests |
| `npm test` | Test imported projects, arrangement timing, helpers, teaching examples, and pane layout operations |
| `npm run build` | Type-check, bundle the engine, and produce the static app in `dist/` |
| `npm run preview` | Serve the production build locally |

GitHub Actions builds both desktop packages on Node 24, tests the shortcuts and launches each executable in an isolated profile. The playback checks exercise simultaneous notes, rests, source selection, edits, split panes and restart persistence.

## Runtime, privacy, and code trust

strudelgedudel evaluates JavaScript inside an iframe with `sandbox="allow-scripts"` and an opaque origin. Project storage stays in the parent document; messages are checked against the expected frame and a fresh channel identifier. Loading or importing a draft does not execute it.

**Play and Inspect both execute JavaScript. Run code you trust.** The frame prevents ordinary direct access to the host document and its storage, but it is not a complete hostile-code sandbox. Evaluated code can use frame-accessible browser APIs, make network requests, and consume CPU or memory. Recovery timers cannot reliably contain synchronous infinite loops. See [the architecture and isolation limits](docs/ARCHITECTURE.md).

The shipped examples and starters use locally bundled synths and noise sources, so they need no remote sample library. The optional official REPL requires internet access and shares the selected code with that third-party page. The host UI uses system fonts, with no remote font requests. strudelgedudel includes no application analytics or server-side project storage. User-entered JavaScript may introduce its own network behavior.

## Research and development

- [Research notebook](docs/RESEARCH.md): language semantics, mini-notation, interpreter and scheduler internals, synthesis, extension hooks, integration options, and primary-source evidence.
- [Architecture](docs/ARCHITECTURE.md): host/engine boundary, event inspection, project model, lifecycle, and limitations.
- [Roadmap](docs/ROADMAP.md): proposed next versions and the evidence needed before claiming those features.
- [Verification record](docs/VERIFICATION.md): automated results, browser workflows, and the limits of those checks.
- [Third-party notices](THIRD_PARTY_NOTICES.md): runtime dependency inventory, attribution, and notices supplied with the locked packages.

The browser runtime pins `@strudel/web` to **1.3.0** and the core/mini/tonal/transpiler family to **1.2.6**, matching the published package dependency relationships. Commit `package-lock.json` changes with dependency updates and rerun the full example suite. The Node tests explicitly select several dependencies' ESM builds to match Vite's browser resolution.

## Attribution and license

strudelgedudel builds on the work of the [Strudel contributors](https://codeberg.org/uzu/strudel), including Alex McLean and Felix Roos, and the wider TidalCycles community. strudelgedudel is not affiliated with or endorsed by the upstream project. Its original explanations, exercises, and helper code are provided under **AGPL-3.0-or-later**; see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Dependency licenses remain applicable to their respective components.

The Beethoven starter contains newly entered note data from a public-domain composition excerpt and a simple teaching accompaniment; it includes no recording or modern score edition. A reference recording's rights remain separate from the app's source license. Local study does not by itself establish permission to distribute a recreation or source recording.
