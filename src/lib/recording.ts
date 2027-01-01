import { loopDelay } from "./reference";
import { audibleTime } from "./live";
import { syncStart } from "./reference-sync";
import { PlaybackCalibration } from "./clock-follow";
import { fitBeats, renderFit, sourcePhase, type BeatFit } from "./reference-fit";
import { stretchPassage } from "./stretch";

const MiB = 1024 * 1024;
const memoryLimit = 240 * MiB;
export function canDecode(bytes: number, duration: number, sampleRate: number) {
  // Estimate stereo float PCM before opening the whole file. Check the actual channel count too.
  return bytes > 0 && duration > 0 && sampleRate > 0 && bytes <= 96 * MiB && duration * sampleRate * 8 <= memoryLimit;
}

export async function decodeRecording(file: File, duration: number, stale: () => boolean) {
  let context: AudioContext | undefined;
  try {
    if (!canDecode(file.size, duration, 44100)) return;
    context = new AudioContext();
    if (canDecode(file.size, duration, context.sampleRate)) {
      const data = await file.arrayBuffer();
      if (!stale()) {
        const buffer = await context.decodeAudioData(data);
        if (!stale() && buffer.length * buffer.numberOfChannels * 4 <= memoryLimit && buffer.duration >= .001)
          return { context, buffer };
      }
    }
  } catch { /* The media element can still play files that Web Audio cannot decode. */ }
  void context?.close();
}

export interface Passage {
  a: number;
  b: number;
  loop: boolean;
  rate: number;
  pitch: boolean;
}

export function playbackMode(decoded: boolean, { a, b, loop, rate, pitch }: Passage, bytesPerSecond = 0) {
  if (!decoded) return "stream";
  if (rate === 1 || !pitch) return "direct";
  const length = b - a;
  if (loop && length < .08 - 1e-9) return "direct";
  return loop && length <= 60 + 1e-9 && length / rate * bytesPerSecond <= 64 * MiB ? "stretch" : "stream";
}

/** All offsets and elapsed times are in seconds on the original timeline. B is exclusive. */
export function recordingPosition(p: Passage, start: number, elapsed: number, duration: number) {
  const pos = start + Math.max(0, elapsed);
  if (!p.loop) return Math.min(duration, pos);
  const period = p.b - p.a;
  const phase = (pos - p.a) % period;
  return period - phase < 1e-9 ? p.a : p.a + phase;
}

type Decoded = { context: AudioContext; buffer: AudioBuffer };
const channels = (buffer: AudioBuffer) =>
  Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));

/** One recording owns one clock at a time. UI animation never drives a decoded loop. */
export function createRecording(media: HTMLAudioElement, decoded: Decoded | undefined, redraw: () => void, failed: () => void) {
  const context = decoded?.context, buffer = decoded?.buffer;
  const gain = context?.createGain();
  if (context && gain) gain.connect(context.destination);
  const duration = buffer?.duration ?? media.duration;
  let passage: Passage = { a: 0, b: duration, loop: false, rate: 1, pitch: true };
  let source: AudioBufferSourceNode | undefined;
  let cache: { a: number; b: number; rate: number; fit?: BeatFit; audio: AudioBuffer } | undefined;
  let analysis: { beats: number; result: ReturnType<typeof fitBeats> } | undefined;
  let playingFit: BeatFit | undefined;
  let tracker: PlaybackCalibration | undefined;
  let offset = 0, when = 0, speed = 1, token = 0;
  let active = false, preparing = false, streaming = false;
  let timer: number | undefined;

  const modeFor = () => playbackMode(!!buffer, passage, buffer && buffer.sampleRate * buffer.numberOfChannels * 4);

  function fitIssue(beats: number) {
    if (!buffer || !passage.loop || modeFor() === "stream") return "Select a decoded loop.";
    if (!Number.isInteger(beats) || beats < 3) return "Count at least 3 beats.";
    const seconds = passage.b - passage.a;
    if (seconds > 60 + 1e-9) return "Select up to 60 seconds.";
    const longest = passage.pitch ? Math.max(seconds, seconds / passage.rate) : seconds;
    if (longest * buffer.sampleRate * buffer.numberOfChannels * 4 > 64 * MiB) return "Shorten A–B to fit beats.";
    return "";
  }

  function fit(beats?: number) {
    if (!buffer || !beats || fitIssue(beats)) {
      analysis = undefined;
      if (cache?.fit) cache = undefined;
      return;
    }
    if (analysis?.beats !== beats) {
      const { a, b } = passage, sr = buffer.sampleRate;
      const input = channels(buffer).map(channel => channel.subarray(Math.round(a * sr), Math.round(b * sr)));
      analysis = { beats, result: fitBeats(input, sr, beats) };
      if (cache?.fit) cache = undefined;
    }
    return analysis.result;
  }

  function position() {
    if (streaming) return Math.min(duration, media.currentTime);
    if (!source || !context) return offset;
    // Match Set A/B and the playhead to device presentation time when the browser supplies it.
    const now = audibleTime(context);
    const time = recordingPosition(passage, offset, (tracker?.elapsed(now) ?? now - when) * speed, duration);
    if (!playingFit || !source.buffer) return time;
    const span = passage.b - passage.a;
    return passage.a + span * sourcePhase(playingFit, (time - passage.a) / span, source.buffer.length);
  }

  function stop() {
    offset = position();
    tracker = undefined;
    playingFit = undefined;
    token++;
    active = preparing = streaming = false;
    clearTimeout(timer);
    media.pause();
    if (source) {
      source.onended = null;
      source.stop();
      source.disconnect();
      source = undefined;
    }
  }

  function schedule() {
    clearTimeout(timer);
    if (!streaming || !passage.loop || media.paused || media.seeking || media.readyState < 2) return;
    const { a, b, rate } = passage;
    const delay = loopDelay(a, b, media.currentTime, rate);
    if (!delay) media.currentTime = a;
    else timer = window.setTimeout(schedule, delay);
  }
  media.onplaying = media.onseeked = media.onratechange = schedule;
  media.onended = () => {
    if (!streaming || !media.ended) return;
    if (passage.loop) update(passage, passage.a, true);
    else { stop(); offset = duration; redraw(); }
  };

  async function stretch(ctx: AudioContext, input: AudioBuffer, { a, b, rate, pitch }: Passage, stale: () => boolean, plan?: BeatFit) {
    // When Keep pitch is off, fit at the original rate and let the audio node
    // change pitch with speed. Never retain a separate buffer for each option.
    const factor = pitch ? rate : 1;
    if (cache && a === cache.a && b === cache.b && factor === cache.rate && plan === cache.fit) return cache.audio;
    cache = undefined;
    const sr = input.sampleRate, first = Math.round(a * sr), last = Math.round(b * sr);
    const audio = ctx.createBuffer(input.numberOfChannels, Math.round((last - first) / factor), sr);
    const selected = channels(input).map(data => data.subarray(first, last));
    const ready = plan ? await renderFit(selected, channels(audio), sr, plan, stale) :
      await stretchPassage(selected, channels(audio), sr, stale);
    if (!ready || stale()) return;
    cache = { a, b, rate: factor, fit: plan, audio };
    return audio;
  }

  async function start(id: number, anchorMs?: number, phaseSeconds = 0) {
    const stale = () => token !== id;
    const mode = modeFor();
    const plan = anchorMs !== undefined && analysis?.result.state === "fitted" ? analysis.result.fit : undefined;
    const prepared = mode === "stretch" || !!plan;
    try {
      if (!context || !buffer || !gain || mode === "stream") {
        if (anchorMs !== undefined) throw Error("Sync requires decoded audio.");
        streaming = true;
        media.currentTime = offset;
        await media.play();
        if (!stale()) schedule();
        return;
      }
      preparing = anchorMs !== undefined || (prepared && (!cache || cache.fit !== plan));
      if (context.state !== "running") await context.resume();
      if (stale()) return;
      const audio = prepared ? await stretch(context, buffer, passage, stale, plan) : buffer;
      if (!audio || stale()) return;
      const { a, b, rate, loop } = passage;
      const next = context.createBufferSource();
      next.buffer = audio;
      next.loop = loop;
      next.loopStart = prepared ? 0 : a;
      next.loopEnd = prepared ? audio.duration : b;
      next.onended = () => {
        if (stale()) return;
        stop();
        offset = duration;
        if (anchorMs !== undefined) failed();
        redraw();
      };
      // Take the clock sample after resume and stretching. Either can outlast the first beat.
      const sync = anchorMs === undefined ? undefined : syncStart(passage, anchorMs,
        performance.timeOrigin + performance.now(), audibleTime(context), context.currentTime, context.sampleRate,
        prepared ? audio.duration : undefined, phaseSeconds);
      next.playbackRate.value = sync?.rate ?? (prepared ? 1 : rate);
      speed = prepared ? (b - a) * next.playbackRate.value / audio.duration : next.playbackRate.value;
      when = sync?.when ?? context.currentTime;
      offset = sync?.offset ?? offset;
      next.connect(gain);
      try { next.start(when, sync?.start ?? (prepared ? (offset - a) / speed : offset)); }
      catch (error) { next.disconnect(); throw error; }
      source = next;
      tracker = sync ? new PlaybackCalibration(next, sync.when, sync.target) : undefined;
      playingFit = plan;
      preparing = false;
      redraw();
    } catch {
      if (!stale()) { stop(); failed(); redraw(); }
    }
  }

  function update(next: Passage, at = position(), play = active) {
    stop();
    if (next.a !== passage.a || next.b !== passage.b || !next.loop) analysis = undefined;
    if (next.a !== passage.a || next.b !== passage.b || next.rate !== passage.rate || next.pitch !== passage.pitch || !next.loop)
      cache = undefined;
    passage = next;
    media.playbackRate = next.rate;
    media.preservesPitch = next.pitch;
    offset = Math.max(0, Math.min(at, duration));
    if (next.loop && (offset < next.a || offset >= next.b)) offset = next.a;
    if (play && offset === duration) offset = 0;
    active = play;
    if (play) void start(token);
    redraw();
  }

  return {
    duration, buffer, media, position, update, fit, fitIssue,
    get mode() { return modeFor(); },
    get active() { return active; },
    get preparing() { return preparing; },
    get passage() { return passage; },
    correctSync(anchorMs: number) { tracker?.sample(anchorMs); },
    startSynced(anchorMs: number, phaseSeconds = 0) {
      stop();
      if (!passage.loop || !Number.isFinite(anchorMs)) { failed(); redraw(); return; }
      offset = passage.a;
      active = true;
      void start(token, anchorMs, phaseSeconds);
      redraw();
    },
    volume(value: number) {
      media.volume = value;
      if (gain) gain.gain.value = value;
    },
    pause() { if (active) { stop(); redraw(); } },
    dispose() {
      stop();
      cache = undefined;
      analysis = undefined;
      gain?.disconnect();
      void context?.close();
      media.onended = media.onplaying = media.onseeked = media.onratechange = null;
    },
  };
}
