import { lessons } from "../data/lessons";
import { exampleTrack, sheets, type SheetId } from "../data/cheatsheets";
import { matchesQuery } from "../lib/library";
import type { Panel } from "../lib/workspace";
import { sheetEntries } from "./cheatsheets";
import { action, esc, favoriteButton } from "./views";

export function learningResults(p: Panel, completed: string[], favorites: string[]): string {
  const chapters: { id: string; title: string; body: string }[] = [];
  for (const id of ["track", "effects"] as SheetId[]) {
    const entries = sheetEntries(id, p.query, favorites, p.favoritesOnly);
    if (!entries) continue;
    const sheet = sheets[id];
    chapters.push({
      id: `sheet:${id}`,
      title: id === "track" ? "Track basics" : "Effects",
      body: `<p>${esc(sheet.intro)}</p>${id === "track" ?
        `<pre class="example"><code>${esc(exampleTrack)}</code></pre>${action("sheet-track", "Load example track")}` : ""}
        ${entries}<div class="sheet-footer">${action("save-sheet", "Download guide", `data-sheet="${id}"`)}
        ${sheet.sources.map(([title, url]) => `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(title)} ↗</a>`).join(" ")}</div>`,
    });
  }
  for (const lesson of lessons) {
    const steps = lesson.steps.flatMap((step, i) => {
      const subject = `${lesson.id}:${i}`, key = `lesson:${subject}`;
      if ((p.favoritesOnly && !favorites.includes(key)) ||
        !matchesQuery(p.query || "", lesson.title, step.title, step.body, step.code, step.task)) return [];
      return [`<article class="lesson-step" data-reader-anchor="${esc(subject)}" tabindex="-1">
        <div class="row-heading"><h3>${esc(step.title)}</h3>${favoriteButton(key, step.title, favorites)}</div>
        <p>${esc(step.body)}</p><pre class="example"><code>${esc(step.code)}</code></pre>
        <p class="exercise"><strong>Try</strong> ${esc(step.task)}</p>
        <div class="actions">${action("load-lesson", "Load code", `data-subject="${esc(subject)}"`)}
        ${action("open-beside", "Open beside", `data-view="lessons" data-subject="${esc(subject)}"`)}</div></article>`];
    }).join("");
    if (!steps) continue;
    chapters.push({ id: lesson.id, title: lesson.title, body: steps +
      action("lesson-complete", completed.includes(lesson.id) ? "Completed" : "Mark complete",
        `data-subject="${lesson.id}" aria-pressed="${completed.includes(lesson.id)}"`) });
  }
  if (!chapters.length) return `<p role="status">${p.favoritesOnly ? "No favorites match. Star an item in All." : "No matches."}</p>`;
  return `<nav class="chapter-index" aria-label="Chapters" data-reader-anchor="index" tabindex="-1">
    ${chapters.map(c => action("reader-jump", esc(c.title), `data-subject="${c.id}"`)).join("")}</nav>
    ${chapters.map(c => `<section class="reader-chapter cheat-sheets" data-reader-anchor="${c.id}" tabindex="-1">
      <h2>${esc(c.title)}</h2>${c.body}</section>`).join("")}`;
}

export function learningView(p: Panel, completed: string[], favorites: string[]): string {
  return `<div class="reader-controls">
    <label>Search learning<input type="search" data-field="learning-search" value="${esc(p.query || "")}" placeholder="Topic, code or effect"></label>
    <div class="reader-tabs">${action("reader-jump", "Chapters", 'data-subject="index"')}
      ${action("reader-filter", "All", `data-favorites="false" aria-pressed="${!p.favoritesOnly}"`)}
      ${action("reader-filter", "Favorites", `data-favorites="true" aria-pressed="${!!p.favoritesOnly}"`)}</div>
    ${action("open-tool", "Functions", 'data-tool="functions" class="reader-reference"')}
    </div><div class="learning-results">${learningResults(p, completed, favorites)}</div>`;
}
