import { PLAY_LIMIT } from "../lib/audio";
import { MAX_STEMS, validateWav, wavBytes, WAV_RATE, WAV_SECONDS, type Bounce, type RenderedWav } from "../lib/wav";
import { audioName, createStemZip, exportVoices } from "../lib/stem-zip";
import "./export-wav.css";

type Draft = { code: string; bpm: number; bars: number; muted: string[]; name: string };
type Progress = (message: string) => void;

/** One disposable engine per mix or isolated voice. The next one never starts
 * before the previous frame, timeout and message handler have been released. */
async function renderPass(dialog: HTMLDialogElement, draft: Draft, settings: Bounce, muted: string[],
    signal: AbortSignal, progress: Progress) {
  signal.throwIfAborted();
  const channel = crypto.randomUUID();
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.setAttribute("sandbox", "allow-scripts");
  frame.src = new URL("./engine.html#export=1&channel=" + channel, location.href).href;
  const listeners = new AbortController();
  let timer = 0;
  try {
    return await new Promise<RenderedWav>((resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error("Render timed out. Try fewer bars.")), 120000);
      signal.addEventListener("abort", () => reject(signal.reason), { signal: listeners.signal });
      window.addEventListener("message", event => {
        if (event.source !== frame.contentWindow || event.data?.channel !== channel || !dialog.open) return;
        const { type, message, buffer, peak } = event.data;
        if (type === "ready") {
          progress("Evaluating draft…");
          frame.contentWindow!.postMessage({ channel, type: "render", code: draft.code, bpm: draft.bpm,
            request: 1, muted, settings }, "*");
        } else if (type === "progress") progress(String(message));
        else if (type === "error") reject(new Error(String(message).slice(0, 340)));
        else if (type === "wav") resolve({ buffer, peak });
      }, { signal: listeners.signal });
      progress("Starting renderer…");
      dialog.append(frame);
    });
  } finally {
    listeners.abort();
    window.clearTimeout(timer);
    frame.remove();
  }
}

function download(name: string, file: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function exportWav(draft: Draft, notify: Progress) {
  if (document.querySelector("dialog[open]")) return;
  if (!draft.code.trim()) return notify("Write a pattern in Code first.");
  if (draft.code.length > PLAY_LIMIT) return notify("Shorten the draft to 60,000 characters before rendering.");
  const voices = exportVoices(draft.code);
  const dialog = document.createElement("dialog");
  dialog.id = "wav-export";
  dialog.setAttribute("aria-label", "Export WAV");
  dialog.innerHTML = `<form>
    <h2>Export WAV</h2>
    <p>Code · Stereo · 44.1 kHz · 16-bit</p>
    <fieldset>
      <label>Start bar<input type="number" min="1" max="65536" name="first" required value="1"></label>
      <label>Bars<input type="number" min="0.015625" max="512" step="0.015625" name="bars" required autofocus></label>
      <label>Effect tail<select name="tail"><option value="0">None</option><option value="1">1 s</option><option value="2">2 s</option><option value="4">4 s</option></select></label>
      <label class="check" ${draft.muted.length ? "" : "hidden"}><input name="mix" type="checkbox" checked>Use mute and solo</label>
      <label class="check" ${voices.length ? "" : "hidden"}><input name="stems" type="checkbox">Separate voices (ZIP)</label>
      <div class="wav-stems" hidden>
        <div><output></output><button type="button" data-all>All</button><button type="button" data-none>None</button></div>
        <div role="group" aria-label="Voices"></div>
        <small>Each voice runs alone. Random notes and shared effects can vary.</small>
      </div>
    </fieldset>
    <p data-estimate></p>
    <div role="status">Runs the current draft. Use trusted code.</div>
    <footer><button type="button">Cancel</button><button type="submit" class="primary">Render WAV</button></footer>
  </form>`;
  const form = dialog.querySelector("form")!, fields = form.querySelector("fieldset")!;
  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const status = form.querySelector<HTMLElement>('[role="status"]')!;
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const estimate = form.querySelector<HTMLElement>("[data-estimate]")!;
  const stems = form.querySelector<HTMLElement>(".wav-stems")!;
  const list = stems.querySelector('[role="group"]')!;
  const muted = new Set(draft.muted);
  const selection = new Set(voices.map(v => v.id));
  const checkboxes = voices.map(voice => {
    const row = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.oninput = () => {
      if (box.checked) selection.add(voice.id);
      else selection.delete(voice.id);
    };
    row.className = "check";
    row.append(box, voice.label);
    list.append(row);
    return box;
  });
  const selected = () => voices.filter((_, i) => checkboxes[i].checked);
  input("bars").valueAsNumber = Math.min(512, Math.max(1 / 64, Math.ceil(draft.bars * 64) / 64));
  const options = () => ({ first: Number(input("first").value), bars: Number(input("bars").value), tail: Number(input("tail").value) });
  function update() {
    const batch = input("stems").checked;
    stems.hidden = !batch;
    for (const [i, box] of checkboxes.entries()) {
      box.disabled = input("mix").checked && muted.has(voices[i].id);
      box.checked = !box.disabled && selection.has(voices[i].id);
    }
    const count = batch ? selected().length : 1;
    stems.querySelector("output")!.textContent = count + " of " + voices.length + " voices";
    submit.textContent = batch ? "Render ZIP" : "Render WAV";
    submit.disabled = count < 1 || count > MAX_STEMS;
    const { bars, tail } = options();
    const length = bars * 240 / draft.bpm + tail;
    const size = count * wavBytes(Math.round(length * WAV_RATE)) / (1024 * 1024);
    estimate.textContent = submit.disabled ? "Choose 1–" + MAX_STEMS + " voices." :
      "≈ " + +length.toFixed(1) + " s at " + draft.bpm + " BPM · " + +size.toFixed(1) + " MiB · " +
      WAV_SECONDS / 60 + " min max" + (batch ? " · 256 MiB max" : "");
  }
  for (const button of stems.querySelectorAll("button")) button.onclick = () => {
    for (const [i, box] of checkboxes.entries()) {
      if (box.disabled) continue;
      if (button.hasAttribute("data-all")) selection.add(voices[i].id);
      else selection.delete(voices[i].id);
    }
    update();
  };
  update();
  let active: AbortController | undefined;
  form.oninput = update;
  form.onsubmit = async event => {
    event.preventDefault();
    if (active || submit.disabled) return;
    const chosen = input("stems").checked ? selected() : [];
    const settings: Bounce = options();
    if (chosen.length) settings.stems = chosen.length;
    const mix = input("mix").checked ? draft.muted : [];
    active = new AbortController();
    const { signal } = active;
    fields.disabled = submit.disabled = true;
    let prefix = "";
    const progress = (message: string) => { status.textContent = prefix + message; };
    try {
      const title = audioName(draft.name);
      if (!chosen.length) {
        const wav = await renderPass(dialog, draft, settings, mix, signal, progress);
        validateWav(wav);
        signal.throwIfAborted();
        download(title + ".wav", new Blob([wav.buffer], { type: "audio/wav" }));
        notify(wav.peak > 1 ? "WAV rendered. Lowered the master level to prevent clipping." : "WAV rendered.");
      } else {
        const zip = createStemZip();
        let silent = 0, lowered = 0;
        for (const [i, voice] of chosen.entries()) {
          prefix = (i + 1) + "/" + chosen.length + " · " + voice.label + " · ";
          const blocked = voices.filter(v => v.id !== voice.id).map(v => v.id);
          const wav = await renderPass(dialog, draft, settings, blocked, signal, progress);
          validateWav(wav);
          if (wav.peak < 1 / 65536) silent++;
          if (wav.peak > 1) lowered++;
          progress("Adding to ZIP…");
          await zip.add(voice.label, wav.buffer, signal);
        }
        prefix = "";
        if (silent === chosen.length) throw new Error("No audible voices. Check the mix and range.");
        signal.throwIfAborted();
        download(title + " - stems.zip", zip.finish());
        notify(chosen.length + (chosen.length === 1 ? " WAV file" : " WAV files") + " in ZIP." +
          (silent ? " " + silent + " silent." : "") + (lowered ? " " + lowered + " lowered to prevent clipping." : ""));
      }
      dialog.close();
    } catch (error) {
      if (!signal.aborted) progress(error instanceof Error ? error.message : "Could not render audio.");
    } finally {
      active = undefined;
      fields.disabled = false;
      update();
    }
  };
  dialog.oncancel = () => active?.abort();
  form.querySelector<HTMLButtonElement>('footer [type="button"]')!.onclick = () => { active?.abort(); dialog.close(); };
  dialog.onclose = () => { active?.abort(); dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
}
