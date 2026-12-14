import { sheets, type SheetId } from "../data/cheatsheets";
import { matchesQuery } from "../lib/library";
import { action, esc, favoriteButton } from "./views";

export function sheetEntries(id: SheetId, query = "", favorites: string[] = [], favoritesOnly = false): string {
  const groups = sheets[id].groups.map((group, index) => {
    const entries = group.entries.filter(row => {
      return (!favoritesOnly || favorites.includes(`sheet:${id}:${row.id}`)) &&
        matchesQuery(query, sheets[id].title, group.title, row.title, row.code, row.explanation);
    });
    if (!entries.length) return "";
    return `<section class="sheet-group" data-reader-anchor="sheet:${id}:group-${index}" data-reader-section="${esc(group.title)}" tabindex="-1"><h3>${esc(group.title)}</h3>${entries.map(row =>
      `<article class="sheet-entry" data-reader-anchor="sheet:${id}:${row.id}" tabindex="-1"><div class="row-heading"><h4>${esc(row.title)}</h4>${favoriteButton(`sheet:${id}:${row.id}`, row.title, favorites)}</div><pre><code>${esc(row.code)}</code></pre><p>${esc(row.explanation)}</p>${id === "effects" ?
        action("sheet-compare", "Load example", `data-effect="${row.id}" aria-label="Load example for ${esc(row.title)}"`) : ""}</article>`).join("")}</section>`;
  }).join("");
  return groups;
}
