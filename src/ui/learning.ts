import { lessonLevels, lessons } from "../data/lessons";
import { exampleTrack, sheets, type SheetId } from "../data/cheatsheets";
import { matchesQuery } from "../lib/library";
import type { Panel } from "../lib/workspace";
import { sheetEntries } from "./cheatsheets";
import { action, esc, favoriteButton, referenceActions } from "./views";

export function learningResults(p: Panel, completed: string[], favorites: string[]): string {
  const chapters: { id: string; title: string; level: string; body: string }[] = [];
  for (const id of ["track", "effects"] as SheetId[]) {
    const entries = sheetEntries(p.id, id, p.query, favorites, p.favoritesOnly);
    if (!entries) continue;
    const sheet = sheets[id];
    chapters.push({
      id: `sheet:${id}`,
      title: id === "track" ? "Track basics" : "Effects",
      level: "Reference",
      body: `<p>${esc(sheet.intro)}</p>${id === "track" ?
        `<pre class="example"><code>${esc(exampleTrack)}</code></pre>${action("sheet-track", "Load example track")}` : ""}
        ${entries}<div class="sheet-footer">${action("save-sheet", "Download guide", `data-sheet="${id}"`)}
        ${sheet.sources.map(([title, url]) => `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(title)} ↗</a>`).join(" ")}</div>`,
    });
  }
  for (const lesson of lessons) {
    const level = lessonLevels[lesson.level];
    const matches = (step: { title: string; body: string; code: string; task: string }) =>
      matchesQuery(p.query || "", level, lesson.title, lesson.subtitle, step.title, step.body, step.code, step.task);
    const steps = lesson.steps.flatMap((step, i) => {
      const subject = `${lesson.id}:${i}`, key = `lesson:${subject}`;
      if ((p.favoritesOnly && !favorites.includes(key)) || !matches(step)) return [];
      return [`<article class="lesson-step reference-row" data-reader-anchor="${esc(subject)}" data-reader-section="${esc(step.title)}" tabindex="-1">
        <div class="reference-copy"><h3>${esc(step.title)}</h3>
          <p>${esc(step.body)}</p><pre class="example"><code>${esc(step.code)}</code></pre>
          <p class="exercise">${action("try-lesson", "Try", `data-subject="${esc(subject)}" aria-expanded="false" title="Edit this example here for this session"`)} ${esc(step.task)}</p>
        </div>
        ${referenceActions(step.title,
          favoriteButton(key, step.title, favorites) +
          action("preview-lesson", "Preview", `data-subject="${esc(subject)}" title="Hear this example without loading it" aria-pressed="false"`) +
          action("load-lesson", "Load", `data-subject="${esc(subject)}" aria-label="Load code" title="Load code into the draft"`) +
          action("load-lesson", "Load ▶", `data-subject="${esc(subject)}" data-play="true" aria-label="Load &amp; play" title="Load and play this example"`))}
      </article>`];
    }).join("");
    const notes = p.favoritesOnly ? "" : (lesson.reading ?? []).map((step, i) => matches(step) ?
      `<article class="lesson-step reading-step" data-reader-anchor="${lesson.id}:reading-${i}" data-reader-section="${esc(step.title)}" tabindex="-1">
        <h3>${esc(step.title)}</h3><p>${esc(step.body)}</p><pre class="example"><code>${esc(step.code)}</code></pre>
        <p class="exercise"><strong>Try</strong> ${esc(step.task)}</p>
      </article>` : "").join("");
    if (!steps && !notes) continue;
    const sources = lesson.sources?.map(([label, url]) =>
      `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(label)} ↗</a>`).join("") ?? "";
    chapters.push({ id: lesson.id, title: lesson.title, level,
      body: `<p class="help">${esc(lesson.subtitle)}</p>${steps}${notes}<div class="sheet-footer">
        ${action("lesson-complete", completed.includes(lesson.id) ? "Completed" : "Mark complete",
          `data-subject="${lesson.id}" aria-pressed="${completed.includes(lesson.id)}"`)}
        ${notes ? '<a href="https://strudel.cc/" target="_blank" rel="noreferrer">Open official REPL ↗</a>' : ""}
        ${sources}</div>` });
  }
  if (!chapters.length) return `<p role="status">${p.favoritesOnly ? "No favorites match. Star an item in All." : "No matches."}</p>`;
  // Teach the notation before showing the complete track and effects reference.
  const ordered = [...chapters.filter(c => !c.id.startsWith("sheet:")), ...chapters.filter(c => c.id.startsWith("sheet:"))];
  return ordered.map((c, i) => {
    const next = ordered[i + 1];
    return `<section class="reader-chapter cheat-sheets"
      data-reader-anchor="${c.id}" data-reader-chapter="${esc(c.title)}" data-reader-level="${c.level}" tabindex="-1">
      <h2>${esc(c.title)}</h2>${c.body}
      ${next ? action("reader-jump", `Next: ${esc(next.title)} →`, `class="chapter-next" data-subject="${next.id}"`) : ""}</section>`;
  }).join("");
}

export function learningView(p: Panel, completed: string[], favorites: string[]): string {
  return `<div class="reader-view learning-view">
    <div class="reader-controls">
      <div class="learning-search-row">
        <input type="search" data-field="learning-search" aria-label="Search learning" value="${esc(p.query || "")}" placeholder="Find a lesson">
        <div class="reader-tabs">
          ${action("reader-filter", "All", `data-favorites="false" aria-pressed="${!p.favoritesOnly}"`)}
          ${action("reader-filter", "Favorites", `data-favorites="true" aria-pressed="${!!p.favoritesOnly}"`)}
          ${action("open-tool", "Functions", 'data-tool="functions"')}
        </div>
      </div>
      <nav class="learning-outline" aria-label="Chapters">
        <label class="chapter-picker">Chapter<select data-field="learning-chapter"></select></label>
        <label>Section<select data-field="learning-section"></select></label>
      </nav>
    </div>
    <div class="learning-layout">
      <nav class="chapter-list" aria-label="Chapter list"></nav>
      <div class="reader-scroll" tabindex="0" role="region" aria-label="Lesson content">
        <div class="learning-results">${learningResults(p, completed, favorites)}</div>
      </div>
    </div>
  </div>`;
}

const outlines = new WeakMap<HTMLElement, { chapter: HTMLElement; sections: HTMLElement[] }[]>();

function currentAt<T>(items: T[], element: (item: T) => HTMLElement, edge: number) {
  let low = 0, high = items.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (element(items[mid]).getBoundingClientRect().top <= edge) low = mid + 1;
    else high = mid;
  }
  return items[Math.max(0, low - 1)];
}
export function updateLearningOutline(body: HTMLElement, rebuild = false) {
  const chapterSelect = body.querySelector<HTMLSelectElement>('[data-field="learning-chapter"]')!;
  const sectionSelect = body.querySelector<HTMLSelectElement>('[data-field="learning-section"]')!;
  const index = body.querySelector<HTMLElement>(".chapter-list")!;
  const scroller = body.querySelector<HTMLElement>(".reader-scroll")!;
  if (rebuild || !outlines.has(body)) {
    const chapters = [...body.querySelectorAll<HTMLElement>("[data-reader-chapter]")];
    outlines.set(body, chapters.map(chapter => ({ chapter, sections: [...chapter.querySelectorAll<HTMLElement>("[data-reader-section]")] })));
    const groups = new Map<string, HTMLOptGroupElement>();
    for (const chapter of chapters) {
      const label = chapter.dataset.readerLevel!;
      let group = groups.get(label);
      if (!group) {
        group = document.createElement("optgroup");
        group.label = label;
        groups.set(label, group);
      }
      group.append(new Option(chapter.dataset.readerChapter, chapter.dataset.readerAnchor));
    }
    chapterSelect.replaceChildren(...groups.values());
    chapterSelect.disabled = chapters.length === 0;
    index.innerHTML = [...groups].map(([label, group]) => `<div class="chapter-group">
      <p>${esc(label)}</p>
      ${[...group.children].map(option => {
        const { text, value } = option as HTMLOptionElement;
        return action("reader-jump", esc(text), `data-subject="${esc(value)}"`);
      }).join("")}
    </div>`).join("");
  }
  const edge = scroller.getBoundingClientRect().top + 10;
  const activeChapter = currentAt(outlines.get(body)!, row => row.chapter, edge);
  const sections = activeChapter?.sections ?? [];
  const chapterId = activeChapter?.chapter.dataset.readerAnchor ?? "";
  if (chapterSelect.value !== chapterId) chapterSelect.value = chapterId;
  if (rebuild || sectionSelect.dataset.chapter !== chapterId) {
    sectionSelect.dataset.chapter = chapterId;
    sectionSelect.replaceChildren(...sections.map(section =>
      new Option(section.dataset.readerSection, section.dataset.readerAnchor)));
    sectionSelect.disabled = sections.length === 0;
    index.querySelector("[aria-current]")?.removeAttribute("aria-current");
    const active = index.querySelector<HTMLElement>(`[data-subject="${CSS.escape(chapterId)}"]`);
    if (active) {
      active.setAttribute("aria-current", "location");
      const bounds = index.getBoundingClientRect(), item = active.getBoundingClientRect();
      if (item.top < bounds.top) index.scrollTop += item.top - bounds.top;
      else if (item.bottom > bounds.bottom) index.scrollTop += item.bottom - bounds.bottom;
    }
  }
  const selected = currentAt(sections, row => row, edge)?.dataset.readerAnchor ?? "";
  if (sectionSelect.value !== selected) sectionSelect.value = selected;
}
