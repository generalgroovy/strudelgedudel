export type RuntimeEntry = {
  name: string;
  global?: string;
  member?: string;
  control?: boolean;
  canonical?: string;
  origin?: "REPL" | "Studio";
};

// Read descriptors without executing any getters (some operators and track
// selectors are getters). Only these plain labels cross the audio boundary.
export function runtimeIndex(scope: object, prototype: object, isControl: (name: string) => boolean,
  controlName: (name: string) => string = name => name) {
  const entries = new Map<string, RuntimeEntry>();
  function add(name: string, side: "member" | "global", kind: string, origin?: RuntimeEntry["origin"]) {
    if (name === "constructor" || !/^[a-zA-Z_$][\w$]*$/.test(name)) return;
    const entry = entries.get(name) ?? { name };
    entry[side] = kind;
    if (origin) entry.origin = origin;
    if (isControl(name)) {
      entry.control = true;
      entry.canonical = controlName(name);
    }
    entries.set(name, entry);
  }
  for (const [side, object] of [["global", scope], ["member", prototype]] as const) {
    for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(object))) {
      const kind = descriptor.get ? "getter" : typeof descriptor.value === "function" ? "function" : "value";
      add(name, side, kind);
    }
  }
  // core/repl.mjs injects these inside evaluate. Don't evaluate code to discover them.
  for (const name of ["all", "each", "hush", "cpm", "setCps", "setcps", "setCpm", "setcpm", "compileKabel"])
    add(name, "global", "function", "REPL");
  for (const name of ["cpm", "p", "q"]) add(name, "member", "function", "REPL");
  for (let i = 1; i <= 9; i++) {
    for (const prefix of ["d", "p"]) add(prefix + i, "member", "getter", "REPL");
    add("q" + i, "member", "value", "REPL");
  }
  for (const name of ["atlasScene", "atlasArrange", "atlasEuclid", "atlasGhost", "atlasDust"]) {
    add(name, "global", "function", "Studio");
    if (name !== "atlasScene" && name !== "atlasArrange") add(name, "member", "function", "Studio");
  }
  return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}
