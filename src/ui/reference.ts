import type { Song } from "../lib/song";
import { loopDelay, loopIssue, markerTime, tapTempo } from "../lib/reference";
import { esc } from "./views";
import "../transcribe.css";

function view(song: Song) {
  return `<div class="transcribe">
    <div class="reference-row">
      <button data-pick>Open local audio</button>
      <input data-field="reference-file" type="file" accept="audio/*" aria-label="Local audio file" hidden>
      <span class="reference-name"></span>
      <button data-release hidden>Close audio</button>
    </div>
    <div class="reference-deck" hidden>
      <div class="reference-player"></div>
      <div class="reference-row">
        <span class="reference-position" aria-live="off"></span>
        <label>Speed<select data-rate title="Change speed and keep pitch">
          ${[.5, .65, .75, .9, 1, 1.25].map(rate => `<option value="${rate}">${rate}×</option>`).join("")}
        </select></label>
      </div>
      <div class="reference-markers">
        <div>
          <button data-mark="start" title="Mark loop start at the playhead">Set A</button>
          <input aria-label="Loop start in seconds" data-field="loop-start" type="number" min="0" step=".001">
        </div>
        <div>
          <button data-mark="end" title="Mark loop end at the playhead">Set B</button>
          <input aria-label="Loop end in seconds" data-field="loop-end" type="number" min="0" step=".001">
        </div>
      </div>
      <div class="reference-row">
        <button data-loop aria-pressed="false">Loop A–B</button>
        <button data-replay>Play from A</button>
        <span class="reference-range" role="status"></span>
      </div>
    </div>
    <div class="reference-row reference-tempo">
      <button data-tap title="Tap four beats to set Code tempo">Tap tempo</button>
      <span class="tap-result" role="status">4 beats to set BPM</span>
    </div>
    <label>Notes<textarea data-reference="notes" rows="5" maxlength="4000">${esc(song.reference.notes)}</textarea></label>
    <details>
      <summary>Recording details</summary>
      <label>Title<input data-reference="title" value="${esc(song.reference.title)}" maxlength="120"></label>
      <label>Link<input data-reference="url" type="url" value="${esc(song.reference.url)}"></label>
    </details>
  </div>`;
}

interface Actions {
  beforePlay(): void;
  setTempo(bpm: number): void;
  toast(message: string): void;
}

/** One local recording per workspace. Only notes and user-entered details belong to the project. */
export function createReference({ beforePlay, setTempo, toast }: Actions) {
  let root: HTMLElement | undefined;
  let audio: HTMLAudioElement | undefined, pending: HTMLAudioElement | undefined;
  let filename = "", start = 0, end = 0, looping = false;
  let allowReplay = false;
  let timer: number | undefined;
  let tap = tapTempo();
  const field = <T extends HTMLElement = HTMLElement>(selector: string) => root!.querySelector<T>(selector)!;
  const marker = (which: string) => field<HTMLInputElement>(`[data-field="loop-${which}"]`);

  function pause() {
    // An ended event can already be queued when the studio takes over.
    allowReplay = false;
    clearTimeout(timer);
    audio?.pause();
  }

  function release(media: HTMLAudioElement | undefined) {
    if (!media) return;
    media.pause();
    const url = media.src;
    media.remove();
    media.removeAttribute("src");
    media.load();
    URL.revokeObjectURL(url);
  }

  function close() {
    pause();
    release(pending);
    release(audio);
    audio = pending = undefined;
    filename = "";
    looping = false;
    tap = tapTempo();
    if (root) render();
  }

  function playFromA() {
    if (!audio || !root) return;
    const player = audio;
    player.currentTime = start;
    player.play().catch(error => {
      if (root && audio === player && error.name !== "AbortError") toast("Could not play this recording.");
    });
  }

  function schedule() {
    clearTimeout(timer);
    if (!root || !looping || !audio || audio.paused || audio.seeking || audio.readyState < 2) return;
    const delay = loopDelay(start, end, audio.currentTime, audio.playbackRate);
    if (!delay) audio.currentTime = start;
    else timer = window.setTimeout(schedule, delay);
  }

  function showPosition() {
    if (root && audio) field(".reference-position").textContent = audio.currentTime.toFixed(3) + " s";
  }

  function refreshLoop() {
    if (!root || !audio) return;
    const issue = loopIssue(start, end, audio.duration);
    if (issue) looping = false;
    const validStart = start >= 0 && start < audio.duration;
    marker("start").setAttribute("aria-invalid", String(!validStart));
    marker("end").setAttribute("aria-invalid", String(validStart && !!issue));
    const toggle = field<HTMLButtonElement>("[data-loop]");
    toggle.disabled = !!issue;
    toggle.setAttribute("aria-pressed", String(looping));
    field<HTMLButtonElement>("[data-replay]").disabled = !validStart;
    const status = field(".reference-range");
    status.textContent = issue || (end - start).toFixed(3) + " s";
    status.classList.toggle("invalid", !!issue);
    schedule();
  }

  function syncRate() {
    if (!root || !audio) return;
    const select = field<HTMLSelectElement>("[data-rate]");
    const rate = String(audio.playbackRate);
    // Native controls may also offer playback speeds.
    if (![...select.options].some(option => option.value === rate)) select.add(new Option(rate + "×", rate));
    select.value = rate;
    schedule();
  }

  function render() {
    field(".reference-name").textContent = pending ? "Opening…" : filename;
    field("[data-release]").hidden = !audio && !pending;
    field(".reference-deck").hidden = !audio;
    field(".tap-result").textContent = "4 beats to set BPM";
    if (!audio) return;
    field(".reference-player").replaceChildren(audio);
    marker("start").valueAsNumber = start;
    marker("end").valueAsNumber = end;
    marker("start").max = marker("end").max = String(audio.duration);
    showPosition();
    syncRate();
    refreshLoop();
  }

  function open(file: File) {
    // Stage replacements so a bad file cannot destroy an existing passage.
    release(pending);
    const next = new Audio();
    pending = next;
    field(".reference-name").textContent = "Opening…";
    field("[data-release]").hidden = false;
    function failed() {
      if (pending === next) {
        release(next);
        pending = undefined;
        field(".reference-name").textContent = filename;
        field("[data-release]").hidden = !audio;
      } else if (audio === next) close();
      else return;
      toast("Could not read the recording. Choose a playable audio file.");
    }
    next.onerror = failed;
    next.onloadedmetadata = () => {
      if (pending !== next || !root) return;
      if (!Number.isFinite(next.duration) || next.duration < .001) {
        failed();
        return;
      }
      pause();
      release(audio);
      pending = undefined;
      audio = next;
      filename = file.name;
      start = 0;
      end = markerTime(next.duration, next.duration);
      looping = false;
      tap = tapTempo();
      next.controls = next.preservesPitch = true;
      next.className = "reference-audio";
      next.onplay = () => {
        if (next !== audio || !root || next.paused) return;
        allowReplay = true;
        beforePlay();
      };
      next.onpause = () => { if (next === audio) clearTimeout(timer); };
      next.onplaying = next.onseeked = schedule;
      next.ontimeupdate = showPosition;
      next.onratechange = syncRate;
      next.onended = () => { if (next === audio && allowReplay && looping && next.ended) playFromA(); };
      render();
    };
    next.preload = "metadata";
    next.src = URL.createObjectURL(file);
  }

  function mount(body: HTMLElement) {
    root = body.querySelector<HTMLElement>(".transcribe")!;
    const file = field<HTMLInputElement>('[data-field="reference-file"]');
    field("[data-pick]").onclick = () => file.click();
    file.onchange = () => {
      const picked = file.files?.[0];
      file.value = "";
      if (picked) open(picked);
    };
    field("[data-release]").onclick = () => { close(); field("[data-pick]").focus(); };
    field<HTMLSelectElement>("[data-rate]").onchange = event => {
      if (audio) audio.playbackRate = Number((event.target as HTMLSelectElement).value);
    };
    for (const which of ["start", "end"]) {
      const input = marker(which);
      const change = () => {
        if (which === "start") start = input.valueAsNumber;
        else end = input.valueAsNumber;
        refreshLoop();
      };
      input.oninput = change;
      field(`[data-mark="${which}"]`).onclick = () => {
        if (!audio) return;
        input.valueAsNumber = markerTime(audio.currentTime, audio.duration);
        change();
      };
    }
    field("[data-loop]").onclick = () => {
      if (!audio || loopIssue(start, end, audio.duration)) return;
      looping = !looping;
      if (looping) audio.currentTime = start;
      refreshLoop();
    };
    field("[data-replay]").onclick = playFromA;
    field("[data-tap]").onclick = () => {
      const speed = audio && !audio.paused ? audio.playbackRate : 1;
      const { count, bpm } = tap(performance.now(), speed);
      const result = field(".tap-result");
      if (bpm === undefined) result.textContent = count + " of 4 beats";
      else if (bpm < 30 || bpm > 240) result.textContent = "Tap between 30 and 240 BPM";
      else {
        setTempo(bpm);
        result.textContent = bpm + " BPM · applied to Code";
      }
    };
    render();
  }

  function unmount(container: HTMLElement) {
    if (!root || !container.contains(root)) return;
    pause();
    release(pending);
    pending = undefined;
    audio?.remove();
    tap = tapTempo();
    root = undefined;
  }

  return { view, mount, pause, unmount, dispose: close };
}
