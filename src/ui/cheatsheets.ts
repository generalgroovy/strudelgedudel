import { sheets, type SheetId } from "../data/cheatsheets";
import { matchesQuery } from "../lib/library";
import { action, esc, favoriteButton, notesButton, referenceActions } from "./views";

export function sheetEntries(paneId: string, id: SheetId, query = "", favorites: string[] = [], favoritesOnly = false): string {
  const groups = sheets[id].groups.map((group, index) => {
    const entries = group.entries.filter(row => {
      return (!favoritesOnly || favorites.includes(`sheet:${id}:${row.id}`)) &&
        matchesQuery(query, sheets[id].title, group.title, row.title, row.code, row.explanation);
    });
    if (!entries.length) return "";
    return `<section class="sheet-group" data-reader-anchor="sheet:${id}:group-${index}" data-reader-section="${esc(group.title)}" tabindex="-1"><h3>${esc(group.title)}</h3>${entries.map(row => {
      const notesId = `${paneId}-sheet-${id}-${row.id}`;
      return `<article class="sheet-entry reference-row" data-reader-anchor="sheet:${id}:${row.id}" tabindex="-1">
        <div class="reference-copy"><div class="reference-heading">${notesButton(notesId, row.title)}<h4>${esc(row.title)}</h4></div>
          <pre><code>${esc(row.code)}</code></pre><div id="${esc(notesId)}" class="reference-notes" hidden><p>${esc(row.explanation)}</p></div></div>
        ${referenceActions(row.title, favoriteButton(`sheet:${id}:${row.id}`, row.title, favorites) +
          (id === "effects" ? action("preview-effect", "Preview", `data-effect="${row.id}" title="Compare dry and processed bars" aria-pressed="false"`) +
            action("sheet-compare", "Load", `data-effect="${row.id}" aria-label="Load example for ${esc(row.title)}" title="Load effect example"`) : ""))}
      </article>`;
    }).join("")}</section>`;
  }).join("");
  return groups;
}
