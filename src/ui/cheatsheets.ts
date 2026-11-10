import { exampleTrack, sheets, type SheetId } from "../data/cheatsheets";
import type { Panel } from "../lib/workspace";
import { action, esc } from "./views";

export const sheetFor = (p: Panel): SheetId => p.subject === "effects" ? "effects" : "track";

export function sheetEntries(id: SheetId, query = ""): string {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const groups = sheets[id].groups.map(group => {
    const entries = group.entries.filter(row => {
      const words = [group.title, row.title, row.code, row.explanation].join(" ").toLowerCase();
      return terms.every(term => words.includes(term));
    });
    if (!entries.length) return "";
    return `<section class="sheet-group"><h3>${esc(group.title)}</h3>${entries.map(row =>
      `<article class="sheet-entry"><h4>${esc(row.title)}</h4><pre><code>${esc(row.code)}</code></pre><p>${esc(row.explanation)}</p>${id === "effects" ?
        action("sheet-compare", "Load comparison", `data-effect="${row.id}" aria-label="Load comparison: ${esc(row.title)}"`) : ""}</article>`).join("")}</section>`;
  }).join("");
  return groups || "<p>No matching tools. Try a sound, a symbol, or a function name.</p>";
}

export function cheatSheetsView(p: Panel) {
  const id = sheetFor(p), sheet = sheets[id];
  const tab = (key: SheetId, name: string) => action("sheet-page", name, `data-sheet="${key}" ${key === id ? 'aria-current="page"' : ""}`);
  return `<div class="cheat-sheets"><nav class="sheet-nav" aria-label="Cheat sheets">${tab("track", "Track basics")}${tab("effects", "Effects")}</nav>
    <h2>${sheet.title}</h2><p>${sheet.intro}</p>
    ${id === "track" ? `<div class="sheet-track">${action("sheet-track", "Load example track")}<details><summary>Read track code</summary><pre><code>${esc(exampleTrack)}</code></pre></details></div>` : ""}
    <label>Find on this sheet<input data-field="sheet-search" type="search" value="${esc(p.query || "")}" placeholder="${id === "track" ? "e.g. rest, layer, or stack" : "e.g. echo, filter, or gain"}"></label>
    <div class="sheet-results">${sheetEntries(id, p.query)}</div>
    <div class="sheet-footer">${action("save-sheet", "Save sheet as Markdown")}<p>Strudel documentation</p>${sheet.sources.map(([title, url]) => `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(title)}</a>`).join(" · ")}</div></div>`;
}
