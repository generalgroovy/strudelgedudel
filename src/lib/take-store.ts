import { readTake, type Take } from "./take";
import { checkPunch, type Punch } from "./take-comp";
import { PLAY_LIMIT } from "./audio";

export type SavedTake = { when: number; code: string; bpm: number; label?: string; region?: Punch };
export const TAKE_STORAGE = "strudelgedudel-takes-v1";
export const TAKE_SLOTS = 6;

/** Keep performances independent of project replacement. Do not repair or
 * overwrite unreadable storage, even if the user records a new performance. */
export function readTakes(storage: Pick<Storage, "getItem">): SavedTake[] {
  const text = storage.getItem(TAKE_STORAGE);
  if (text === null) return [];
  const all = JSON.parse(text);
  if (!Array.isArray(all) || all.length > TAKE_SLOTS || all.some(row =>
    !Number.isSafeInteger(row?.when) || row.when < 0 || !Number.isFinite(row.bpm) ||
    row.bpm < 30 || row.bpm > 240 || typeof row.code !== "string" ||
    row.code.length > PLAY_LIMIT || !readTake(row.code))) throw Error("Cannot read saved takes.");
  for (const row of all) {
    if (row.label !== undefined && (typeof row.label !== "string" || row.label.length > 64))
      throw Error("Check saved take names.");
    if (row.region !== undefined) checkPunch(row.region, readTake(row.code)!.take.length);
  }
  return all;
}

export function keepTake(storage: Pick<Storage, "getItem" | "setItem">, value: SavedTake) {
  if (value.code.length > PLAY_LIMIT || !readTake(value.code)) throw Error("Shorten the take before saving.");
  if (value.region) checkPunch(value.region, readTake(value.code)!.take.length);
  if (value.label !== undefined && (typeof value.label !== "string" || value.label.length > 64))
    throw Error("Use up to 64 characters.");
  const others = readTakes(storage).filter(item => item.when !== value.when);
  storage.setItem(TAKE_STORAGE, JSON.stringify([value, ...others].slice(0, TAKE_SLOTS)));
}

export function regionText({ from, to }: Punch) {
  return "In " + (from * 4 + 1) + " · Out " + (to * 4 + 1);
}

/** Alternatives can contribute events only. An unrelated song on the shelf
 * must never replace a source, run JavaScript or change the project's tempo. */
export function alternativesFor(current: SavedTake, draft: string, rows: SavedTake[]) {
  const saved = readTake(current.code);
  const choices: { label: string; take: Take }[] = [];
  if (!saved) return choices;
  const seen = new Set([JSON.stringify(saved.take)]);
  function add(code: string, label: string) {
    let candidate;
    try { candidate = readTake(code); } catch { return; }
    if (!saved || !candidate || candidate.source !== saved.source || candidate.take.length !== saved.take.length) return;
    const key = JSON.stringify(candidate.take);
    if (seen.has(key)) return;
    seen.add(key);
    choices.push({ label, take: candidate.take });
  }
  add(draft, "In Code");
  for (const row of rows) {
    const time = new Date(row.when).toLocaleTimeString();
    const name = row.label || (row.region ? regionText(row.region) : "Take");
    add(row.code, name + " · " + time);
  }
  return choices;
}
