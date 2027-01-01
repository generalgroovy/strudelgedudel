import { PLAY_LIMIT } from "../lib/audio";
import { WAV_RATE, WAV_SECONDS } from "../lib/wav";
import "./export-wav.css";

type Draft = { code: string; bpm: number; bars: number; muted: string[]; name: string };
export function exportWav(draft: Draft, notify: (message: string) => void) {
  if (document.querySelector("dialog[open]")) return;
  if (!draft.code.trim()) return notify("Write a pattern in Code first.");
  if (draft.code.length > PLAY_LIMIT) return notify("Shorten the draft to 60,000 characters before rendering.");
  const dialog = document.createElement("dialog");
  dialog.id = "wav-export";
  dialog.setAttribute("aria-label", "Export WAV");
  dialog.innerHTML = `<form>
    <h2>Export WAV</h2>
    <p>Code · Stereo · 44.1 kHz · 16-bit</p>
    <fieldset>
      <label>Start bar<input type="number" min="1" max="65536" name="first" required value="1"></label>
      <label>Bars<input type="number" min="1" max="512" name="bars" required autofocus></label>
      <label>Effect tail<select name="tail"><option value="0">None</option><option value="1">1 s</option><option value="2">2 s</option><option value="4">4 s</option></select></label>
      <label class="check" ${draft.muted.length ? "" : "hidden"}><input name="mix" type="checkbox" checked>Use mute and solo</label>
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
  input("bars").valueAsNumber = Math.min(512, Math.max(1, Math.ceil(draft.bars)));
  const options = () => ({ first: Number(input("first").value), bars: Number(input("bars").value), tail: Number(input("tail").value) });
  function duration() {
    const { bars, tail } = options();
    const length = bars * 240 / draft.bpm + tail;
    estimate.textContent = "≈ " + +length.toFixed(1) + " s at " + draft.bpm + " BPM · 3 min max";
  }
  duration();
  let active: HTMLIFrameElement | undefined, timeout = 0;
  let channel = "";
  function finish() {
    window.clearTimeout(timeout);
    window.removeEventListener("message", receive);
    active?.remove();
    active = undefined;
    fields.disabled = submit.disabled = false;
  }
  function failed(message: string) {
    finish();
    status.textContent = message;
  }
  function receive(event: MessageEvent) {
    if (!active || event.source !== active.contentWindow || event.data?.channel !== channel || !dialog.open) return;
    const { type, message, buffer, peak } = event.data;
    if (type === "ready") {
      status.textContent = "Evaluating draft…";
      active.contentWindow!.postMessage({ channel, type: "render", code: draft.code, bpm: draft.bpm,
        request: 1, muted: input("mix").checked ? draft.muted : [], settings: options() }, "*");
    } else if (type === "progress") status.textContent = String(message);
    else if (type === "error") failed(String(message).slice(0, 340));
    else if (type === "wav") {
      if (!(buffer instanceof ArrayBuffer) || buffer.byteLength <= 44 || buffer.byteLength > WAV_RATE * WAV_SECONDS * 4 + 44 ||
          new DataView(buffer).getUint32(0) !== 0x52494646) return failed("Invalid render. Try a shorter passage.");
      finish();
      const url = URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = (draft.name.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 80) || "strudelgedudel") + ".wav";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      dialog.close();
      notify(peak > 1 ? "WAV rendered. Lowered the master level to prevent clipping." : "WAV rendered.");
    }
  }
  form.oninput = duration;
  form.onsubmit = event => {
    event.preventDefault();
    if (active) return;
    fields.disabled = submit.disabled = true;
    channel = crypto.randomUUID();
    status.textContent = "Starting renderer…";
    active = document.createElement("iframe");
    active.hidden = true;
    active.setAttribute("sandbox", "allow-scripts");
    active.src = new URL("./engine.html#export=1&channel=" + channel, location.href).href;
    window.addEventListener("message", receive);
    timeout = window.setTimeout(() => failed("Render timed out. Try fewer bars."), 120000);
    dialog.append(active);
  };
  form.querySelector<HTMLButtonElement>('[type="button"]')!.onclick = () => dialog.close();
  dialog.onclose = () => { finish(); dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
}
