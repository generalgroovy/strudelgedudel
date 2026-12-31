import { importProject, readProject, type Project } from "./project";

export const HISTORY_LIMIT = 40;
export const HISTORY_BYTES = 32 * 1024 * 1024;
const DB = "strudelgedudel-history", STORE = "revisions", INDEX = "index";
export const RECOVERY = "Unsaved recovery";

type Revision = { id: string; at: number; reason: string; title: string; bytes: number; bpm: number };
type Index = { enabled: boolean; rows: Revision[] };
type Capture = { entry: Revision; raw: string };

/** Freeze the project before a synchronous load can mutate the grid or replace the draft. */
export function capture(project: Project, reason: string): Capture {
  const clean = readProject(project);
  const raw = JSON.stringify({ version: 1, ...clean });
  const title = clean.code.trimStart().slice(0, 100).split("\n")[0].replace(/^\/\/\s*/, "") || "Blank draft";
  return {
    entry: { id: crypto.randomUUID(), at: Date.now(), reason, title, bytes: new Blob([raw]).size, bpm: clean.bpm },
    raw,
  };
}

export function readIndex(input: unknown): Index {
  if (input === undefined) return { enabled: true, rows: [] };
  const index = input as Index;
  if (typeof index?.enabled !== "boolean" || !Array.isArray(index.rows) || index.rows.length > HISTORY_LIMIT ||
      index.rows.some(item => !item || typeof item.id !== "string" || !item.id || item.id === INDEX ||
        typeof item.title !== "string" || typeof item.reason !== "string" || !Number.isSafeInteger(item.at) ||
        item.at < 0 || item.at > 8.64e15 || !Number.isFinite(item.bpm) ||
        !Number.isSafeInteger(item.bytes) || item.bytes <= 0 || item.bytes > HISTORY_BYTES) ||
      new Set(index.rows.map(item => item.id)).size !== index.rows.length)
    throw Error("History index is unreadable.");
  return index;
}

/** An explicit reset must also work when the index cannot be decoded. */
export function resetIndex(input: unknown): Index {
  const enabled = typeof input === "object" && input !== null && "enabled" in input && input.enabled === true;
  return { enabled, rows: [] };
}

/** Newest first. Reject an oversized write before evicting any earlier checkpoint. */
export function retain(rows: Revision[], entry: Revision) {
  if (entry.bytes > HISTORY_BYTES) throw Error("Project exceeds the history budget.");
  let used = entry.bytes;
  const keep = [entry];
  for (const row of rows) {
    used += row.bytes;
    if (keep.length === HISTORY_LIMIT || used > HISTORY_BYTES) break;
    keep.push(row);
  }
  return keep;
}

/** Reopening an older, saved draft must never bury a newer quota recovery. */
export function planWrite(index: Index, previous: unknown, snapshot?: Capture, startup = false) {
  if (!index.enabled) return { enabled: false, recovery: false };
  const latest = index.rows[0];
  if (latest && typeof previous !== "string") throw Error("Revision missing.");
  const recovery = latest?.reason === RECOVERY && previous !== snapshot?.raw;
  if (!snapshot || (startup && recovery) || previous === snapshot.raw)
    return { enabled: true, recovery };
  return { enabled: true, recovery: false, rows: retain(index.rows, snapshot.entry) };
}

function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    let blocked = false;
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => blocked ? open.result.close() : resolve(open.result);
    open.onerror = () => reject(open.error);
    open.onblocked = () => { blocked = true; reject(Error("History is busy.")); };
  });
}

// Keep only metadata in the index. Browsing history reads one full project at a time.
// The index, the new revision and any evictions must commit or roll back together.
async function transaction<T>(
  mode: IDBTransactionMode, work: (table: IDBObjectStore, index: Index) => Promise<T> | T, decode = readIndex,
) {
  const db = await connect();
  try {
    const tx = db.transaction(STORE, mode);
    const table = tx.objectStore(STORE);
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error("History write aborted."));
    });
    try {
      const index = decode(await request(table.get(INDEX)));
      const result = await work(table, index);
      await complete;
      return result;
    } catch (error) {
      try { tx.abort(); } catch { /* The browser may have already aborted the transaction. */ }
      await complete.catch(() => {});
      throw error;
    }
  } finally { db.close(); }
}

export const archive = {
  list: () => transaction("readonly", (_, index) => index),
  read: (id: string) => transaction("readonly", async (table, index) => {
    if (!index.rows.some(item => item.id === id)) throw Error("Revision missing.");
    return importProject(await request(table.get(id)), []);
  }),
  enable: (enabled: boolean) => transaction("readwrite", (table, index) => {
    table.put({ enabled, rows: index.rows }, INDEX);
  }),
  clear: () => transaction("readwrite", (table, index) => {
    table.clear();
    table.put(index, INDEX);
    return index.enabled;
  }, resetIndex),
  write: (snapshot: Capture | undefined, startup = false) => transaction("readwrite", async (table, index) => {
    const latest = index.rows[0];
    const previous = index.enabled && latest ? await request(table.get(latest.id)) : undefined;
    const plan = planWrite(index, previous, snapshot, startup);
    if (snapshot && plan.rows) {
      table.add(snapshot.raw, snapshot.entry.id);
      for (const old of index.rows.slice(plan.rows.length - 1)) table.delete(old.id);
      table.put({ enabled: true, rows: plan.rows }, INDEX);
    }
    return plan;
  }),
};

/** Idle saves coalesce typing. A separate deadline still captures uninterrupted editing. */
export function createSchedule(flush: () => void) {
  let idle: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    clearTimeout(idle);
    clearTimeout(deadline);
    idle = deadline = undefined;
  }
  function run() {
    if (!idle) return;
    cancel();
    flush();
  }
  return {
    cancel, run,
    change(urgent: boolean) {
      clearTimeout(idle);
      idle = setTimeout(run, urgent ? 500 : 3000);
      deadline ??= setTimeout(run, urgent ? 5000 : 30000);
    },
  };
}
