import { buildWavePeaks, clamp, waveRange, waveTime, waveWindow, zoomAt, type WaveWindow } from "../lib/waveform";
import type { BeatFit } from "../lib/reference-fit";
import "../waveform.css";

type Actions = {
  seek(seconds: number): void;
  select(start: number, end: number, final: boolean): void;
};
type Peaks = Awaited<ReturnType<typeof buildWavePeaks>>;
const cache = new WeakMap<AudioBuffer, NonNullable<Peaks>>();

function draw(canvas: HTMLCanvasElement, peaks: Peaks, view: WaveWindow, rate: number, ruler: boolean, fit?: BeatFit, start = 0) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const ctx = canvas.getContext("2d");
  if (!width || !height || !ctx) return;
  const ratio = Math.min(devicePixelRatio || 1, 3);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const css = getComputedStyle(canvas);
  const top = ruler ? 19 : 1, mid = (height + top) / 2;
  ctx.scale(canvas.width / width, canvas.height / height);
  if (ruler) {
    // Space the time marks at human-readable intervals at every zoom level.
    const spacing = view.span * Math.min(88 / width, .5);
    const unit = 10 ** Math.floor(Math.log10(spacing));
    const interval = [1, 2, 5, 10].find(n => n * unit >= spacing)! * unit;
    const digits = Math.max(0, -Math.floor(Math.log10(interval)));
    ctx.font = "11px " + css.getPropertyValue("--mono");
    for (let i = Math.ceil(view.start / interval); i * interval < view.start + view.span; i++) {
      const x = Math.round((i * interval - view.start) / view.span * width);
      const label = waveTime(i * interval, digits);
      ctx.fillStyle = css.getPropertyValue("--line");
      ctx.fillRect(x, top - 4, 1, height);
      ctx.fillStyle = css.getPropertyValue("--muted");
      if (x + ctx.measureText(label).width + 6 <= width) ctx.fillText(label, x + 3, 12);
    }
  }
  ctx.fillStyle = css.getPropertyValue("--line");
  ctx.fillRect(0, mid, width, 1);
  // Number the attacks at their original sample positions. Keep the
  // waveform unchanged and thin the labels when zoomed out.
  if (fit) {
    const beats = fit.anchors.length - 1;
    const spacing = width * fit.frames / (beats * rate * view.span);
    const stride = 2 ** Math.max(0, Math.ceil(Math.log2(24 / spacing)));
    ctx.fillStyle = css.getPropertyValue("--warm");
    for (let i = 0; i < beats; i += stride) {
      const sample = (fit.anchors[i] + fit.frames) % fit.frames;
      const x = Math.round((start + sample / rate - view.start) * width / view.span);
      if (x < 0 || x >= width) continue;
      ctx.globalAlpha = .3;
      ctx.fillRect(x, top, 1, height - top);
      ctx.globalAlpha = 1;
      ctx.fillText(String(i + 1), x + 3, height - 5);
    }
  }
  if (!peaks) return;
  const data = peaks(view.start * rate, view.span * rate, canvas.width);
  const step = width / canvas.width, scale = (height - top - 2) / 2;
  ctx.beginPath();
  ctx.rect(0, top, width, height - top);
  ctx.clip();
  ctx.fillStyle = css.getPropertyValue(ruler ? "--mint" : "--muted");
  for (let x = 0; x < canvas.width; x++) {
    let low = data[2 * x], high = data[2 * x + 1];
    // At sample-level zoom, join consecutive columns instead of drawing isolated dots.
    if (x && view.span * rate <= canvas.width * 4) {
      low = Math.min(low, data[2 * x - 1]);
      high = Math.max(high, data[2 * x - 2]);
    }
    if (high || low) ctx.fillRect(x * step, mid - high * scale, step, Math.max(step, (high - low) * scale));
  }
}

/** Draw the samples only on zoom, resize and theme change. The playhead moves independently. */
export function createWaveform(parent: HTMLElement, buffer: AudioBuffer, actions: Actions) {
  const { duration, sampleRate, length } = buffer;
  const root = document.createElement("div");
  root.className = "wave";
  root.innerHTML = `
    <div class="wave-plot">
      <canvas data-waveform tabindex="0" role="slider" aria-label="Recording waveform"
        aria-valuemin="0" aria-valuemax="${duration}" aria-valuenow="0"
        aria-description="Arrows seek 50 milliseconds. Hold Shift to seek 1 millisecond. A and B set loop boundaries. Plus and minus zoom. Zero resets."
        title="Click to seek · Drag to loop · Drag A or B to trim · Ctrl+wheel to zoom"></canvas>
      <span class="wave-selection"></span>
      <span class="wave-a"><b>A</b></span><span class="wave-b"><b>B</b></span>
      <span class="wave-playhead"></span><span class="wave-guide" hidden><b></b></span>
    </div>
    <div class="wave-map" hidden>
      <canvas data-wave-overview tabindex="0" role="slider" aria-label="Waveform view start"
        aria-valuemin="0" title="Drag to pan · Left or right to move"></canvas>
      <span></span><i></i>
    </div>
    <div class="wave-tools">
      <span class="wave-hint">Click to seek · Drag to loop</span>
      <button type="button" data-wave-zoom="out" aria-label="Zoom out" title="Zoom out (−)">−</button>
      <span class="wave-scale"></span>
      <button type="button" data-wave-zoom="in" aria-label="Zoom in" title="Zoom in (+)">+</button>
      <button type="button" data-wave-zoom="range" title="Zoom to loop">Fit A–B</button>
      <button type="button" data-wave-zoom="all" title="Show full recording (0)">All</button>
    </div>`;
  parent.append(root);
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const canvas = get<HTMLCanvasElement>("[data-waveform]");
  const overview = get<HTMLCanvasElement>("[data-wave-overview]");
  const map = get(".wave-map"), thumb = get(".wave-map span"), guide = get(".wave-guide");
  const mapHead = get(".wave-map i");
  const shade = get(".wave-selection"), left = get(".wave-a"), right = get(".wave-b"), head = get(".wave-playhead");
  const button = (zoom: string) => get<HTMLButtonElement>(`[data-wave-zoom="${zoom}"]`);
  const whole = { start: 0, span: duration };
  let view = whole, start = 0, end = duration, looping = false, position = 0;
  let fit: BeatFit | undefined;
  let redraw = 0, mapDirty = true, peaks: Peaks = cache.get(buffer);
  const cancel = new AbortController();
  const fraction = (time: number) => (time - view.start) / view.span;
  const ratio = (x: number, element = canvas) => {
    const box = element.getBoundingClientRect();
    return clamp((x - box.left) / box.width, 1);
  };
  function marker(target: HTMLElement, time: number) {
    const x = fraction(time);
    target.hidden = x < -1e-8 || x > 1 + 1e-8;
    if (!target.hidden) target.style.left = `${100 * x}%`;
  }
  function setPosition(time: number) {
    if (!Number.isFinite(time)) return;
    position = clamp(time, duration);
    marker(head, position);
    mapHead.style.left = 100 * position / duration + "%";
    canvas.setAttribute("aria-valuenow", String(position));
    canvas.setAttribute("aria-valuetext", waveTime(position));
  }
  function setRange(a: number, b: number, enabled: boolean) {
    if (!(a >= 0 && b > a && b <= duration + 1e-6)) return;
    start = a; end = Math.min(b, duration); looping = enabled;
    marker(left, start);
    marker(right, end);
    left.classList.toggle("wave-flip", fraction(start) > .9);
    right.classList.toggle("wave-flip", fraction(end) < .1);
    shade.style.left = `${100 * clamp(fraction(start), 1)}%`;
    shade.style.right = `${100 * (1 - clamp(fraction(end), 1))}%`;
    root.classList.toggle("wave-loop", looping);
    button("range").disabled = end - start >= duration;
  }
  function schedule(full = true) {
    mapDirty ||= full;
    if (redraw) return;
    redraw = requestAnimationFrame(() => {
      redraw = 0;
      draw(canvas, peaks, view, sampleRate, true, fit, start);
      if (mapDirty && !map.hidden) {
        draw(overview, peaks, whole, sampleRate, false);
        mapDirty = false;
      }
    });
  }
  function display(next: WaveWindow) {
    view = next;
    map.hidden = view.span >= duration;
    thumb.style.left = `${100 * view.start / duration}%`;
    thumb.style.width = `${100 * view.span / duration}%`;
    overview.setAttribute("aria-valuemax", String(duration - view.span));
    overview.setAttribute("aria-valuenow", String(view.start));
    overview.setAttribute("aria-valuetext", waveTime(view.start));
    get(".wave-scale").textContent = Math.round(duration / view.span * 10) / 10 + "×";
    button("all").disabled = button("out").disabled = map.hidden;
    button("in").disabled = view.span <= .02;
    setRange(start, end, looping);
    marker(head, position);
    guide.hidden = true;
    schedule(false);
  }
  function zoom(factor: number, x = fraction(position)) {
    display(zoomAt(view, duration, x >= 0 && x <= 1 ? x : .5, factor));
  }
  function pan(time: number) { display(waveWindow(duration, time, view.span)); }
  button("all").onclick = () => display(whole);
  button("in").onclick = () => zoom(2);
  button("out").onclick = () => zoom(.5);
  button("range").onclick = () => {
    const span = Math.max(.02, (end - start) * 1.12);
    display(waveWindow(duration, (start + end - span) / 2, span));
  };
  canvas.onwheel = e => {
    if (!(e.ctrlKey || e.metaKey) || e.deltaY === 0) return;
    e.preventDefault();
    if (!drag) zoom(e.deltaY < 0 ? 1.3 : 1 / 1.3, ratio(e.clientX));
  };

  function seek(time: number) {
    setPosition(time);
    if (head.hidden) pan(position - view.span / 2);
    actions.seek(position);
  }
  type Edge = "a" | "b";
  function select(anchor: number, time: number, final: boolean, edge?: Edge) {
    const range = waveRange(anchor, time, sampleRate, length, edge);
    setRange(range.start, range.end, final || looping);
    actions.select(start, end, final);
  }
  function nearby(x: number, y: number): Edge | undefined {
    const width = canvas.clientWidth;
    const a = left.hidden ? Infinity : Math.abs(x - fraction(start)) * width;
    const b = right.hidden ? Infinity : Math.abs(x - fraction(end)) * width;
    // Separate tabs remain grabbable when A and B share a pixel.
    if (y >= 16 && y <= 37 && a <= 18) return "a";
    if (y >= canvas.clientHeight - 21 && b <= 18) return "b";
    if (!looping && start === 0 && end === duration) return;
    if (Math.min(a, b) <= 10) return a <= b ? "a" : "b";
  }
  let drag: { id: number; x: number; anchor: number; edge?: Edge; offset: number; moved: boolean; a: number; b: number } | undefined;
  const at = (x: number) => view.start + view.span * x;
  const dragTime = (x: number) => clamp(at(x) - (drag?.offset ?? 0), duration);
  canvas.onpointerdown = e => {
    if (e.button || !e.isPrimary) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    const x = ratio(e.clientX), edge = nearby(x, e.offsetY);
    const anchor = edge === "a" ? end : edge === "b" ? start : at(x);
    const offset = edge ? at(x) - (edge === "a" ? start : end) : 0;
    drag = { id: e.pointerId, x: e.clientX, anchor, offset, edge, moved: false, a: start, b: end };
  };
  canvas.onpointermove = e => {
    if (!e.isPrimary) return;
    const x = ratio(e.clientX);
    let time = dragTime(x);
    canvas.style.cursor = (drag ? drag.edge : nearby(x, e.offsetY)) ? "ew-resize" : "crosshair";
    if (drag?.id === e.pointerId && (drag.moved || Math.abs(e.clientX - drag.x) >= 2)) {
      if (!drag.moved) root.classList.add("wave-preview");
      drag.moved = true;
      select(drag.anchor, time, false, drag.edge);
      time = drag.edge === "a" || (!drag.edge && time < drag.anchor) ? start : end;
    }
    guide.hidden = false;
    guide.style.left = `${100 * clamp(fraction(time), 1)}%`;
    guide.classList.toggle("wave-flip", fraction(time) > .5);
    get(".wave-guide b").textContent = waveTime(time, view.span < 1 ? 5 : 3);
  };
  canvas.onpointerup = e => {
    if (drag?.id !== e.pointerId) return;
    const { anchor, edge, moved, x } = drag;
    const pointer = ratio(e.clientX), time = dragTime(pointer);
    drag = undefined;
    root.classList.remove("wave-preview");
    guide.hidden = true;
    if (moved || Math.abs(e.clientX - x) >= 2) select(anchor, time, true, edge);
    else seek(at(pointer));
  };
  canvas.onlostpointercapture = e => {
    if (drag?.id !== e.pointerId) return;
    const { a, b, moved } = drag;
    drag = undefined;
    root.classList.remove("wave-preview");
    guide.hidden = true;
    if (moved) { setRange(a, b, looping); actions.select(a, b, false); }
  };
  canvas.onpointerleave = () => { guide.hidden = true; };

  let grab = 0;
  overview.onpointerdown = e => {
    if (e.button || !e.isPrimary) return;
    overview.setPointerCapture(e.pointerId);
    const time = ratio(e.clientX, overview) * duration;
    grab = fraction(time) >= 0 && fraction(time) <= 1 ? time - view.start : view.span / 2;
    pan(time - grab);
  };
  overview.onpointermove = e => {
    if (overview.hasPointerCapture(e.pointerId)) pan(ratio(e.clientX, overview) * duration - grab);
  };
  canvas.onkeydown = overview.onkeydown = e => {
    if (e.altKey || e.ctrlKey || e.metaKey || drag) return;
    const key = e.key.toLowerCase(), panning = e.target === overview;
    if (key === "+" || key === "=") zoom(2);
    else if (key === "-") zoom(.5);
    else if (key === "0") display(whole);
    else if (key === "a" || key === "b") select(key === "a" ? end : start, position, true, key);
    else if (key === "home" || key === "end") (panning ? pan : seek)(key === "home" ? 0 : duration);
    else if (key === "pageup" || key === "pagedown") pan(view.start + (key === "pageup" ? -1 : 1) * view.span * .8);
    else if (["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(key)) {
      const sign = key === "arrowright" || key === "arrowup" ? 1 : -1;
      if (panning) pan(view.start + sign * view.span / 4);
      else seek(position + sign * (e.shiftKey ? .001 : .05));
    } else return;
    e.preventDefault();
  };

  const resize = new ResizeObserver(() => schedule());
  resize.observe(canvas);
  resize.observe(overview);
  const theme = new MutationObserver(() => schedule());
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  display(whole);
  if (!peaks) {
    canvas.setAttribute("aria-busy", "true");
    get(".wave-hint").textContent = "Drawing waveform…";
    void buildWavePeaks(buffer, cancel.signal).then(result => {
      if (!result || cancel.signal.aborted) return;
      peaks = result;
      cache.set(buffer, result);
      canvas.removeAttribute("aria-busy");
      get(".wave-hint").textContent = "Click to seek · Drag to loop";
      schedule();
    }, () => {
      if (cancel.signal.aborted) return;
      canvas.removeAttribute("aria-busy");
      get(".wave-hint").textContent = "Waveform unavailable";
    });
  }
  return {
    setRange, setPosition,
    showFit(next?: BeatFit) {
      if (fit === next) return;
      fit = next;
      if (fit) canvas.dataset.fitted = String(fit.anchors.length - 1);
      else delete canvas.dataset.fitted;
      schedule(false);
    },
    revealRange() {
      if (start < view.start || end > view.start + view.span)
        pan((start + end - view.span) / 2);
    },
    destroy() {
      cancel.abort();
      resize.disconnect();
      theme.disconnect();
      cancelAnimationFrame(redraw);
      root.remove();
    },
  };
}
