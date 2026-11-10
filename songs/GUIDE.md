# Song registry

Open **Songs** in strudelgedudel, or choose **Registry + song + code** in Layout. Entries can open beside one another. Browsing preserves the shared draft; **Load full song** or **Load section loop** replaces it. **Undo load** restores the previous code and tempo.

## Breakbeat 199

[**Play Breakbeat 199 in Strudel**](STRUDel_PLAYABLE_LINK)

Press **Play** in Strudel. The link contains source in its URL fragment and works without a strudelgedudel deployment. The official editor has its own transport.

- [Readable Strudel source](breakbeat-199.strudel)
- [Metadata, section map, and references](breakbeat-199.json)
- Local preview entry: http://127.0.0.1:4173/#song=breakbeat-199

An original synth arrangement with **breakbeats at 199 BPM**: two interlocking plucks, bass, pad, lead, and synthesized percussion form eight sections. The full form lasts **158 bars / about 3:11**, then stops emitting events. Effect tails can continue briefly.

The breakbeat starts at **bar 9 (about 0:10)**. Kicks alternate across two bars, the snare accents beats 2 and 4, and quieter ghost hits sit between them. Accented sixteenth-note hats, a snare roll every fourth bar, and toms every eighth bar add variation. All percussion is synthesized locally; no sample download is needed. Delays follow the new tempo. Choose **Breakbeats** in **Part to study** and load **Breakbeat entry** to hear the rhythm by itself.

Choose **Part to study**, **Load section loop**, then Play in Code. In the source, **SECTION = -1** plays the full form; **0–7** loops one section. **PART** accepts 'all', 'left', 'right', 'bass', 'pad', 'lead', or 'drums'. A part absent from a section stays silent. Stop then Play restarts the full form in strudelgedudel.

## Save and exchange songs

- **Save draft as song** creates a local record. Title, credit, key, tags, tempo, and notes save as you type.
- **Make editable copy** retains the included source while you develop your version.
- **Save current draft to this song** replaces its source. **Undo saved code** restores the previous code during this session.
- **Export song JSON** moves one complete entry; **Export saved songs** backs up all local entries, including code, metadata, references, parts, and section notes.
- **Import songs** appends entries and assigns fresh IDs on collisions. It never overwrites an existing song or executes imported code.
- **Remove saved song** has a one-step **Undo removal** until reload or another removal.
- **Copy entry link** selects a song without changing or playing the draft. Included entries work in matching strudelgedudel installations. Local entries need their JSON imported in the receiving browser.

The registry is separate from the Song builder and project JSON. **Export project** does not include saved songs; export the registry separately. Storage belongs to this browser and origin, including the port. Limits: 32 saved songs, 60,000 code characters per song, 32 documented sections, 16 parts, and 4 MB per import. Tempo-setting code can override the BPM field. Section times assume four beats per cycle.

## Maintaining included entries

The .strudel file is used directly by the app and interpreter tests. Adjacent JSON supplies metadata; it is not itself a registry import file. Register included songs in src/data/registry.ts and test their entire form. Edit GUIDE.md for this guide; run **npm run songs:links** after source/guide changes to refresh README.md and its playable link.

Routing names use single quotes: Strudel transpiles double-quoted strings into mini-notation patterns. Marked SECTION/PART assignments supply the bounded practice controls. Removing those markers hides the section/part controls in strudelgedudel.
