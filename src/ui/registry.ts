import { action, esc, referenceActions } from "./views";
import { SONG_KINDS, officialSongUrl, searchSongs, sectionTimeline, supportsStudy, type SongRecord } from "../lib/registry";
import { EXTENSION_PRELUDE } from "../lib/extensions";
import type { Panel } from "../lib/workspace";

export const recordSource = (song: SongRecord) => `setcps(${song.bpm} / 60 / 4)\n\n${/\batlas[A-Z]/.test(song.code) ? EXTENSION_PRELUDE + "\n\n" : ""}${song.code}`;
export const clockTime = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;
const entryButton = (name: string, label: string, id: string, attrs = "") => action(name, label, `data-song-id="${esc(id)}" ${attrs}`);
export function registryResults(p: Panel, bundled: SongRecord[], saved: SongRecord[]) {
  const groups = [
    { category: "saved", heading: "Saved here", songs: saved },
    { category: "bundled", heading: "Included", songs: bundled },
  ];
  return groups.map(({ category, heading, songs }) => {
    if (p.category && p.category !== "all" && p.category !== category) return "";
    const matches = searchSongs(songs, p.query);
    if (!matches.length) return "";
    return `<section class="reference-group"><h2>${heading}</h2>${matches.map(song => `<article class="song-row reference-row">
      <div class="reference-copy">
        <h3>${entryButton("read-song", esc(song.title), song.id, 'class="text-button"')}</h3>
        <p class="muted">${[song.artist, song.kind, `${song.bpm} BPM`, song.key].filter(Boolean).map(esc).join(" · ")}</p>
        ${song.summary ? `<p>${esc(song.summary)}</p>` : ""}
      </div>
      ${referenceActions(song.title, entryButton("load-record", "Load", song.id, 'aria-label="Load code" title="Load song code into the draft"') +
        entryButton("song-beside", "Beside", song.id, 'aria-label="Open beside" title="Open the song beside the list"'))}
    </article>`).join("")}</section>`;
  }).join("") || '<p role="status">No songs match. Save the current draft or import a registry JSON file.</p>';
}
export function registryView(p: Panel, bundled: SongRecord[], saved: SongRecord[], canUndo: boolean, defaultSong?: SongRecord) {
  const starter = action("new-song", "New song", 'class="primary" title="Load the commented song template into Code"');
  const openDefault = defaultSong ? entryButton("load-record", "Open default", defaultSong.id, `title="${esc(defaultSong.title)}"`) : "";
  return `<div class="catalog-filters"><label>Search songs<input data-field="registry-search" type="search" placeholder="Title, artist, key, or tag" value="${esc(p.query || "")}"></label><label>Show<select data-field="registry-origin"><option value="all">All songs</option><option value="saved" ${p.category === "saved" ? "selected" : ""}>Saved here</option><option value="bundled" ${p.category === "bundled" ? "selected" : ""}>Included songs</option></select></label></div><div class="actions">${starter}${openDefault}${canUndo ? action("undo-delete-song", "Undo removal") : ""}</div><div class="registry-results">${registryResults(p, bundled, saved)}</div><details><summary>Import, export, and storage</summary><div class="actions">${action("import-registry", "Import songs")}${action("export-registry", "Export saved songs")}</div><p class="help">Saved songs stay on this device. Export JSON for backup or another device. Opening an entry preserves the draft; Load code replaces it without playing.</p></details>`;
}
export function recordingView(p: Panel, song: SongRecord | undefined, included: boolean, isDefault: boolean) {
  if (!song) return `<h2>Saved song</h2><p>Select a song in the registry. A link to a locally saved song works only on the device holding that song; import its JSON on other devices.</p>${action("show-registry", "Open song registry")}`;
  const edit = (field: string, label: string, value: string, limit: number, multiline = false) => `<label>${label}${multiline ? `<textarea rows="5" data-song-field="${field}" maxlength="${limit}">${esc(value)}</textarea>` : `<input data-song-field="${field}" value="${esc(value)}" maxlength="${limit}">`}</label>`;
  const rows = sectionTimeline(song);
  const selectedSection = /^section:(\d+)$/.exec(p.query || "");
  const visibleRows = selectedSection ? rows.filter(row => row.index === Number(selectedSection[1])) : rows;
  const study = supportsStudy(song);
  const defaultButton = entryButton("default-record", "Default song", song.id,
    `aria-pressed="${isDefault}" title="Choose the default song on this device"`);
  const selectedPart = song.parts.some(part => part.id === p.category) ? p.category : "all";
  const controls = `<div class="actions">${entryButton("load-record", "Load full song", song.id)}${defaultButton}${entryButton("rework-load", "Rework song", song.id)}<a class="button-link" data-official-song href="${esc(officialSongUrl(recordSource(song)))}" target="_blank" rel="noreferrer">Open in Strudel ↗</a></div><details><summary>Export and share</summary><div class="actions">${entryButton("download-song", "Export .strudel", song.id)}${entryButton("export-song", "Export song JSON", song.id)}${entryButton("copy-song-link", "Copy entry link", song.id)}</div><input class="entry-link" aria-label="Song entry link" readonly hidden></details>`;
  const metadata = included ? `<h2>${esc(song.title)}</h2><p>${esc(song.artist)} · ${esc(song.kind)}</p><p>${song.bpm} BPM · ${esc(song.key)} · ${esc(song.meter)}</p><p>${esc(song.summary)}</p>` : `<h2>Saved song details</h2><p class="help">Details save as you type. Code is saved separately with Save current draft to this song.</p>${edit("title", "Title", song.title, 120)}${edit("artist", "Artist / credit", song.artist, 120)}<div class="field-row"><label>Type<select data-song-field="kind">${SONG_KINDS.map(kind => `<option ${kind === song.kind ? "selected" : ""}>${kind}</option>`).join("")}</select></label><label>Tempo (BPM)<input type="number" min="30" max="240" data-song-field="bpm" value="${song.bpm}"></label></div>${edit("key", "Key / pitch notes", song.key, 60)}${edit("summary", "Description", song.summary, 600)}${edit("tags", "Tags (comma separated)", song.tags.join(", "), 500)}`;
  const heading = included ? metadata : `<h2>${esc(song.title)}</h2><p>${song.bpm} BPM${song.summary ? " · " + esc(song.summary) : ""}</p>`;
  return `<div class="recording" data-record-id="${esc(song.id)}">${song.loop ? entryButton("edit-saved-loop", "Edit saved loop", song.id, 'class="loop-next"') : ""}${heading}${controls}${included ? "" : `<details data-disclosure="song-details"><summary>Edit details</summary>${metadata}</details>`}<details data-disclosure="song-management"><summary>Manage song</summary><div class="actions">${entryButton("duplicate-song", included ? "Make editable copy" : "Duplicate song", song.id)}${!included ? `${entryButton("save-record-code", "Save current draft to this song", song.id)}${entryButton("undo-record-code", "Undo saved code", song.id)}${entryButton("remove-song", "Remove saved song", song.id)}` : ""}</div><p class="help">${included ? "Make an editable copy to save your version." : "The saved source below changes only when you explicitly save the current draft. Tempo-setting code can override the BPM field."}</p></details><details class="arrangement-notes"><summary>Arrangement notes</summary>${included ? `<p class="preserve-lines">${esc(song.notes)}</p>` : edit("notes", "Study / arrangement notes", song.notes, 8000, true)}</details>${rows.length ? `<h3>${selectedSection ? "Section study" : "Section map"}</h3>${selectedSection ? action("all-song-sections", "Show all sections") : ""}<p class="help">${rows.reduce((n, row) => n + row.cycles, 0)} cycles · <span data-song-duration>${clockTime(rows.at(-1)!.endSeconds)} at ${song.bpm} BPM</span>. Times use four beats per cycle.</p>${study ? `<label>Part to study<select data-field="study-part"><option value="all">All parts</option>${song.parts.map(part => `<option value="${esc(part.id)}" ${part.id === selectedPart ? "selected" : ""}>${esc(part.name)}</option>`).join("")}</select></label><div class="actions">${entryButton("load-study", "Load full form with selected part", song.id, 'data-section-index="-1"')}</div><p class="help">Section buttons load a repeating practice loop. Press Play in the toolbar to listen. A part can be silent in sections where it does not appear.</p>` : ""}<div class="section-map">${visibleRows.map(row => `<article><div class="row-heading"><strong>${esc(row.name)}</strong><span class="mono" data-section-time="${row.index}">${clockTime(row.startSeconds)}–${clockTime(row.endSeconds)}</span></div><p>${row.cycles} cycles · ${esc(row.notes)}</p><div class="actions">${study ? entryButton("load-study", "Load section loop", song.id, `data-section-index="${row.index}" aria-label="Load ${esc(row.name)} loop"`) : ""}${entryButton("section-beside", "Open section beside", song.id, `data-section-index="${row.index}"`)}</div></article>`).join("")}</div>` : ""}<details data-disclosure="song-sources"><summary>Sources</summary>${song.sources.length ? `<ul>${song.sources.map(source => `<li><a href="${esc(source.url)}" target="_blank" rel="noreferrer">${esc(source.title)} ↗</a><p>${esc(source.note)}</p></li>`).join("")}</ul>` : "<p>No reference sources recorded.</p>"}${!included ? edit("source-url", "Reference link (https://…)", song.sources[0]?.url || "", 2000) : ""}</details><details><summary>Saved Strudel source</summary><pre class="example"><code>${esc(song.code)}</code></pre></details></div>`;
}
