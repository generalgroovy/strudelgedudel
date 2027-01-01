import { initStrudel, getAudioContext, initAudio, hush, parse as parseMini, strudelScope, Pattern, isControlName, getControlName } from "@strudel/web";
import { SectionClock } from "./lib/section-clock";
import { checkPunch, type Punch } from "./lib/take-comp";
import { leadStart, punchQuery } from "./lib/punch-playback";
import { readTake, takeLanesMatch, type Take } from "./lib/take";
import { LiveDesk } from "./lib/take-live";
import { overdubPlayer } from "./lib/overdub-player";
import { takePattern } from "./lib/take-pattern";
import { renderAudio } from "./lib/render-audio";
import { runtimeIndex } from "./lib/runtime-index";
import { EXTENSION_PRELUDE } from "./lib/extensions";
import { compileProblem } from "./lib/diagnostics";
import { LoopLimitError, prepareProgram } from "./lib/engine-program";

import { audibleTime, playbackFrame, scheduledHit, sourceRanges, type ScheduledHit, type LiveFrame } from "./lib/live";

const prefix = EXTENSION_PRELUDE + "\n";
const channel =
  new URLSearchParams(location.hash.slice(1)).get("channel") ||
  document.body.dataset.channel;
const exporting = new URLSearchParams(location.hash.slice(1)).has("export");
const send = (type: string, payload: Record<string, unknown> = {}) =>
  parent.postMessage({ channel, type, ...payload }, "*");
let repl: any;
let activeRequest = 0;
let compilingRequest: number | undefined;
let compilationLog = "";
let sourceSize = 0;
let mix = prepareProgram("");
let hits: ScheduledHit[] = [];
let clockSegments: { at: number; cycle: number; cps: number }[] = [];
let monitoring = false;
let last: LiveFrame | null = null;
let sections = new SectionClock();
let take: Take | undefined;
let desk: LiveDesk | undefined;
let sourcePattern: any;
let layer: ReturnType<typeof overdubPlayer> | undefined;
let syncCps: number | undefined;
let punch: Punch | undefined;
let startCycle = 0;
let calibratedAt = -Infinity;

function stopMonitor() {
  desk = layer = sourcePattern = undefined;
  syncCps = undefined;
  punch = undefined;
  startCycle = 0;
  calibratedAt = -Infinity;
  monitoring = false;
  hits = [];
  last = null;
  clockSegments = [];
}
function draw() {
  const context = getAudioContext() as AudioContext;
  const scheduler = repl.scheduler;
  const now = audibleTime(context);
  const at = scheduler.seconds_at_cps_change + scheduler.latency;
  if (scheduler.num_ticks_since_cps_change && Number.isFinite(at) && clockSegments.at(-1)?.at !== at) {
    clockSegments.push({ at, cycle: scheduler.num_cycles_at_cps_change, cps: scheduler.cps });
  }
  while (clockSegments.length > 1 && clockSegments[1].at <= now) clockSegments.shift();
  const segment = clockSegments[0];
  if (!segment || segment.at > now || context.state !== "running") {
    if (last) send("live", { frame: null, request: activeRequest });
    last = null;
    return;
  }
  const elapsed = segment.cycle + (now - segment.at) * segment.cps;
  // Share timing only. A fresh estimate corrects clock drift without
  // coupling either audio context to the renderer's message cadence.
  if (syncCps && now - calibratedAt >= .09) {
    calibratedAt = now;
    send("calibrate", { request: activeRequest, anchorMs: performance.timeOrigin + performance.now() - elapsed * 1000 / syncCps });
  }
  const cycle = elapsed + startCycle;
  const song = sections.display(cycle, scheduler.lastEnd + startCycle);
  // Keep the display on the old bar until the boundary reaches the audio device.
  const barStart = Math.floor(song.cycle) - song.offset;
  hits = hits.filter(h => h.cycle >= song.since && (h.until > now || h.cycle + h.length > barStart));
  const visible = song.offset ? hits.map(h => ({ ...h, cycle: h.cycle + song.offset })) : hits;
  const frame = playbackFrame(visible, now, Math.max(0, song.cycle), segment.cps);
  if (frame) frame.clock = { cycle, since: song.since, offset: song.offset };
  if (frame && (song.state.shifted || song.state.pending)) frame.jump = song.state;
  const previous = last?.clock?.cycle ?? -1;
  const boundary = punch && ((previous < 0 && Math.floor(previous * 4) !== Math.floor(cycle * 4)) ||
    (previous < punch.from && cycle >= punch.from) || (previous < punch.to && cycle >= punch.to));
  if (!frame || (!boundary && frame.bar === last?.bar && frame.step === last.step && frame.bpm === last.bpm &&
      frame.history.length === last.history.length && frame.active.length === last.active.length &&
      frame.active.every((hit, i) => hit.at === last!.active[i].at && hit.ranges === last!.active[i].ranges) &&
      JSON.stringify(frame.jump) === JSON.stringify(last.jump))) return;
  last = frame;
  send("live", { frame, request: activeRequest });
}
document.addEventListener("strudel.log", ((event: CustomEvent) => {
  const detail = event.detail;
  if (
    detail &&
    (detail.type === "error" || /\berror:/i.test(String(detail.message)))
  ) {
    if (compilingRequest === activeRequest) {
      compilationLog = String(detail.message);
      return;
    }
    stopMonitor();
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
    editPattern: (pattern: any) => {
      const revision = activeRequest;
      sourcePattern = pattern;
      const score = take ? takePattern(pattern, take) : pattern;
      const routed = new Pattern((state: Parameters<SectionClock["query"]>[1]) => {
        const live = state.controls.cyclist === "cyclist";
        const query = (arc: typeof state) => layer && live ? layer.query(arc) : sections.query(score, arc);
        const events = punch && live ? punchQuery(state, punch, query, startCycle) : query(state);
        const output = desk && live ? desk.apply(events as any[]) : events;
        // A linked A–B pass has a fixed duration, even if the draft changes
        // tempo at an onset. Leave inspection, offline rendering and Code alone.
        if (!live || !syncCps) return output;
        return output.map((hit: any) => hit.value?.cps === undefined ? hit :
          hit.withValue((value: object) => ({ ...value, cps: syncCps })));
      }, score._steps);
      return routed.onTrigger((hap: any, _time: number, cps: number, at: number) => {
        if (revision !== activeRequest || !monitoring) return;
        const hit = scheduledHit(hap, at, cps, prefix.length, sourceSize, mix.position);
        if (hit) hit.cycle += startCycle;
        if (hit) {
          hits.push(hit);
          if (hits.length > 2048) hits.shift();
        }
      }, false);
    },
    onUpdateState: (state: any) => {
      if (state.schedulerError && compilingRequest !== activeRequest)
        send("error", {
          message: String(state.schedulerError),
          request: activeRequest,
        });
    },
  });
  if (exporting) return send("ready");
  send("ready", { names: runtimeIndex(strudelScope, Pattern.prototype, isControlName, getControlName) });
}
window.addEventListener("message", async (event) => {
  if (event.source !== parent || event.data?.channel !== channel || !repl)
    return;
  const { type, code, bpm, request } = event.data;
  if (type === "draw") {
    if (monitoring && request === activeRequest) draw();
    return;
  }
  if (type === "record" && request === activeRequest && monitoring && !desk && !layer) {
    // Capture starts on the existing scheduler. Session gates are now handled in
    // output time so one voice can be controlled across any number of jumps.
    if (take) layer = overdubPlayer(sourcePattern, take, sections, event.data.origin, punch);
    else desk = new LiveDesk(event.data.mix);
    mix.tagVoices();
    mix.set([]);
    return;
  }
  if (type === "write" && request === activeRequest && (desk || layer)) {
    const point = (desk ?? layer)!.write(event.data.change, repl.scheduler.lastEnd + startCycle);
    if (point) send("written", { request, point });
    return;
  }
  if (type === "mix" && request === activeRequest && Array.isArray(event.data.muted)) {
    mix.set(event.data.muted);
    return;
  }
  if (type === "jump" && request === activeRequest && monitoring && event.data.command) {
    if (!sections.schedule(event.data.command, Math.max(punch?.from ?? 0, repl.scheduler.lastEnd + startCycle))) send("committed", { request });
    return;
  }
  if (type === "stop") {
    activeRequest = request;
    compilingRequest = undefined;
    stopMonitor();
    hush();
    send("stopped", { request });
    return;
  }
  if (type === "tempo") {
    if (syncCps) return;
    repl.setCps(Math.min(240, Math.max(30, Number(bpm) || 100)) / 240);
    return;
  }
  if (type !== (exporting ? "render" : "evaluate") || typeof code !== "string" || code.length > 60000)
    return;
  activeRequest = request;
  compilingRequest = request;
  compilationLog = "";
  sourceSize = code.length;
  const keepClock = !punch && event.data.keepClock === true && event.data.play && repl.scheduler.started && monitoring;
  if (keepClock) {
    sections.apply(repl.scheduler.lastEnd);
    // Already queued hits belong to the previous source offsets.
    hits = [];
    last = null;
  } else {
    stopMonitor();
    sections = new SectionClock(event.data.start);
  }
  try {
    if (!keepClock) hush();
    desk = layer = undefined;
    syncCps = event.data.play && Number.isFinite(event.data.syncCps) &&
      event.data.syncCps > 0 && event.data.syncCps <= 2 ? event.data.syncCps : undefined;
    const programCps = Math.min(240, Math.max(30, Number(bpm) || 100)) / 240;
    repl.setCps(syncCps ?? programCps);
    const attached = readTake(code);
    take = attached?.take;
    if (take && event.data.play && event.data.punch) {
      punch = checkPunch(event.data.punch, take.length);
      startCycle = event.data.preview ? 0 : leadStart(punch);
    }
    mix = prepareProgram(code, event.data.muted);
    if (take) {
      if (!takeLanesMatch(take, mix.lanes)) throw Error("A recorded part has changed. Check the mix and controls in Edit take.");
      mix.tagVoices();
    }
    Object.assign(globalThis, { [mix.helper]: mix.gate });
    const pattern = await repl.evaluate(prefix + mix.code, false);
    if (request !== activeRequest) return;
    if (!pattern || repl.state.evalError) {
      throw repl.state.evalError || new Error("End your code with a Strudel pattern.");
    }
    if (syncCps || attached?.projectTempo) repl.setCps(syncCps ?? programCps);
    if (exporting) {
      if (compilationLog) throw new Error(compilationLog);
      const { buffer, peak } = await renderAudio(pattern, repl.scheduler.cps, event.data.settings,
        message => send("progress", { message }));
      if (compilationLog) throw new Error(compilationLog);
      parent.postMessage({ channel, type: "wav", buffer, peak }, "*", [buffer]);
      return;
    }
    const haps = pattern.queryArc(0, 4, { _cps: repl.scheduler.cps });
    const events = haps
      .slice(0, 512)
      .map((hap: any) => ({
        begin: Number(hap.part.begin),
        end: Number(hap.part.end),
        onset: hap.hasOnset(),
        ranges: sourceRanges(hap, prefix.length, code.length, mix.position),
        value: JSON.parse(JSON.stringify(hap.value)),
      }));
    if (compilationLog) throw new Error(compilationLog);
    compilingRequest = undefined;
    if (event.data.play && !keepClock) {
      await initAudio();
      await getAudioContext().resume();
      if (request !== activeRequest) return;
      monitoring = true;
      await repl.start();
    }
    // Bridge two independent audio contexts through the presentation time
    // of cycle zero. No local recording data crosses into the interpreter.
    let anchorMs: number | undefined;
    if (syncCps) {
      const s = repl.scheduler;
      const zero = s.seconds_at_cps_change + s.latency - s.num_cycles_at_cps_change / syncCps;
      if (!Number.isFinite(zero)) throw Error("No running clock for the reference loop.");
      const heard = audibleTime(getAudioContext());
      anchorMs = performance.timeOrigin + performance.now() + (zero - heard) * 1000;
    }
    send("result", {
      request, anchorMs,
      events,
      total: haps.length,
      playing: !!event.data.play,
      audioState: getAudioContext().state,
      cps: repl.scheduler.cps,
    });
  } catch (e) {
    if (request !== activeRequest) return;
    const problem = e instanceof LoopLimitError && /^(?:for|while|do)$/.test(code.slice(e.range.from, e.range.to))
      ? { message: e.message, range: e.range } :
      compilingRequest === request ? compileProblem(e, code, prefix, parseMini) : undefined;
    compilingRequest = undefined;
    stopMonitor();
    hush();
    send("error", {
      message: problem?.message ?? (e instanceof Error ? e.message : String(e)),
      problem,
      request,
    });
  }
});
boot().catch((e) => send("error", { message: String(e) }));
