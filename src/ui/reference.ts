import type { Song } from "../lib/song";
import { loopIssue, movePassage, passageTempo, tapTempo } from "../lib/reference";
import { createRecording, decodeRecording } from "../lib/recording";
import { createSyncLink, referenceClock, type ReferenceSync } from "../lib/reference-sync";
import { waveTime } from "../lib/waveform";
import { createWaveform } from "./waveform";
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
      <div class="reference-player" hidden></div>
      <div class="reference-row">
        <button data-audio-play title="Space when the waveform has focus">Play audio</button>
        <button data-replay>Play from A</button>
        <span class="reference-position" aria-live="off"></span>
        <label>Volume<input type="range" data-volume min="0" max="1" step=".01"></label>
      </div>
      <div data-wave-host></div>
      <input data-audio-seek type="range" min="0" step=".001" aria-label="Recording position" hidden>
      <div class="reference-markers">
        <div>
          <button data-mark="start" title="Mark loop start at the playhead">Set A</button>
          <input aria-label="Loop start in seconds" data-field="loop-start" type="number" min="0" step="any">
        </div>
        <div>
          <button data-mark="end" title="Mark loop end at the playhead">Set B</button>
          <input aria-label="Loop end in seconds" data-field="loop-end" type="number" min="0" step="any">
        </div>
      </div>
      <div class="reference-row">
        <div class="reference-move">
          <button data-skip="-1" aria-label="Previous passage" title="Move back one loop ([)">‹</button>
          <button data-loop aria-pressed="false">Loop A–B</button>
          <button data-skip="1" aria-label="Next passage" title="Move ahead one loop (])">›</button>
        </div>
        <span class="reference-range"></span>
        <label>Speed<select data-rate>
          ${[.5, .65, .75, .9, 1, 1.25].map(rate => `<option value="${rate}">${rate}×</option>`).join("")}
        </select></label>
        <label data-pitch-label hidden><input type="checkbox" data-pitch checked>Keep pitch</label>
      </div>
      <div data-audio-status role="status"></div>
    </div>
    <div class="reference-row reference-tempo">
      <button data-tap title="Tap four beats to set Code tempo">Tap tempo</button>
      <span class="tap-result" role="status">4 beats to set BPM</span>
      <div class="reference-beats" hidden>
        <label>Beats in A–B<input data-beats aria-label="Beats in A–B" type="number" min="1" max="512" value="4"></label>
        <button data-apply-bpm title="Set Code tempo from the selection"></button>
        <div class="reference-sync">
          <label title="Play A–B with Code. Device clocks align automatically. Use Offset for manual adjustment."><input type="checkbox" data-sync-code aria-describedby="ref-sync-status">Sync to Code</label>
          <label data-fit-toggle hidden title="Align recorded attacks to the counted beats during sync. Uncheck to restore the original timing."><input type="checkbox" data-fit-beats aria-describedby="ref-fit-status">Fit beats</label>
          <label data-sync-adjust hidden title="Positive delays the reference. Negative plays it earlier.">Offset (ms)<input data-sync-offset type="number" min="-2000" max="2000" step="1" value="0" required></label>
          <span id="ref-sync-status" data-sync-status role="status"></span>
          <span id="ref-fit-status" data-fit-status role="status"></span>
        </div>
      </div>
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
  stopSync?(): void;
  setTempo(bpm: number): void;
  toast(message: string): void;
}

/** One local recording per workspace. Only notes and user-entered details belong to the project. */
export function createReference({ beforePlay, stopSync, setTempo, toast }: Actions) {
  let root: HTMLElement | undefined, pending: HTMLAudioElement | undefined;
  let player: ReturnType<typeof createRecording> | undefined;
  let wave: ReturnType<typeof createWaveform> | undefined;
  let filename = "", animation = 0, volume = 1;
  let tap = tapTempo();
  const link = createSyncLink(stopSync);
  const field = <T extends HTMLElement = HTMLElement>(selector: string) => root!.querySelector<T>(selector)!;
  const input = (selector: string) => field<HTMLInputElement>(selector);
  const marker = (which: string) => input(`[data-field="loop-${which}"]`);
  const seconds = (time: number) => String(Number(time.toFixed(6)));
  const snap = (time: number) => {
    const rate = player?.buffer?.sampleRate;
    return rate ? Math.round(time * rate) / rate : time;
  };

  function interrupt() {
    link.interrupt(!!root && input("[data-sync-code]").checked);
  }

  function pause() {
    if (link.active) link.pause();
    else player?.pause();
  }

  function clock() {
    if (!player || !root || pending) return { reason: "Wait for the recording." };
    return referenceClock(player.passage, input("[data-beats]").valueAsNumber, !!player.buffer, player.mode);
  }

  function sync(): ReferenceSync | undefined {
    if (!player || !root || !input("[data-sync-code]").checked || !input("[data-sync-offset]").validity.valid) return;
    const tempo = clock();
    if ("reason" in tempo) return;
    return link.read(tempo, input("[data-sync-offset]").valueAsNumber, player);
  }

  function showFit(armed: boolean, beats?: number) {
    if (!player) return;
    const box = input("[data-fit-beats]");
    const status = field("[data-fit-status]");
    const issue = beats ? player.fitIssue(beats) : "";
    if (!armed) box.checked = false;
    field("[data-fit-toggle]").hidden = !armed || !beats;
    box.disabled = !!issue;
    const result = player.fit(armed && box.checked && !issue ? beats : undefined);
    wave?.showFit(result?.state === "fitted" ? result.fit : undefined);
    status.dataset.state = !armed ? "off" : issue ? "disabled" : result?.state ?? "off";
    status.textContent = !armed ? "" : issue ||
      (result?.state === "fitted" ? result.fit.hits + "/" + beats + " beats · " + result.fit.maxMs + " ms max" :
        result?.state === "steady" ? "Already steady" : result?.state === "weak" ? "No clear beat · unchanged" : "");
  }

  function showSync() {
    if (!player || !root) return;
    const box = input("[data-sync-code]"), offset = input("[data-sync-offset]");
    const status = field("[data-sync-status]");
    const tempo = clock();
    box.disabled = "reason" in tempo;
    if (!player.passage.loop) box.checked = false;
    field("[data-sync-adjust]").hidden = !box.checked;
    showFit(box.checked, "beats" in tempo ? tempo.beats : undefined);
    const problem = "reason" in tempo ? tempo.reason :
      box.checked && !offset.validity.valid ? "Use −2000 to 2000 ms." : "";
    const state = problem ? "disabled" : !box.checked ? "off" :
      !link.active ? "ready" : player.preparing ? "starting" : "playing";
    status.dataset.state = state;
    const rate = "cps" in tempo ? " · " + +(tempo.cps * 240).toFixed(2) + " BPM" : "";
    status.textContent = problem || (state === "off" ? "" :
      state === "ready" ? "Play Code" + rate : state === "starting" ? "Syncing…" : "Synced" + rate);
  }

  function showPosition() {
    cancelAnimationFrame(animation);
    if (!root || !player) return;
    const pos = player.position();
    field(".reference-position").textContent = waveTime(pos) + " / " + waveTime(player.duration);
    if (wave) wave.setPosition(pos);
    else input("[data-audio-seek]").valueAsNumber = pos;
    if (player.active && !player.preparing) animation = requestAnimationFrame(showPosition);
  }

  function estimate(a: number, b: number, loop: boolean) {
    field(".reference-beats").hidden = !loop;
    showSync();
    if (!loop) return;
    const bpm = passageTempo(a, b, input("[data-beats]").valueAsNumber);
    const apply = field<HTMLButtonElement>("[data-apply-bpm]");
    apply.disabled = bpm === undefined;
    apply.textContent = bpm === undefined ? "30–240 BPM" : "Use " + bpm + " BPM";
  }

  function showRange(a: number, b: number, write = true) {
    if (!player) return;
    if (write) {
      marker("start").value = seconds(a);
      marker("end").value = seconds(b);
    }
    const issue = loopIssue(a, b, player.duration);
    estimate(a, b, !issue && player.passage.loop);
    for (const direction of [-1, 1]) {
      field<HTMLButtonElement>(`[data-skip="${direction}"]`).disabled =
        !!issue || !movePassage(a, b, direction, player.duration, player.buffer?.sampleRate);
    }
    const validStart = a >= 0 && a < player.duration;
    marker("start").setAttribute("aria-invalid", String(!validStart));
    marker("end").setAttribute("aria-invalid", String(validStart && !!issue));
    field<HTMLButtonElement>("[data-loop]").disabled = !!issue;
    field<HTMLButtonElement>("[data-replay]").disabled = !validStart;
    const length = field(".reference-range");
    length.textContent = issue || (b - a).toFixed(b - a < .01 ? 6 : 3) + " s";
    length.classList.toggle("invalid", !!issue);
    return issue;
  }

  function redraw() {
    if (!player || !root) return;
    const p = player.passage;
    field("[data-audio-play]").textContent = player.active ? "Pause audio" : "Play audio";
    field("[data-loop]").setAttribute("aria-pressed", String(p.loop));
    field("[data-pitch-label]").hidden = p.rate === 1;
    estimate(p.a, p.b, p.loop);
    const approximate = p.loop && player.mode === "stream";
    field("[data-audio-status]").textContent = player.preparing ? "Preparing loop…"
      : !player.buffer ? "Streaming · approximate looping"
      : approximate ? "Approximate loop. Shorten it or turn off Keep pitch for precise timing."
      : p.loop && p.rate !== 1 && p.pitch && player.mode === "direct" ? "Under 80 ms, pitch follows speed." : "";
    wave?.setRange(p.a, p.b, p.loop);
    showPosition();
  }

  function seek(time: number) {
    if (!player) return;
    interrupt();
    const p = player.passage;
    player.update({ ...p, loop: p.loop && time >= p.a && time < p.b }, time);
  }

  function play(fromA = false) {
    if (!player) return;
    const shouldPause = player.active && !fromA;
    interrupt();
    if (shouldPause) return player.pause();
    beforePlay();
    player.update(player.passage, fromA ? snap(marker("start").valueAsNumber) : player.position(), true);
  }

  function editMarkers(commit: boolean) {
    if (!player) return;
    interrupt();
    const a = snap(marker("start").valueAsNumber), b = snap(marker("end").valueAsNumber);
    if (showRange(a, b, false)) {
      if (player.passage.loop) player.update({ ...player.passage, loop: false });
      return;
    }
    if (commit) {
      showRange(a, b);
      if (a !== player.passage.a || b !== player.passage.b) player.update({ ...player.passage, a, b });
    } else wave?.setRange(a, b, player.passage.loop);
  }

  function render() {
    wave?.destroy();
    wave = undefined;
    cancelAnimationFrame(animation);
    field(".reference-name").textContent = pending ? "Opening…" : filename;
    field("[data-release]").hidden = !player && !pending;
    field(".reference-deck").hidden = !player;
    field(".reference-beats").hidden = true;
    field(".tap-result").textContent = "4 beats to set BPM";
    if (!player) return;
    const { media, buffer, duration, passage } = player;
    field(".reference-player").replaceChildren(media);
    const slider = input("[data-audio-seek]");
    slider.hidden = !!buffer;
    slider.max = String(duration);
    if (buffer) wave = createWaveform(field("[data-wave-host]"), buffer, {
      seek,
      select(a, b, final) {
        if (link.active || final) interrupt();
        showRange(a, b);
        if (final && player) player.update({ ...player.passage, a, b, loop: true }, a);
      },
    });
    for (const which of ["start", "end"]) {
      marker(which).max = seconds(duration);
      marker(which).title = "Seconds · ↑↓ 1 ms" + (buffer ? " · Shift+↑↓ 1 frame" : "");
    }
    showRange(passage.a, passage.b);
    field<HTMLSelectElement>("[data-rate]").value = String(passage.rate);
    input("[data-pitch]").checked = passage.pitch;
    input("[data-volume]").valueAsNumber = volume;
    redraw();
  }

  function release(media?: HTMLAudioElement) {
    if (!media) return;
    const url = media.src;
    media.onloadedmetadata = media.onerror = null;
    media.pause();
    media.remove();
    media.removeAttribute("src");
    media.load();
    URL.revokeObjectURL(url);
  }

  function close() {
    interrupt();
    release(pending);
    pending = undefined;
    player?.dispose();
    release(player?.media);
    player = undefined;
    tap = tapTempo();
    filename = "";
    if (root) render();
  }

  function open(file: File) {
    // Stage replacements so a bad file cannot destroy an existing passage.
    interrupt();
    release(pending);
    const next = new Audio();
    pending = next;
    showSync();
    field(".reference-name").textContent = "Opening…";
    field("[data-release]").hidden = false;
    const stale = () => pending !== next || !root;
    function failed() {
      if (pending === next) {
        release(next);
        pending = undefined;
        field(".reference-name").textContent = filename;
        field("[data-release]").hidden = !player;
        showSync();
      } else if (player?.media === next) close();
      else return;
      toast("Could not read the recording. Choose a playable audio file.");
    }
    next.onerror = failed;
    next.onloadedmetadata = async () => {
      if (stale()) return;
      if (!Number.isFinite(next.duration) || next.duration < .001) return failed();
      const decoded = await decodeRecording(file, next.duration, stale);
      if (stale()) { void decoded?.context.close(); return; }
      player?.dispose();
      release(player?.media);
      pending = undefined;
      filename = file.name;
      input("[data-beats]").value = "4";
      input("[data-sync-code]").checked = false;
      input("[data-fit-beats]").checked = false;
      input("[data-sync-offset]").value = "0";
      tap = tapTempo();
      next.className = "reference-audio";
      next.onloadedmetadata = null;
      player = createRecording(next, decoded, redraw, () => {
        if (link.active) interrupt();
        toast("Could not play this recording.");
      });
      player.volume(volume);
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
      interrupt();
      if (player) player.update({ ...player.passage, rate: Number((event.target as HTMLSelectElement).value) });
    };
    input("[data-pitch]").onchange = () => {
      interrupt();
      if (player) player.update({ ...player.passage, pitch: input("[data-pitch]").checked });
    };
    input("[data-volume]").oninput = () => {
      volume = input("[data-volume]").valueAsNumber;
      player?.volume(volume);
    };
    input("[data-audio-seek]").oninput = () => seek(input("[data-audio-seek]").valueAsNumber);
    for (const direction of [-1, 1]) {
      field(`[data-skip="${direction}"]`).onclick = () => {
        if (!player) return;
        const p = player.passage;
        const range = movePassage(p.a, p.b, direction, player.duration, player.buffer?.sampleRate);
        if (!range) return;
        interrupt();
        showRange(range.a, range.b);
        player.update({ ...p, ...range, loop: true }, range.a);
        wave?.revealRange();
      };
    }
    field("[data-wave-host]").onkeydown = event => {
      if (!(event.target instanceof HTMLCanvasElement) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === "[" || event.key === "]") {
        event.preventDefault();
        field(event.key === "[" ? '[data-skip="-1"]' : '[data-skip="1"]').click();
        return;
      }
      if (event.code !== "Space") return;
      event.preventDefault();
      if (!event.repeat) play();
    };
    for (const which of ["start", "end"]) {
      const box = marker(which);
      box.oninput = () => editMarkers(false);
      box.onchange = () => editMarkers(true);
      box.onkeydown = event => {
        if (!player) return;
        if (event.key === "Enter") { editMarkers(true); return; }
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const step = event.shiftKey && player.buffer ? 1 / player.buffer.sampleRate : .001;
        const next = (box.valueAsNumber || 0) + (event.key === "ArrowUp" ? step : -step);
        box.value = seconds(Math.min(player.duration, Math.max(0, next)));
        editMarkers(true);
      };
      field(`[data-mark="${which}"]`).onclick = () => {
        if (!player) return;
        box.value = seconds(player.position());
        editMarkers(true);
      };
    }
    field("[data-loop]").onclick = () => {
      if (!player) return;
      interrupt();
      const p = player.passage;
      player.update({ ...p, loop: !p.loop }, p.loop ? player.position() : p.a);
    };
    field("[data-audio-play]").onclick = () => play();
    field("[data-replay]").onclick = () => play(true);
    input("[data-beats]").oninput = () => {
      interrupt();
      if (player) estimate(player.passage.a, player.passage.b, player.passage.loop);
    };
    input("[data-sync-code]").onchange = () => {
      if (!input("[data-sync-code]").checked) link.interrupt(true);
      showSync();
    };
    input("[data-sync-offset]").oninput = () => { interrupt(); showSync(); };
    input("[data-fit-beats]").onchange = () => { interrupt(); showSync(); };
    field("[data-apply-bpm]").onclick = () => {
      if (!player) return;
      const bpm = passageTempo(player.passage.a, player.passage.b, input("[data-beats]").valueAsNumber);
      if (bpm === undefined) return;
      interrupt();
      setTempo(bpm);
      field(".tap-result").textContent = bpm + " BPM · applied to Code";
    };
    field("[data-tap]").onclick = () => {
      const speed = player?.active && !player.preparing ? player.passage.rate : 1;
      const { count, bpm } = tap(performance.now(), speed);
      const result = field(".tap-result");
      if (bpm === undefined) result.textContent = count + " of 4 beats";
      else if (bpm < 30 || bpm > 240) result.textContent = "Tap between 30 and 240 BPM";
      else {
        interrupt();
        setTempo(bpm);
        result.textContent = bpm + " BPM · applied to Code";
      }
    };
    render();
  }

  function unmount(container: HTMLElement) {
    if (!root || !container.contains(root)) return;
    interrupt();
    player?.pause();
    wave?.destroy();
    wave = undefined;
    release(pending);
    pending = undefined;
    player?.media.remove();
    tap = tapTempo();
    root = undefined;
  }

  return { view, mount, pause, sync, unmount, dispose: close };
}
