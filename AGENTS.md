# strudelgedudel agent instructions

Read `HANDOFF.md` first for the current state, Linux setup, and verification boundaries. This repository is the private continuation workspace. The user's current request takes precedence over these project conventions.

## Product direction

- Substance over style: prioritize working tools, understandable behavior, accessible controls, and recovery. Avoid slogans, promotional banners, decorative artwork, and function-count marketing.
- Keep the resizable pane workspace. Every card/tool should remain usable beside other cards; preserve Auto, Split, Stack, keyboard resizing, and Focus/Restore.
- Use the real pinned Strudel interpreter. Research, examples, lessons, event inspection, and extensions must agree with executable behavior.
- Preserve the bundled **Breakbeat 199** arrangement at **199 BPM** unless the user changes that requirement. Use its current title and attribution in source, metadata, links, and documentation.

## State and runtime constraints

- Browsing/selecting a card must preserve the shared code draft. Loading is explicit; Undo load restores both code and tempo. All Code panes intentionally share that draft.
- Keep saved-song registry export/import separate from project export/import. Imports append safely on ID collisions and never execute imported code.
- Reference audio is local user-selected media. The app does not automatically identify or transcribe songs, and local audio is not uploaded.
- Reference audio and Official Strudel are singleton panes. The official editor has its own transport. Preserve frame lifetime across resizing/focus and stop/recovery behavior during pending evaluations.
- Play and Inspect execute JavaScript. The opaque-origin iframe is not a complete hostile-code sandbox. Do not present it as one.
- Retain AGPL-3.0-or-later licensing and `THIRD_PARTY_NOTICES.md`.

## Implementation and checks

- Use Node 24 (`.nvmrc`) and `npm ci`. Keep `package-lock.json`; do not upgrade dependencies as incidental cleanup.
- Baseline commands: `npm test` and `npm run build`. The build includes TypeScript checking and both engine/host bundles. Add targeted tests when behavior changes; event semantics matter more than source-string snapshots.
- `src/engine.ts` and interpreter helper changes require rebuilding the engine. `npm run dev` does that at startup; restart it after engine changes.
- For bundled song edits, update the adjacent JSON and run `npm run songs:links`. `songs/GUIDE.md` is the guide source; `songs/README.md` contains the generated playable link.
- Strudel transpiles double-quoted strings as mini-notation. Use single quotes for ordinary JavaScript routing/comparisons in `.strudel` programs. Preserve the marked `SECTION`/`PART` assignments for practice controls.
- Verify UI changes in a real browser when available. Preserve/export existing user data before destructive test flows, stop test audio, restore the draft, and clean up only test-owned resources.
- Distinguish automated checks, browser checks, listening/device evidence, and deployment. An HTTP response or Playing label alone is not a listening-quality result.

## Repository continuity

- Inspect `git status` before edits and preserve unrelated user changes. Avoid resets, destructive cleanup, and force pushes.
- Keep the repository private. Public deployment or visibility changes require a specific user request.
- Work from this handoff repository's `origin`; the original repository is provenance, not an automatic push target.
- Update `HANDOFF.md` after a meaningful checkpoint with changes, exact test evidence, and outstanding work. Keep it concise; detailed design/research belongs in `docs/`.
