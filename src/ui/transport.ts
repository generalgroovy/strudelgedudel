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
export function previewTarget(button: HTMLElement, source: string) {
  const row = button.closest(".reference-row")!;
  const example = row.querySelector("pre code");
  const highlight = example?.textContent === source ? example : null;
  let previous = "";
  button.setAttribute("aria-pressed", "true");
  button.textContent = "End";
  const title = row.querySelector("h3, h4, .function-signature")?.textContent?.trim() || "Example";
  return {
    source, button, title,
    paint(ranges: SourceRange[]) {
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
      button.setAttribute("aria-pressed", "false");
      button.textContent = "Preview";
      if (highlight && previous) highlight.textContent = source;
    },
  };
}
