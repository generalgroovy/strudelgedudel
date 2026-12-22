# Strudelgedudel design and implementation prompt

Build a desktop instrument for writing music in Strudel. Let someone hear their first editable phrase in one action, discover what each gesture means, and keep the same draft as they progress to a full performance. Keep the workspace quiet enough for long sessions.

1. Research IDE navigation, DAW audition and selection workflows, Strudel's language reference, and the actual installed runtime. Record primary sources, useful interactions, and implementation limits.
2. Keep transport, tempo, draft state and navigation visible. Distinguish the playing version from pending changes. Give the user a single shortcut to reach any tool, lesson, technical entry, saved song or definition in the current draft. Browsing must leave the music untouched.
3. Put common edits where the user is looking. Use syntax-aware parameter controls, named template variations, adjustable formatting, and reversible changes. Keep advanced reference material searchable without crowding the composition surface.
4. Use the actual engine for timing, available names, and event tests. Show where examples end and technical metadata begins. Never execute a search result, imported song or personal draft just to inspect it.
5. Preserve independent scroll, keyboard access, old profiles, save and recovery, controller input, reduced motion and a usable narrow layout. Avoid network calls, background loops and duplicate editor trees for idle tools.
6. Verify each workflow in the packaged app, including Undo, errors, transport during navigation, split panes, restart and offline use. Inspect the result at desktop and laptop widths. Keep personal material local. Publish source and tested desktop builds with reproducible checks.
