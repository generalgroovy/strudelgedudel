# strudelgedudel

A standalone Windows and Linux music studio for learning Strudel, playing patterns and building songs. The desktop window contains the editor, interpreter, synthesizers, song registry and resizable workspace. Included songs play offline.

## Open the desktop app

Open **strudelgedudel** from the desktop or Applications menu. New profiles open **Jam** at 120 BPM. Existing drafts and layouts are preserved.

[Desktop downloads](https://github.com/generalgroovy/strudelgedudel/releases/latest) require access to the private repository. On Windows, extract the entire ZIP and open `strudelgedudel.exe`. On Debian or Ubuntu, install the `.deb` with `sudo apt install ./strudelgedudel-0.8.0-linux-x64.deb`. On other Linux desktops with Chromium user namespaces, extract the tarball and run `strudelgedudel`.

## Jam

1. Press **Play**. Click drum pads or choose **Straight**, **Breakbeat**, or **Four on the floor**. **Vary beat** moves off-beat hits. Click a voice name to mute it.
2. Pick melody notes and a sound. Add **Reverb** or **Echo**. All controls are on the same page; edits take effect during playback.
3. Change **BPM** in the toolbar. **Undo** reverses the last control change or load. **Save version** stores a named copy in Songs.

**Beats** accepts any whole number from **4 to 512**. Common lengths appear in its dropdown; **×2** doubles the loop. **New beats → Repeat** extends the existing pattern; **Empty** adds space for new parts. Shortening keeps later notes: extend again to restore them.

**Steps per beat** offers 1, 2 or 4 drum steps. More steps keep existing hits at the same time; fewer steps round hits to the nearest step. **Undo** restores the previous grid.

The overview shows the whole loop. Click a beat group to edit it. **Zoom → Auto** fits the pane; 4, 8 and 16 show fixed beat ranges. **Follow** tracks playback while you are not editing the grid. Zoom and navigation only change the view.

**Copy beats**, **Paste beats** and **Clear beats** work on the shown range. Melody pitches cover C1–B7, including sharps. **Volume** adjusts each voice separately. Each split keeps its own view, so you can edit different parts side by side.

The amber pads follow the actual playing notes. Arrow keys move around the grid; Space toggles a pad. Home and End jump to the first and last step. **More → Code** shows the generated Strudel code with the same live highlights.

If another draft is active, **Load & play loop** loads the Jam loop explicitly. **Undo** restores the previous code, tempo and controls.

![Jam with drums, melody and effects beside the code editor](docs/loop-builder.png)

![Editing the last eight beats of a 128-beat loop](docs/long-loop.png)

## Rework a song

1. Open **Rework**. Choose a saved song and **Load song**, or choose **Use current draft**.
2. Press **Play**. Change rhythm speed, pitch, tone, reverb or echo. BPM controls the tempo; Rhythm changes how often the pattern repeats. Pitch affects all pitched sounds, including pitched drums.
3. Switch between **Original** and **Your version** to compare. **Reset changes** returns to the original; **Undo** restores the previous settings. **Save version** keeps a separate copy.

Changes become ordinary Strudel code. Existing declarations and multiple `$:` voices stay usable. Hand editing detaches the controls until you explicitly load the version again. Project export includes the original, settings and comparison state.

To reinterpret a recording by ear, open **Reference audio**, select a local audio file, loop a passage and match its beat or melody in Jam. Audio stays local; transcription is manual.

![Song variation controls and generated Strudel code](docs/rework.png)

**More** holds Code, Player, Songs, Learning, Functions, Reference audio, Arrangement and Workspace. Tools still split, resize and scroll independently. Learning includes the cheat sheets, chapter index, search and favorites.

## Use the player

### Work in Code

Type `bassl` on an empty line and accept **bassline** with **Enter**. The editor inserts a playable bass pattern with the notes selected. Type your own notes or keep the defaults. **Tab** moves through the sound and gain, **Shift+Tab** moves back, and **Ctrl+Enter** plays the draft.

| While writing a track | What to do |
| --- | --- |
| Find a function or a snippet | Start typing, press **Ctrl+Space**, or click **Suggest code**. Use the arrow keys and **Enter** to insert. Try `drumloop`, `layers`, or `songform` on an empty line. |
| Add an effect | Type `.lp` after a pattern and choose `lpf`. Type `650` inside the parentheses to set the filter cutoff in hertz. `filterSweep` and `echoSend` insert editable effect chains. |
| Pick a sound or pitch | Inside `s("…")` or `.sound('…')`, complete a built-in synth such as `triangle`. Inside `note("…")`, complete a pitch such as `eb4`. The surrounding notes and rhythm marks stay in place. |
| Understand an unfamiliar call | Hover over a documented name to read its signature and description. Inside a call, the strip below the code underlines the current parameter as you move across commas. |
| Find a part in a long track | Place the cursor on a local variable or a property of a named object literal. **F12** selects its declaration, and **Alt+Left** returns. Both actions also appear in **Draft tools & snapshots**. |
| Edit repeated words | Select a word, then press **Ctrl+D** to add each next match. Type to replace the selections together. Click a gutter arrow to fold or unfold a multiline `stack(...)`, arrangement, or block. |

Suggestions work offline. They use the function atlas, strudelgedudel helpers, built-in synths and names in your draft. **Esc** dismisses the suggestion list first during playback.

- Double-click a note inside `"c4 e4 g4"` to select the phrase. Type `[` to turn it into `"[c4 e4 g4]"`. The inner text stays selected. Parentheses, square brackets, braces, angle brackets, both quotes and backticks work on selections, including multiple lines. **Ctrl+Z** unwraps the selection. With an empty selection, typing `note(` supplies the closing parenthesis. Typing the closer moves the cursor past it.
- Choose **Find / replace** or press **Ctrl+F** in Code. **F3** finds the next match. **Esc** closes the search panel. **Draft tools & snapshots → Go to line** jumps within longer tracks.
- Press **Ctrl+Enter** to compile and play, or choose **Inspect events** to compile silently. If the draft fails, the Code pane displays the reason. A gutter marker and underline identify the source when a position is available. **Go to error** selects the relevant text. Editing clears the old diagnostic.

### Learn beside the code

Open **More → Learning** and scroll through track basics, effects and lessons. The chapter index jumps to a topic. **Chapters** returns to the index. Search filters explanations and code. Each example has a **Load code** or **Load example** button, and **Undo** restores your draft.

Click **☆** to save an item, then **Favorites** to find it again. Favorites work in Learning and Functions and travel with project JSON files. Split panes keep separate searches and scroll positions.

**Functions** shows each signature, explanation and code example in the list. Filter by category or search. Related names jump within the reference. **Open beside** keeps a second reference visible.

In **Effects**, load an example and press **Play** to hear alternating plain and processed bars. **Download guide** saves either cheat sheet as Markdown.

[Track basics](docs/TRACK-CHEAT-SHEET.md) · [Effects](docs/EFFECTS-CHEAT-SHEET.md)

![Learning beside the code editor](docs/learning.png)

### Follow playback

Open **More → Songs → Breakbeat 199 → Load full song**, then choose **Player** to explore the original 199 BPM arrangement.

1. Press **Play** to hear the full song, or **Play drum loop** to hear the percussion immediately. The player shows which section is sounding. **Play full song** returns from practice to the arrangement.
2. Watch the amber words in the code as the notes play. Choose **Hold list** under **Playing code** to keep the current words available. Select one to jump to its line. **Resume list** follows the music again.
3. Edit a note in the code. **Apply edits** appears in the toolbar when the playing version differs from your draft. Click it or press **Ctrl+Enter** to play your change from the beginning. **Stop** and **Esc** stop playback. Outside the editor and other controls, **Space** toggles playback.
4. Browse **Songs**, **Learning** or **Functions** beside the editor. Use **Open beside** for another pane. **Undo** restores the previous code and tempo after loading a pattern.

**Inspect events** stops playback and opens the first four cycles below the editor. **Workspace** contains pane layouts, split/stack settings, and project import/export.

![Breakbeat 199 during desktop playback](docs/desktop-player.png)

## Install a desktop shortcut from source

Upgrading from Strudel Atlas uses the existing desktop profile, including drafts, saved songs and pane layouts. The installer replaces its previous desktop shortcut with **strudelgedudel**. Open the new shortcut after closing the older version.

Use Node 24 in a Windows or Linux checkout. To install or update the application for the current user, run the following command. Windows PowerShell also accepts `npm.cmd`.

```sh
npm run desktop:install
```

The installer builds and copies an independent executable and its runtime to a per-user application directory. It creates the desktop shortcut, adds a Linux Applications entry and upgrades the earlier Strudel Atlas shortcut. Each build has its own directory, so a running version can finish safely. Quit and reopen after upgrading. The installed app works with the checkout closed or moved.

For Linux Codex continuation, clone the private repository and follow [HANDOFF.md](HANDOFF.md). The signed-in GitHub account must have repository access.

```sh
gh repo clone generalgroovy/strudelgedudel
cd strudelgedudel
npm run desktop:install
```

To bring work over from the earlier browser version, use **Export project** and **Songs → Import, export, and storage → Export saved songs** there. Import those two JSON files separately in the desktop app. The native app keeps its own profile and remembers the layout independently. Select any local reference audio again.

## What you can do

- **Arrange your workspace.** Every pane has a content selector, **Split right**, **Split below**, **Focus / Restore**, and **Close**. Drag dividers or focus them and use the arrow keys (Shift for larger steps). Up to 12 panes can show different references or tools. Presets provide function, lesson, song, reference, and six-tool layouts; the pane layout is saved separately from your project.
- **Compare individual cards.** Function and extension references, lesson steps, documentation topics, song voices, and song sections have **Open beside** controls. Browsing does not overwrite the code draft. Individual song cards edit the same arrangement as the main Song builder. All Code panes intentionally share one draft; function and lesson panes keep their own selections.
- **Find functions by name or purpose.** Search patterns, rhythm, pitch, signals, synthesis, envelopes, filters, space, and transformations. Each entry includes example code, an explanation, an experiment, related techniques, and an official documentation link.
- **Follow guided lessons.** Learn through small edits, from the first loop to harmony, musical form, and manual reconstruction of a reference passage.
- **Hear and inspect actual Strudel patterns.** The bundled interpreter drives Web Audio. A four-cycle event grid and raw event data show real queried haps; the display is capped at 512 events and is separate from the sound's envelope and effect tails.
- **Arrange a song.** Edit note patterns, built-in synths, gains, and mutes; select voices for scenes and set their lengths. Four starter projects include three original studies and a short public-domain *Ode to Joy* melody study. One cycle means four quarter-note beats at the selected BPM. Key and scale are reference metadata; track notes specify the actual pitches.
- **Extend patterns with five portable helpers.** `atlasScene` and `atlasArrange` reuse named voices and scenes. `.atlasEuclid`, `.atlasGhost`, and `.atlasDust` are registered Pattern methods. Source exports include the helper prelude when needed and can be edited in Strudel's official REPL.
- **Study a reference by ear.** Open a local audio file, loop a passage, tap its pulse, and keep listening notes beside the code. This is a manual reconstruction workspace; it does not identify songs, separate stems, or transcribe recordings automatically.
- **Keep your work.** Local drafts, lesson progress, snapshots, project JSON import/export, and `.strudel` source export support iteration. Local reference audio is played through an object URL, never uploaded by strudelgedudel, and is not included in project exports. Export JSON before changing devices or clearing storage.
- **Compare with the official editor.** The optional Official Strudel pane loads strudel.cc with the current source in its URL fragment after you choose **Load current draft**. It has its own interpreter and transport. Resizing and focusing keep it loaded; closing the pane or choosing **Unload** removes it. The Reference audio and Official Strudel players each have one pane to avoid duplicate transports.

The **More → Workspace → Display** selector offers **Auto**, **Split**, and **Stack**. Auto stacks panes on narrow screens; Split keeps the resizable layout at any width, including a narrow in-app browser; Stack puts every pane in one scrollable column. **Focus** gives one tool the available workspace; **Restore** returns to the layout. Desktop split ratios are retained when changing view modes. The UI uses system fonts and concise labels, without promotional banners or remote font requests.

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
