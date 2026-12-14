import { lessonLevels, lessons } from "../data/lessons";
import { exampleTrack, sheets, type SheetId } from "../data/cheatsheets";
import { matchesQuery } from "../lib/library";
import type { Panel } from "../lib/workspace";
import { sheetEntries } from "./cheatsheets";
import { action, esc, favoriteButton } from "./views";

export function learningResults(p: Panel, completed: string[], favorites: string[]): string {
  const chapters: { id: string; title: string; level: string; body: string }[] = [];
  for (const id of ["track", "effects"] as SheetId[]) {
    const entries = sheetEntries(id, p.query, favorites, p.favoritesOnly);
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
      return [`<article class="lesson-step" data-reader-anchor="${esc(subject)}" data-reader-section="${esc(step.title)}" tabindex="-1">
        <div class="row-heading"><h3>${esc(step.title)}</h3>${favoriteButton(key, step.title, favorites)}</div>
        <p>${esc(step.body)}</p><pre class="example"><code>${esc(step.code)}</code></pre>
        <p class="exercise"><strong>Try</strong> ${esc(step.task)}</p>
        <div class="actions">${action("load-lesson", "Load code", `data-subject="${esc(subject)}"`)}
        ${action("load-lesson", "Load &amp; play", `data-subject="${esc(subject)}" data-play="true"`)}</div></article>`];
    }).join("");
    const notes = p.favoritesOnly ? "" : (lesson.reading ?? []).map((step, i) => matches(step) ?
      `<article class="lesson-step reading-step" data-reader-anchor="${lesson.id}:reading-${i}" data-reader-section="${esc(step.title)}" tabindex="-1">
        <h3>${esc(step.title)}</h3><p>${esc(step.body)}</p><pre class="example"><code>${esc(step.code)}</code></pre>
        <p class="exercise"><strong>Try</strong> ${esc(step.task)}</p>
        <a href="https://strudel.cc/" target="_blank" rel="noreferrer">Open official REPL ↗</a>
      </article>` : "").join("");
    if (!steps && !notes) continue;
    const sources = lesson.sources?.map(([label, url]) =>
      `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(label)} ↗</a>`).join("") ?? "";
    chapters.push({ id: lesson.id, title: lesson.title, level,
      body: `<p class="help">${esc(lesson.subtitle)}</p>${steps}${notes}<div class="sheet-footer">
        ${action("lesson-complete", completed.includes(lesson.id) ? "Completed" : "Mark complete",
          `data-subject="${lesson.id}" aria-pressed="${completed.includes(lesson.id)}"`)}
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
  return `<div class="reader-controls">
    <div class="learning-search-row">
      <label>Search learning<input type="search" data-field="learning-search" value="${esc(p.query || "")}" placeholder="Topic, code or effect"></label>
      <div class="reader-tabs">
        ${action("reader-filter", "All", `data-favorites="false" aria-pressed="${!p.favoritesOnly}"`)}
        ${action("reader-filter", "Favorites", `data-favorites="true" aria-pressed="${!!p.favoritesOnly}"`)}
        ${action("open-tool", "Functions", 'data-tool="functions"')}
      </div>
    </div>
    <nav class="learning-outline" aria-label="Chapters">
      <label>Chapter<select data-field="learning-chapter"></select></label>
      <label>Section<select data-field="learning-section"></select></label>
    </nav>
    </div><div class="learning-results">${learningResults(p, completed, favorites)}</div>`;
}

export function updateLearningOutline(body: HTMLElement, rebuild = false) {
  const chapterSelect = body.querySelector<HTMLSelectElement>('[data-field="learning-chapter"]')!;
  const sectionSelect = body.querySelector<HTMLSelectElement>('[data-field="learning-section"]')!;
  const chapters = [...body.querySelectorAll<HTMLElement>("[data-reader-chapter]")];
  if (rebuild) {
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
  }
  const controls = body.querySelector(".reader-controls")!;
  const edge = controls.getBoundingClientRect().bottom + 4;
  const chapter = chapters.filter(item => item.getBoundingClientRect().top <= edge).at(-1) ?? chapters[0];
  const sections = chapter ? [...chapter.querySelectorAll<HTMLElement>("[data-reader-section]")] : [];
  const chapterId = chapter?.dataset.readerAnchor ?? "";
  chapterSelect.value = chapterId;
  if (rebuild || sectionSelect.dataset.chapter !== chapterId) {
    sectionSelect.dataset.chapter = chapterId;
    sectionSelect.replaceChildren(...sections.map(section =>
      new Option(section.dataset.readerSection, section.dataset.readerAnchor)));
    sectionSelect.disabled = sections.length === 0;
  }
  const section = sections.filter(item => item.getBoundingClientRect().top <= edge).at(-1) ?? sections[0];
  sectionSelect.value = section?.dataset.readerAnchor ?? "";
}
