import { functions } from "../data/catalog";
import { lessons } from "../data/lessons";
import { sheets } from "../data/cheatsheets";
import { extensionCards } from "./extensions";

const favoriteIds = new Set([
  ...functions.map(f => `function:${f.id}`),
  ...extensionCards.map(f => `function:extension:${f.id}`),
  ...lessons.flatMap(l => l.steps.map((_, i) => `lesson:${l.id}:${i}`)),
  ...Object.entries(sheets).flatMap(([id, sheet]) =>
    sheet.groups.flatMap(g => g.entries.map(e => `sheet:${id}:${e.id}`))),
]);

export function normalizeFavorites(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === "string" && favoriteIds.has(id)))];
}

export function matchesQuery(query: string, ...text: string[]): boolean {
  const words = text.join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(term => words.includes(term));
}
