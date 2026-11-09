# Strudel Atlas: Linux Codex handoff

Prepared **2026-10-15** for continuation in the user's Linux Codex CLI.

**2026-11-09 — desktop shortcut.** With Node 24, run `npm run desktop:install` from this checkout to install dependencies, build, and create the current user's Windows desktop shortcut or Linux desktop/menu launcher. An older clone needs `git pull --ff-only` first. The shortcut selects Breakbeat 199 without loading over a draft or automatically playing audio. It reuses the matching build at `127.0.0.1:4173`; `npm run desktop:stop` requests shutdown of this checkout's managed preview. See [desktop instructions](README.md#desktop-shortcut).

The Windows shortcut was installed and its target, arguments, working directory, and icon checked. A clean install/build, 151 application tests, and preview start/reuse/stop/conflict checks passed locally. The selected song and ready engine were observed in the in-app browser. Direct Windows shell activation of the shortcut was not verified. CI also runs `scripts/check-desktop.mjs` on Ubuntu and Windows. The Linux check launches the generated desktop entry via GIO with a test browser opener that records its URL; it does not attest to a user's particular desktop shell or speakers.

## Baseline and repository

This is a self-contained private source snapshot of [generalgroovy/strudel-atlas](https://github.com/generalgroovy/strudel-atlas) at commit [`eeec177adaf90d5bfebedf2014f8168ebc281880`](https://github.com/generalgroovy/strudel-atlas/commit/eeec177adaf90d5bfebedf2014f8168ebc281880), branch `codex/initial`. The original checkout was clean and matched its remote when copied. This handoff starts its own history on `main`; use this repository's `origin` for continuation.

The app implementation, locked dependencies, research, lessons, songs, tests, license, and notices are included. Handoff-specific additions are this file, `AGENTS.md`, `CONTINUE_PROMPT.md`, `.nvmrc`, `.gitattributes`, and the README startup section. No application feature rewrite is part of the handoff.

No public Atlas site has been deployed. The encoded playable song link in `songs/README.md` opens the official Strudel editor independently of Atlas hosting.

## User intent and current result

The original objective is an interactive learning and composition web app around Strudel: an understandable function overview, real embedded/interpreted examples, detailed language/runtime research, guided experiments, song building, manual study of reference recordings, and useful portable extensions.

The strongest design direction is **substance over style**. Keep useful split-pane comparisons between cards and tools. Avoid slogans, decorative presentation, and promotional count banners.

The latest completed musical change is **Breakbeat 199**: 199 BPM in both code and metadata, synthesized breakbeats, no former song/artist attribution. It has eight sections and six selectable parts, lasts 158 four-beat cycles (about 3:11), and stops emitting events after the final section. Drums enter after eight bars. Alternating kicks, backbeats, quiet ghost hits, sixteenth-note hats, four-bar snare rolls, and eight-bar tom fills are tested. The rhythm can be isolated with **Breakbeats → Breakbeat entry**.

Shipped tools include the function catalog, guided lessons, code/transport/event inspection, song builder, song registry, local reference-audio lab, research/documentation panes, optional official Strudel pane, snapshots, and JSON/source exports. The workspace supports nested splits, draggable/keyboard dividers, Auto/Split/Stack, and Focus/Restore. Do not rebuild these features from scratch.

## Start on Linux

Prerequisites: Git, Node.js 24 with npm, access to the private GitHub repository, and the user's installed/authenticated Codex CLI. The web app itself needs no API key or backend account. `.nvmrc` contains `24`; if nvm is already installed, `nvm install && nvm use` selects it.

```bash
gh repo clone generalgroovy/strudel-atlas-handoff
cd strudel-atlas-handoff
node --version
npm ci
npm test
npm run build
codex "$(cat CONTINUE_PROMPT.md)"
```

Git-only alternative: `git clone https://github.com/generalgroovy/strudel-atlas-handoff.git` using your existing GitHub authentication. Do not embed tokens in clone URLs or commit credentials.

For development, run this in a separate terminal:

```bash
npm run dev -- --port 4173 --strictPort
```

Open <http://127.0.0.1:4173/#song=breakbeat-199>. For the production bundle, use `npm run preview -- --port 4173 --strictPort` after building. Both bind to loopback. On a remote Linux host, forward port 4173 over your existing SSH connection rather than exposing the development server publicly. Stop the server with Ctrl+C when finished.

`npm run dev` builds the audio engine before starting Vite. Restart it after edits to the engine or its extension definitions. Normal host UI edits use Vite's development reload.

Codex reads repository `AGENTS.md` instructions when starting in the checkout; the explicit startup prompt also points to this handoff. This is a new Linux session with the project context, not a migrated Windows chat database. See [official OpenAI documentation on repository instructions](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide#using-agentsmd). The command syntax was also checked against the locally installed `codex --help`.

## Architecture and file map

| Area | Files and purpose |
| --- | --- |
| Host UI and persistence | `src/main.ts`, `src/ui/views.ts`, `src/style.css` |
| Split-pane structure | `src/lib/workspace.ts`: bounded binary layout tree, selections, sizing, presets |
| Audio boundary | `src/lib/audio.ts`: host/frame protocol; `src/engine.ts`: real Strudel evaluation and transport |
| Song builder | `src/lib/song.ts`: bounded import normalization, voice/section routing, native source generation |
| Song registry | `src/lib/registry.ts`, `src/ui/registry.ts`, `src/data/registry.ts`: records, import/export, UI, included entries |
| Current song | `songs/breakbeat-199.strudel` and `.json`; `songs/GUIDE.md`; generated `songs/README.md` |
| Learning content | `src/data/catalog.ts`, `src/data/lessons.ts` |
| Portable extensions | `src/lib/extensions.ts`: `atlasScene`, `atlasArrange`, `atlasEuclid`, `atlasGhost`, `atlasDust` |
| Verification | `tests/*.test.ts`, `.github/workflows/ci.yml`, `docs/VERIFICATION.md` |
| Deeper context | `docs/ARCHITECTURE.md`, `docs/RESEARCH.md`, `docs/ROADMAP.md` |

The runtime pins `@strudel/web` 1.3.0 and core/mini/tonal/transpiler 1.2.6. Node tests use `node:module.registerHooks` to select the `@kabelsalat/web` ESM entry, matching the browser bundler. Use Node 24; older Node releases without that hook will fail.

One cycle means four beats in the app's tempo controls. Tempo-setting user code can override the displayed default. Ordinary routing strings in Strudel source must use single quotes; double quotes are patternified by its transpiler. `SECTION = -1` plays the full bundled form, `0..7` loops a section, and `PART` chooses a named voice. Keep the `@atlas-section` and `@atlas-part` marker comments.

## Browser work does not transfer through Git

Source and bundled songs are in this repository. Browser-local drafts, snapshots, local registry entries, layout preferences, and reference audio are separate user data. A new Linux browser starts with its own storage.

To transfer existing work, use **Export project** in the original browser and **Export saved songs** in the registry separately, then import each on Linux. Project JSON does not include saved registry songs. Reference audio must be selected again from its local file. Do not scan or upload the user's browser profile to simulate this transfer.

Storage keys are `strudel-atlas-v1`, `strudel-atlas-registry-v1`, `strudel-atlas-layout-v1`, and `strudel-atlas-display-v1`; they are scoped to browser and origin, including the port. Browsing never changes the shared draft. Load is explicit and Undo load restores code and BPM.

## Verification and limits

Fresh handoff checks on **2026-10-15**, using Node 24.18.0 on the preparation machine: clean `npm ci`, **151 passing tests**, TypeScript checking, and both production bundles passed. The 40 unchanged baseline files match their original Git blobs after LF normalization; the remaining baseline file, README, only adds the handoff startup section. The original application source and dependency lock are unchanged. `.gitattributes` keeps text files in LF form on Linux and Windows.

The source baseline passed **151 tests**, TypeScript checking, and both production bundles. [Original GitHub Actions run 38426718107](https://github.com/generalgroovy/strudel-atlas/actions/runs/38426718107) passed on Node 24 / Ubuntu and Windows for the exact source commit above. The copied workflow reruns clean installation, tests, and builds in this handoff repository on every push; check this repository's Actions for its own exact commit evidence.

Browser checks recorded on 2026-10-13 cover the registry, loading/undo, part isolation, playback/stop in Atlas and official Strudel, imports/exports, and pane modes/persistence. Those are prior browser receipts, not a new Linux desktop listening test. Detailed evidence and limits remain in `docs/VERIFICATION.md`; the later dated sections supersede older notes about unresolved view-mode checks. `docs/preview.jpg` is historical; `docs/registry-preview.png` is the latest registry capture.

A physical Linux audio device, full-duration listening, Firefox/Safari, MIDI hardware, and touch input have not been established by this handoff. Automated Pattern queries verify event behavior, not musical quality. The current implementation provides manual reference study, not automatic transcription, audio export, cloud synchronization, or remote song hosting.

## First continuation task

1. Read `AGENTS.md`, inspect `git status`, and confirm Node 24. Run `npm ci`, `npm test`, and `npm run build` in the Linux checkout.
2. If a browser is available, start the local preview and check **Registry + song + code**, load Breakbeat 199, play/stop, isolate the Breakbeats entry loop, and undo back to the prior draft/tempo. Check split/stack controls and reload persistence. Preserve any pre-existing browser work.
3. Fix any reproducible setup/runtime regression within that scope and record what was actually verified. If no browser/audio device is available, record that limitation instead of inventing a receipt.
4. Continue the user's next requested feature. If none is specified, report the baseline and propose one focused next step from `docs/ROADMAP.md`; those roadmap entries are proposals, not new instructions to implement everything. A/B pattern comparison or event-aware learning exercises fit the original purpose.

Keep the existing app and musical work usable throughout. New public hosting, visibility changes, account changes, or migration of private browser data are separate decisions.
