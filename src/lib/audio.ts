export type Hap = {
  begin: number;
  end: number;
  onset: boolean;
  value: Record<string, unknown>;
};
type Callbacks = {
  status: (message: string, error?: boolean) => void;
  transport: (playing: boolean, evaluating: boolean) => void;
  result: (events: Hap[], total: number) => void;
  beforePlay: () => void;
};
/** One persistent, opaque-origin engine frame, independent of workspace pane lifetimes. */
export function createAudioClient(mount: HTMLElement, callbacks: Callbacks) {
  let frame: HTMLIFrameElement,
    channel = "",
    ready = false,
    playing = false,
    evaluating = false,
    request = 0;
  let queued: { code: string; bpm: number; play: boolean } | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const update = () => callbacks.transport(playing, evaluating);
  function boot() {
    ready = playing = evaluating = false;
    channel = crypto.randomUUID();
    frame = document.createElement("iframe");
    frame.title = "Isolated Strudel audio controls";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.allow = "autoplay";
    const url = new URL("./engine.js", location.href).href
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;");
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#20242b;color:#e1e5ed;font:12px system-ui}button{background:#303641;color:#e1e5ed;border:1px solid #657083;border-radius:3px;padding:6px 9px;cursor:pointer}button:focus-visible{outline:2px solid #a2caff;outline-offset:-3px}</style></head><body data-channel="${channel}"><button id="enable">Enable audio</button><script src="${url}"><\/script></body></html>`;
    mount.replaceChildren(frame);
    update();
  }
  function stop() {
    clearTimeout(watchdog);
    queued = undefined;
    request++;
    if (evaluating) boot();
    else frame?.contentWindow?.postMessage({ channel, type: "stop" }, "*");
    evaluating = playing = false;
    update();
  }
  function evaluate(code: string, bpm: number, play: boolean) {
    if (play) callbacks.beforePlay();
    if (evaluating) {
      clearTimeout(watchdog);
      boot();
      queued = { code, bpm, play };
      callbacks.status("Restarting the pending evaluation…");
      return;
    }
    if (!ready) {
      callbacks.status("The engine is loading. Try again in a moment.");
      return;
    }
    if (code.length > 60000) {
      callbacks.status("Keep a pattern under 60,000 characters.", true);
      return;
    }
    request++;
    evaluating = true;
    update();
    callbacks.status(
      play ? "Evaluating and starting sound…" : "Querying cycles 0–4…",
    );
    frame.contentWindow?.postMessage(
      { channel, type: "evaluate", code, bpm, play, request },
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
      event.source !== frame?.contentWindow ||
      event.data?.channel !== channel
    )
      return;
    const data = event.data;
    if (data.type === "ready") {
      ready = true;
      callbacks.status(
        "Engine ready. Play starts sound; Inspect shows pattern events.",
      );
      if (queued) {
        const next = queued;
        queued = undefined;
        evaluate(next.code, next.bpm, next.play);
      }
    }
    if (data.type === "result" && data.request === request) {
      clearTimeout(watchdog);
      evaluating = false;
      playing = data.playing;
      callbacks.result(data.events, data.total);
      callbacks.status(
        playing
          ? data.audioState === "running"
            ? "Playing. Press Update sound to apply code changes."
            : "Pattern started. Use Enable audio to unlock sound."
          : "Inspected cycles 0–4 without starting playback.",
      );
      update();
    }
    if (
      data.type === "error" &&
      (data.request === undefined || data.request === request)
    ) {
      clearTimeout(watchdog);
      evaluating = playing = false;
      callbacks.status(data.message, true);
      update();
    }
    if (data.type === "stopped") {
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
    setTempo(bpm: number) {
      frame.contentWindow?.postMessage({ channel, type: "tempo", bpm }, "*");
    },
  };
}
