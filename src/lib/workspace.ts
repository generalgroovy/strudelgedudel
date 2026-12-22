import { normalizeLoopView, type LoopView } from "./loop";
export const PANEL_VIEWS = {
  builder: "Make",
  rework: "Rework a song",
  sheets: "Cheat sheets",
  functions: "Functions",
  language: "Language",
  detail: "Function reference",
  player: "Live player",
  editor: "Code",
  controllers: "Controllers",
  events: "Events",
  lessons: "Learning",
  registry: "Song registry",
  recording: "Saved song",
  song: "Song builder",
  track: "Song voice",
  section: "Song section",
  reference: "Reference audio",
  research: "Documentation",
  repl: "Official Strudel",
} as const;
export type PanelView = keyof typeof PANEL_VIEWS;
export type EditorMode = "development" | "performance";
export type Panel = {
  type: "panel";
  id: string;
  view: PanelView;
  subject?: string;
  query?: string;
  category?: string;
  favoritesOnly?: boolean;
  loopView?: LoopView;
  editorMode?: EditorMode;
  editorFollow?: boolean;
};
export type Split = {
  type: "split";
  id: string;
  axis: "columns" | "rows";
  ratio: number;
  a: Layout;
  b: Layout;
};
export type Layout = Panel | Split;
export type Rect = { x: number; y: number; w: number; h: number };
export const MAX_PANELS = 12;
let serial = 0;
const nextId = () => `pane-${Date.now().toString(36)}-${++serial}`;
export const panel = (view: PanelView, subject?: string): Panel => ({
  type: "panel",
  id: nextId(),
  view,
  ...(subject ? { subject } : {}),
});
export function split(
  a: Layout,
  b: Layout,
  axis: Split["axis"] = "columns",
  ratio = 0.5,
): Split {
  return { type: "split", id: nextId(), axis, ratio, a, b };
}
export function panels(root: Layout): Panel[] {
  return root.type === "panel"
    ? [root]
    : [...panels(root.a), ...panels(root.b)];
}
export function findNode(root: Layout, id: string): Layout | undefined {
  return root.id === id
    ? root
    : root.type === "split"
      ? findNode(root.a, id) || findNode(root.b, id)
      : undefined;
}
export function replaceNode(
  root: Layout,
  id: string,
  replacement: Layout,
): Layout {
  if (root.id === id) return replacement;
  return root.type === "split"
    ? {
        ...root,
        a: replaceNode(root.a, id, replacement),
        b: replaceNode(root.b, id, replacement),
      }
    : root;
}
export function splitPanel(
  root: Layout,
  id: string,
  view: PanelView,
  axis: Split["axis"],
  subject?: string,
): Layout {
  const target = findNode(root, id);
  if (!target || target.type !== "panel" || panels(root).length >= MAX_PANELS)
    return root;
  return replaceNode(root, id, split(target, panel(view, subject), axis));
}
export function closePanel(root: Layout, id: string): Layout {
  if (root.type === "panel") return root;
  if (root.a.id === id) return root.b;
  if (root.b.id === id) return root.a;
  return { ...root, a: closePanel(root.a, id), b: closePanel(root.b, id) };
}
export function setRatio(root: Layout, id: string, ratio: number): Layout {
  const node = findNode(root, id);
  if (node?.type !== "split" || !Number.isFinite(ratio)) return root;
  return replaceNode(root, id, {
    ...node,
    ratio: Math.max(0.15, Math.min(0.85, ratio)),
  });
}
export function presetLayout(name = "default"): Layout {
  if (name === "learn") return panel("lessons");
  if (name === "jam") return panel("builder");
  if (name === "build") return split(panel("builder"), panel("editor"), "columns", 0.43);
  if (name === "studio") return split(panel("player"), panel("editor"), "columns", 0.36);
  if (name === "registry")
    return split(panel("registry"), split(panel("recording", "breakbeat-199"), panel("editor"), "columns", 0.5), "columns", 0.26);
  if (name === "lessons")
    return split(
      panel("lessons"),
      panel("editor"),
      "columns",
      0.42,
    );
  if (name === "song")
    return split(
      panel("song"),
      split(panel("editor"), panel("events"), "rows", 0.65),
      "columns",
      0.46,
    );
  if (name === "reference")
    return split(
      panel("reference"),
      split(panel("editor"), panel("events"), "rows", 0.65),
      "columns",
      0.42,
    );
  if (name === "all")
    return split(
      split(panel("functions"), panel("lessons"), "rows"),
      split(
        split(panel("editor"), panel("events"), "rows", 0.68),
        split(panel("song"), panel("reference"), "rows"),
        "columns",
        0.52,
      ),
      "columns",
      0.3,
    );
  return split(
    panel("functions"),
    panel("editor"),
    "columns",
    0.4,
  );
}
/** Normalize untrusted saved layout separately from project/source data. */
export function normalizeLayout(input: unknown): Layout {
  let leaves = 0;
  const ids = new Set<string>();
  function read(value: unknown, depth: number): Layout {
    if (!value || typeof value !== "object" || depth > 12)
      throw new Error("Invalid layout");
    const v = value as Record<string, unknown>;
    const id =
      typeof v.id === "string" &&
      /^[a-zA-Z][\w-]{0,90}$/.test(v.id) &&
      !ids.has(v.id)
        ? v.id
        : nextId();
    ids.add(id);
    if (v.type === "panel") {
      if (
        ++leaves > MAX_PANELS ||
        typeof v.view !== "string" ||
        !Object.hasOwn(PANEL_VIEWS, v.view)
      )
        throw new Error("Invalid panel");
      const p: Panel = { type: "panel", id, view: v.view as PanelView };
      for (const key of ["subject", "query", "category"] as const)
        if (typeof v[key] === "string")
          p[key] = (v[key] as string).slice(0, 200);
      if (p.view === "functions" && p.category === "Atlas extensions") p.category = "Studio extensions";
      if (typeof v.favoritesOnly === "boolean") p.favoritesOnly = v.favoritesOnly;
      if (v.loopView && typeof v.loopView === "object") p.loopView = normalizeLoopView(v.loopView);
      if (p.view === "editor" && v.editorMode === "performance") p.editorMode = "performance";
      if (p.view === "editor" && typeof v.editorFollow === "boolean") p.editorFollow = v.editorFollow;
      if (p.view === "sheets") {
        p.view = "lessons";
        p.subject = p.subject === "effects" ? "sheet:effects" : "sheet:track";
      }
      return p;
    }
    if (v.type !== "split" || !["columns", "rows"].includes(v.axis as string))
      throw new Error("Invalid split");
    return {
      type: "split",
      id,
      axis: v.axis as Split["axis"],
      ratio:
        typeof v.ratio === "number" && Number.isFinite(v.ratio)
          ? Math.max(0.15, Math.min(0.85, v.ratio))
          : 0.5,
      a: read(v.a, depth + 1),
      b: read(v.b, depth + 1),
    };
  }
  try {
    return read(input, 0);
  } catch {
    return presetLayout();
  }
}
export function geometry(
  root: Layout,
  bounds: Rect = { x: 0, y: 0, w: 1, h: 1 },
): {
  leaves: { panel: Panel; rect: Rect }[];
  dividers: { split: Split; bounds: Rect; position: number }[];
} {
  if (root.type === "panel")
    return { leaves: [{ panel: root, rect: bounds }], dividers: [] };
  const { x, y, w, h } = bounds,
    r = root.ratio;
  const a = geometry(
    root.a,
    root.axis === "columns" ? { x, y, w: w * r, h } : { x, y, w, h: h * r },
  );
  const b = geometry(
    root.b,
    root.axis === "columns"
      ? { x: x + w * r, y, w: w * (1 - r), h }
      : { x, y: y + h * r, w, h: h * (1 - r) },
  );
  return {
    leaves: [...a.leaves, ...b.leaves],
    dividers: [
      {
        split: root,
        bounds,
        position: root.axis === "columns" ? x + w * r : y + h * r,
      },
      ...a.dividers,
      ...b.dividers,
    ],
  };
}
