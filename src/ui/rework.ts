import { reworkCode, type Rework } from "../lib/rework";
import type { SongRecord } from "../lib/registry";
import { action, esc } from "./views";

const choices = (items: [number, string][], selected: number) => items.map(([value, label]) =>
  `<option value="${value}"${value === selected ? " selected" : ""}>${label}</option>`).join("");
export function reworkView(rework: Rework | undefined, records: SongRecord[], selection: string | undefined, code: string) {
  let linked = false;
  try { linked = !!rework && code === reworkCode(rework); } catch { /* An imported draft may need editing first. */ }
  const chosen = records.find(record => record.id === selection) || records[0];
  const source = `<div class="rework-source"><label>Song<select data-field="rework-source">${records.map(record =>
    `<option value="${esc(record.id)}"${record === chosen ? " selected" : ""}>${esc(record.title)}</option>`).join("")}</select></label>
    ${action("rework-load", "Load song", `data-song-id="${esc(chosen?.id || "")}"`)}
    ${action("rework-current", "Use current draft")}</div>`;
  return `<div class="rework" data-linked="${linked}">
    ${!rework ? source : `<details data-disclosure="rework-source"><summary>Change song</summary>${source}</details>`}
    ${!rework ? `<p class="help">Load a song, change it, then save a version.</p>` : `
      <div class="rework-heading"><h2>${esc(rework.title)}</h2><span>${rework.original ? "Original" : "Your version"}</span></div>
      ${!linked ? `<div class="loop-load">Another draft is active. ${action("rework-resume", "Load this version")}</div>` : ""}
      <div class="actions rework-compare" role="group" aria-label="Compare song">
        ${action("rework-compare", "Original", `data-original="true" aria-pressed="${rework.original}"${linked ? "" : " disabled"}`)}
        ${action("rework-compare", "Your version", `data-original="false" aria-pressed="${!rework.original}"${linked ? "" : " disabled"}`)}
      </div>
      <fieldset class="rework-settings"${linked ? "" : " disabled"}><legend>Change the song</legend>
        <label>Rhythm<select data-rework="speed">${choices([[0.5, "Half speed"], [1, "Original"], [2, "Double speed"]], rework.settings.speed)}</select></label>
        <label>Pitch <small>semitones · all pitched sounds</small><input type="number" min="-12" max="12" step="1" data-rework="pitch" value="${rework.settings.pitch}"></label>
        <label>Tone<select data-rework="tone">${choices([[0, "Original"], [600, "Dark"], [1800, "Soft"], [6000, "Bright"]], rework.settings.tone)}</select></label>
        <label>Reverb<select data-rework="space">${choices([[0, "Original"], [0.2, "Small room"], [0.5, "Wide"]], rework.settings.space)}</select></label>
        <label class="loop-check"><input type="checkbox" data-rework="echo"${rework.settings.echo ? " checked" : ""}> Echo</label>
      </fieldset>
      <div class="actions">${action("rework-reset", "Reset changes", linked ? "" : "disabled")}</div>
    `}
    <div class="rework-reference">${action("open-beside", "Compare with audio", 'data-view="reference" title="Open a local recording beside these controls"')}</div>
  </div>`;
}
