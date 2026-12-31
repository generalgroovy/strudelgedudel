import { normalizeSong, type Song } from "./song";
import { normalizeLoop, type Loop } from "./loop";
import { normalizeRework, type Rework } from "./rework";
import { normalizeFavorites } from "./library";

export type Snapshot = { name: string; code: string; bpm?: number };
export type Draft = { code: string; bpm: number; loop: Loop; rework?: Rework };
export type Project = Draft & { song: Song; completed: string[]; snapshots: Snapshot[]; favorites: string[] };
export const PROJECT_STORAGE = "strudel-atlas-v1";
export const PROJECT_FILE_BYTES = 32 * 1024 * 1024;

export const tempo = (value: unknown) => Math.max(30, Math.min(240, Number(value) || 108));

export function readSnapshots(raw: unknown): Snapshot[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(s => typeof s?.name === "string" && typeof s.code === "string").slice(0, 8)
    .map(({ name, code, bpm }) => {
      // v0.17 stored a tempo call at the front. Preserve those bytes even for handwritten calls.
      const legacy = /^setcps\(([\d.]+) \/ 60 \/ 4\)\r?\n/.exec(code);
      const rate = typeof bpm === "number" ? bpm : legacy ? Number(legacy[1]) : undefined;
      return { name: name.slice(0, 120), code, ...(rate === undefined ? {} : { bpm: tempo(rate) }) };
    });
}

export function readProject(value: unknown): Project {
  const data = value as Partial<Record<keyof Project | "version", unknown>> | null;
  if (!data || typeof data.code !== "string" || (data.version !== undefined && data.version !== 1))
    throw new Error("Invalid project data.");
  return {
    code: data.code.replace(/\r\n?/g, "\n"),
    bpm: tempo(data.bpm),
    song: normalizeSong(data.song),
    loop: normalizeLoop(data.loop),
    rework: normalizeRework(data.rework),
    snapshots: readSnapshots(data.snapshots),
    completed: Array.isArray(data.completed) ? data.completed.filter(id => typeof id === "string").slice(0, 100) : [],
    favorites: normalizeFavorites(data.favorites),
  };
}

/** Keep a recovery export intact, even when it outgrows the import budget. */
export function exportProject(project: Project, limit = PROJECT_FILE_BYTES) {
  const document = { version: 1, ...project };
  const pretty = JSON.stringify(document, null, 2);
  if (new Blob([pretty]).size <= limit) return { text: pretty, oversized: false };
  const text = JSON.stringify(document);
  return { text, oversized: new Blob([text]).size > limit };
}

export function importProject(raw: string, favorites: string[]): Project {
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !data.song || typeof data.song !== "object" || Array.isArray(data.song))
    throw new Error("Choose a strudelgedudel project JSON export (version 1).");
  const project = readProject(data);
  if (data.favorites === undefined) project.favorites = [...favorites];
  return project;
}

/** Never silently replace a document we failed to read with initial defaults. */
export function openDocument<T>(storage: Pick<Storage, "getItem" | "setItem">, key: string, decode: (raw: unknown) => T) {
  let value: T | undefined, original: string | null = null, protectedData = false;
  try {
    original = storage.getItem(key);
    if (original !== null) value = decode(JSON.parse(original));
  } catch {
    protectedData = true;
  }
  return {
    value, protectedData, backup: protectedData ? original : null,
    write(next: unknown) {
      if (protectedData) return false;
      try { storage.setItem(key, JSON.stringify(next)); return true; }
      catch { return false; }
    },
  };
}
