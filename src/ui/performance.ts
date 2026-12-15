import type { LiveFrame, ScheduledHit } from "../lib/live";

const palette = ["#ffa0a0", "#a9e3b4", "#9acbf6", "#f7d197", "#cdbbf6"];
function hash(value: string) {
  let index = 0;
  for (const char of value) index = (index * 31 + char.charCodeAt(0)) >>> 0;
  return index;
}

function lane(hit: ScheduledHit) {
  const pitch = /^([a-g])([#b]?)(-?\d+)$/i.exec(hit.label);
  if (!pitch) return 0.30 + hash(hit.voice) % 7 * 0.08;
  const midi = 12 * (Number(pitch[3]) + 1) + [9, 11, 0, 2, 4, 5, 7]["abcdefg".indexOf(pitch[1].toLowerCase())]
    + (pitch[2] === "#" ? 1 : pitch[2] === "b" ? -1 : 0);
  return 0.83 - Math.min(1, Math.max(0, (midi - 24) / 72)) * 0.64;
}

/** Project timed events, not audio amplitude. The editor and scheduler stay independent. */
export function createPerformance(stage: HTMLElement) {
  const canvas = stage.querySelector("canvas")!;
  const context = canvas.getContext("2d");
  const caption = stage.querySelector("[data-stage-caption]")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let frame: LiveFrame | null = null;
  let stamp = 0, animation = 0;

  function draw(now: number) {
    animation = 0;
    if (stage.hidden || !context || !canvas.clientWidth || !canvas.clientHeight) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const left = 18, span = Math.max(1, width - 36);
    const fraction = frame
      ? Math.min((frame.step + 1) / 16, frame.step / 16 + (reduced.matches ? 0 : (now - stamp) * frame.bpm / 240000))
      : 0;
    const cycle = frame ? frame.bar - 1 + fraction : 0;
    for (let beat = 0; beat <= 4; beat++) {
      const x = left + span * beat / 4;
      context.fillStyle = "#344d51";
      context.fillRect(x, 12, 1, height - 24);
    }
    if (!frame) return;

    const paths = new Map<string, { x: number; y: number }>();
    for (const hit of [...frame.history.slice(-96)].sort((a, b) => a.cycle - b.cycle)) {
      const phase = hit.cycle - frame.bar + 1;
      if (phase < 0 || phase >= 1) continue;
      const age = Math.max(0, cycle - hit.cycle);
      const x = left + span * phase, y = height * lane(hit);
      const tint = palette[hash(hit.voice) % palette.length];
      const prior = paths.get(hit.voice);
      if (prior) {
        context.globalAlpha = 0.24;
        context.strokeStyle = tint;
        context.beginPath();
        context.moveTo(prior.x, prior.y);
        context.lineTo(x, y);
        context.stroke();
      }
      paths.set(hit.voice, { x, y });
      context.fillStyle = tint;
      context.globalAlpha = 0.30 + 0.65 * Math.max(0, 1 - age * 3);
      context.beginPath();
      context.arc(x, y, 4 + Math.min(hit.length * 22, 8), 0, 2 * Math.PI);
      context.fill();
      if (!reduced.matches && age < 0.30) {
        context.strokeStyle = tint;
        context.globalAlpha = 0.46 * (1 - age / 0.30);
        context.beginPath();
        context.arc(x, y, 9 + age * 85, 0, 2 * Math.PI);
        context.stroke();
      }
      if (age < 0.15 && width > 260) {
        context.globalAlpha = 0.85;
        context.font = "11px monospace";
        context.fillText(hit.label.slice(0, 10), x + 12, y - 9, Math.max(12, width - x - 16));
      }
    }
    context.globalAlpha = 1;
    context.fillStyle = "#a9e3b4";
    context.fillRect(left + span * fraction, 10, 2, height - 20);
    if (!reduced.matches) animation = requestAnimationFrame(draw);
  }

  function schedule() {
    if (!animation && !stage.hidden) animation = requestAnimationFrame(draw);
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  reduced.addEventListener("change", schedule);
  return {
    paint(next: LiveFrame | null) {
      if (stage.hidden) next = null;
      if (next === frame) return;
      frame = next;
      stamp = performance.now();
      const text = frame ? "Bar " + frame.bar + " · " + frame.bpm + " BPM" : "Play to animate the pattern";
      if (caption.textContent !== text) caption.textContent = text;
      schedule();
    },
    destroy() {
      cancelAnimationFrame(animation);
      observer.disconnect();
      reduced.removeEventListener("change", schedule);
    },
  };
}
