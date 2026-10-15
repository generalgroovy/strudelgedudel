import { initStrudel, getAudioContext, initAudio, hush } from "@strudel/web";
import { EXTENSION_PRELUDE } from "./lib/extensions";

const channel =
  new URLSearchParams(location.hash.slice(1)).get("channel") ||
  document.body.dataset.channel;
const send = (type: string, payload: Record<string, unknown> = {}) =>
  parent.postMessage({ channel, type, ...payload }, "*");
let repl: any;
let activeRequest = 0;
document.addEventListener("strudel.log", ((event: CustomEvent) => {
  const detail = event.detail;
  if (
    detail &&
    (detail.type === "error" || /\berror:/i.test(String(detail.message)))
  ) {
    if (repl) hush();
    send("error", { message: String(detail.message), request: activeRequest });
  }
}) as EventListener);
const audioButton = document.querySelector<HTMLButtonElement>("#enable")!;
audioButton.onclick = async () => {
  try {
    await initAudio();
    await getAudioContext().resume();
    audioButton.textContent = "Audio enabled ✓";
    send("audio", { state: getAudioContext().state });
  } catch (e) {
    send("error", { message: String(e) });
  }
};
async function boot() {
  repl = await initStrudel({
    onEvalError: (error: Error) =>
      send("error", { message: error.message, request: activeRequest }),
    onUpdateState: (state: any) => {
      if (state.schedulerError)
        send("error", {
          message: String(state.schedulerError),
          request: activeRequest,
        });
    },
  });
  send("ready");
}
window.addEventListener("message", async (event) => {
  if (event.source !== parent || event.data?.channel !== channel || !repl)
    return;
  const { type, code, bpm, request } = event.data;
  activeRequest = request;
  if (type === "stop") {
    hush();
    send("stopped");
    return;
  }
  if (type === "tempo") {
    repl.setCps(Math.min(240, Math.max(30, Number(bpm) || 100)) / 240);
    return;
  }
  if (type !== "evaluate" || typeof code !== "string" || code.length > 60000)
    return;
  try {
    hush();
    repl.setCps(Math.min(240, Math.max(30, Number(bpm) || 100)) / 240);
    const pattern = await repl.evaluate(EXTENSION_PRELUDE + "\n" + code, false);
    if (!pattern || repl.state.evalError) {
      send("error", {
        message:
          repl.state.evalError?.message ||
          "End your code with a Strudel pattern.",
        request,
      });
      return;
    }
    const haps = pattern.queryArc(0, 4, { _cps: repl.scheduler.cps });
    const events = haps
      .slice(0, 512)
      .map((hap: any) => ({
        begin: Number(hap.part.begin),
        end: Number(hap.part.end),
        onset: hap.hasOnset(),
        value: JSON.parse(JSON.stringify(hap.value)),
      }));
    if (event.data.play) {
      await initAudio();
      await getAudioContext().resume();
      await repl.start();
    }
    send("result", {
      request,
      events,
      total: haps.length,
      playing: !!event.data.play,
      audioState: getAudioContext().state,
      cps: repl.scheduler.cps,
    });
  } catch (e) {
    hush();
    send("error", {
      message: e instanceof Error ? e.message : String(e),
      request,
    });
  }
});
boot().catch((e) => send("error", { message: String(e) }));
