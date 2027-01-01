import {
  arrangementTimeline, arrangementVoices, compileSong, editArrangement, normalizeSong,
  presets, ROLE_OPTIONS, SONG_LIMITS, SOUND_OPTIONS, voiceStarters,
  type ArrangementEdit, type Section, type Song, type SongSelection, type Track,
} from "../lib/song";
import type { Panel } from "../lib/workspace";
import { action, esc } from "./views";
import "../arrangement.css";

type Kind = SongSelection["kind"];
const label = (name: string) => `aria-label="${esc(name)}" title="${esc(name)}"`;
const target = (kind: Kind, id: string) => `data-kind="${kind}" data-subject="${esc(id)}"`;
const selected = (active: boolean) => `aria-pressed="${active}"`;
const options = (values: readonly string[], current: string) =>
  values.map(v => `<option${v === current ? " selected" : ""}>${esc(v)}</option>`).join("");

/** Each split chooses its own inspector. The routing and mix belong to the shared project. */
function selection(panel: Panel, song: Song): SongSelection | undefined {
  const match = panel.view === "song" && panel.subject?.match(/^(track|section)\/(.+)$/);
  const kind = panel.view === "section" || (match && match[1] === "section") ? "section" : "track";
  const list = kind === "section" ? song.sections : song.tracks;
  const item = list.find(entry => entry.id === (match ? match[2] : panel.subject)) ?? list[0];
  if (item) return { kind, id: item.id };
  if (panel.view !== "song") return;
  if (song.sections[0]) return { kind: "section", id: song.sections[0].id };
  if (song.tracks[0]) return { kind: "track", id: song.tracks[0].id };
}

function clock(seconds: number) {
  const n = Math.round(seconds);
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

function lengthText(song: Song) {
  const { bars, seconds } = arrangementTimeline(song);
  return bars ? `${bars} ${bars === 1 ? "bar" : "bars"} · ${clock(seconds)}` : "All voices repeat";
}

function preview(kind: Kind | "song", id: string, name: string) {
  const what = kind === "song" ? "arrangement" : kind === "track" ? "voice" : "section";
  return action("preview-arr-" + kind, "Preview",
    `data-subject="${esc(id)}" data-preview-title="${esc(name)}" ${label("Preview " + what)} aria-pressed="false"`);
}

function timeline(song: Song, current?: SongSelection) {
  const { rows } = arrangementTimeline(song);
  return rows.map(({ start, end, id, name, cycles }, i) => {
    const title = `${name} · bars ${start + 1}–${end} · ${clock(start * 240 / song.bpm)}–${clock(end * 240 / song.bpm)}`;
    return action("arr-select", `<span>${i + 1} · ${esc(name)}</span>`,
      `style="flex:${cycles} 1 0" ${target("section", id)} ${label(title)} ${selected(current?.kind === "section" && current.id === id)}`);
  }).join("");
}

function mix(track: Track) {
  const attr = target("track", track.id);
  return action("arr-mute", "M", `${attr} ${label("Mute " + track.name)} ${selected(track.muted)}`) +
    action("arr-solo", "S", `${attr} ${label("Solo " + track.name)} ${selected(track.solo)}`);
}

function route(track: Track, section: Section, tab = true) {
  return `<input type="checkbox" data-route-section="${section.id}" data-route-track="${track.id}"
    ${label(track.name + " in " + section.name)} ${tab ? "" : 'tabindex="-1"'} ${section.tracks.includes(track.id) ? "checked" : ""}>`;
}

function matrix(song: Song, current?: SongSelection) {
  const audible = new Set(arrangementVoices(song).map(t => t.id));
  const rows = song.tracks.map((t, i) => {
    const name = action("arr-select", esc(t.name || "Voice " + (i + 1)), `${target("track", t.id)} ${label("Edit " + t.name)}
      ${selected(current?.kind === "track" && current.id === t.id)}`);
    const cells = song.sections.map((s, j) => `<td>${route(t, s, !i && !j)}</td>`).join("");
    return `<tr class="${audible.has(t.id) ? "" : "arr-muted"}"><th scope="row"><div>${name}${mix(t)}</div></th>${cells}</tr>`;
  }).join("");
  const headers = song.sections.map((s, i) => `<th scope="col">${action("arr-select",
    `<span>${i + 1} · ${esc(s.name)}</span><small>${s.cycles} ${s.cycles === 1 ? "bar" : "bars"}</small>`,
    `${target("section", s.id)} ${label("Edit " + s.name)} ${selected(current?.kind === "section" && current.id === s.id)}`)}</th>`).join("");
  return `<div class="arr-grid">
    <table aria-label="Voices per section" style="min-width:calc(var(--track-width) + ${song.sections.length * 82}px)">
      <thead><tr><th scope="col">Voices</th>${headers}</tr></thead><tbody>${rows}</tbody>
    </table>
  </div>`;
}

function inspectorTools(kind: Kind, item: Track | Section, song: Song) {
  const track = kind === "track", list = track ? song.tracks : song.sections;
  const attr = target(kind, item.id), noun = track ? "voice" : "section";
  return `<div class="arr-tools">
    ${preview(kind, item.id, item.name)}
    ${action("open-beside", "Beside", `data-view="${kind}" data-subject="${item.id}" ${label("Open " + noun + " beside")}`)}
    ${action("arr-earlier", track ? "↑" : "←", `${attr} ${label(track ? "Move up" : "Move earlier")} ${item === list[0] ? "disabled" : ""}`)}
    ${action("arr-later", track ? "↓" : "→", `${attr} ${label(track ? "Move down" : "Move later")} ${item === list.at(-1) ? "disabled" : ""}`)}
    ${action("arr-duplicate", "Duplicate", `${attr} ${label("Duplicate " + noun)}`)}
    ${"cycles" in item ? action("arr-split", "Split", `${attr} ${label("Split section")} ${item.cycles < 2 ? "disabled" : ""}`) +
      action("arr-insert", "Insert after", attr) : ""}
    ${action("arr-remove", "Remove", `${attr} ${label("Remove " + noun)}`)}
  </div>`;
}

function inspector(current: SongSelection, song: Song, split: boolean) {
  if (current.kind === "section") {
    const section = song.sections.find(s => s.id === current.id)!;
    const attr = `data-section="${section.id}"`;
    return `<div class="arr-fields">
      <label>Section name<input ${attr} data-field="name" maxlength="80" value="${esc(section.name)}"></label>
      <label>Bars<input ${attr} data-field="cycles" type="number" min="1" max="${SONG_LIMITS.cycles}" value="${section.cycles}"></label>
    </div>
    ${split ? `<div class="arr-routes">${song.tracks.map(t => `<label>${route(t, section)}${esc(t.name)}</label>`).join("")}</div>` : ""}
    ${inspectorTools(current.kind, section, song)}`;
  }
  const track = song.tracks.find(t => t.id === current.id)!;
  const attr = `data-track="${track.id}"`;
  return `<div class="arr-fields">
    <label>Voice name<input ${attr} data-field="name" maxlength="80" value="${esc(track.name)}"></label>
    <label>Role<select ${attr} data-field="role">${options(ROLE_OPTIONS, track.role)}</select></label>
    ${split ? mix(track) : ""}
  </div>
  <label>Note pattern<input ${attr} class="arr-pattern" data-field="pattern" maxlength="${SONG_LIMITS.pattern}" value="${esc(track.pattern)}"></label>
  <div class="arr-fields">
    <label>Sound<select ${attr} data-field="sound">${options(SOUND_OPTIONS, track.sound)}</select></label>
    <label>Gain<input ${attr} data-field="gain" type="number" min="0" max="1" step=".01" value="${track.gain}"></label>
    <label title="0 left · 0.5 center · 1 right">Pan<input ${attr} data-field="pan" type="number" min="0" max="1" step=".05" value="${track.pan}"></label>
  </div>
  ${split ? `<div class="arr-routes">${song.sections.map(s => `<label>${route(track, s)}${esc(s.name)}</label>`).join("")}</div>` : ""}
  ${inspectorTools(current.kind, track, song)}`;
}

export function songView(p: Panel, song: Song): string {
  const current = selection(p, song);
  const split = p.view !== "song";
  const compile = action("compile-song", "Send to Code", 'title="Replace the draft and tempo. Undo restores both."');
  const edit = current ? `<div class="arr-inspector">${inspector(current, song, split)}</div>` : "";
  if (split) {
    const voice = p.view === "track";
    const choices = (voice ? song.tracks : song.sections).map(item =>
      `<option value="${item.id}" ${item.id === current?.id ? "selected" : ""}>${esc(item.name)}</option>`).join("");
    return `<div class="arrangement">
      ${current ? `<label>${voice ? "Voice" : "Section"}<select data-field="${voice ? "voice" : "section"}-choice">${choices}</select></label>` : "Add a " + (voice ? "voice" : "section") + " in Arrangement."}
      ${edit}<div class="arr-tools">${action("open-beside", "Arrangement", 'data-view="song"')}${compile}</div>
    </div>`;
  }
  const addingTo = current?.kind === "section" ? song.sections.find(s => s.id === current.id) : undefined;
  return `<div class="arrangement">
    <div class="arr-fields">
      <label>Title<input data-field="song-title" maxlength="120" value="${esc(song.title)}"></label>
      <label>BPM<input data-field="song-bpm" type="number" min="30" max="240" value="${song.bpm}"></label>
      <select aria-label="Load starter arrangement" data-field="song-preset" title="Replace this arrangement. Code stays unchanged.">
        <option value="">Starters…</option>${presets.map(preset => `<option value="${preset.id}">${esc(preset.name)}</option>`).join("")}
      </select>
    </div>
    <div class="arr-tools">
      ${preview("song", "song", song.title)}${compile}
      <output class="arr-time" title="Four beats per bar">${lengthText(song)}</output>
    </div>
    <div class="arr-ruler">${timeline(song, current)}</div>
    ${matrix(song, current)}
    <div class="arr-tools">
      <select aria-label="Add voice" data-field="arr-add" title="${esc(addingTo ? "Add to " + addingTo.name : "Add to all sections")}">
        <option value="">+ Voice…</option>${Object.entries(voiceStarters).map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}
      </select>
      ${action("arr-add-section", "+ Section", label("Add section"))}
      ${action("arr-reset", "Reset mix", `title="Clear all mutes and solos" ${song.tracks.some(t => t.muted || t.solo) ? "" : "disabled"}`)}
    </div>
    ${edit}
  </div>`;
}

type Actions = {
  get(): Song;
  set(song: Song): void;
  save(): void;
  refresh(exceptId?: string): void;
  remember(): void;
  checkpoint(reason: string): void;
  preview(button: HTMLElement, source: string): void;
  stopPreview?(): void;
  load(source: string, bpm: number): void;
  notify(message: string): void;
};

function keydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;
  const cell = event.target as HTMLInputElement;
  const row = cell.closest("tr"), table = row?.closest("tbody"), column = cell.closest("td");
  if (!row || !table || !column || !cell.matches(".arr-grid [data-route-section]")) return false;
  let y = row.sectionRowIndex, x = column.cellIndex;
  switch (event.key) {
    case "ArrowUp": y--; break;
    case "ArrowDown": y++; break;
    case "ArrowLeft": x--; break;
    case "ArrowRight": x++; break;
    case "Home": x = 1; break;
    case "End": x = row.cells.length - 1; break;
    default: return false;
  }
  event.preventDefault();
  const next = table.rows[y]?.cells[x]?.querySelector("input");
  if (next) {
    table.querySelector("input[tabindex='0'], input:not([tabindex])")?.setAttribute("tabindex", "-1");
    next.tabIndex = 0;
    next.focus();
  }
  return true;
}

const within = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Number(value) || 0));
const unit = (value: string) => Math.round(within(value, 0, 1) * 1000) / 1000;

export function createArrangement(actions: Actions) {
  // Preserve the scrolling matrix in every split while the host redraws its pane contents.
  function refresh(exceptId?: string) {
    const positions = Array.from(document.querySelectorAll<HTMLElement>(".arr-grid"),
      grid => ({ pane: grid.closest(".pane")!, x: grid.scrollLeft, y: grid.scrollTop }));
    actions.refresh(exceptId);
    for (const { pane, x, y } of positions) pane.querySelector(".arr-grid")?.scrollTo(x, y);
  }

  function focus(pane: Element, selector: string, select = false) {
    const field = pane.querySelector<HTMLElement>(".arrangement " + selector);
    field?.focus();
    if (select && field instanceof HTMLInputElement) field.select();
  }

  function select(p: Panel, next?: SongSelection) {
    p.subject = next && (p.view === "song" ? next.kind + "/" + next.id : next.id);
  }

  function replace(song: Song, reason: string) {
    actions.stopPreview?.();
    actions.checkpoint(reason);
    actions.remember();
    actions.set(song);
    actions.save();
    refresh();
  }

  function edit(source: HTMLElement, p: Panel, edit: ArrangementEdit) {
    const pane = source.closest(".pane")!;
    try {
      const result = editArrangement(actions.get(), edit);
      select(p, result.selected);
      replace(result.song, "Before editing arrangement");
      if (edit.action === "earlier" || edit.action === "later") {
        const opposite = edit.action === "earlier" ? "later" : "earlier";
        focus(pane, `[data-action="arr-${edit.action}"]:enabled`);
        if (!pane.contains(document.activeElement)) focus(pane, `[data-action="arr-${opposite}"]`);
      } else {
        focus(pane, '.arr-inspector [data-field="name"]', edit.action !== "remove");
      }
      if (edit.action === "remove") actions.notify("Removed. Undo restores the previous project.");
    } catch (error) {
      actions.notify(error instanceof Error ? error.message : "Could not edit this arrangement.");
    }
  }

  function command(el: HTMLElement, p: Panel) {
    if (!el.closest(".arrangement")) return false;
    const { action, kind, subject } = el.dataset;
    const song = actions.get();
    const item = (kind === "section" || kind === "track") && subject ? { kind, id: subject } as SongSelection : undefined;
    const pane = el.closest(".pane")!;
    if (action === "arr-select" && item) {
      select(p, item);
      refresh();
      focus(pane, '.arr-inspector [data-field="name"]');
    } else if (action === "arr-add-section") edit(el, p, { action: "add-section" });
    else if (action === "arr-insert" && subject) edit(el, p, { action: "add-section", after: subject });
    else if (item && (action === "arr-duplicate" || action === "arr-split" || action === "arr-remove" || action === "arr-earlier" || action === "arr-later")) {
      edit(el, p, { action: action.slice(4) as "duplicate" | "split" | "remove" | "earlier" | "later", target: item });
    } else if (action === "arr-mute" || action === "arr-solo" || action === "arr-reset") {
      actions.stopPreview?.();
      for (const track of song.tracks) {
        if (action === "arr-reset") track.muted = track.solo = false;
        else if (track.id === subject) {
          if (action === "arr-mute") { track.muted = !track.muted; track.solo = false; }
          else { track.solo = !track.solo; track.muted = false; }
        }
      }
      actions.save();
      refresh();
      focus(pane, subject ? `[data-action="${action}"][data-subject="${CSS.escape(subject)}"]` : '[data-action="preview-arr-song"]');
    } else if (action?.startsWith("preview-arr-")) {
      const what = action === "preview-arr-song" ? undefined : selection(p, song);
      actions.preview(el, compileSong(song, what));
    } else if (action === "compile-song") {
      actions.load(compileSong(song), song.bpm);
      actions.notify("Arrangement sent to Code. Undo restores the previous draft.");
    } else return false;
    return true;
  }

  function input(el: HTMLInputElement, p: Panel) {
    const root = el.closest(".arrangement");
    if (!root || el.type === "checkbox") return false;
    const { field, track: trackId, section: sectionId } = el.dataset;
    const song = actions.get();
    const track = song.tracks.find(t => t.id === trackId);
    const section = song.sections.find(s => s.id === sectionId);
    if (el.type === "number" && el.value === "") return true;
    if (field === "song-title") song.title = el.value;
    else if (field === "song-bpm") song.bpm = Math.round(within(el.value, 30, 240));
    else if (track && (field === "name" || field === "pattern" || field === "sound")) track[field] = el.value;
    else if (track && field === "role") track.role = el.value as Track["role"];
    else if (track && (field === "gain" || field === "pan")) track[field] = unit(el.value);
    else if (section && field === "name") section.name = el.value;
    else if (section && field === "cycles") section.cycles = Math.round(within(el.value, 1, SONG_LIMITS.cycles));
    else return false;
    actions.stopPreview?.();
    actions.save();
    refresh(p.id);
    // Keep the focused editor and its caret intact. Only the derived views change.
    if (field === "name" || field === "cycles" || field === "song-bpm") {
      const current = selection(p, song);
      const split = root.querySelector<HTMLButtonElement>('[data-action="arr-split"]');
      if (section && split) split.disabled = section.cycles < 2;
      const grid = root.querySelector(".arr-grid");
      if (grid) {
        const x = grid.scrollLeft, y = grid.scrollTop;
        grid.outerHTML = matrix(song, current);
        root.querySelector(".arr-grid")!.scrollTo(x, y);
        root.querySelector(".arr-ruler")!.innerHTML = timeline(song, current);
        root.querySelector(".arr-time")!.textContent = lengthText(song);
      }
      const option = root.querySelector("option:checked");
      if (option && p.view !== "song" && field === "name") option.textContent = el.value;
    }
    const preview = field === "song-title" ? "song" : field === "name" ? (track ? "track" : "section") : null;
    if (preview) root.querySelector<HTMLElement>(`[data-action="preview-arr-${preview}"]`)!.dataset.previewTitle = el.value;
    return true;
  }

  function change(el: HTMLInputElement, p: Panel) {
    if (!el.closest(".arrangement")) return false;
    const { field, routeSection, routeTrack } = el.dataset;
    const song = actions.get();
    if (field === "song-preset") {
      const preset = presets.find(s => s.id === el.value);
      if (preset) {
        select(p);
        replace(normalizeSong(preset.song), "Before loading starter");
        actions.notify("Starter loaded. Undo restores the previous project.");
      }
    } else if (field === "arr-add") {
      const starter = el.value;
      el.value = "";
      if (Object.hasOwn(voiceStarters, starter)) {
        const current = selection(p, song);
        edit(el, p, { action: "add-track", starter: starter as keyof typeof voiceStarters,
          section: current?.kind === "section" ? current.id : undefined });
      }
    } else if (routeSection && routeTrack) {
      const section = song.sections.find(s => s.id === routeSection);
      if (!section) return false;
      actions.stopPreview?.();
      section.tracks = el.checked ? [...new Set([...section.tracks, routeTrack])] : section.tracks.filter(t => t !== routeTrack);
      actions.save();
      refresh(p.id);
    } else if (el.type === "number") {
      const { track: trackId, section: sectionId } = el.dataset;
      const track = song.tracks.find(t => t.id === trackId);
      const section = song.sections.find(s => s.id === sectionId);
      if (field === "song-bpm") el.valueAsNumber = song.bpm;
      if (section && field === "cycles") el.valueAsNumber = section.cycles;
      if (track && (field === "gain" || field === "pan")) el.valueAsNumber = track[field];
    } else return false;
    return true;
  }

  return { input, command, change, keydown };
}
