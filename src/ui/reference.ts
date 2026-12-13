import type { Song } from "../lib/song";
import { action, esc } from "./views";

export function referenceView(
  song: Song,
  url: string,
  start: number,
  end: number,
  enabled: boolean,
  name: string,
) {
  return `
    <label>Open local audio<input data-field="reference-file" type="file" accept="audio/*"></label>
    <p class="help reference-name"${name ? "" : " hidden"}>${esc(name)}</p>
    <audio class="reference-audio" controls ${url ? `src="${esc(url)}"` : ""}></audio>
    <div class="field-row">
      <label>Loop start (seconds)<input data-field="loop-start" type="number" min="0" step=".1" value="${start}"></label>
      <label>Loop end (seconds)<input data-field="loop-end" type="number" min="0" step=".1" value="${end}"></label>
    </div>
    <div class="actions">
      ${action("toggle-loop", enabled ? "Disable loop" : "Enable loop", `aria-pressed="${enabled}"`)}
      ${action("tap-tempo", "Tap tempo")}
      <span class="tap-result">Tap 4 beats</span>
    </div>
    <label>Notes<textarea data-reference="notes" rows="5" maxlength="4000">${esc(song.reference.notes)}</textarea></label>
    <details>
      <summary>Recording details</summary>
      <label>Title<input data-reference="title" value="${esc(song.reference.title)}" maxlength="120"></label>
      <label>Link<input data-reference="url" type="url" value="${esc(song.reference.url)}"></label>
    </details>
  `;
}
