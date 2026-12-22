import { globals, methods } from "../data/code-assist";
import { notation } from "../data/notation";
import type { RuntimeEntry } from "../lib/runtime-index";
import type { Panel } from "../lib/workspace";
import { matchesQuery } from "../lib/library";
import { action, esc } from "./views";
import { EXTENSION_PRELUDE } from "../lib/extensions";

type Notes = typeof import("virtual:language-notes").default;
let notes: Notes | undefined;
let loading: Promise<Notes> | undefined;
const scopes = ["All names", "Mini-notation", "Controls", "Pattern", "Globals", "Internals"];
export function languageView(p: Panel) {
  return `<div class="reader-view"><div class="reader-controls function-filters">
    <input type="search" data-field="language-search" aria-label="Search language" placeholder="Name, symbol or parameter" value="${esc(p.query)}">
    <select data-field="language-scope" aria-label="Language scope">${scopes.map(s =>
      `<option${s === p.category ? " selected" : ""}>${s}</option>`).join("")}</select>
    ${action("open-tool", "Examples", 'data-tool="functions"')}
    ${action("open-tool", "Docs", 'data-tool="research"')}
  </div><div class="reader-scroll language-results" tabindex="0" role="region" aria-label="Language results"></div></div>`;
}

function entryNotes(entry: RuntimeEntry) {
  const control = entry.canonical;
  for (const key of [entry.name, control, control?.replace(/^(fm[a-z]*)\d+$/, "$1"), entry.name.startsWith("_") && entry.name.slice(1)]) {
    if (notes && key && Object.hasOwn(notes, key)) return notes[key];
  }
}

export async function revealImplementation(details: HTMLDetailsElement) {
  const target = details.querySelector("pre")!;
  if (!details.open || target.textContent) return;
  const key = details.dataset.implementation!;
  if (details.dataset.studio === "true") { target.textContent = EXTENSION_PRELUDE; return; }
  try {
    const { default: { blocks, byName } } = await import("virtual:language-source");
    const find = (name?: string) => name && Object.hasOwn(byName, name) ? byName[name] : undefined;
    const ids = find(key) ?? find(details.dataset.canonical);
    target.textContent = ids?.map(id => "// " + blocks[id].path + "\n" + blocks[id].text).join("\n\n")
      ?? "No single definition was indexed for this name.";
  } catch { target.textContent = "Could not load the offline source."; }
}

function row(entry: RuntimeEntry) {
  const { name, member, global, control, origin } = entry;
  const help = methods.get(name) ?? globals.get(name);
  const doc = entryNotes(entry);
  const kinds = [control && "Control", global && "Global " + global, member && "Pattern " + (member === "function" ? "method" : member), origin].filter(Boolean);
  const summary = (help?.summary ?? doc?.text ?? "").replaceAll("**", "");
  const args = control ? "(value)" : "(…)";
  const forms = [global && name + (global === "function" ? args : ""), member && "pattern." + name + (member === "function" ? args : "")].filter(Boolean);
  return `<details class="language-row" data-runtime-name="${esc(name)}">
    <summary><code>${esc(name)}</code><span>${esc(kinds.join(" · "))}</span></summary>
    <div><code>${esc(forms.join("   ·   "))}</code>
      ${control ? `<p>Event field <code>${esc(entry.canonical)}</code></p>` : ""}
      ${summary ? `<p>${esc(summary)}</p>` : ""}
      ${doc?.params.map(param => `<div class="language-param">${esc(param)}</div>`).join("") ?? ""}
      ${doc?.returns ? `<p>Returns ${esc(doc.returns)}</p>` : ""}
      ${doc ? `<small>${name.startsWith("_") ? "Related notes" : "Strudel"} · ${esc(doc.file)}</small>` : ""}
      ${help?.reference ? action("language-example", "Example", `data-subject="${esc(help.reference)}"`) : ""}
      <details data-implementation="${esc(name)}" data-studio="${origin === "Studio"}" data-canonical="${esc(entry.canonical)}">
        <summary>Implementation</summary><pre></pre>
      </details>
    </div></details>`;
}

export function paintLanguage(root: HTMLElement, entries: RuntimeEntry[], limit = 60) {
  const results = root.querySelector<HTMLElement>(".language-results")!;
  const input = root.querySelector<HTMLInputElement>('[data-field="language-search"]')!;
  const query = input.value.trim().toLowerCase();
  const scope = root.querySelector<HTMLSelectElement>('[data-field="language-scope"]')!.value;
  const grammar = ["All names", "Mini-notation"].includes(scope) ? notation.map(([sign, name, text, code], i) =>
    matchesQuery(query, sign, name, text, code) ?
      `<details class="language-row" data-notation="${i}"><summary><code>${esc(sign)}</code><span>${esc(name)}</span></summary>
      <div><p>${esc(text)}</p><pre class="example">${esc(code)}</pre>${action("notation-load", "Load example", `data-index="${i}"`)}</div></details>` : "").join("") : "";
  const filtered = scope === "Mini-notation" ? [] : entries.filter(e => {
    if (scope === "Controls" && !e.control || scope === "Pattern" && !e.member ||
        scope === "Globals" && !e.global || scope === "Internals" && !e.name.startsWith("_")) return false;
    if (!query) return true;
    const doc = entryNotes(e);
    return matchesQuery(query, e.name, e.canonical ?? "", doc?.text ?? "", ...(doc?.params ?? []), doc?.file ?? "");
  });
  const score = (name: string) => name.toLowerCase() === query ? 0 : name.startsWith("_") ? 3 : name.toLowerCase().startsWith(query) ? 1 : 2;
  filtered.sort((a, b) => score(a.name) - score(b.name));
  const html = (grammar ? '<h2>Notation</h2>' + grammar : "") +
    (filtered.length ? '<h2>Runtime</h2>' + filtered.slice(0, limit).map(row).join("") : "") +
    (filtered.length > limit ? action("more-language", "Show more", `data-limit="${limit + 60}"`) : "");
  results.innerHTML = html || (entries.length ? "<p>No matches.</p>" : "<p>Loading language…</p>");
  if (limit === 60) results.scrollTop = 0;
  if (!notes) {
    loading ??= import("virtual:language-notes").then(module => notes = module.default);
    void loading.then(() => {
      if (!notes || !results.isConnected || input.value.trim().toLowerCase() !== query) return;
      const opened = [...results.querySelectorAll<HTMLDetailsElement>(".language-row[open]")].map(d => d.dataset.runtimeName ?? d.dataset.notation);
      const top = results.scrollTop;
      paintLanguage(root, entries, limit);
      for (const d of results.querySelectorAll<HTMLDetailsElement>(".language-row"))
        if (opened.includes(d.dataset.runtimeName ?? d.dataset.notation)) d.open = true;
      results.scrollTop = top;
    }).catch(() => { loading = undefined; });
  }
}
