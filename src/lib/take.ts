import { knobs } from "./part-controls";

export type TakeControl = Exclude<keyof typeof knobs, "fast" | "slow">;
export const takeKeys = Object.keys(knobs).filter(k => k !== "fast" && k !== "slow") as TakeControl[];
export type TakeLane = { id: string; label: string };
export type TakeSection = { start: number; bars: number; name: string };
export type TakeMix = { mute: string[]; solo: string[] };
export type Gesture = { type: "control"; id: string; key: TakeControl; value: number | null };
export type TakeChange = Gesture | ({ type: "mix" } & TakeMix);
export type TakeEvent = { at: number } & (TakeChange | { type: "section"; start: number; name: string });
export type Take = { length: number; events: TakeEvent[] };

export const MAX_POINTS = 4096;
export const MAX_BARS = 512;
export const tick = (cycle: number) => Math.round(cycle * 64) / 64;
export const pointKey = (e: TakeEvent) => e.type === "control" ? e.id + ":" + e.key : e.type;

function checkedText(value: string) {
  if (typeof value !== "string" || !value || value.length > 512) throw Error("Check the part or section name.");
  return value;
}
function list(ids: string[]) {
  if (!Array.isArray(ids) || ids.length > 2048) throw Error("Check the mix.");
  return [...new Set(ids.map(checkedText))];
}
function number(value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) throw Error("Use a value from " + min + " to " + max + ".");
  return value;
}
export function normalizePoint(event: TakeEvent): TakeEvent {
  const at = tick(number(event.at, 0, MAX_BARS));
  if (event.type === "section")
    return { type: "section", at, name: checkedText(event.name), start: tick(number(event.start, 0, 10000000)) };
  if (event.type === "mix") {
    const mute = list(event.mute), solo = list(event.solo);
    if (solo.some(id => mute.includes(id))) throw Error("A part cannot be both muted and soloed.");
    return { type: "mix", at, mute, solo };
  }
  if (event.type !== "control" || !takeKeys.includes(event.key)) throw Error("Unknown take control.");
  const { key, value } = event;
  const [, min, max] = knobs[key];
  return { type: "control", at, key, id: checkedText(event.id), value: value === null ? null : number(value, min, max) };
}

/** One state per destination per tick. The last point wins, including a deliberate reset. */
export function normalizeTake(take: Take): Take {
  const length = tick(number(take.length, 1 / 64, MAX_BARS));
  if (!Array.isArray(take.events) || take.events.length > MAX_POINTS) throw Error("Use up to 4096 changes.");
  const points = new Map<string, TakeEvent>();
  for (const raw of take.events) {
    const event = normalizePoint(raw);
    if (event.at >= length) throw Error("Move changes inside the take or extend its length.");
    points.set(event.at + "/" + pointKey(event), event);
  }
  return { length, events: [...points.values()].sort((a, b) => a.at - b.at) };
}

// Human-editable, one-based beat positions. A comment table leaves original lane offsets intact.
// Line terminators in user-supplied names must never break out of a source comment.
export const TAKE_MARK = "// @take ";
const END = "// @end-take";
// Sync leaves setcps() expressions in the original draft intact. Its attached
// take follows project BPM, including in an offline render and after a reload.
const PROJECT_TEMPO = "// @project-tempo\n";
export function attachTake(source: string, value: Take, projectTempo = false) {
  const { length, events } = normalizeTake(value);
  const rows = events.map(e => {
    const beat = 1 + e.at * 4;
    const row = e.type === "section" ? [beat, "section", 1 + e.start * 4, e.name] :
      e.type === "mix" ? [beat, "mix", e.mute, e.solo] : [beat, e.key, e.id, e.value];
    return "// " + JSON.stringify(row).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
  });
  return source + "\n\n" + (projectTempo ? PROJECT_TEMPO : "") + [TAKE_MARK + length * 4 + " beats", ...rows, END].join("\n");
}

function rowEvent(line: string): TakeEvent {
  if (!line.startsWith("// ")) throw Error();
  const row = JSON.parse(line.slice(3));
  if (!Array.isArray(row) || row.length !== 4 || !Number.isFinite(row[0])) throw Error();
  const [beat, type, a, b] = row, at = (beat - 1) / 4;
  if (type === "section" && Number.isFinite(a)) return { type, at, start: (a - 1) / 4, name: b };
  if (type === "mix") return { type, at, mute: a, solo: b };
  return { type: "control", at, key: type, id: a, value: b };
}

/** A complete reserved table is required. Never run, interpolate or eval its contents. */
export function readTake(code: string): { source: string; take: Take; projectTempo?: boolean } | undefined {
  if (!code.includes(TAKE_MARK)) return;
  code = code.replace(/\r\n?/g, "\n");
  const match = /^\/\/ @take ([\d.]+) beats[ \t]*$/m.exec(code);
  if (!match) {
    if (/^\/\/ @take /m.test(code) && code.includes("\n" + END)) throw Error("Check the @take length in beats.");
    return;
  }
  const start = match.index, rows = start + match[0].length;
  const end = code.indexOf("\n" + END, rows);
  try {
    if (end < 0 || !/^\s*$/.test(code.slice(end + 1 + END.length)) || code.indexOf("\n" + TAKE_MARK, rows) !== -1)
      throw Error();
    const text = code.slice(rows + 1, end);
    const take = normalizeTake({ length: Number(match[1]) / 4, events: text ? text.split("\n").map(rowEvent) : [] });
    const head = code.slice(0, start);
    if (head.endsWith("\n\n" + PROJECT_TEMPO))
      return { source: head.slice(0, -PROJECT_TEMPO.length - 2), take, projectTempo: true };
    return { source: head.replace(/\n\n$/, ""), take };
  } catch {
    throw Error("Check the @take rows and keep the take at the end of Code.");
  }
}

/** Display order follows the recorded beats, independently of source offsets. */
export function takeSections(take: Take): TakeSection[] {
  const starts = take.events.filter(e => e.type === "section");
  if (!starts.length || starts[0].at !== 0)
    starts.unshift({ type: "section", name: "Start", at: 0, start: 0 });
  return starts.map((e, i) => ({ name: e.name, start: e.at, bars: (starts[i + 1]?.at ?? take.length) - e.at }));
}

export function takeLanesMatch(take: Take, lanes: TakeLane[]) {
  const ids = new Set(lanes.map(lane => lane.id));
  return take.events.every(e => e.type === "section" || (e.type === "control"
    ? ids.has(e.id) : e.mute.every(id => ids.has(id)) && e.solo.every(id => ids.has(id))));
}
