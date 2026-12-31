/** Portable song records. Importing or selecting a record never evaluates its code. */
import { compileLoop, normalizeLoop, type Loop } from "./loop";
export const REGISTRY_FORMAT = "strudel-atlas-registry";
export const REGISTRY_STORAGE = "strudel-atlas-registry-v1";
export const REGISTRY_LIMITS = { songs: 32, code: 60000, file: 32 * 1024 * 1024 };
export const SONG_KINDS = ["original", "reinterpretation", "public-domain", "exercise"] as const;
export type SongRecord = {
  id: string;
  title: string;
  artist: string;
  kind: (typeof SONG_KINDS)[number];
  bpm: number;
  key: string;
  meter: string;
  summary: string;
  notes: string;
  tags: string[];
  code: string;
  loop?: Loop;
  sources: { title: string; url: string; note: string }[];
  sections: { name: string; cycles: number; notes: string }[];
  parts: { id: string; name: string }[];
  createdAt: string;
  updatedAt: string;
};
const text = (value: unknown, limit: number, fallback = "") =>
  typeof value === "string" ? value.trim().slice(0, limit) || fallback : fallback;
const list = (value: unknown): any[] => Array.isArray(value) ? value : [];
const bounded = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
export function safeSourceUrl(value: unknown) {
  try {
    const url = new URL(text(value, 2000));
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}
export const newSongId = () => `song-${crypto.randomUUID()}`;
export function normalizeRecord(value: unknown, fallbackId = newSongId()): SongRecord {
  const v = value && typeof value === "object" ? value as Record<string, any> : {};
  if (typeof v.code !== "string" || !v.code.trim() || v.code.length > REGISTRY_LIMITS.code)
    throw new Error("Each song needs non-empty Strudel code of at most 60,000 characters.");
  const validDate = (date: unknown) => typeof date === "string" && Number.isFinite(Date.parse(date))
    ? new Date(date).toISOString() : "";
  const partIds = new Set<string>();
  const record: SongRecord = {
    id: typeof v.id === "string" && /^[a-z][a-z0-9-]{0,79}$/.test(v.id) ? v.id : fallbackId,
    title: text(v.title, 120, "Untitled song"),
    artist: text(v.artist, 120),
    kind: SONG_KINDS.includes(v.kind) ? v.kind : "original",
    bpm: bounded(v.bpm, 30, 240, 108),
    key: text(v.key, 60), meter: text(v.meter, 30, "4/4"),
    summary: text(v.summary, 600), notes: typeof v.notes === "string" ? v.notes.slice(0, 8000) : "",
    tags: [...new Set(list(v.tags).filter((tag) => typeof tag === "string").map((tag) => text(tag, 40)).filter(Boolean))].slice(0, 12),
    code: v.code,
    sources: list(v.sources).slice(0, 12).flatMap((source) => {
      const url = safeSourceUrl(source?.url);
      return url ? [{ title: text(source.title, 160, "Source"), url, note: text(source.note, 800) }] : [];
    }),
    sections: list(v.sections).slice(0, 32).filter((section) => section && typeof section === "object").map((section, i) => ({
      name: text(section.name, 120, `Section ${i + 1}`),
      cycles: Math.round(bounded(section.cycles, 1, 256, 4)),
      notes: text(section.notes, 600),
    })),
    parts: list(v.parts).slice(0, 16).flatMap((part) => {
      if (!part || typeof part.id !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(part.id) || part.id === "all" || partIds.has(part.id)) return [];
      partIds.add(part.id);
      return [{ id: part.id, name: text(part.name, 120, part.id) }];
    }),
    createdAt: validDate(v.createdAt), updatedAt: validDate(v.updatedAt),
  };
  if (v.loop && typeof v.loop === "object" && Number.isInteger(record.bpm)) {
    const loop = normalizeLoop(v.loop);
    if (compileLoop(loop) === record.code.replace(/\r\n?/g, "\n"))
      record.loop = { ...loop, bpm: record.bpm, title: record.title.slice(0, 80) };
  }
  return record;
}
export function registryDocument(songs: SongRecord[]) {
  return { format: REGISTRY_FORMAT, version: 1, songs };
}
/** Validate the entire import before the caller writes anything. Never truncate song code. */
export function parseRegistry(value: unknown): SongRecord[] {
  const v = value as Record<string, unknown> | null;
  if (!v || v.format !== REGISTRY_FORMAT || v.version !== 1 || !Array.isArray(v.songs))
    throw new Error("Choose a strudelgedudel song registry JSON export (version 1).");
  if (v.songs.length > REGISTRY_LIMITS.songs) throw new Error("A registry supports up to 32 saved songs.");
  return v.songs.map((entry) => normalizeRecord(entry));
}
/** Imports append copies on ID collisions, preserving existing songs and bundled entries. */
export function mergeRegistry(existing: SongRecord[], incoming: SongRecord[], reserved: string[] = []): SongRecord[] {
  if (existing.length + incoming.length > REGISTRY_LIMITS.songs)
    throw new Error("Import would exceed 32 saved songs. Export and remove songs before importing more.");
  const ids = new Set([...reserved, ...existing.map((s) => s.id)]);
  return [...existing, ...incoming.map((entry) => {
    const copy = normalizeRecord(entry);
    if (ids.has(copy.id)) copy.id = newSongId();
    ids.add(copy.id);
    return copy;
  })];
}
export function searchSongs(songs: SongRecord[], query = "") {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return songs.filter((s) => {
    const haystack = [s.title, s.artist, s.kind, s.key, s.summary, ...s.tags].join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}
export function sectionTimeline(song: SongRecord) {
  let cycle = 0;
  return song.sections.map((section, index) => {
    const result = { ...section, index, startCycle: cycle, startSeconds: cycle * 240 / song.bpm };
    cycle += section.cycles;
    return { ...result, endSeconds: cycle * 240 / song.bpm };
  });
}
const sectionMarker = /^const SECTION = -?\d+; \/\/ @atlas-section$/m;
const partMarker = /^const PART = '[a-z0-9-]+'; \/\/ @atlas-part$/m;
export const supportsStudy = (song: SongRecord) => sectionMarker.test(song.code) && partMarker.test(song.code);
export function studySource(song: SongRecord, section = -1, part = "all") {
  if (!supportsStudy(song)) throw new Error("This song does not declare section and part controls.");
  if (!Number.isInteger(section) || section < -1 || section >= song.sections.length)
    throw new Error("Choose an available section.");
  if (part !== "all" && !song.parts.some((p) => p.id === part)) throw new Error("Choose an available part.");
  return song.code.replace(sectionMarker, `const SECTION = ${section}; // @atlas-section`)
    .replace(partMarker, `const PART = '${part}'; // @atlas-part`);
}
/** Strudel's fragment encoding; UTF-8 preserves names and comments on export. */
export function officialSongUrl(source: string) {
  let binary = "";
  for (const byte of new TextEncoder().encode(source)) binary += String.fromCharCode(byte);
  return `https://strudel.cc/#${encodeURIComponent(btoa(binary))}`;
}
export function songFragment(id: string) { return `#song=${encodeURIComponent(id)}`; }
export function songIdFromFragment(hash: string) {
  const id = new URLSearchParams(hash.replace(/^#/, "")).get("song");
  return id && /^[a-z][a-z0-9-]{0,79}$/.test(id) ? id : undefined;
}
