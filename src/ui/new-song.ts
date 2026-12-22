import { allParts, buildNewSong, drums, forms, parts, rhythms, songSetup, starterParts, voices, type Part } from "../lib/new-song";
import fullExample from "../../songs/new-song.strudel?raw";

const storage = "strudelgedudel-new-song";
const options = (values: Record<string, string>) => Object.entries(values)
  .map(([value, name]) => `<option value="${value}">${name}</option>`).join("");

function group(title: string, ids: Part[]) {
  return `<fieldset><legend>${title}</legend><div class="part-list">${ids.map(id =>
    `<label><input type="checkbox" name="part" value="${id}">${parts[id].label}</label>`).join("")}</div></fieldset>`;
}

export function openNewSong(load: (source: string, bpm: number) => void) {
  if (document.querySelector("dialog[open]")) return;
  const dialog = document.createElement("dialog");
  dialog.id = "new-song";
  dialog.setAttribute("aria-labelledby", "new-song-title");
  dialog.innerHTML = `<form>
    <div class="song-top">
      <h2 id="new-song-title">New song</h2>
      <div role="group" aria-label="Select parts">
        <button type="button" value="starter">Starter</button>
        <button type="button" value="beat">Beat</button>
        <button type="button" value="all">All</button>
        <button type="button" value="clear">Clear</button>
      </div>
    </div>
    <div class="song-options">
      <label>Form<select name="form">${options(forms)}</select></label>
      <label>Drum pattern<select name="rhythm">${options(rhythms)}</select></label>
      <label>BPM<input name="bpm" required type="number" min="30" max="240" step="1"></label>
    </div>
    ${group("Drums", drums)}
    ${group("Music", voices)}
    <div class="song-bottom">
      <button type="button" value="example" title="Open the annotated 28-bar song with pattern variations at 120 BPM">Open full example</button>
      <button type="button" value="cancel">Cancel</button>
      <button type="submit" class="primary" autofocus>Create song</button>
    </div>
  </form>`;
  const form = dialog.querySelector("form")!;
  const bpm = form.querySelector<HTMLInputElement>('[name="bpm"]')!;
  const structure = form.querySelector<HTMLSelectElement>('[name="form"]')!;
  const rhythm = form.querySelector<HTMLSelectElement>('[name="rhythm"]')!;
  const toggles = [...form.querySelectorAll<HTMLInputElement>('[name="part"]')];
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const selected = () => toggles.filter(t => t.checked).map(t => t.value);
  const refresh = () => {
    const ids = selected();
    structure.disabled = !ids.length;
    rhythm.disabled = !drums.some(id => ids.includes(id));
    submit.textContent = ids.length ? "Create song" : "Create blank";
  };
  function choose(ids: Part[]) {
    for (const t of toggles) t.checked = ids.includes(t.value as Part);
    refresh();
  }
  let saved: unknown;
  try { saved = JSON.parse(localStorage.getItem(storage) ?? "null"); } catch { /* use initial choices */ }
  const last = songSetup(saved);
  bpm.valueAsNumber = last.bpm;
  structure.value = last.form;
  rhythm.value = last.rhythm;
  choose(last.parts);
  form.onchange = refresh;
  form.onclick = event => {
    const button = (event.target as Element).closest("button");
    switch (button?.value) {
      case "starter": choose(starterParts); break;
      case "beat": choose(["kick", "snare", "hat"]); break;
      case "all": choose(allParts); break;
      case "clear": choose([]); break;
      case "cancel": dialog.close(); break;
      case "example": dialog.close(); load(fullExample, 120); break;
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    const settings = songSetup({ parts: selected(), bpm: bpm.valueAsNumber, form: structure.value, rhythm: rhythm.value });
    try { localStorage.setItem(storage, JSON.stringify(settings)); } catch { /* creation still works */ }
    dialog.close();
    load(buildNewSong(settings), settings.bpm);
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
