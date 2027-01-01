import { readTake } from "./take";
import { PLAY_LIMIT } from "./audio";

export type SavedTake = { when: number; code: string; bpm: number };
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
  return all;
}

export function keepTake(storage: Pick<Storage, "getItem" | "setItem">, value: SavedTake) {
  if (value.code.length > PLAY_LIMIT || !readTake(value.code)) throw Error("Shorten the take before saving.");
  const others = readTakes(storage).filter(item => item.when !== value.when);
  storage.setItem(TAKE_STORAGE, JSON.stringify([value, ...others].slice(0, TAKE_SLOTS)));
}
