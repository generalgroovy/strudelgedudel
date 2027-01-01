import type { Cue, Jump } from "./section-clock";
import type { Punch } from "./take-comp";
import { leadStart } from "./punch-playback";
import type { ReferenceSync } from "./reference-sync";
import type { TakeMix } from "./take";
import type { LayerChange, LayerPoint } from "./overdub";
import type { LiveFrame, SourceRange } from "./live";
import type { CompileProblem } from "./diagnostics";
import type { RuntimeEntry } from "./runtime-index";
export const PLAY_LIMIT = 60000;
export type Hap = {
  begin: number;
  end: number;
  onset: boolean;
  ranges: SourceRange[];
  value: Record<string, unknown>;
};
type Link = ReferenceSync;
type Callbacks = {
  muted: (source: string, submitting?: boolean) => string[];
  ready: (names: RuntimeEntry[]) => void;
  diagnostic: (source: string, problem: CompileProblem | null) => void;
  previewError: (source: string, problem: CompileProblem) => void;
  status: (message: string, error?: boolean) => void;
  transport: (playing: boolean, evaluating: boolean) => void;
  result: (events: Hap[], total: number, source: string) => void;
  live: (frame: LiveFrame | null, source: string) => void;
  beforePlay: (keepSync?: boolean) => void;
  link?: (code: string, preview: boolean) => Link | undefined;
  beforeSubmit?: () => void;
  written?: (point: LayerPoint) => void;
};
/** One persistent, opaque-origin engine frame, independent of workspace pane lifetimes. */
export function createAudioClient(mount: HTMLElement, callbacks: Callbacks) {
  let frame: HTMLIFrameElement,
    channel = "",
    ready = false,
    failed = false,
    playing = false,
    evaluating = false,
    request = 0;
  let queued: { code: string; bpm: number; play: boolean; preview: boolean; start?: Cue; region?: Punch } | undefined;
  let revision: { code: string; bpm: number } | undefined;
  let pendingPlay = false;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let submitted = "";
  let audition = false;
  let link: Link | undefined;
  let linked = false;
  let phase = 0, punching = false;
  function unlink() {
    const current = link;
    link = undefined;
    linked = false;
    phase = 0;
    punching = false;
    current?.stop();
  }
  const clearLive = () => callbacks.live(null, submitted);
  // A silent, cross-origin frame may run its timers only once a second.
  // Request the playhead from the visible window. The engine's audio clock
  // still decides all event times, including rests and one-loop finishes.
  let monitor: ReturnType<typeof setInterval> | undefined;
  const update = () => {
    if (playing && monitor === undefined) {
      monitor = setInterval(() => frame.contentWindow?.postMessage({ channel, type: "draw", request }, "*"), 16);
    } else if (!playing && monitor !== undefined) {
      clearInterval(monitor);
      monitor = undefined;
    }
    callbacks.transport(playing, (!playing && evaluating) || !!queued);
  };
  function startupFailed() {
    clearTimeout(watchdog);
    failed = true;
    queued = undefined;
    callbacks.status("Engine failed to start. Press Play to retry.", true);
    update();
  }
  function boot() {
    unlink();
    clearTimeout(watchdog);
    failed = ready = playing = evaluating = pendingPlay = false;
    revision = undefined;
    channel = crypto.randomUUID();
    frame = document.createElement("iframe");
    frame.title = "Isolated Strudel audio controls";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.allow = "autoplay";
    frame.src = new URL("./engine.html#channel=" + channel, location.href).href;
    clearLive();
    mount.replaceChildren(frame);
    watchdog = setTimeout(startupFailed, 45000);
    update();
  }
  function stop() {
    unlink();
    // Cancel a queued play without disarming the startup timeout.
    if (ready) clearTimeout(watchdog);
    queued = undefined;
    revision = undefined;
    pendingPlay = false;
    request++;
    if (evaluating) boot();
    else if (ready) frame.contentWindow?.postMessage({ channel, type: "stop", request }, "*");
    evaluating = playing = false;
    clearLive();
    update();
  }
  function evaluate(code: string, bpm: number, play: boolean, preview = false, start?: Cue, region?: Punch) {
    if (code.length > PLAY_LIMIT) {
      callbacks.status("Playback and inspection support up to 60,000 characters.", true);
      return false;
    }
    if (!preview) callbacks.diagnostic(code, null);
    revision = undefined;
    if (play) callbacks.beforePlay();
    if (evaluating || failed) {
      boot();
      queued = { code, bpm, play, preview, start, region };
      update();
      callbacks.status("Restarting the engine…");
      return true;
    }
    if (!ready) {
      queued = { code, bpm, play, preview, start, region };
      update();
      callbacks.status("Waiting for the engine…");
      return true;
    }
    submit(code, bpm, play, false, preview, start, region);
    return true;
  }
  function submit(code: string, bpm: number, play: boolean, keepClock: boolean, preview = false, start?: Cue, region?: Punch) {
    if (punching) keepClock = false;
    callbacks.beforeSubmit?.();
    if (!keepClock || !play) unlink();
    if (play && !keepClock) link = callbacks.link?.(code, preview);
    if (region) {
      punching = !preview;
      phase = preview ? region.from : leadStart(region);
    }
    request++;
    submitted = code;
    audition = preview;
    pendingPlay = play;
    playing = keepClock;
    clearLive();
    evaluating = true;
    update();
    if (!keepClock) callbacks.status(
      play ? "Evaluating and starting sound…" : "Querying cycles 0–4…",
    );
    // A linked preview is a single pass of a slice starting at zero.
    // Bound the query itself so lookahead cannot schedule a second lap.
    const punch = preview && link && region ? { from: 0, to: region.to - region.from } :
      punching ? region : undefined;
    frame.contentWindow?.postMessage(
      { channel, type: "evaluate", code, bpm, play, request, keepClock, start, punch, preview,
        syncCps: link?.cps, muted: preview || punching ? [] : callbacks.muted(code, true) },
      "*",
    );
    watchdog = setTimeout(() => {
      boot();
      callbacks.status(
        "Evaluation took too long. The audio frame was reset; your code is preserved.",
        true,
      );
    }, 12000);
  }
  window.addEventListener("message", (event) => {
    if (
      failed ||
      event.source !== frame?.contentWindow ||
      event.data?.channel !== channel
    )
      return;
    const data = event.data;
    if (data.type === "live" && data.request === request && playing) callbacks.live(data.frame, submitted);
    if (data.type === "calibrate" && data.request === request && playing && linked) link?.sample(data.anchorMs);
    if (data.type === "written" && data.request === request && playing) callbacks.written?.(data.point);
    if (data.type === "committed" && data.request === request)
      callbacks.status("Switch already scheduled. Choose again after the change.");
    if (data.type === "ready" && !ready) {
      clearTimeout(watchdog);
      if (Array.isArray(data.names)) callbacks.ready(data.names);
      ready = true;
      callbacks.status(
        "Ready to play.",
      );
      if (queued) {
        const next = queued;
        queued = undefined;
        submit(next.code, next.bpm, next.play, false, next.preview, next.start, next.region);
      }
    }
    if (data.type === "result" && data.request === request) {
      clearTimeout(watchdog);
      evaluating = false;
      playing = data.playing;
      if (playing && revision) {
        const next = revision;
        revision = undefined;
        submit(next.code, next.bpm, true, true);
        return;
      }
      if (playing && link && !linked) {
        if (!Number.isFinite(data.anchorMs)) {
          stop();
          callbacks.status("Reference clock unavailable. Try Play again.", true);
          return;
        }
        linked = true;
        link.start(data.anchorMs, phase);
      }
      callbacks.result(data.events, data.total, submitted);
      callbacks.status(
        playing
          ? data.audioState === "running"
            ? "Playing."
            : "Pattern started. Use Enable audio to unlock sound."
          : "Inspected cycles 0–4 without starting playback.",
      );
      update();
    }
    if (
      data.type === "error" &&
      (data.request === undefined || data.request === request)
    ) {
      if (!ready) return startupFailed();
      unlink();
      clearTimeout(watchdog);
      evaluating = playing = false;
      revision = undefined;
      clearLive();
      if (data.problem && data.request === request) {
        if (audition) callbacks.previewError(submitted, data.problem);
        else callbacks.diagnostic(submitted, data.problem);
      }
      else callbacks.status(data.message, true);
      update();
    }
    if (data.type === "stopped" && data.request === request) {
      playing = false;
      update();
    }
    if (data.type === "audio")
      callbacks.status("Audio enabled. Press Play to start the pattern.");
  });
  boot();
  return {
    stop,
    evaluate,
    get reference() { return link; },
    // Applying a draft can reuse the clock of the playing draft. A preview owns a different timeline.
    apply(code: string, bpm: number) {
      if (!ready || !playing || evaluating || failed || audition || code.length > PLAY_LIMIT)
        return evaluate(code, bpm, true);
      callbacks.diagnostic(code, null);
      callbacks.beforePlay(!!link);
      revision = undefined;
      submit(code, bpm, true, true);
      return true;
    },
    jump(code: string, bpm: number, command: Jump) {
      if (!ready || evaluating || queued) return false;
      if ((!playing || audition) && "to" in command && command.to)
        return evaluate(code, bpm, true, false, command.to);
      if (!playing || audition || submitted !== code && "to" in command && command.to) return false;
      frame.contentWindow?.postMessage({ channel, type: "jump", command, request }, "*");
      return true;
    },
    record(mix: TakeMix, origin?: number) {
      if (!ready || !playing || evaluating || audition) return false;
      frame.contentWindow?.postMessage({ channel, type: "record", request, mix, origin }, "*");
      return true;
    },
    write(change: LayerChange) {
      frame.contentWindow?.postMessage({ channel, type: "write", request, change }, "*");
    },
    setMix() {
      if (audition || (!playing && !evaluating)) return;
      frame.contentWindow?.postMessage({ channel, type: "mix", request, muted: callbacks.muted(submitted) }, "*");
    },
    reviseLoop(previous: string, code: string, bpm: number) {
      if (queued?.preview ?? audition) return;
      // Only replace a playing or explicitly starting version of this same loop.
      if (previous !== (revision?.code ?? queued?.code ?? submitted)) return;
      if (queued?.play) queued = { ...queued, code, bpm };
      else if (evaluating && pendingPlay) revision = { code, bpm };
      else if (playing) submit(code, bpm, true, true);
    },
    setTempo(bpm: number) {
      frame.contentWindow?.postMessage({ channel, type: "tempo", bpm }, "*");
    },
  };
}
