import { javascriptLanguage } from "@codemirror/lang-javascript";
import { lessons } from "../data/lessons";
import { functions } from "../data/catalog";
import { extensionCards } from "./extensions";
import { sheets } from "../data/cheatsheets";
import { notation } from "../data/notation";
import type { SongRecord } from "./registry";
import type { RuntimeEntry } from "./runtime-index";

export const sections = ["All", "Tools", "Draft", "Learn", "Functions", "Language", "Songs"] as const;
export type SearchSection = typeof sections[number];
export type Destination = {
  kind: Exclude<SearchSection, "All">;
  label: string;
  detail: string;
  target: string;
  terms?: string;
  from?: number;
  to?: number;
};

const tools = [
  ["editor", "Code", "Write and edit patterns"],
  ["parts", "Parts", "Mix, comment out, duplicate or remove · Ctrl+."],
  ["add-parts", "Add parts", "Insert instruments into the draft"],
  ["sections", "Sections", "Jump on a beat or bar, arrange and preview sections"],
  ["previous-section", "Previous section", "Jump on the playing clock · Alt+["],
  ["next-section", "Next section", "Jump on the playing clock · Alt+]"],
  ["return-clock", "Cancel jump / return", "Resume the original song clock · Alt+\\"],
  ["edit-part", "Edit part at cursor", "Controls for this voice · Ctrl+."],
  ["comment-part", "Comment or restore part", "Toggle the voice at the cursor · Ctrl+Shift+/"],
  ["record-take", "Record performance", "Start or finish a live take · Ctrl+Shift+R"],
  ["takes", "Takes", "Edit recorded sections, mix and gestures"],
  ["export-wav", "Export WAV", "Render bars from Code as stereo audio"],
  ["reset-mix", "Reset mix", "Clear mute and solo"],
  ["inspect", "Inspect events", "Evaluate the draft without playback"],
  ["builder", "Experiment", "Drums, melody and loops"],
  ["lessons", "Learn", "Chapters and cheat sheets"],
  ["functions", "Functions", "Playable examples"],
  ["language", "Language", "Mini-notation and runtime API"],
  ["registry", "Songs", "Saved and included tracks"],
  ["reference", "Transcribe", "Loop a local recording beside Code"],
  ["player", "Player", "Beat clock and active voices"],
  ["rework", "Rework", "Compare song variations"],
  ["song", "Arrangement", "Voices and sections"],
  ["events", "Events", "Last inspection"],
  ["controllers", "Controllers", "MIDI, gamepad and USB"],
  ["research", "Documentation", "Strudel manuals and sources"],
  ["repl", "Official Strudel", "Separate online editor"],
  ["workspace", "Workspace", "Layout, display and project files"],
  ["formatting", "Formatting settings", "Indentation and chain layout"],
  ["new", "New song", "Choose parts, form and tempo · Ctrl+N"],
  ["save", "Save song", "Name a version"],
  ["split-right", "Split code right", "Independent scroll"],
  ["split-below", "Split code below", "Independent scroll"],
  ["format", "Format code", "Selection or draft · Ctrl+Shift+F"],
  ["history", "History", "Preview and restore automatic project revisions"],
  ["snapshot", "Save snapshot", "Keep a copy of the draft"],
];

const staticEntries: Destination[] = [
  ...tools.map(([target, label, detail]) => ({ kind: "Tools" as const, label, detail, target })),
  ...functions.map(f => ({ kind: "Functions" as const, label: f.name.replace(/^\./, ""), detail: f.summary, target: f.id, terms: [f.category, ...f.tags].join(" ") })),
  ...extensionCards.map(f => ({ kind: "Functions" as const, label: f.name, detail: f.description, target: "extension:" + f.id })),
  ...lessons.flatMap(l => [
    { kind: "Learn" as const, label: l.title, detail: l.subtitle, target: l.id },
    ...[...l.steps, ...(l.reading ?? [])].map((step, i) => ({
      kind: "Learn" as const, label: step.title, detail: l.title, terms: step.body,
      target: l.id + ":" + (i < l.steps.length ? i : "reading-" + (i - l.steps.length)),
    })),
  ]),
  ...Object.entries(sheets).flatMap(([id, sheet]) => [
    { kind: "Learn" as const, label: sheet.title, detail: "Cheat sheet", target: "sheet:" + id },
    ...sheet.groups.flatMap(g => g.entries.map(e => ({
      kind: "Learn" as const, label: e.title, detail: sheet.title, terms: e.explanation, target: "sheet:" + id + ":" + e.id,
    }))),
  ]),
  ...notation.map(([sign, name, detail], i) => ({ kind: "Language" as const, label: sign + "  " + name, detail, target: "mini:" + i })),
];

export function draftOutline(source: string): Destination[] {
  const result: Destination[] = [];
  let line = 1, position = 0;
  javascriptLanguage.parser.parse(source).iterate({ enter(n) {
    const parent = n.node.parent;
    if (n.name === "Label" || (n.name === "VariableDefinition" &&
        (parent?.name === "VariableDeclaration" || parent?.name === "FunctionDeclaration") && parent.parent?.name === "Script")) {
      for (; position < n.from; position++) if (source[position] === "\n") line++;
      const label = source.slice(n.from, n.to);
      const end = source.indexOf("\n", n.from);
      const preview = source.slice(n.to, end < 0 ? undefined : end).trim().slice(0, 100);
      result.push({ kind: "Draft", label, detail: "Line " + line + "  " + preview, target: String(n.from), from: n.from, to: n.to });
    }
  } });
  return result;
}

export function createDestinationIndex() {
  let lastCode: string | undefined, lastNames: RuntimeEntry[] | undefined;
  let draft: Destination[] = [], language: Destination[] = [];
  return (code: string, songs: SongRecord[], names: RuntimeEntry[]): Destination[] => {
    if (lastCode !== code) {
      draft = draftOutline(code);
      lastCode = code;
    }
    if (lastNames !== names) {
      language = names.map(e => ({ kind: "Language", label: e.name, detail:
        [e.control && "Control", e.global && "Global", e.member && "Pattern"].filter(Boolean).join(" · "), target: e.name }));
      lastNames = names;
    }
    const records = songs.map(s => ({ kind: "Songs" as const, label: s.title,
      detail: [s.artist, s.bpm + " BPM"].filter(Boolean).join(" · "), target: s.id }));
    return draft.concat(staticEntries, records, language);
  };
}

export function searchDestinations(index: Destination[], input: string, section: SearchSection) {
  let query = input.trim().toLowerCase();
  if (section === "All" && /^[>@]/.test(query)) {
    section = query[0] === "@" ? "Draft" : "Tools";
    query = query.slice(1).trim();
  }
  const terms = query.split(/\s+/);
  const hits: Destination[][] = [[], [], [], []];
  for (const item of index) {
    if (section !== "All" && item.kind !== section) continue;
    if (!query && section === "All" && item.kind !== "Tools") continue;
    const label = item.label.toLowerCase();
    let rank = 0;
    if (query && label !== query) {
      if (label.startsWith(query)) rank = 1;
      else if (label.includes(query)) rank = 2;
      else {
        const haystack = label + " " + item.detail.toLowerCase() + " " + (item.terms ?? "").toLowerCase();
        if (!terms.every(term => haystack.includes(term))) continue;
        rank = 3;
      }
    }
    hits[rank].push(item);
  }
  return hits[0].concat(hits[1], hits[2], hits[3]);
}
