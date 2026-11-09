import { action, esc } from "./views";
import type { LiveFrame, ScheduledHit, SourceRange } from "../lib/live";

export function playerView() {
  const beats = [1, 2, 3, 4].map(n => '<div class="beat-cell"><b>' + n + '</b><div>' + '<i></i>'.repeat(4) + '</div></div>').join("");
  return '<div class="player-title"><h2 data-player-title></h2><span class="play-state">Stopped</span></div>' +
    '<div class="player-buttons">' + action("play", "Play", 'class="primary play-button"') + action("stop", "Stop") + '</div>' +
    '<div class="clock-head"><h3>Beat clock</h3><span class="meter-label">4 beats / cycle</span></div>' +
    '<div class="clock-readout"><div><span>Bar</span><strong data-bar>—</strong></div><div><span>Beat</span><strong data-beat>—</strong></div><div><span>BPM</span><strong data-playing-bpm>—</strong></div></div>' +
    '<div class="beat-grid" aria-label="Current beat and sixteenth">' + beats + '</div>' +
    '<section class="voice-section"><div class="clock-head"><h3>Voice activity</h3><span class="meter-label">Current bar</span></div><div class="voice-grid"></div></section>' +
    '<section class="source-section"><div class="clock-head"><h3>Source targets</h3><span class="meter-label">Select to locate</span></div><div class="source-list"></div></section>';
}
export function uniqueRanges(active: ScheduledHit[], size: number) {
  const ranges = new Map<string, SourceRange>();
  for (const h of active) for (const r of h.ranges) {
    if (r.from >= 0 && r.from < r.to && r.to <= size) ranges.set(r.from + "-" + r.to, r);
  }
  return [...ranges.values()].sort((a, b) => a.from - b.from || a.to - b.to);
}

function write(element: Element, next: string) {
  if (element.textContent !== next) element.textContent = next;
}
function markup(element: HTMLElement, html: string) {
  if (element.dataset.content === html) return;
  element.innerHTML = html;
  element.dataset.content = html;
}
interface SourceIndex { source: string; lines: number[] }
let index: SourceIndex = { source: "", lines: [0] };
function lineNumber(source: string, position: number) {
  if (index.source !== source) {
    index = { source, lines: [0] };
    for (let i = 0; i < source.length; i++) if (source.charCodeAt(i) === 10) index.lines.push(i + 1);
  }
  let lo = 0, hi = index.lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (index.lines[mid] <= position) lo = mid + 1; else hi = mid;
  }
  return lo;
}
export function paintPlayer(root: HTMLElement, frame: LiveFrame | null, source: string, title: string, bpm: number, playing: boolean, dirty: boolean) {
  const at = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  write(at("[data-player-title]"), title);
  const state = at(".play-state");
  write(state, playing ? "Playing" : "Stopped");
  state.classList.toggle("is-playing", playing);
  write(at("[data-bar]"), frame ? String(frame.bar) : "—");
  write(at("[data-beat]"), frame ? String(1 + Math.floor(frame.step / 4)) : "—");
  write(at("[data-playing-bpm]"), String(frame?.bpm ?? bpm));
  root.querySelectorAll(".beat-cell").forEach((el, i) => {
    el.classList.toggle("current", !!frame && i === Math.floor(frame.step / 4));
    el.querySelectorAll("i").forEach((tick, j) => tick.classList.toggle("lit", !!frame && i * 4 + j === frame.step));
  });
  const voices = new Map<string, ScheduledHit[]>();
  for (const hit of frame?.history ?? []) {
    if (!voices.has(hit.voice)) voices.set(hit.voice, []);
    voices.get(hit.voice)!.push(hit);
  }
  const active = frame?.active ?? [];
  const lanes = [...voices].map(([voice, hits]) => {
    const blocks = hits.map(hit => {
      const start = Math.max(0, hit.cycle - frame!.bar + 1);
      const end = Math.min(1, hit.cycle + hit.length - frame!.bar + 1);
      return '<i class="' + (active.includes(hit) ? "on" : "") + '" style="left:' + (start * 100) + '%;width:' + ((end - start) * 100) + '%"></i>';
    }).join("");
    return '<div class="voice-row"><span>' + esc(voice) + '</span><div class="voice-lane">' + blocks + '<b style="left:' + (frame!.step * 6.25) + '%"></b></div></div>';
  }).join("");
  markup(at(".voice-grid"), lanes || '<p class="player-hint">' + (playing ? "Rest" : "Play to see each voice enter the bar.") + '</p>');
  const ranges = dirty ? [] : uniqueRanges(active, source.length);
  const list = ranges.map(r => '<button data-action="locate-token" data-from="' + r.from + '" data-to="' + r.to + '"><span>L' +
    lineNumber(source, r.from) + '</span><code>' + esc(source.slice(r.from, r.to).slice(0, 48)) + '</code></button>').join("");
  const noLocation = [...new Set(active.filter(h => !h.ranges.length).map(h => h.label + " · " + h.voice))];
  markup(at(".source-list"), list + (dirty ? "" : noLocation.map(label => '<span class="unlocated">' + esc(label) + '</span>').join("")) ||
    '<p class="player-hint">' + (dirty ? "Draft changed. Update sound to reconnect the highlights." : playing ? "Rest" : "Active notes and sounds appear here during playback.") + '</p>');
}

