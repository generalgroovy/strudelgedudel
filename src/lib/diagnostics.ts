import { tokenizer, type Token } from "acorn";

export interface CompileProblem {
  message: string;
  detail?: string;
  range?: { from: number; to: number };
}
type MiniParser = (quoted: string) => unknown;
type SourceToken = Token & { value?: unknown };
const pair: Record<string, string> = { "(": ")", "[": "]", "{": "}", "<": ">", "${": "}" };

function tokens(source: string): SourceToken[] {
  const found: SourceToken[] = [];
  try {
    for (const token of tokenizer(source, { ecmaVersion: 2022, locations: true })) found.push(token);
  } catch { /* A lexical error can leave a valid prefix. */ }
  return found;
}

type Opening = { text: string; at: number };
function updateGroups(stack: Opening[], value: string, at: number) {
  if (Object.hasOwn(pair, value)) stack.push({ text: value, at });
  else if (stack.length && pair[stack.at(-1)!.text] === value) stack.pop();
}
function missing(open: Opening, detail: string): CompileProblem {
  return { message: `Add ${pair[open.text]} to close this ${open.text}.`, detail, range: { from: open.at, to: open.at + open.text.length } };
}
function lineRange(source: string, number: number) {
  if (!Number.isSafeInteger(number) || number < 1) return undefined;
  const lines = source.split("\n");
  if (number > lines.length) return undefined;
  const start = lines.slice(0, number - 1).reduce((sum, line) => sum + line.length + 1, 0);
  const line = lines[number - 1];
  return { from: start + line.length - line.trimStart().length, to: start + line.length };
}

function miniProblem(source: string, sourceLine: number, detail: string, list: SourceToken[], parseMini: MiniParser): CompileProblem {
  const fallback = { message: "Check the brackets and values in this pattern.", detail, range: lineRange(source, sourceLine) };
  for (const token of list) {
    if (!token.loc || token.loc.start.line > sourceLine || token.loc.end.line < sourceLine) continue;
    const template = token.type.label === "template";
    if (!template && (token.type.label !== "string" || source[token.start] !== '"')) continue;
    const origin = token.start - (template ? 1 : 0);
    const literal = template ? source.slice(token.start, token.end) : token.value;
    if (typeof literal !== "string") continue;
    const quoted = '"' + literal + '"';
    try { parseMini(quoted); } catch (e) {
      const error = e as { message?: string; location?: { start: { offset: number }; end: { offset: number } } };
      if (error.message !== detail || !error.location) continue;
      const { start, end } = error.location;
      // Escapes can change the length of a JavaScript string before mini sees it.
      if (!template && source.slice(token.start + 1, token.end - 1) !== literal)
        return { ...fallback, range: { from: token.start, to: token.end } };
      if (start.offset >= quoted.length - 1) {
        const groups: Opening[] = [];
        for (let i = 1; i < quoted.length - 1; i++) updateGroups(groups, quoted[i], origin + i);
        if (groups.length) return missing(groups.at(-1)!, detail);
      }
      const from = Math.max(0, Math.min(source.length, origin + start.offset));
      const to = Math.max(from, Math.min(source.length, origin + Math.max(start.offset + 1, end.offset)));
      return { ...fallback, range: { from, to } };
    }
  }
  return fallback;
}

/** Translate a failing evaluation into UTF-16 offsets in the draft, excluding the studio prelude. */
export function compileProblem(error: unknown, source: string, prefix: string, parseMini: MiniParser): CompileProblem {
  const raw = error && typeof error === "object" ? error as { message?: unknown; pos?: number; loc?: { line: number; column: number } } : {};
  const message = typeof raw.message === "string" ? raw.message : String(error);
  const prefixLines = prefix.split("\n").length - 1;
  const list = tokens(source);
  const mini = /^\[mini\] parse error at line (\d+): ([\s\S]+)$/.exec(message);
  if (mini) return miniProblem(source, Number(mini[1]) - prefixLines, mini[2], list, parseMini);

  const plain = message.replace(/ \(\d+:\d+\)$/, "");
  const pos = typeof raw.pos === "number" ? raw.pos - prefix.length : undefined;
  if (pos !== undefined && Number.isInteger(pos) && pos >= 0 && pos <= source.length) {
    if (pos === source.length) {
      const groups: Opening[] = [];
      for (const token of list) {
        const label = token.type.label;
        if (label === "<" || label === ">") continue; // JS comparisons do not open scopes.
        updateGroups(groups, label, token.start);
      }
      if (groups.length) return missing(groups.at(-1)!, plain);
    }
    const width = (source.codePointAt(pos) ?? 0) > 0xffff ? 2 : 1;
    const to = list.find(token => token.start === pos)?.end ?? Math.min(source.length, pos + width);
    return { message: plain, range: { from: pos, to } };
  }
  if (raw.loc) {
    const line = lineRange(source, raw.loc.line - prefixLines);
    if (line) return { message: plain, range: line };
  }
  if (message === "unexpected ast format without body expression") {
    const last = list.at(-1);
    return { message: "End the draft with the pattern you want to play.", detail: message,
      range: lineRange(source, last?.loc?.end.line ?? 1) };
  }
  // Generated JavaScript has different line numbers. Only point to an unresolved name if it is unambiguous.
  const name = /(?:^|\.)([A-Za-z_$][\w$]*) is (?:not defined|not a function)$/.exec(message)?.[1];
  if (name) {
    const matches = list.filter(token => token.type.label === "name" && token.value === name);
    if (matches.length === 1) {
      const { start: from, end: to } = matches[0];
      return { message: message.endsWith("not defined") ? `“${name}” is undefined. Check the spelling or define it above this line.` :
        `“${name}” cannot be called here. Check the function name and the pattern it follows.`, detail: message, range: { from, to } };
    }
  }
  return { message: plain || "Strudel could not compile this draft." };
}
