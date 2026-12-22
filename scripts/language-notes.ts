import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Build only. Read the locked AGPL packages, never a remote documentation snapshot.
// The text is displayed as plain text. A documented name alone never adds a callable.
export function languageNotes() {
  const notes: Record<string, { file: string; text: string; params: string[]; returns: string }> = Object.create(null);
  for (const dir of ["core", "mini", "tonal", "webaudio", "web"]) {
    const folder = join("node_modules", "@strudel", dir);
    for (const file of readdirSync(folder).filter(file => file.endsWith(".mjs")).sort()) {
      const source = readFileSync(join(folder, file), "utf8").replace(/\r\n?/g, "\n");
      for (const match of source.matchAll(/\/\*\*([\s\S]*?)\*\/\s*([^\n]*)/g)) {
        const comment = match[1].replace(/^\s*\* ?/gm, "").trim();
        const key = /(?:^|\n)@name\s+([\w$]+)/.exec(comment)?.[1] ??
          /^(?:export\s+)?(?:(?:async\s+)?function\s+|(?:const|let)\s+)?([\w$]+)\s*[(=]/.exec(match[2])?.[1];
        if (!key || key === "constructor") continue;
        const text = comment.split(/(?:^|\n)@\w/)[0].replace(/\s+/g, " ").trim().slice(0, 680);
        const params = [...comment.matchAll(/^@param[ \t]+(.+)/gm)].map(m => m[1].replace(/\{([^}]+)\}\s*(\S+)/, "$2 · $1 ·").replace(/ ·$/, ""));
        const returns = /^@returns?[ \t]+(.+)/m.exec(comment)?.[1] ?? "";
        if (!text && !params.length && !returns) continue;
        const fileRef = dir + "/" + file + "#" + source.slice(0, match.index).split("\n").length;
        const info = { file: fileRef, text, params, returns };
        notes[key] = info;
        for (const alias of comment.matchAll(/^@(?:alias|synonyms?)[ \t]+(.+)/gm)) {
          for (const name of alias[1].split(/[,\s]+/)) if (/^[\w$]+$/.test(name)) notes[name] = { ...info, text: key + " · " + text };
        }
      }
    }
  }
  return notes;
}
