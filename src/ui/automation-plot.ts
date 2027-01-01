import { drawSteps, waveAt, waves, type Automation } from "../lib/automation";

/** Render a single repeat. The same normalized step values drive both the graph and source. */
export function automationPlot(svg: SVGSVGElement, change: () => void) {
  let a: Automation, index = 0;
  let pointer: number | undefined;
  const point = (t: number, y: number) => (320 * t).toFixed(2) + " " + (100 - y * 100).toFixed(2);

  function paint(value: Automation, reset = false) {
    a = value;
    const { shape, steps, low, high } = a;
    let d: string, marker = "", caption: string;
    if (shape === "steps") {
      index = reset ? 0 : Math.min(index, steps.length - 1);
      const width = 320 / steps.length;
      d = steps.map((v, i) => point(i / steps.length, v) + " h" + width).join(" L");
      marker = `<rect x="${width * index}" width="${width}" height="100"/>`;
      const actual = +(low + steps[index] * (high - low)).toFixed(4);
      caption = `Step ${index + 1} of ${steps.length} · ${Number.isFinite(actual) ? actual : "–"}`;
      svg.setAttribute("role", "slider");
      svg.setAttribute("tabindex", "0");
      svg.setAttribute("aria-label", "Step " + (index + 1) + " level");
      svg.setAttribute("aria-valuenow", String(Math.round(100 * steps[index])));
      svg.setAttribute("aria-valuetext", caption);
    } else {
      d = Array.from({ length: 129 }, (_, i) => point(i / 128, waveAt(shape, i / 128))).join(" L");
      if (shape === "square") d = "0 100 H160 V0 H320";
      caption = waves[shape] + " · one repeat";
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", caption);
      for (const attr of ["tabindex", "aria-valuenow", "aria-valuetext"]) svg.removeAttribute(attr);
    }
    svg.innerHTML = marker + `<path class="auto-fill" d="M${d} V100 H0 Z"/><path class="auto-line" d="M${d}"/>`;
    return caption;
  }

  function draw(event: PointerEvent) {
    const rect = svg.getBoundingClientRect();
    const i = Math.floor((event.clientX - rect.left) / rect.width * a.steps.length);
    const next = Math.max(0, Math.min(i, a.steps.length - 1));
    const level = Math.max(0, Math.min(1, (rect.bottom - event.clientY) / rect.height));
    drawSteps(a.steps, event.type === "pointerdown" ? next : index, next, level);
    index = next;
    change();
  }
  svg.addEventListener("pointerdown", event => {
    if (a.shape !== "steps" || pointer !== undefined || event.button !== 0) return;
    event.preventDefault();
    svg.focus({ preventScroll: true });
    pointer = event.pointerId;
    svg.setPointerCapture(pointer);
    draw(event);
  });
  svg.addEventListener("pointermove", event => { if (pointer === event.pointerId) draw(event); });
  svg.addEventListener("lostpointercapture", event => { if (pointer === event.pointerId) pointer = undefined; });
  svg.addEventListener("keydown", event => {
    if (a.shape !== "steps") return;
    const delta = event.shiftKey ? .1 : .01;
    switch (event.key) {
      case "ArrowLeft": index = Math.max(0, index - 1); break;
      case "ArrowRight": index = Math.min(a.steps.length - 1, index + 1); break;
      case "ArrowDown": drawSteps(a.steps, index, index, a.steps[index] - delta); break;
      case "ArrowUp": drawSteps(a.steps, index, index, a.steps[index] + delta); break;
      case "Home": a.steps[index] = 0; break;
      case "End": a.steps[index] = 1; break;
      default: return;
    }
    event.preventDefault();
    change();
  });
  return paint;
}
