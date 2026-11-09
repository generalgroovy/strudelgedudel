# Strudel Atlas

**Linux handoff:** start with [HANDOFF.md](HANDOFF.md) for the current state, setup, evidence, and continuation task. [AGENTS.md](AGENTS.md) preserves the project conventions for Codex. This private repository contains the working source snapshot plus handoff context.

```bash
gh repo clone generalgroovy/strudel-atlas-handoff
cd strudel-atlas-handoff
codex "$(cat CONTINUE_PROMPT.md)"
```

Use Node 24 (`.nvmrc`). The handoff includes installation, test, build, and preview commands. Browser-local projects and saved songs need their separate JSON exports to move to another browser; they are not stored in Git.

A learning and song workspace built around the real [Strudel](https://strudel.cc/) interpreter. Read function documentation, edit and inspect code, follow lessons, arrange songs, and compare a local reference recording in resizable panes.

**Status:** v0.1 private development repository; no public site has been deployed. This is an independent learning project, with source licensed under **AGPL-3.0-or-later**.

**Song registry:** [Open the registry guide and play Breakbeat 199](songs/README.md). The 199 BPM arrangement contains editable Strudel source, section loops, part isolation, and rhythm notes.

## Desktop shortcut

From this checkout, with Node 24 installed, run once:

```sh
npm run desktop:install
```

This installs the locked dependencies, builds Atlas, and adds **Strudel Atlas** to your desktop. On Linux it also adds an Applications menu entry; if desktop icons are disabled, use that menu entry. On Windows PowerShell you can use `npm.cmd` instead of `npm`. An existing Linux checkout needs the launcher revision first (`git pull --ff-only`).

Double-click **Strudel Atlas**. It starts a local preview in the background and opens [Breakbeat 199](http://127.0.0.1:4173/#song=breakbeat-199) in your default browser. Select **Load full song → Play**. Opening the shortcut again reuses the running build. Closing the browser leaves the preview available; `npm run desktop:stop` from this checkout stops its managed preview. If a different application owns port 4173, the launcher reports the conflict.

The shortcut points to this checkout and the installed Node executable. If either moves, rerun the installer. The desktop preview uses the production bundle; after editing the app, rebuild with `npm run build` or use the development server below. To uninstall the shortcut, delete the desktop entry (and the Linux menu entry at the installer’s printed path).

## Start locally

Use **Node.js 24 LTS** and npm. The minimum supported Node version is **22.15**; the test runtime uses `node:module.registerHooks`. A current browser with Web Audio support is required for playback.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Read an example, choose **Load code**, then press **Play** in the Code pane. If the browser keeps audio suspended, click **Enable audio** in the header and press Play again. **Ctrl/⌘ + Enter** evaluates the current code; **Stop** stops playback. **Inspect events** evaluates the code and displays events without starting pattern playback.

The dev command first bundles the audio interpreter. When changing `src/engine.ts` or interpreter extensions during development, restart `npm run dev` to rebuild that bundle.

On Windows PowerShell, use `npm.cmd` in place of `npm` if the execution policy blocks `npm.ps1`.

## What you can do

- **Arrange your workspace.** Every pane has a content selector, **Split right**, **Split below**, **Focus / Restore**, and **Close**. Drag dividers or focus them and use the arrow keys (Shift for larger steps). Up to 12 panes can show different references or tools. Presets provide function, lesson, song, reference, and six-tool layouts; the pane layout is saved separately from your project.
- **Compare individual cards.** Function and extension references, lesson steps, documentation topics, song voices, and song sections have **Open beside** controls. Browsing does not overwrite the code draft. Individual song cards edit the same arrangement as the main Song builder. All Code panes intentionally share one draft; function and lesson panes keep their own selections.
- **Find functions by name or purpose.** Search patterns, rhythm, pitch, signals, synthesis, envelopes, filters, space, and transformations. Each entry includes example code, an explanation, an experiment, related techniques, and an official documentation link.
- **Follow guided lessons.** Learn through small edits, from the first loop to harmony, musical form, and manual reconstruction of a reference passage.
- **Hear and inspect actual Strudel patterns.** The bundled interpreter drives Web Audio. A four-cycle event grid and raw event data show real queried haps; the display is capped at 512 events and is separate from the sound's envelope and effect tails.
- **Arrange a song.** Edit note patterns, built-in synths, gains, and mutes; select voices for scenes and set their lengths. Four starter projects include three original studies and a short public-domain *Ode to Joy* melody study. One cycle means four quarter-note beats at the selected BPM. Key and scale are reference metadata; track notes specify the actual pitches.
- **Extend patterns with five portable helpers.** `atlasScene` and `atlasArrange` reuse named voices and scenes. `.atlasEuclid`, `.atlasGhost`, and `.atlasDust` are registered Pattern methods. Source exports include the helper prelude when needed and can be edited in Strudel's official REPL.
- **Study a reference by ear.** Open a local audio file, loop a passage, tap its pulse, and keep listening notes beside the code. This is a manual reconstruction workspace; it does not identify songs, separate stems, or transcribe recordings automatically.
- **Keep your work.** Browser-local drafts, lesson progress, snapshots, project JSON import/export, and `.strudel` source export support iteration. Local reference audio is played through an object URL, never uploaded by Atlas, and is not included in project exports. Export JSON before moving browsers or clearing storage.
- **Compare with the official editor.** The optional Official Strudel pane loads strudel.cc with the current source in its URL fragment after you choose **Load current draft**. It has its own interpreter and transport. Resizing and focusing keep it loaded; closing the pane or choosing **Unload** removes it. The Reference audio and Official Strudel players each have one pane to avoid duplicate transports.

The **View** selector offers **Auto**, **Split**, and **Stack**. Auto stacks panes on narrow screens; Split keeps the resizable layout at any width, including a narrow in-app browser; Stack puts every pane in one scrollable column. **Focus** gives one tool the available workspace; **Restore** returns to the layout. Desktop split ratios are retained when changing view modes. The UI uses system fonts and concise labels, without promotional banners or remote font requests.

## Commands and verification

| Command | Purpose |
| --- | --- |
| `npm run dev` | Build the engine and start the local development server |
| `npm run check` | Type-check the application and tests |
| `npm test` | Test imported projects, arrangement timing, helpers, teaching examples, and pane layout operations |
| `npm run build` | Type-check, bundle the engine, and produce the static app in `dist/` |
| `npm run preview` | Serve the production build locally |

GitHub Actions runs clean installation, tests, and a production build on **Linux and Windows with Node 24**. The workflow has read-only repository permissions and no deployment step. Automated event tests establish interpreter behavior; browser audio and interaction checks are a separate verification layer.

## Runtime, privacy, and code trust

Atlas evaluates JavaScript inside an iframe with `sandbox="allow-scripts"` and an opaque origin. Project storage stays in the parent document; messages are checked against the expected frame and a fresh channel identifier. Loading or importing a draft does not execute it.

**Play and Inspect both execute JavaScript. Run code you trust.** The frame prevents ordinary direct access to the host document and its storage, but it is not a complete hostile-code sandbox. Evaluated code can use frame-accessible browser APIs, make network requests, and consume CPU or memory. Recovery timers cannot reliably contain synchronous infinite loops. See [the architecture and isolation limits](docs/ARCHITECTURE.md).

The shipped examples and starters use locally bundled synths and noise sources, so they need no remote sample library. The optional official REPL requires internet access and shares the selected code with that third-party page. The host UI uses system fonts, with no remote font requests. Atlas includes no application analytics or server-side project storage. User-entered JavaScript may introduce its own network behavior.

## Research and development

- [Research notebook](docs/RESEARCH.md): language semantics, mini-notation, interpreter and scheduler internals, synthesis, extension hooks, integration options, and primary-source evidence.
- [Architecture](docs/ARCHITECTURE.md): host/engine boundary, event inspection, project model, lifecycle, and limitations.
- [Roadmap](docs/ROADMAP.md): proposed next versions and the evidence needed before claiming those features.
- [Verification record](docs/VERIFICATION.md): automated results, browser workflows, and the limits of those checks.
- [Third-party notices](THIRD_PARTY_NOTICES.md): runtime dependency inventory, attribution, and notices supplied with the locked packages.

The browser runtime pins `@strudel/web` to **1.3.0** and the core/mini/tonal/transpiler family to **1.2.6**, matching the published package dependency relationships. Commit `package-lock.json` changes with dependency updates and rerun the full example suite. The Node tests explicitly select several dependencies' ESM builds to match Vite's browser resolution.

## Attribution and license

Strudel Atlas builds on the work of the [Strudel contributors](https://codeberg.org/uzu/strudel), including Alex McLean and Felix Roos, and the wider TidalCycles community. Atlas is not affiliated with or endorsed by the upstream project. Its original explanations, exercises, and helper code are provided under **AGPL-3.0-or-later**; see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Dependency licenses remain applicable to their respective components.

The Beethoven starter contains newly entered note data from a public-domain composition excerpt and a simple teaching accompaniment; it includes no recording or modern score edition. A reference recording's rights remain separate from the app's source license. Local study does not by itself establish permission to distribute a recreation or source recording.
