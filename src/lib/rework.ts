import { parse } from "acorn";

export type ReworkSettings = { speed: number; pitch: number; tone: number; space: number; echo: boolean };
export type Rework = { source: string; title: string; bpm: number; tempo: number; original: boolean; settings: ReworkSettings };
export const reworkDefaults = (): ReworkSettings => ({ speed: 1, pitch: 0, tone: 0, space: 0, echo: false });
export function normalizeRework(value: unknown): Rework | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as Partial<Rework>, s = v.settings;
  if (typeof v.source !== "string" || !v.source.trim() || v.source.length > 59000) return;
  const finite = (n: unknown, min: number, max: number, fallback: number) =>
    typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  return {
    source: v.source, title: typeof v.title === "string" ? v.title.slice(0, 80) : "Current draft",
    bpm: finite(v.bpm, 30, 240, 120), tempo: finite(v.tempo, 30, 240, finite(v.bpm, 30, 240, 120)),
    original: v.original === true,
    settings: { speed: [0.5, 1, 2].includes(s?.speed ?? 0) ? s!.speed : 1,
      pitch: Math.round(finite(s?.pitch, -12, 12, 0)),
      tone: [0, 600, 1800, 6000].includes(s?.tone ?? -1) ? s!.tone : 0,
      space: [0, 0.2, 0.5].includes(s?.space ?? -1) ? s!.space : 0, echo: s?.echo === true },
  };
}

/** Register a final Strudel transform without swallowing a script's last pattern.
 * Declarations, multiple $: voices, existing all() calls and trailing comments survive.
 * The result is ordinary portable Strudel code, with no app-only runtime helper.
 */
export function compileRework(source: string, settings: ReworkSettings, bpm?: number): string {
  let chain = "";
  if (settings.speed !== 1) chain += `.fast(${settings.speed})`;
  if (settings.pitch) chain += `.transpose(${settings.pitch})`;
  if (settings.tone) chain += `.lpf(${settings.tone})`;
  if (settings.space) chain += `.room(${settings.space})`;
  if (settings.echo) chain += ".delay(0.25).delaytime(0.25).delayfeedback(0.3)";
  if (!chain && bpm === undefined) return source;
  const ast = parse(source, { ecmaVersion: "latest", sourceType: "module", allowAwaitOutsideFunction: true });
  const last = ast.body.at(-1);
  const expression = last?.type === "ExpressionStatement" ? last.expression : undefined;
  const registration = expression?.type === "CallExpression" && expression.callee.type === "Identifier" &&
    ["all", "each"].includes(expression.callee.name);
  const at = last?.type === "ExpressionStatement" && !registration ? last.start : source.length;
  const transform = "\n// Rework\n" + (bpm === undefined ? "" : `setcps(${bpm} / 60 / 4);\n`) +
    (chain ? `all(p => p${chain});\n` : "");
  return source.slice(0, at) + transform + source.slice(at);
}
export function reworkCode(rework: Rework) {
  return rework.original ? rework.source : compileRework(rework.source, rework.settings, rework.tempo === rework.bpm ? undefined : rework.tempo);
}
