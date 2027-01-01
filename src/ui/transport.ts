import type { LiveFrame, SourceRange } from "../lib/live";

export function transportMeter() {
  const track = document.querySelector<HTMLElement>("#current-track")!;
  const position = document.querySelector<HTMLElement>("#transport-position")!;
  const readout = position.querySelector("span")!, ticks = position.querySelectorAll("i");
  let previous = "";
  return (frame: LiveFrame | null, title: string) => {
    if (track.textContent !== title) track.textContent = title;
    const beat = frame ? Math.floor(frame.step / 4) : -1;
    const label = frame ? frame.bar + "." + (beat + 1) : "1.1";
    const next = label + "/" + (frame?.step ?? -1);
    if (next === previous) return;
    previous = next;
    if (readout.textContent !== label) readout.textContent = label;
    ticks.forEach((tick, i) => {
      tick.classList.toggle("current", i === beat);
      tick.style.setProperty("--progress", i === beat ? (1 + frame!.step % 4) * 25 + "%" : "0%");
    });
  };
}

// A preview can decorate its own example. Never apply those offsets to the draft.
export function previewTarget(button: HTMLElement, source: string, tick?: (frame: LiveFrame | null) => void) {
  const row = button.closest(".reference-row") ?? button;
  const pane = row.closest(".pane")!;
  const { action, subject, effect } = button.dataset;
  let highlight: Element | null;
  let previous = "", label = "";
  function bind(next: HTMLElement) {
    button = next;
    label = button.textContent ?? "Preview";
    const example = button.closest(".reference-row")?.querySelector("pre code");
    highlight = example?.textContent === source ? example : null;
    previous = "";
    button.setAttribute("aria-pressed", "true");
    button.textContent = "End";
  }
  bind(button);
  const title = button.dataset.previewTitle || row.querySelector("h3, h4, .function-signature")?.textContent?.trim() || "Example";
  return {
    source, get button() { return button; }, title,
    rebind(container: HTMLElement) {
      if (container !== pane || button.isConnected) return false;
      const current = Array.from(container.querySelectorAll<HTMLElement>('[data-action^="preview-"]'))
        .find(el => el.dataset.action === action && el.dataset.subject === subject && el.dataset.effect === effect);
      if (!current) return false;
      bind(current);
      return true;
    },
    paint(ranges: SourceRange[], frame: LiveFrame) {
      tick?.(frame);
      if (!highlight?.isConnected) return;
      const key = ranges.map(r => r.from + "-" + r.to).join(",");
      if (key === previous) return;
      previous = key;
      const parts: (Node | string)[] = [];
      let at = 0;
      for (const { from, to } of ranges) {
        if (from < at) continue;
        const mark = document.createElement("mark");
        mark.textContent = source.slice(from, to);
        parts.push(source.slice(at, from), mark);
        at = to;
      }
      highlight.replaceChildren(...parts, source.slice(at));
    },
    clear() {
      tick?.(null);
      button.setAttribute("aria-pressed", "false");
      button.textContent = label;
      if (highlight && previous) highlight.textContent = source;
    },
  };
}
