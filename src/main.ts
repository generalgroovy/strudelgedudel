import { exportWav } from "./ui/export-wav";
import { songForm } from "./lib/song-form";
import { createReference } from "./ui/reference";
import { createPractice } from "./ui/practice";
import "./style.css";
import "./studio.css";
import "./reference.css";
import "./loop.css";
import "./workbench.css";
import type { ChangeSet } from "@codemirror/state";
import { createControllers, controllersView } from "./ui/controllers";
import { controllerActions, type ControllerAction, type ControllerSource } from "./lib/controllers";
import { studioToolbar } from "./ui/toolbar";
import { setupAppearance } from "./ui/appearance";
import { previewTarget, transportMeter } from "./ui/transport";
import { eventsView, showEvent } from "./ui/events";
import { createNavigator } from "./ui/navigator";
import { createDestinationIndex, type Destination } from "./lib/navigate";
import { notation } from "./data/notation";
import { languageView, paintLanguage, revealImplementation } from "./ui/language";
import type { RuntimeEntry } from "./lib/runtime-index";
import { learningView, learningResults, updateLearningOutline } from "./ui/learning";
import { normalizeFavorites } from "./lib/library";
import { openDocument, readProject, tempo, PROJECT_STORAGE, type Draft, type Project } from "./lib/project";
import { createProjectFiles } from "./ui/project-files";
import { effectComparison, exampleTrack, sheetMarkdown, sheets } from "./data/cheatsheets";
import { compileLoop, arrangeLoop, normalizeLoop, applyGroove, varyGroove, grooves, DRUMS, pitches, timbres,
  resizeLoop, setLoopGrid, normalizeLoopView, copyLoopRange, pasteLoopRange, clearLoopRange,
  type LoopClip, type Drum, type Loop } from "./lib/loop";
import { normalizeRework, reworkDefaults, reworkCode, type Rework } from "./lib/rework";
import { reworkView } from "./ui/rework";
import { focusDrumPad, loopView, paintLoop } from "./ui/loop";
import { createEditor } from "./ui/editor";
import { indexRuntime, type SuggestionOrder } from "./lib/code-assist";
import { normalizeCodeFormat, type CodeFormat } from "./lib/format-code";
import type { CompileProblem } from "./lib/diagnostics";
import { paintPlayer, playerView, uniqueRanges } from "./ui/player";
import type { LiveFrame } from "./lib/live";
import { defaultSong, type Song } from "./lib/song";
import { createArrangement, songView } from "./ui/arrangement";
import { EXTENSION_PRELUDE } from "./lib/extensions";
import { bundledSongs } from "./data/registry";
import { openSongPicker } from "./ui/new-song";
import { createSectionLaunch } from "./ui/section-launch";
import { createTakes } from "./ui/takes";
import type { Punch } from "./lib/take-comp";
import { readTake } from "./lib/take";
import { portableTake } from "./lib/take-portable";
import { createMixer } from "./ui/parts";
import {
  REGISTRY_STORAGE, REGISTRY_LIMITS, normalizeRecord, parseRegistry, mergeRegistry,
  registryDocument, newSongId, songFragment, songIdFromFragment, studySource,
  safeSourceUrl, sectionTimeline, officialSongUrl, type SongRecord,
} from "./lib/registry";
import { registryView, registryResults, recordingView, recordSource, clockTime } from "./ui/registry";
import {
  PANEL_VIEWS,
  MAX_PANELS,
  panels,
  splitPanel,
  closePanel,
  findNode,
  replaceNode,
  setRatio,
  presetLayout,
  normalizeLayout,
  geometry,
  type Panel,
  type PanelView,
  type Split,
} from "./lib/workspace";
import { createAudioClient, PLAY_LIMIT, type Hap } from "./lib/audio";
import {
  esc,
  action,
  catalogView,
  catalogResults,
  functionCode,
  detailView,
  editorView,
  lessonState,
  researchView,
  replView,
} from "./ui/views";

const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const $$ = <T extends HTMLElement = HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
];
const LAYOUT_STORAGE = "strudel-atlas-layout-v1";
function readStorage(key: string): any {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}") || {};
  } catch {
    return {};
  }
}
// A browser may deny access even to the storage getter. Resolve it inside the guarded read/write.
const storage = {
  getItem: (key: string) => localStorage.getItem(key),
  setItem: (key: string, value: string) => localStorage.setItem(key, value),
};
const store = openDocument(storage, PROJECT_STORAGE, readProject);
const saved: Partial<Project> = store.value ?? {};
const nativeStudio = location.protocol === "atlas:";
const starter = bundledSongs[0];
const starterSections = sectionTimeline(starter);
const drumEntry = starterSections[1];
const drumLoop = studySource(starter, drumEntry.index, "drums");
// Recognize previously saved editions without rewriting the editor's source.
const previousCredit = /^\/\/ Breakbeat 199 \| strudelgedudel$/m;
const fullEditions = new Set([starter.code, starter.code.replace(previousCredit, "// Breakbeat 199 | Strudel Atlas")]);
const drumEditions = new Set([drumLoop, drumLoop.replace(previousCredit, "// Breakbeat 199 | Strudel Atlas")]);
const freshStudio = nativeStudio && !Object.keys(saved).length;
const storedLayout = readStorage(LAYOUT_STORAGE);
const firstBuild = freshStudio && !Object.keys(storedLayout).length;
let loop = saved.loop ?? normalizeLoop(undefined);
let loopCode = compileLoop(loop);
let rework = saved.rework;
let loopClip: LoopClip | undefined;
const registry = openDocument(storage, REGISTRY_STORAGE,
  raw => mergeRegistry([], parseRegistry(raw), bundledSongs.map(s => s.id)));
let savedSongs: SongRecord[] = registry.value ?? [];
let removedSong: SongRecord | undefined;
let previousRecord: SongRecord | undefined;
let song: Song = saved.song ?? defaultSong();
const DEFAULT_SONG_STORAGE = "strudelgedudel-default-song";
const storedDefaultSong = readStorage(DEFAULT_SONG_STORAGE);
let defaultSongId = typeof storedDefaultSong === "string" ? storedDefaultSong : "";
const startupSong = recordFor(defaultSongId);
const hasDraft = typeof saved.code === "string";
let code: string =
  hasDraft
    ? saved.code!
    : startupSong?.code ?? (firstBuild ? loopCode : freshStudio ? starter.code : 'note("c3 [eb3 g3] bb3 g3")\n  .s("triangle")\n  .lpf(sine.range(400, 2400).slow(4))\n  .room(0.35)\n  .gain(0.45)');
let bpm = tempo(!hasDraft && startupSong ? startupSong.bpm : firstBuild ? loop.bpm : freshStudio ? starter.bpm : saved.bpm);
let completed = saved.completed ?? [];
let favorites = saved.favorites ?? [];
let snapshots = saved.snapshots ?? [];
let layout = nativeStudio && !Object.keys(storedLayout).length ? presetLayout(firstBuild ? "learn" : "studio") : normalizeLayout(storedLayout);
const editors = new Map<string, ReturnType<typeof createEditor>>();
let failedDraft: { source: string; problem: CompileProblem; label: string } | null = null;
let liveFrame: LiveFrame | null = null, liveSource = "";
const defaultFollow = readStorage("strudel-atlas-follow").enabled !== false;
const SUGGESTION_STORAGE = "strudelgedudel-suggestion-order";
let suggestionOrder: SuggestionOrder = readStorage(SUGGESTION_STORAGE) === "alphabetic" ? "alphabetic" : "use-case";
const FORMAT_STORAGE = "strudelgedudel-code-format";
let codeFormat = normalizeCodeFormat(readStorage(FORMAT_STORAGE));
let focusedId: string | undefined,
  activeId = panels(layout)[0].id;
let playing = false, evaluating = false;
let events: Hap[] = [],
  totalEvents = 0,
  inspected = false,
  eventsStale = false;
const paneElements = new Map<string, HTMLElement>();
let runtimeNames: RuntimeEntry[] = [];
const paneResize = new ResizeObserver(() => paintPlayback());
const toolHistory = new Map<string, Partial<Record<PanelView, Panel>>>();
const navigationGroup: Partial<Record<PanelView, PanelView>> = {
  sheets: "lessons",
  language: "language", research: "research",
  builder: "builder", rework: "rework", player: "player", registry: "registry", recording: "registry", lessons: "lessons", functions: "functions", detail: "functions", reference: "reference", song: "song", editor: "editor",
};
const dividerElements = new Map<string, HTMLElement>();
let toastTimer: ReturnType<typeof setTimeout>;
function toast(message: string) {
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("#toast").hidden = true;
  }, 5000);
}
function currentProject(): Project {
  return { song, loop, rework, code, bpm, completed, snapshots, favorites };
}
function saveLayout() {
  try {
    localStorage.setItem(LAYOUT_STORAGE, JSON.stringify(layout));
  } catch {
    toast("The pane layout could not be saved.");
  }
}
function recordFor(id?: string) {
  return [...savedSongs, ...bundledSongs].find(s => s.id === id);
}
function saveRegistry(next: SongRecord[]) {
  if (!registry.write(registryDocument(next))) {
    toast(registry.protectedData ? "Saved songs are protected. Back up the unreadable registry first." :
      "Song changes could not be saved. Export a copy first.");
    return false;
  }
  savedSongs = next;
  return true;
}
function refreshRegistry(exceptId?: string) {
  panels(layout).filter(p => ["registry", "recording", "rework"].includes(p.view) && p.id !== exceptId).forEach(renderBody);
}
function status(message: string, error = false) {
  $("#engine-status").textContent = message;
  $("#engine-status").classList.toggle("error", error);
}
function download(name: string, content: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type })),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function portableSource(source: string) {
  return (
    `setcps(${bpm} / 60 / 4)\n\n` +
    (/\batlas[A-Z]/.test(source) ? EXTENSION_PRELUDE + "\n\n" : "") +
    portableTake(source, bpm)
  );
}
const viewOptions = (selected: PanelView = "functions") =>
  Object.entries(PANEL_VIEWS)
    .filter(([id]) => id !== "sheets")
    .map(
      ([id, name]) =>
        `<option value="${id}" ${id === selected ? "selected" : ""}>${name}</option>`,
    )
    .join("");
const DISPLAY_STORAGE = "strudel-atlas-display-v1";
const storedDisplay = readStorage(DISPLAY_STORAGE);
let displayMode = ["auto", "split", "stack"].includes(storedDisplay) ? String(storedDisplay) : "auto";
const narrowViewport = matchMedia("(max-width:760px)");
$("#app").innerHTML = studioToolbar(viewOptions("lessons"), displayMode);
$<HTMLInputElement>('.global-tempo input').value = String(bpm);
const workspace = $("#workspace");
let takes: ReturnType<typeof createTakes> | undefined;
const performanceCode = () => takes?.program ?? code;
const launches = createSectionLaunch($("#app"), {
  draft: performanceCode,
  bundled: source => fullEditions.has(source) ? starterSections.map(s => ({
    name: s.name, start: s.startCycle, bars: s.cycles,
  })) : undefined,
  send: command => audio.jump(performanceCode(), bpm, command),
  notify: toast,
});
const mixer = createMixer(workspace, {
  refreshLaunch: launches.paint,
  draft: () => code, notify: toast, preview: previewExample,
  endPreview(button) { if (preview?.button === button) stopPlayback(); },
  editor: el => editors.get(getPanel(el)?.id ?? ""),
  mutate(el, source, plan, reason) {
    const editor = editors.get(getPanel(el)?.id ?? "");
    if (!editor || source !== code) throw Error("The draft changed. Try again.");
    if (preview?.button.dataset.action === "preview-code-section") stopPlayback();
    projectFiles.checkpoint(reason);
    editor.applySongEdit(source, plan);
  },
});
workspace.addEventListener("toggle", event => {
  const el = event.target;
  // CodeMirror renders suggestions under document.body. Cancel even pending queries
  // when a pane menu opens so they cannot cover its actions in a short split.
  if (el instanceof HTMLDetailsElement && el.matches(".pane-menu[open]"))
    for (const editor of editors.values()) editor.closeSuggestions();
  if (el instanceof HTMLDetailsElement && el.matches("[data-implementation]")) void revealImplementation(el);
}, true);
const projectFiles = createProjectFiles({ store, current: currentProject, apply: applyDraft, notify: toast, status, download });
const { save, rememberDraft } = projectFiles;
const arrangement = createArrangement({
  get: () => song,
  set(next) { song = next; syncReferenceFields(); },
  save, checkpoint: projectFiles.checkpoint, remember: projectFiles.rememberProject,
  refresh: refreshSong, preview: previewExample, load: loadCode, notify: toast,
  stopPreview() { if (preview?.button.closest(".arrangement")) stopPlayback(); },
});
$("#recover-registry").hidden = registry.backup === null;
if (firstBuild && !store.protectedData) save();
const optionsPanel = $("#workspace-options");
setupAppearance(optionsPanel, toast);
const paintMeter = transportMeter();
const practice = createPractice(() => suggestionOrder, button => {
  if (preview?.button === button) stopPlayback();
});
let preview: ReturnType<typeof previewTarget> | undefined;
function clearPreview() {
  if (preview) practice.paint(preview.button, []);
  preview?.clear();
  preview = undefined;
}
function previewExample(button: HTMLElement, source: string, tick?: (frame: LiveFrame | null) => void, tempo = bpm, region?: Punch) {
  if (preview?.button === button) return stopPlayback();
  practice.diagnose(button, source, null);
  if (!audio.evaluate(source, tempo, true, true, undefined, region)) return;
  preview = previewTarget(button, source, tick);
  paintPlayback();
}
$("#workspace-button").addEventListener("click", () => $("#more-tools").hidePopover());
if (nativeStudio) document.body.classList.add("desktop-studio");
function positionOptions() {
  optionsPanel.style.top = $(".app-header").getBoundingClientRect().bottom + 6 + "px";
  $("#more-tools").style.top = optionsPanel.style.top;
}
optionsPanel.addEventListener("beforetoggle", positionOptions);
$("#more-tools").addEventListener("beforetoggle", positionOptions);
window.addEventListener("resize", positionOptions);
function updateDisplay() {
  workspace.classList.toggle(
    "stacked",
    displayMode === "stack" ||
      (displayMode === "auto" && narrowViewport.matches),
  );
}
narrowViewport.addEventListener("change", updateDisplay);
updateDisplay();


const audio = createAudioClient($("#engine-mount"), {
  beforeSubmit() { takes?.beforeSubmit(); },
  written(point) { takes?.written(point); },
  muted: mixer.blocked,
  previewError(source, problem) {
    if (preview) practice.diagnose(preview.button, source, problem);
    status("Preview · " + problem.message, true);
  },
  status,
  ready(names) {
    runtimeNames = names;
    indexRuntime(names);
    for (const root of $$('.pane[data-view="language"] .pane-body')) paintLanguage(root, names);
  },
  diagnostic(source, problem) {
    if (source !== code) {
      if (problem) status("The earlier draft failed. Compile the current edit to check it.", true);
      return;
    }
    failedDraft = null;
    if (problem) {
      const { range } = problem;
      if (range && (!Number.isInteger(range.from) || !Number.isInteger(range.to) || range.from < 0 || range.to < range.from || range.to > code.length)) delete problem.range;
      let label = "Compile error";
      if (problem.range) {
        const before = code.slice(0, problem.range.from);
        label = `Line ${before.split("\n").length}, column ${before.length - before.lastIndexOf("\n")}`;
      }
      failedDraft = { source, problem, label };
      ensureView("editor");
      status(`${label} · ${problem.message}`, true);
    }
    paintProblems(!!problem);
  },
  transport(isPlaying, isEvaluating) {
    playing = isPlaying;
    evaluating = isEvaluating;
    takes?.transport(playing, evaluating);
    if (!playing && !evaluating) clearPreview();
    paintPlayback();
  },
  result(nextEvents, total, source) {
    if (preview) return;
    events = nextEvents;
    totalEvents = total;
    inspected = true;
    eventsStale = source !== code;
    refreshEvents();
  },
  live(frame, source) {
    liveFrame = frame;
    liveSource = source;
    takes?.frame(frame);
    paintPlayback();
  },
  beforePlay(keepSync) { clearPreview(); if (!keepSync) reference.pause(); },
  link(source, preview) {
    return !preview || source.includes("\n// @take ") ? reference.sync() : undefined;
  },
});
const reference = createReference({
  beforePlay: () => audio.stop(), setTempo: changeTempo, toast,
  stopSync: () => { if (audio.reference) audio.stop(); },
});
takes = createTakes({
  draft: () => code, bpm: () => bpm, clock: () => code === liveSource ? liveFrame?.clock : undefined,
  playingDraft: () => playing && !preview && (!!audio.reference || !reference.sync()),
  busy: () => evaluating, play: () => audio.evaluate(code, bpm, true),
  sections: launches.list, mixer, audio, storage, paint: launches.paint, notify: toast, load: loadCode,
  preview: (button, source, tempo, tick, region) => previewExample(button, source, tick, tempo, region),
  endPreview(button) { if (preview?.button === button) stopPlayback(); },
});
function updateTransport() {
  const button = $("#main-transport");
  const text = evaluating ? "Cancel" : playing ? "Stop" : "Play";
  const label = button.querySelector("[data-transport-label]")!;
  if (label.textContent !== text) {
    label.textContent = text;
    button.querySelector(".transport-symbol")!.textContent = playing || evaluating ? "■" : "▶";
    button.title = evaluating ? "Cancel the pending evaluation" : playing ? "Stop playback (Esc)" : "Play the current code";
  }
  button.classList.toggle("is-running", playing || evaluating);
  const apply = $('[data-action="apply-edits"]');
  apply.hidden = !playing || evaluating || (!preview && performanceCode() === liveSource);
  const labelApply = preview ? "Play draft" : "Apply";
  if (apply.textContent !== labelApply) {
    apply.textContent = labelApply;
    apply.setAttribute("aria-label", preview ? "Play draft" : "Apply edits");
    apply.title = preview ? "Start Code from the beginning" : "Apply on the running clock (Ctrl+Shift+Enter)";
  }
}
function paintProblems(scroll = false) {
  for (const [id, editor] of editors) {
    const panel = paneElements.get(id)?.querySelector<HTMLElement>(".compile-problem");
    if (!panel) continue;
    const failure = failedDraft?.source === code ? failedDraft : null;
    editor.diagnose(failure?.problem ?? null, scroll);
    panel.hidden = !failure;
    if (!failure) continue;
    panel.querySelector("[data-error-location]")!.textContent = failure.label;
    panel.querySelector("[data-error-message]")!.textContent = failure.problem.message;
    panel.querySelector<HTMLElement>('[data-action="go-to-error"]')!.hidden = !failure.problem.range;
    const detail = panel.querySelector("details")!;
    detail.hidden = !failure.problem.detail;
    panel.querySelector("[data-error-detail]")!.textContent = failure.problem.detail ?? "";
  }
}
function paintPlayback() {
  const dirty = playing && performanceCode() !== liveSource;
  launches.update(!preview && playing ? liveFrame : null, !preview && dirty);
  const clock = liveFrame?.clock;
  const position = clock && code.includes("\n// @take ") ? Math.max(0, clock.cycle + clock.offset) + 1 : liveFrame?.bar;
  mixer.showBar(!preview && !dirty && playing ? position : undefined, code);
  const ranges = !preview && !dirty && liveFrame ? uniqueRanges(liveFrame.active, code.length) : [];
  if (preview && liveFrame && preview.source === liveSource) {
    const active = uniqueRanges(liveFrame.active, liveSource.length);
    const target = preview;
    target.paint(active, liveFrame);
    // A linked region may stop itself at its last beat and repaint on Stop.
    if (preview !== target) return;
    practice.paint(target.button, active);
  }
  for (const [id, editor] of editors) {
    const pane = paneElements.get(id);
    if (pane?.hidden) { editor.paintStage(null); continue; }
    const follow = !pane?.hidden && pane?.querySelector<HTMLInputElement>('[data-field="follow"]')?.checked === true;
    editor.mark(ranges, follow);
    editor.paintStage(liveFrame);
    const state = pane?.querySelector(".draft-state");
    const message = preview ? "Preview · draft unchanged" : dirty ? "Edited · Apply to hear" : takes?.active && liveSource !== code ? "Recording · draft unchanged" : playing ? "Playing this version" : "Local draft";
    if (state && state.textContent !== message) state.textContent = message;
  }
  const sounding = playing ? liveSource : code;
  const drums = drumEditions.has(sounding);
  const full = fullEditions.has(sounding);
  const title = preview ? "Preview · " + preview.title : drums || full ? starter.title : savedSongs.find(s => s.code === sounding)?.title ||
    (sounding === loopCode ? loop.title.trim() || "My loop" : sounding.startsWith("// New song in D minor") ? "New song · D minor" : "Current draft");
  paintMeter(liveFrame, title);
  const bar = liveFrame?.bar ?? 1;
  const section = full && starterSections.find(s => bar > s.startCycle && bar <= s.startCycle + s.cycles);
  const caption = drums ? "Drums only · " + drumEntry.name : full ? (
    !playing ? "Drums enter at bar " + (drumEntry.startCycle + 1) + "." :
    section ? section.name + " · bars " + (section.startCycle + 1) + "–" + (section.startCycle + section.cycles) : "End of arrangement"
  ) : "";
  for (const pane of paneElements.values()) {
    if (pane.hidden || pane.dataset.view !== "player") continue;
    const root = pane.querySelector<HTMLElement>(".pane-body")!;
    paintPlayer(root, { frame: liveFrame, source: liveSource, title, caption, bpm, playing, dirty,
      practice: !dirty && !evaluating ? (full ? "drums" : drums ? "full" : "") : "" });
  }
  for (const pane of paneElements.values()) {
    if (pane.hidden || pane.dataset.view !== "builder") continue;
    const root = pane.querySelector<HTMLElement>(".loop-builder")!;
    const linked = isLoopDraft() && !dirty && !preview;
    const p = getPanel(root), view = normalizeLoopView(p?.loopView);
    const start = paintLoop(root, linked && playing ? liveFrame : null, linked && playing, loop, view);
    if (p) p.loopView = { ...view, start };
  }
  updateTransport();
}
function stopPlayback() {
  if (takes?.active) takes.finish();
  else audio.stop();
  reference.pause();
  status("Stopped.");
}
function openWavExport() {
  const form = songForm(code);
  const title = savedSongs.find(entry => entry.code === code)?.title ??
    (isLoopDraft() ? loop.title : fullEditions.has(code) ? starter.title : "strudelgedudel");
  const bars = isLoopDraft() ? loop.beats / 4 : !form.playingOther && form.sections.length
    ? form.sections.reduce((sum, section) => sum + section.cycles, 0) : 4;
  try {
    const length = readTake(code)?.take.length;
    exportWav({ code, bpm, name: title, bars: length ?? bars, muted: mixer.blocked(code) }, toast);
  } catch (error) { toast((error as Error).message); }
}
function togglePlayback() {
  if (playing || evaluating) stopPlayback();
  else audio.evaluate(code, bpm, true);
}
function inspectDraft() {
  if (code.length > PLAY_LIMIT) return status("Shorten the draft to 60,000 characters to inspect it.", true);
  clearPreview();
  const leaves = panels(layout);
  if (leaves.some(p => p.view === "events")) openTool("events");
  else addPane("events", undefined, leaves.find(p => p.view === "editor")?.id || activeId, "rows");
  audio.evaluate(code, bpm, false);
}
function setTempo(value: unknown) {
  bpm = tempo(value);
  $$<HTMLInputElement>('[data-field="bpm"]').forEach((e) => {
    if (e !== document.activeElement) e.value = String(bpm);
  });
  save();
  audio.setTempo(bpm);
  paintPlayback();
}
function changeTempo(value: string | number, field = "bpm") {
  if (takes?.active || audio.reference) return bpm;
  const active = findNode(layout, activeId);
  const reworking = isReworkDraft() && active?.type === "panel" && active.view === "rework";
  if (field === "loop-bpm" || (isLoopDraft() && !reworking)) {
    const next = value !== "" && Number.isFinite(Number(value)) ? Math.round(tempo(value)) : loop.bpm;
    changeLoop(() => { loop.bpm = next; }, true);
    return next;
  }
  if (isReworkDraft()) changeRework(draft => { draft.tempo = tempo(value); draft.original = false; });
  else { rememberDraft(); setTempo(value); }
}
const controllerStorage = "strudelgedudel-controller-bindings";
const controllers = createControllers(readStorage(controllerStorage), bindings => {
  try { localStorage.setItem(controllerStorage, JSON.stringify(bindings)); }
  catch { toast("Controller assignments could not be saved."); }
}, () => $$(".controller-panel").forEach(controllers.paint), (action, value) => {
  if (document.querySelector("dialog[open]")) return;
  if (action === "record") takes?.toggle();
  if (action === "takeControl") takes?.control("value", value);
  if (action === "takeMute") takes?.control("mute");
  if (action === "takeSolo") takes?.control("solo");
  if (action === "play") togglePlayback();
  if (action === "stop") stopPlayback();
  if (action === "apply") audio.apply(code, bpm);
  if (action === "previousSection") launches.step(-1);
  if (action === "nextSection") launches.step(1);
  if (action === "resumeSong") launches.resetClock();
  if (action === "slower" || action === "faster") {
    const next = bpm + (action === "slower" ? -1 : 1);
    if (next >= 30 && next <= 240) changeTempo(next);
  }
});
function loadCode(value: string, nextBpm?: number, nextLoop?: Loop, showEditor = true) {
  rememberDraft(true);
  // The working grid is mutable. Never share it with a named song in the registry.
  applyDraft({ code: value, bpm: nextBpm ?? bpm, loop: nextLoop ? normalizeLoop(nextLoop) : loop, rework }, showEditor);
}
function applyDraft(next: Draft | Project, showEditor: boolean) {
  audio.stop();
  const whole = "song" in next;
  const refreshLoop = loop !== next.loop;
  if (whole) {
    reference.pause();
    ({ song, completed, favorites, snapshots } = next);
  }
  rework = next.rework;
  loop = next.loop;
  if (refreshLoop) loopCode = compileLoop(loop);
  code = next.code.replace(/\r\n?/g, "\n");
  mixer.reset();
  // Set the tempo last so autosave observes one coherent project.
  setTempo(next.bpm);
  syncCode();
  if (whole) {
    refreshSnapshots();
    refreshSong();
    refreshReaders();
    panels(layout).filter(p => p.view === "reference").forEach(renderBody);
  }
  if (refreshLoop) panels(layout).filter(p => p.view === "builder").forEach(renderBody);
  panels(layout).filter(p => p.view === "rework").forEach(renderBody);
  events = [];
  inspected = false;
  eventsStale = false;
  refreshEvents();
  if (showEditor) ensureView("editor");
  status(
    "Code loaded. Press Play to hear it.",
  );
}
function startNewSong() {
  openSongPicker({ load(source, tempo) {
    loadCode(source, tempo);
    openTool("editor");
    editors.get(activeId)?.reveal({ from: 0, to: 0 });
    if (!source) status("Type a pattern to begin.");
  } });
}
function syncCode(exceptId?: string, changes?: ChangeSet) {
  takes?.interrupted();
  takes?.indicator();
  mixer.schedule();
  launches.edited();
  if (failedDraft && failedDraft.source !== code) {
    failedDraft = null;
    queueMicrotask(() => paintProblems());
  }
  for (const [id, editor] of editors) if (id !== exceptId) editor.replace(code, changes);
  for (const p of panels(layout).filter(p => p.view === "builder")) {
    const body = paneElements.get(p.id)?.querySelector<HTMLElement>(".loop-builder");
    if (body && (body.dataset.linked === "true") !== isLoopDraft()) renderBody(p);
  }
  for (const p of panels(layout).filter(p => p.view === "rework")) {
    const body = paneElements.get(p.id)?.querySelector<HTMLElement>(".rework");
    if (body && (body.dataset.linked === "true") !== isReworkDraft()) renderBody(p);
  }
  queueMicrotask(paintPlayback);
}
function isReworkDraft() {
  try { return !!rework && code === reworkCode(rework); } catch { return false; }
}
function changeRework(edit: (draft: Rework) => void) {
  if (!rework || !isReworkDraft()) return;
  const next = normalizeRework(rework)!;
  edit(next);
  let source: string;
  try { source = reworkCode(next); } catch (error) { toast("Fix this draft in Code first: " + (error as Error).message); return; }
  rememberDraft();
  const previous = code;
  rework = next;
  code = source;
  setTempo(rework.original ? rework.bpm : rework.tempo);
  audio.reviseLoop(previous, code, bpm);
  syncCode();
  if (inspected) { eventsStale = true; refreshEvents(); }
  const focused = document.activeElement as HTMLElement | null, key = focused?.dataset.rework;
  const pane = focused?.closest("[data-panel-id]");
  panels(layout).filter(p => p.view === "rework").forEach(renderBody);
  if (key) pane?.querySelector<HTMLElement>(`[data-rework="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
function startRework(source: string, title: string, nextBpm: number) {
  const next = normalizeRework({ source, title, bpm: nextBpm, tempo: nextBpm });
  if (!next) { toast("This draft is too long to rework."); return; }
  loadCode(source, nextBpm, undefined, false);
  rework = next;
  save();
  openTool("rework");
  panels(layout).filter(p => p.view === "rework").forEach(renderBody);
}
function isLoopDraft() {
  return code === loopCode && bpm === loop.bpm;
}
function changeLoop(edit: () => void, tempoOnly = false) {
  const linked = isLoopDraft(), previous = loopCode, oldTempo = loop.bpm;
  rememberDraft();
  edit();
  loopCode = compileLoop(loop);
  if (linked) {
    code = loopCode;
    bpm = loop.bpm;
    if (previous !== code || oldTempo !== bpm) {
      audio.reviseLoop(previous, code, bpm);
      if (inspected) { eventsStale = true; refreshEvents(); }
    }
    if (oldTempo !== bpm) {
      $$<HTMLInputElement>('[data-field="bpm"]').forEach(input => {
        if (input !== document.activeElement) input.value = String(bpm);
      });
    }
    syncCode();
  }
  save();
  if (tempoOnly) {
    for (const input of $$<HTMLInputElement>('[data-field="loop-bpm"]')) input.value = String(loop.bpm);
    if (!linked) syncCode();
    return;
  }
  const focused = document.activeElement as HTMLElement | null;
  const key = focused?.dataset.loopKey, pane = focused?.closest("[data-panel-id]");
  panels(layout).filter(p => p.view === "builder").forEach(renderBody);
  if (key) pane?.querySelector<HTMLElement>(`[data-loop-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
function editSource(value: string, id: string, changes: ChangeSet) {
  if (value === code) return;
  if (preview?.button.dataset.action === "preview-code-section") stopPlayback();
  code = value;
  syncCode(id, changes);
  if (inspected && !eventsStale) {
    eventsStale = true;
    refreshEvents();
  }
  save();
}
function snapshotsHTML() {
  return snapshots.length
    ? snapshots
        .map((s, i) =>
          action("restore-snapshot", esc(s.name), `data-index="${i}"`),
        )
        .join("")
    : '<p class="help">No snapshots yet.</p>';
}
function refreshSnapshots() {
  $$(".snapshots").forEach((e) => (e.innerHTML = snapshotsHTML()));
}
function refreshEvents() {
  panels(layout)
    .filter((p) => p.view === "events")
    .forEach(renderBody);
}

function bodyFor(p: Panel): string {
  switch (p.view) {
    case "sheets":
      return learningView(p, completed, favorites);
    case "builder":
      return loopView(loop, p.loopView, p.id, isLoopDraft(), !!loopClip);
    case "rework":
      return reworkView(rework, [...bundledSongs, ...savedSongs], p.subject, code);
    case "functions":
      return catalogView(p, favorites);
    case "language":
      return languageView(p);
    case "detail":
      return action("back-functions", "Back to functions", 'class="back-link"') + detailView(p, favorites);
    case "editor":
      return editorView(p.editorMode, suggestionOrder, codeFormat);
    case "controllers":
      return controllersView();
    case "player":
      return playerView();
    case "events":
      return eventsView(events, totalEvents, inspected, eventsStale);
    case "lessons":
      return learningView(p, completed, favorites);
    case "registry":
      return registryView(p, bundledSongs, savedSongs, !!removedSong, recordFor(defaultSongId));
    case "recording":
      return action("show-registry", "Back to songs", 'class="back-link"') + recordingView(p, recordFor(p.subject), bundledSongs.some(s => s.id === p.subject), p.subject === defaultSongId);
    case "song":
    case "track":
    case "section":
      return songView(p, song);
    case "reference":
      return reference.view(song);
    case "research":
      return researchView(p);
    case "repl":
      return replView();
  }
}
function setNotes(button: HTMLElement, open: boolean) {
  const contents = document.getElementById(button.getAttribute("aria-controls") || "");
  if (!contents) return;
  button.setAttribute("aria-expanded", String(open));
  contents.hidden = !open;
}
function restoreExamples(p: Panel) {
  const pane = paneElements.get(p.id)!;
  if (p.view === "lessons") practice.mount(p.id, pane);
  if (preview?.rebind(pane)) paintPlayback();
}
function renderBody(p: Panel) {
  const el = paneElements.get(p.id);
  if (!el) return;
  const body = el.querySelector<HTMLElement>(".pane-body")!;
  const scroll = paneScroller(body).scrollTop;
  const openSections = el.dataset.view === p.view
    ? new Set(Array.from(body.querySelectorAll<HTMLDetailsElement>("details[data-disclosure][open]"), d => d.dataset.disclosure))
    : new Set<string>();
  const notesState = el.dataset.view === p.view
    ? new Map(Array.from(body.querySelectorAll(".notes-toggle"), button =>
      [button.getAttribute("aria-controls"), button.getAttribute("aria-expanded") === "true"]))
    : new Map<string | null, boolean>();
  const previousSubject = el.dataset.readerSubject;
  const previousView = el.dataset.view;
  editors.get(p.id)?.destroy();
  editors.delete(p.id);
  reference.unmount(body);
  body.innerHTML = bodyFor(p);
  body.querySelectorAll<HTMLDetailsElement>("details[data-disclosure]").forEach(d => {
    if (openSections.has(d.dataset.disclosure)) d.open = true;
  });
  body.querySelectorAll<HTMLElement>(".notes-toggle").forEach(button => {
    const open = notesState.get(button.getAttribute("aria-controls"));
    if (open !== undefined) setNotes(button, open);
  });
  el.dataset.view = p.view;
  restoreExamples(p);
  const scroller = paneScroller(body);
  scroller.scrollTop = scroll;
  if (p.view === "lessons" || p.view === "sheets") {
    updateLearningOutline(body, true);
    scroller.onscroll = () => updateLearningOutline(body);
  }
  el.dataset.editorMode = p.editorMode ?? "development";
  el.dataset.readerSubject = p.subject || "";
  if (p.view === "language") paintLanguage(body, runtimeNames);
  if (p.view === "controllers") controllers.paint(body.querySelector(".controller-panel")!);
  if (["lessons", "functions"].includes(p.view) && p.subject &&
      (previousSubject !== p.subject || previousView !== p.view)) scrollReader(p, p.subject);
  if (nativeStudio && p.view === "recording") {
    const link = body.querySelector('[data-action="copy-song-link"]');
    if (link) link.textContent = "Copy playable link";
  }
  if (p.view === "reference") reference.mount(body);
  if (p.view === "editor") {
    editors.set(p.id, createEditor(body.querySelector(".editor-mount")!, body.querySelector(".performance-stage")!,
      code, (value, changes) => editSource(value, p.id, changes), toast, () => suggestionOrder,
      subject => {
        if (subject.startsWith("runtime:")) return openLanguage(subject.slice(8));
        const existing = panels(layout).find(pane => pane.view === "detail");
        if (existing) { changePanel(existing, { subject }); openTool("detail"); }
        else addPane("detail", subject, p.id);
      }, () => codeFormat));
    if (failedDraft) paintProblems();
    mixer.paint();
    body.querySelector<HTMLInputElement>('[data-field="follow"]')!.checked = p.editorFollow ?? defaultFollow;
    refreshSnapshots();
  }
  if (p.view === "editor" || p.view === "player" || p.view === "builder") paintPlayback();
  if (p.view === "player") launches.paint();
}
function headerFor(p: Panel) {
  const editor = p.view === "editor";
  const splitButtons = editor
    ? action("split-right", "Split right", 'title="Split right · same draft, separate scroll"') +
      action("split-below", "Split below", 'title="Split below · same draft, separate scroll"')
    : action("split-right", "Split", 'title="Open another copy beside this pane"');
  return `<div class="pane-header"><strong class="pane-title">${PANEL_VIEWS[p.view]}</strong><div class="pane-actions">
    ${splitButtons}
    <details class="pane-menu"><summary aria-label="Pane options" title="Pane options">•••</summary><div class="pane-menu-content">
      <label>Show<select data-field="pane-view" aria-label="Pane content">${viewOptions(p.view)}</select></label>
      ${editor ? "" : action("split-below", "Split below")}
      ${action("focus-pane", "Focus", 'class="focus-pane"')}
      ${action("close-pane", "Close pane", 'class="close-pane"')}
    </div></details></div></div><div class="pane-body"></div>`;
}
/** Pane elements remain siblings in the DOM. Resizing never reloads an iframe or audio element. */
function renderWorkspace() {
  const leaves = panels(layout),
    ids = new Set(leaves.map((p) => p.id));
  if (!ids.has(activeId)) activeId = leaves[0].id;
  if (focusedId && !ids.has(focusedId)) focusedId = undefined;
  for (const [id, el] of paneElements)
    if (!ids.has(id)) {
      editors.get(id)?.destroy();
      editors.delete(id);
      toolHistory.delete(id);
      practice.remove(id);
      reference.unmount(el.querySelector<HTMLElement>(".pane-body")!);
      paneResize.unobserve(el);
      el.remove();
      paneElements.delete(id);
    }
  for (const [index, p] of leaves.entries()) {
    let el = paneElements.get(p.id);
    if (!el) {
      el = document.createElement("section");
      el.className = "pane";
      el.dataset.panelId = p.id;
      el.tabIndex = -1;
      el.innerHTML = headerFor(p);
      workspace.append(el);
      paneElements.set(p.id, el);
      paneResize.observe(el);
      renderBody(p);
    } else if (el.dataset.view !== p.view) {
      reference.unmount(el.querySelector<HTMLElement>(".pane-body")!);
      el.innerHTML = headerFor(p);
      renderBody(p);
    }
    el.setAttribute("aria-label", `${PANEL_VIEWS[p.view]} pane`);
    el.style.order = String(index);
    el.classList.toggle("active-pane", p.id === activeId);
    el.querySelector<HTMLButtonElement>(".close-pane")!.disabled =
      leaves.length === 1;
    el.querySelector<HTMLButtonElement>(".focus-pane")!.textContent =
      focusedId === p.id ? "Restore" : "Focus";
  }
  placePanels();
  updateToolNavigation();
  saveLayout();
}
function placePanels() {
  const positions = geometry(layout);
  for (const { panel: p, rect } of positions.leaves) {
    const el = paneElements.get(p.id)!;
    el.hidden = !!focusedId && p.id !== focusedId;
    const r = focusedId === p.id ? { x: 0, y: 0, w: 1, h: 1 } : rect;
    el.style.left = `calc(${r.x * 100}% + 3px)`;
    el.style.top = `calc(${r.y * 100}% + 3px)`;
    el.style.width = `calc(${r.w * 100}% - 6px)`;
    el.style.height = `calc(${r.h * 100}% - 6px)`;
  }
  workspace.classList.toggle("has-focus", !!focusedId);
  const ids = new Set(positions.dividers.map((d) => d.split.id));
  for (const [id, el] of dividerElements)
    if (!ids.has(id)) {
      el.remove();
      dividerElements.delete(id);
    }
  for (const { split: node, bounds: b, position } of positions.dividers) {
    let el = dividerElements.get(node.id);
    if (!el) {
      el = document.createElement("div");
      el.className = "divider";
      el.dataset.dividerId = node.id;
      el.tabIndex = 0;
      el.setAttribute("role", "separator");
      workspace.append(el);
      dividerElements.set(node.id, el);
    }
    const vertical = node.axis === "columns";
    el.hidden = !!focusedId;
    el.dataset.axis = node.axis;
    el.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
    el.setAttribute(
      "aria-label",
      vertical ? "Resize panes left and right" : "Resize panes above and below",
    );
    el.setAttribute("aria-valuenow", String(Math.round(node.ratio * 100)));
    el.setAttribute("aria-valuemin", "15");
    el.setAttribute("aria-valuemax", "85");
    el.style.left = vertical
      ? `calc(${position * 100}% - 3px)`
      : `${b.x * 100}%`;
    el.style.top = vertical
      ? `${b.y * 100}%`
      : `calc(${position * 100}% - 3px)`;
    el.style.width = vertical ? "6px" : `${b.w * 100}%`;
    el.style.height = vertical ? `${b.h * 100}%` : "6px";
  }
}
function getPanel(el: HTMLElement): Panel | undefined {
  const id = el.closest<HTMLElement>("[data-panel-id]")?.dataset.panelId;
  const node = id ? findNode(layout, id) : undefined;
  return node?.type === "panel" ? node : undefined;
}
function paneScroller(body: HTMLElement) {
  return body.querySelector<HTMLElement>(".reader-scroll") ?? body;
}
function changePanel(p: Panel, updates: Partial<Panel>, redraw = true) {
  const next = { ...p, ...updates };
  layout = replaceNode(layout, p.id, next);
  if (redraw) {
    renderBody(next);
    if (next.subject !== p.subject && !["lessons", "functions"].includes(next.view))
      paneScroller(paneElements.get(p.id)!.querySelector(".pane-body")!).scrollTop = 0;
  }
  saveLayout();
}
function scrollReader(p: Panel, subject: string, focus = false) {
  const pane = paneElements.get(p.id);
  const body = pane?.querySelector<HTMLElement>(".pane-body");
  const target = pane?.querySelector<HTMLElement>(`[data-reader-anchor="${CSS.escape(subject)}"]`);
  if (!body || !target) return;
  pane!.dataset.readerSubject = subject;
  const scroller = paneScroller(body);
  scroller.scrollTop = subject === "index" ? 0
    : scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 6;
  if (focus) target.focus({ preventScroll: true });
  if (p.view === "lessons") updateLearningOutline(body);
}
function refreshReaders() {
  panels(layout).filter(p => ["lessons", "sheets", "functions", "detail"].includes(p.view)).forEach(renderBody);
}
function updateToolNavigation() {
  const visible = panels(layout).filter(p => (!focusedId || p.id === focusedId) && navigationGroup[p.view]);
  const selected = visible.find(p => p.id === activeId) || (visible.length === 1 ? visible[0] : undefined);
  for (const button of $$("[data-tool]")) {
    if (selected && button.dataset.tool === navigationGroup[selected.view]) button.setAttribute("aria-current", "location");
    else button.removeAttribute("aria-current");
  }
}
function targetEditor() {
  const id = editors.has(activeId) ? activeId : editors.keys().next().value;
  if (id) {
    if (focusedId && focusedId !== id) { focusedId = undefined; renderWorkspace(); }
    activate(id);
  } else openTool("editor");
  return editors.get(activeId);
}
function openLanguage(key: string) {
  const mini = key.startsWith("mini:") ? Number(key.slice(5)) : -1;
  const query = mini >= 0 ? notation[mini]?.[1] : key;
  openTool("language");
  const p = panels(layout).find(p => p.id === activeId && p.view === "language");
  if (!p) return;
  changePanel(p, { query, category: mini >= 0 ? "Mini-notation" : "All names" });
  const row = paneElements.get(p.id)?.querySelector<HTMLDetailsElement>(
    mini >= 0 ? `[data-notation="${mini}"]` : `[data-runtime-name="${CSS.escape(key)}"]`);
  if (row) { row.open = true; row.querySelector("summary")?.focus(); }
}
function navigate(item: Destination) {
  const { kind, target } = item;
  if (kind === "Songs") return showRecord(target);
  if (kind === "Draft") return targetEditor()?.reveal({ from: item.from!, to: item.to! });
  if (kind === "Language") return openLanguage(target);
  if (kind === "Functions" || kind === "Learn") {
    const view = kind === "Functions" ? "functions" : "lessons";
    openTool(view);
    const p = panels(layout).find(p => p.id === activeId && p.view === view);
    if (p) {
      changePanel(p, { subject: target, query: "", category: undefined, favoritesOnly: false });
      scrollReader(p, target, true);
    }
    return;
  }
  if (target === "record-take") return takes?.toggle();
  if (target === "takes") return takes?.shelf();
  if (target === "export-wav") return openWavExport();
  if (target === "history") return projectFiles.command("history");
  if (target === "new") return startNewSong();
  if (target === "save") return $('[data-action="save-version"]').click();
  if (target === "workspace") return optionsPanel.showPopover();
  if (target === "reference") return $('[data-action="transcribe"]').click();
  if (target === "editor") return targetEditor()?.focus();
  if (target === "next-section") return launches.step(1);
  if (target === "previous-section") return launches.step(-1);
  if (target === "return-clock") return launches.resetClock();
  if (target === "sections") {
    if (!targetEditor()) return;
    const button = paneElements.get(activeId)!.querySelector<HTMLButtonElement>('[data-action="sections"]')!;
    if (button.getAttribute("aria-expanded") !== "true") button.click();
    return button.focus();
  }
  if (target === "edit-part" || target === "comment-part") {
    if (targetEditor()) mixer.atCursor(paneElements.get(activeId)!, target === "comment-part");
    return;
  }
  if (target === "inspect") return inspectDraft();
  if (target === "parts" || target === "add-parts" || target === "reset-mix") {
    if (!targetEditor()) return;
    const pane = paneElements.get(activeId)!;
    const toggle = pane.querySelector<HTMLButtonElement>('[data-action="parts"]')!;
    if (toggle.getAttribute("aria-expanded") !== "true") toggle.click();
    const add = pane.querySelector<HTMLButtonElement>('[data-action="add-parts"]')!;
    if (target === "parts") return (add.disabled ? toggle : add).focus();
    if (target === "add-parts" && add.disabled) return toast("Finish the current code to add parts.");
    return pane.querySelector<HTMLButtonElement>(`[data-action="${target}"]`)!.click();
  }
  if (target === "format") return targetEditor()?.format();
  if (target === "formatting" || target === "snapshot" || target.startsWith("split-")) {
    if (!targetEditor()) return;
    const pane = paneElements.get(activeId)!;
    if (target !== "formatting") return pane.querySelector<HTMLButtonElement>(`[data-action="${target}"]`)?.click();
    pane.querySelector<HTMLButtonElement>('[data-mode="development"]')!.click();
    for (const el of pane.querySelectorAll<HTMLDetailsElement>(".editor-tools, .format-options")) el.open = true;
    pane.querySelector<HTMLElement>("[data-code-format]")?.focus();
    return;
  }
  if (Object.hasOwn(PANEL_VIEWS, target)) openTool(target as PanelView);
}
const destinations = createDestinationIndex();
const goTo = createNavigator(() => destinations(code, [...savedSongs, ...bundledSongs], runtimeNames), navigate);
function switchTool(p: Panel, view: PanelView, subject?: string) {
  const history = toolHistory.get(p.id) || {};
  history[p.view] = p;
  toolHistory.set(p.id, history);
  const next: Panel = (!subject && history[view]) || { type: "panel", id: p.id, view, subject };
  layout = replaceNode(layout, p.id, next);
  activeId = p.id;
  renderWorkspace();
  paneElements.get(p.id)?.focus();
}
function openTool(view: PanelView) {
  $("#more-tools").hidePopover();
  const leaves = panels(layout);
  const existing = leaves.find(p => p.view === view);
  if (existing) {
    if (focusedId && focusedId !== existing.id) focusedId = undefined;
    activeId = existing.id;
    renderWorkspace();
    const pane = paneElements.get(existing.id)!;
    pane.focus();
    if (workspace.classList.contains("stacked")) pane.scrollIntoView({ block: "nearest" });
    return;
  }
  // In the two-pane studio the companion tool can change while the shared editor stays put.
  const companion = leaves.length === 2 && leaves.some(p => p.view === "editor")
    ? leaves.find(p => p.view !== "editor" && navigationGroup[p.view]) : undefined;
  const primary = leaves.length === 1 && view !== "editor" && leaves[0].view !== "editor" ? leaves[0] : undefined;
  const target = leaves.find(p => navigationGroup[p.view] === view) || primary || companion;
  if (target) {
    if (focusedId && focusedId !== target.id) focusedId = undefined;
    switchTool(target, view);
  } else addPane(view);
}
function activate(id: string) {
  activeId = id;
  for (const [key, el] of paneElements)
    el.classList.toggle("active-pane", key === id);
  updateToolNavigation();
}
function addPane(
  view: PanelView,
  subject?: string,
  from = activeId,
  axis: Split["axis"] = "columns",
  copy?: Panel,
) {
  // The two media players have one transport each. Reuse those panes rather than starting duplicate audio.
  const existing = ["reference", "repl"].includes(view)
    ? panels(layout).find((p) => p.view === view)
    : undefined;
  if (existing) {
    focusedId = undefined;
    activate(existing.id);
    renderWorkspace();
    paneElements.get(existing.id)?.focus();
    toast(`${PANEL_VIEWS[view]} is already open.`);
    return;
  }
  if (panels(layout).length >= MAX_PANELS) {
    toast(
      "The workspace has 12 panes. Close a pane or change its content to open another.",
    );
    return;
  }
  focusedId = undefined;
  const ids = new Set(panels(layout).map((p) => p.id));
  const next = splitPanel(layout, from, view, axis, subject);
  const created = panels(next).find(p => !ids.has(p.id));
  if (!created) return;
  const position = copy?.view === "editor" ? editors.get(from)?.position() : undefined;
  if (copy) Object.assign(created, {
    query: copy.query, category: copy.category, favoritesOnly: copy.favoritesOnly,
    editorMode: copy.editorMode, loopView: copy.loopView && { ...copy.loopView },
    ...(view === "editor" && copy.view === "editor" ? { editorFollow: false } : {}),
  });
  layout = next;
  activeId = created.id;
  renderWorkspace();
  if (position) editors.get(created.id)?.restorePosition(position);
  paneElements.get(activeId)?.focus();
}
function ensureView(view: PanelView) {
  const existing = panels(layout).find((p) => p.view === view);
  if (existing) {
    if (focusedId && focusedId !== existing.id) {
      focusedId = undefined;
      renderWorkspace();
    }
    if (workspace.classList.contains("stacked"))
      paneElements.get(existing.id)?.scrollIntoView({ block: "nearest" });
  } else if (panels(layout).length < MAX_PANELS) addPane(view);
  else toast(`Switch an existing pane to ${PANEL_VIEWS[view]} to use this tool.`);
}
function showRecord(id: string, beside = false) {
  if (!recordFor(id)) { toast("This song is not on this device. Import its song JSON to open it."); return; }
  const target = beside ? undefined : panels(layout).find(p => p.view === "recording");
  if (target) {
    changePanel(target, { subject: id, category: undefined, query: undefined });
    focusedId = undefined;
    activate(target.id);
    renderWorkspace();
  } else addPane("recording", id);
}
function appendSong(entry: SongRecord) {
  try {
    const next = mergeRegistry(savedSongs, [entry], bundledSongs.map(s => s.id));
    if (!saveRegistry(next)) return;
    refreshRegistry();
    const id = next.at(-1)!.id;
    showRecord(id);
    toast("Song saved on this device. Export song JSON to keep a portable copy.");
  } catch (error) { toast((error as Error).message); }
}
function refreshSong(exceptId?: string) {
  panels(layout)
    .filter(
      (p) => ["song", "track", "section"].includes(p.view) && p.id !== exceptId,
    )
    .forEach(renderBody);
}
function syncReferenceFields() {
  $$<HTMLInputElement>("[data-reference]").forEach((el) => {
    el.value = song.reference[el.dataset.reference as keyof Song["reference"]];
  });
}
function replaceLayout(name: string) {
  // Reuse matching pane ids, so the code draft, open player and scroll positions survive presets.
  const available = [...panels(layout)];
  const remap = (
    node: ReturnType<typeof presetLayout>,
  ): ReturnType<typeof presetLayout> => {
    if (node.type === "split")
      return { ...node, a: remap(node.a), b: remap(node.b) };
    const index = available.findIndex((p) => p.view === node.view);
    return index < 0 ? node : available.splice(index, 1)[0];
  };
  layout = remap(presetLayout(name));
  focusedId = undefined;
  renderWorkspace();
}
renderWorkspace();
const openSongFragment = () => {
  const id = songIdFromFragment(location.hash);
  if (id) showRecord(id);
};
openSongFragment();
window.addEventListener("hashchange", openSongFragment);

workspace.addEventListener("pointerdown", (event) => {
  const target = event.target as HTMLElement,
    dividerId = target.dataset.dividerId;
  const p = getPanel(target);
  if (p) activate(p.id);
  if (!dividerId) return;
  event.preventDefault();
  target.focus();
  target.setPointerCapture(event.pointerId);
  workspace.classList.add("resizing");
  const move = (e: PointerEvent) => {
    const d = geometry(layout).dividers.find((d) => d.split.id === dividerId);
    if (!d) return;
    const box = workspace.getBoundingClientRect(),
      vertical = d.split.axis === "columns";
    const position = vertical
      ? (e.clientX - box.left) / box.width
      : (e.clientY - box.top) / box.height;
    layout = setRatio(
      layout,
      dividerId,
      (position - (vertical ? d.bounds.x : d.bounds.y)) /
        (vertical ? d.bounds.w : d.bounds.h),
    );
    placePanels();
  };
  const finish = () => {
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", finish);
    target.removeEventListener("pointercancel", finish);
    workspace.classList.remove("resizing");
    saveLayout();
  };
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", finish);
  target.addEventListener("pointercancel", finish);
});
workspace.addEventListener("focusin", (event) => {
  const el = event.target as HTMLElement, p = getPanel(el);
  if (el.matches(".drum-pad")) {
    const previous = el.closest(".loop-grid")?.querySelector<HTMLElement>('.drum-pad[tabindex="0"]');
    if (previous) previous.tabIndex = -1;
    el.tabIndex = 0;
  }
  if (p) activate(p.id);
});
document.addEventListener("keydown", (event) => {
  const el = event.target as HTMLElement,
    id = el.dataset.dividerId;
  if (el.matches('.arr-grid [data-route-track]') && arrangement.keydown(event)) return;
  if (el.matches(".drum-pad") && !event.ctrlKey && !event.altKey && !event.metaKey && focusDrumPad(el, event.key, (drum, index) => {
    const p = getPanel(el);
    if (!p) return;
    changePanel(p, { loopView: { ...normalizeLoopView(p.loopView), start: Math.floor(index / loop.stepsPerBeat), follow: false } });
    paneElements.get(p.id)?.querySelector<HTMLElement>(`[data-loop-key="${drum}-${index}"]`)?.focus();
  }))
    event.preventDefault();
  if (id) {
    const node = findNode(layout, id);
    if (node?.type === "split") {
      const keys =
        node.axis === "columns"
          ? ["ArrowLeft", "ArrowRight"]
          : ["ArrowUp", "ArrowDown"];
      if ([...keys, "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const step = event.shiftKey ? 0.1 : 0.025;
        layout = setRatio(
          layout,
          id,
          event.key === "Home"
            ? 0.15
            : event.key === "End"
              ? 0.85
              : node.ratio + (event.key === keys[0] ? -step : step),
        );
        placePanels();
        saveLayout();
      }
    }
  }
});
window.addEventListener("keydown", event => {
  const target = event.target as Element;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.code === "KeyN") {
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) startNewSong();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === "KeyK") {
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) goTo(event.shiftKey ? "Draft" : "All");
    return;
  }
  if (target.closest("dialog[open]")) return;
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.code === "KeyR") {
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) takes?.toggle();
    return;
  }
  if (event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey &&
      ["BracketLeft", "BracketRight", "Backslash"].includes(event.code)) {
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (event.code === "Backslash") launches.resetClock();
    else launches.step(event.code === "BracketLeft" ? -1 : 1);
    return;
  }
  if ((event.ctrlKey || event.metaKey) && !event.altKey && target.closest(".editor-mount .cm-content") &&
      ((!event.shiftKey && event.code === "Period") || (event.shiftKey && event.code === "Slash"))) {
    const pane = getPanel(target as HTMLElement);
    if (!pane) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) mixer.atCursor(paneElements.get(pane.id)!, event.code === "Slash");
    return;
  }
  if (event.key === "Escape") {
    if (document.querySelector(":popover-open")) return;
    const menu = document.querySelector<HTMLDetailsElement>(".pane-menu[open]");
    if (menu) {
      menu.open = false;
      menu.querySelector<HTMLElement>("summary")!.focus();
      event.preventDefault();
      return;
    }
  }
  if (event.key === "Escape" && target.closest(".cm-content")) {
    const pane = getPanel(target as HTMLElement);
    if (pane && (practice.dismiss(pane.id, target) || editors.get(pane.id)?.dismissAssist())) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
  }
  if (target.closest(".cm-panel, .cm-dialog") ||
      (event.key === "Escape" && target.closest(".cm-editor")?.querySelector(".cm-search, .cm-goto-line"))) return;
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    if (target.closest(".practice-editor")) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (event.shiftKey) audio.apply(code, bpm);
    else audio.evaluate(code, bpm, true);
  } else if (event.key === "Escape" && !optionsPanel.matches(":popover-open")) {
    stopPlayback();
  } else if (event.code === "Space" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
      !optionsPanel.matches(":popover-open") &&
      !(event.target as Element).closest('input, textarea, select, button, a, summary, audio, .wave, [contenteditable]:not([contenteditable="false"]), [role="separator"]')) {
    event.preventDefault();
    if (!event.repeat) togglePlayback();
  }
}, true);

function syncTypeIndent(row: Element) {
  const kind = row.querySelector<HTMLSelectElement>("[data-chain-category]")!.value;
  row.querySelector<HTMLSelectElement>("[data-chain-type-depth]")!.value = String(codeFormat.typeDepths[kind] ?? 0);
}
function updateCodeFormat(next: CodeFormat) {
  const width = codeFormat.indent;
  codeFormat = normalizeCodeFormat(next);
  for (const selector of $$<HTMLSelectElement>("[data-code-format]"))
    selector.value = String(codeFormat[selector.dataset.codeFormat as keyof CodeFormat]);
  $$(".type-indent").forEach(syncTypeIndent);
  if (width !== codeFormat.indent) for (const editor of editors.values()) editor.setIndentation(codeFormat.indent);
  try { localStorage.setItem(FORMAT_STORAGE, JSON.stringify(codeFormat)); }
  catch { toast("Could not save formatting preferences."); }
}
document.addEventListener("input", (event) => {
  const el = event.target as HTMLInputElement,
    field = el.dataset.field,
    p = getPanel(el);
  const row = el.closest(".type-indent");
  if (row) {
    if (el.matches("[data-chain-category]")) return syncTypeIndent(row);
    const category = row.querySelector<HTMLSelectElement>("[data-chain-category]")!.value;
    return updateCodeFormat({ ...codeFormat, typeDepths: { ...codeFormat.typeDepths, [category]: Number(el.value) } });
  }
  const setting = el.dataset.codeFormat as Exclude<keyof CodeFormat, "typeDepths"> | undefined;
  if (setting && Object.hasOwn(codeFormat, setting)) {
    updateCodeFormat({ ...codeFormat, [setting]: setting === "chains" ? el.value : Number(el.value) });
    return;
  }
  if (field === "follow" && p?.view === "editor") {
    changePanel(p, { editorFollow: el.checked }, false);
    return;
  }
  if (field === "loop-title") {
    loop.title = el.value.slice(0, 80);
    for (const peer of $$<HTMLInputElement>('[data-field="loop-title"]')) if (peer !== el) peer.value = loop.title;
    save();
  }
  if (field === "search" && p) {
    changePanel(p, { query: el.value }, false);
    paneElements.get(p.id)!.querySelector(".catalog-results")!.innerHTML =
      catalogResults({ ...p, query: el.value }, favorites);
    restoreExamples(p);
    paneScroller(paneElements.get(p.id)!.querySelector(".pane-body")!).scrollTop = 0;
  }
  if ((field === "language-search" || field === "language-scope") && p) {
    changePanel(p, field === "language-search" ? { query: el.value } : { category: el.value }, false);
    paintLanguage(paneElements.get(p.id)!.querySelector<HTMLElement>(".pane-body")!, runtimeNames);
  }
  if (field === "learning-search" && p) {
    changePanel(p, { query: el.value }, false);
    const body = paneElements.get(p.id)!.querySelector<HTMLElement>(".pane-body")!;
    body.querySelector(".learning-results")!.innerHTML = learningResults({ ...p, query: el.value }, completed, favorites);
    restoreExamples(p);
    paneScroller(body).scrollTop = 0;
    updateLearningOutline(body, true);
  }
  if (field === "registry-search" && p) {
    changePanel(p, { query: el.value }, false);
    paneElements.get(p.id)!.querySelector(".registry-results")!.innerHTML = registryResults({ ...p, query: el.value }, bundledSongs, savedSongs);
  }
  if (el.dataset.songField && p?.view === "recording") {
    const entry = savedSongs.find(s => s.id === p.subject);
    if (!entry) return;
    const field = el.dataset.songField;
    const next = { ...entry, updatedAt: new Date().toISOString() };
    if (["title", "artist", "summary", "notes", "key", "kind"].includes(field)) (next as any)[field] = el.value;
    if (field === "bpm") next.bpm = tempo(el.value);
    if (field === "tags") next.tags = el.value.split(",");
    if (field === "source-url") {
      const url = safeSourceUrl(el.value);
      // Keep the previous source while a new URL is only partly typed.
      if (el.value && !url) return;
      next.sources = url ? [{ title: "Reference", url, note: "User supplied reference." }, ...entry.sources.slice(1)] : entry.sources.slice(1);
    }
    const normalized = normalizeRecord(next);
    if (saveRegistry(savedSongs.map(s => s.id === entry.id ? normalized : s))) {
      refreshRegistry(p.id);
      const pane = paneElements.get(p.id)!;
      pane.querySelector<HTMLAnchorElement>("[data-official-song]")!.href = officialSongUrl(recordSource(normalized));
      const timeline = sectionTimeline(normalized);
      pane.querySelectorAll<HTMLElement>("[data-section-time]").forEach(el => {
        const section = timeline[Number(el.dataset.sectionTime)];
        el.textContent = `${clockTime(section.startSeconds)}–${clockTime(section.endSeconds)}`;
      });
      const duration = pane.querySelector("[data-song-duration]");
      if (duration && timeline.length) duration.textContent = `${clockTime(timeline.at(-1)!.endSeconds)} at ${normalized.bpm} BPM`;
    }
  }
  if (p && arrangement.input(el, p)) return;
  if (el.dataset.reference) {
    const field = el.dataset.reference as keyof Song["reference"];
    song.reference[field] = el.value;
    save();
  }
});
document.addEventListener("change", (event) => {
  const el = event.target as HTMLInputElement,
    field = el.dataset.field,
    p = getPanel(el);
  if (field === "suggestion-order") {
    suggestionOrder = el.value === "alphabetic" ? "alphabetic" : "use-case";
    for (const select of $$<HTMLSelectElement>('[data-field="suggestion-order"]')) select.value = suggestionOrder;
    try { localStorage.setItem(SUGGESTION_STORAGE, JSON.stringify(suggestionOrder)); }
    catch { /* The preference still applies for this session. */ }
    return;
  }
  if (p?.view === "lessons" && (field === "learning-chapter" || field === "learning-section")) {
    changePanel(p, { subject: el.value }, false);
    scrollReader(p, el.value);
    return;
  }
  if (field === "loop-beats") changeLoop(() => resizeLoop(loop, Number(el.value), normalizeLoopView(p?.loopView).extend));
  if (field === "loop-grid") changeLoop(() => setLoopGrid(loop, Number(el.value)));
  if (el.dataset.loopView && p) {
    const key = el.dataset.loopView, view = normalizeLoopView(p.loopView);
    changePanel(p, { loopView: normalizeLoopView({ ...view, [key]: key === "follow" ? el.checked : key === "zoom" ? Number(el.value) : el.value }) });
  }
  if (el.dataset.loopLevel && Object.hasOwn(loop.levels, el.dataset.loopLevel)) {
    const voice = el.dataset.loopLevel as keyof Loop["levels"];
    changeLoop(() => { loop.levels[voice] = Math.min(100, Math.max(0, Math.round(Number(el.value) || 0))); });
  }
  if (field === "bpm" || field === "loop-bpm") {
    const next = changeTempo(el.value, field);
    if (next !== undefined) el.value = String(next);
    return;
  }
  if (field === "rework-source" && p) changePanel(p, { subject: el.value });
  if (el.dataset.rework) {
    const key = el.dataset.rework;
    changeRework(draft => {
      draft.original = false;
      const settings = { ...draft.settings, [key]: key === "echo" ? el.checked : Number(el.value) };
      draft.settings = normalizeRework({ ...draft, settings })!.settings;
    });
  }
  if (field === "loop-note" && pitches.some(note => note === el.value)) {
    const i = Number(el.dataset.index);
    if (Number.isInteger(i) && i >= 0 && i < loop.beats) changeLoop(() => { loop.notes[i] = el.value; });
  }
  if (field === "loop-sound" && Object.hasOwn(timbres, el.value))
    changeLoop(() => { loop.sound = el.value as keyof typeof timbres; });
  if (field === "loop-reverb") changeLoop(() => { loop.reverb = el.checked; });
  if (field === "loop-echo") changeLoop(() => { loop.echo = el.checked; });
  if (el.id === "workspace-display") {
    displayMode = el.value;
    updateDisplay();
    try {
      localStorage.setItem(DISPLAY_STORAGE, JSON.stringify(displayMode));
    } catch {
      toast("The workspace view preference could not be saved.");
    }
    return;
  }
  if (el.id === "layout-preset" && el.value) {
    replaceLayout(el.value);
    el.value = "";
    optionsPanel.hidePopover();
    return;
  }
  if (field === "pane-view" && p) {
    const view = el.value as PanelView;
    const existing = ["reference", "repl"].includes(view)
      ? panels(layout).find((x) => x.id !== p.id && x.view === view)
      : undefined;
    if (existing) {
      el.value = p.view;
      focusedId = undefined;
      activate(existing.id);
      renderWorkspace();
      paneElements.get(existing.id)?.focus();
      toast(`${PANEL_VIEWS[view]} is already open.`);
      return;
    }
    layout = replaceNode(layout, p.id, { ...p, view, subject: undefined });
    renderWorkspace();
  }
  if (field === "category" && p) {
    changePanel(p, { category: el.value });
    paneScroller(paneElements.get(p.id)!.querySelector(".pane-body")!).scrollTop = 0;
    paneElements.get(p.id)?.querySelector<HTMLElement>('[data-field="category"]')?.focus({ preventScroll: true });
  }
  if ((field === "registry-origin" || field === "study-part") && p) changePanel(p, { category: el.value });
  if ((field === "voice-choice" || field === "section-choice") && p)
    changePanel(p, { subject: el.value });
  if (p && arrangement.change(el, p)) return;
});

function locateToken(el: HTMLElement) {
  if (liveSource !== code) return;
  const range = { from: Number(el.dataset.from), to: Number(el.dataset.to) };
  ensureView("editor");
  editors.values().next().value?.reveal(range);
}
document.addEventListener("pointerdown", event => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action="locate-token"]');
  if (target && event.button === 0) {
    event.preventDefault();
    locateToken(target);
  }
});
document.addEventListener("click", (event) => {
  for (const menu of $$<HTMLDetailsElement>(".pane-menu[open]"))
    if (!menu.contains(event.target as Node)) menu.open = false;
  const el = (event.target as HTMLElement).closest<HTMLElement>(
    "[data-action]",
  );
  if (!el) return;
  const p = getPanel(el),
    subject = el.dataset.subject,
    name = el.dataset.action;
  const paneMenu = el.closest<HTMLDetailsElement>(".pane-menu");
  if (paneMenu) { paneMenu.open = false; paneMenu.querySelector<HTMLElement>("summary")!.focus(); }
  if (name === "add-pane")
    addPane($<HTMLSelectElement>("#add-view").value as PanelView);
  if (optionsPanel.contains(el)) optionsPanel.hidePopover();
  if ($("#more-tools").contains(el)) $("#more-tools").hidePopover();
  if (name && projectFiles.command(name)) return;
  if (p && arrangement.command(el, p)) return;
  if (name === "record-take") return takes?.toggle();
  if (name === "takes") return takes?.shelf();
  if (name === "edit-take") return takes?.editCurrent();
  if (launches.command(el) || mixer.command(el)) return;
  if (name === "export-wav") return openWavExport();
  if (name === "back-functions") openTool("functions");
  if (name === "open-tool") {
    const view = el.dataset.tool as PanelView;
    openTool(view);
    if (view === "editor") editors.get(activeId)?.focus();
  }
  if (name === "navigate") goTo();
  if (name === "mix-prev" || name === "mix-next") mixer.page(el, name === "mix-next" ? 1 : -1);
  if (name === "outline") goTo("Draft");
  if (name === "parts" || name === "sections") {
    if (p) editors.get(p.id)?.closeSuggestions();
    mixer.togglePanel(el);
  }
  if (name === "add-parts" && p) {
    openSongPicker({ insert: (ids, rhythm) => {
      projectFiles.checkpoint("Before adding parts");
      return editors.get(p.id)?.addParts(ids, rhythm);
    } });
  }
  if (name === "go-part" && subject && p) {
    const lane = mixer.find(subject);
    if (lane) editors.get(p.id)?.reveal({ from: lane.from, to: lane.from });
  }
  if (name === "reset-mix" || name === "mute" || name === "solo") {
    if (name === "reset-mix") mixer.reset();
    else if (subject) mixer.toggle(name, subject);
    takes?.mixChanged(name === "reset-mix" ? undefined : subject);
    if (inspected && !eventsStale) { eventsStale = true; refreshEvents(); }
    if (preview) toast("Play the draft to hear this mix.");
  }
  if (name === "language-example" && subject) navigate({ kind: "Functions", target: subject, label: "", detail: "" });
  if (name === "notation-load" && notation[Number(el.dataset.index)]) loadCode(notation[Number(el.dataset.index)][3]);
  if (name === "more-language" && p) paintLanguage(paneElements.get(p.id)!.querySelector<HTMLElement>(".pane-body")!, runtimeNames, Number(el.dataset.limit));
  if (name === "new-song") startNewSong();
  if (name === "toggle-notes") setNotes(el, el.getAttribute("aria-expanded") !== "true");
  if (name === "toggle-controller" && ["pad", "midi", "x1"].includes(el.dataset.controllerSource || ""))
    void controllers.toggle(el.dataset.controllerSource as ControllerSource);
  if (name === "learn-controller" && Object.hasOwn(controllerActions, el.dataset.learnController || ""))
    controllers.learn(el.dataset.learnController as ControllerAction);
  if (name === "clear-controller" && Object.hasOwn(controllerActions, el.dataset.clearController || ""))
    controllers.clear(el.dataset.clearController as ControllerAction);
  if (name === "reset-controllers") controllers.reset();
  if (name === "transcribe") {
    openTool("reference");
    ensureView("editor");
  }
  if (name === "rework-current") startRework(code, isLoopDraft() ? loop.title : "Current draft", bpm);
  if (name === "rework-load") {
    const entry = recordFor(el.dataset.songId);
    if (entry) startRework(entry.code, entry.title, entry.bpm);
  }
  if (name === "rework-resume" && rework) {
    try { loadCode(reworkCode(rework), rework.original ? rework.bpm : rework.tempo, undefined, false); }
    catch (error) { toast((error as Error).message); }
  }
  if (name === "rework-compare") changeRework(draft => { draft.original = el.dataset.original === "true"; });
  if (name === "rework-reset") changeRework(draft => { draft.settings = reworkDefaults(); draft.tempo = draft.bpm; draft.original = false; });
  if (name === "save-version") {
    const dialog = $<HTMLDialogElement>("#save-version-dialog");
    dialog.querySelector<HTMLInputElement>("input")!.value = isLoopDraft() ? loop.title : isReworkDraft() ? rework!.title + " variation" : "My song";
    $("#save-error").hidden = true;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>("input")!.select();
  }
  if (name === "cancel-save") $<HTMLDialogElement>("#save-version-dialog").close();
  if (name === "loop-groove" && el.dataset.groove && Object.hasOwn(grooves, el.dataset.groove))
    changeLoop(() => applyGroove(loop, el.dataset.groove as keyof typeof grooves));
  if (name === "loop-vary") changeLoop(() => varyGroove(loop));
  if (name === "loop-double") changeLoop(() => resizeLoop(loop, loop.beats * 2, normalizeLoopView(p?.loopView).extend));
  if (p?.view === "builder") {
    const root = paneElements.get(p.id)!.querySelector<HTMLElement>(".loop-builder")!;
    const start = Number(root.dataset.start), span = Number(root.dataset.span), end = Math.min(loop.beats, start + span);
    if (name === "loop-seek" || name === "loop-page") changePanel(p, { loopView: {
      ...normalizeLoopView(p.loopView), follow: false,
      start: Math.max(0, Math.min(loop.beats - 1, name === "loop-seek" ? Number(el.dataset.beat) : start + Number(el.dataset.direction) * span)),
    } });
    if (name === "loop-copy") {
      loopClip = copyLoopRange(loop, start, end);
      $$<HTMLButtonElement>('[data-action="loop-paste"]').forEach(button => { button.disabled = false; });
      toast(`Copied beats ${start + 1}–${end}.`);
    }
    if (name === "loop-paste" && loopClip) {
      changeLoop(() => pasteLoopRange(loop, loopClip!, start));
      toast(`Pasted beats ${start + 1}–${Math.min(loop.beats, start + loopClip.beats)}.`);
    }
    if (name === "loop-clear") changeLoop(() => clearLoopRange(loop, start, end));
  }
  if (name === "loop-mute" && el.dataset.voice && Object.hasOwn(loop.muted, el.dataset.voice))
    changeLoop(() => { const voice = el.dataset.voice as keyof Loop["muted"]; loop.muted[voice] = !loop.muted[voice]; });
  if (name === "find-code" && p) editors.get(p.id)?.find();
  if (name === "format-code" && p) editors.get(p.id)?.format();
  if (name === "suggest-code" && p) editors.get(p.id)?.suggest();
  if (name === "definition-code" && p) editors.get(p.id)?.definition();
  if (name === "back-code" && p) editors.get(p.id)?.back();
  if (name === "line-code" && p) editors.get(p.id)?.goToLine();
  if (name === "reader-jump" && p && subject) {
    changePanel(p, { subject }, false);
    scrollReader(p, subject, true);
  }
  if (name === "reader-filter" && p) {
    changePanel(p, { favoritesOnly: el.dataset.favorites === "true" });
    paneScroller(paneElements.get(p.id)!.querySelector(".pane-body")!).scrollTop = 0;
    paneElements.get(p.id)?.querySelector<HTMLElement>('.reader-tabs [aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  if (name === "favorite" && p && subject && normalizeFavorites([subject]).length) {
    favorites = favorites.includes(subject) ? favorites.filter(id => id !== subject) : [...favorites, subject];
    save();
    refreshReaders();
    const pane = paneElements.get(p.id)!;
    (pane.querySelector<HTMLElement>(`[data-action="favorite"][data-subject="${CSS.escape(subject)}"]`) ||
      pane.querySelector<HTMLElement>('.reader-tabs [aria-pressed="true"]'))?.focus({ preventScroll: true });
  }
  if (name === "sheet-track") loadCode(exampleTrack, 120);
  if (name === "sheet-compare" || name === "preview-effect") {
    const effect = sheets.effects.groups.flatMap(group => group.entries).find(row => row.id === el.dataset.effect);
    if (effect && name === "preview-effect") previewExample(el, effectComparison(effect));
    else if (effect) loadCode(effectComparison(effect), 120);
  }
  if (name === "save-sheet" && (el.dataset.sheet === "track" || el.dataset.sheet === "effects"))
    download("strudel-" + el.dataset.sheet + ".md", sheetMarkdown(el.dataset.sheet), "text/markdown");
  if (name === "go-to-error" && p && failedDraft?.source === code && failedDraft.problem.range)
    editors.get(p.id)?.reveal(failedDraft.problem.range);
  if (name === "loop-hit" && el.dataset.drum && Object.hasOwn(DRUMS, el.dataset.drum)) {
    const drum = el.dataset.drum as Drum, i = Number(el.dataset.index);
    if (Number.isInteger(i) && i >= 0 && i < loop.beats * loop.stepsPerBeat) changeLoop(() => {
      loop.drums[drum][i] = !loop.drums[drum][i];
    });
  }
  if (name === "load-loop") {
    loadCode(loopCode, loop.bpm, undefined, false);
    audio.evaluate(code, bpm, true);
  }
  if (name === "arrange-loop" && p?.view === "builder") {
    const source = arrangeLoop(loop);
    if (source && source.length <= REGISTRY_LIMITS.code) {
      loadCode(source, loop.bpm);
      audio.evaluate(code, bpm, true);
    }
  }
  if (name === "editor-mode" && p?.view === "editor") {
    const mode = el.dataset.mode === "performance" ? "performance" : "development";
    changePanel(p, { editorMode: mode === "performance" ? mode : undefined }, false);
    const pane = paneElements.get(p.id)!;
    pane.dataset.editorMode = mode;
    pane.querySelector<HTMLElement>(".performance-stage")!.hidden = mode !== "performance";
    for (const button of pane.querySelectorAll<HTMLElement>("[data-action='editor-mode']"))
      button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    paintPlayback();
  }
  if (name === "split-right" || name === "split-below") {
    if (p) {
      const view = ["reference", "repl"].includes(p.view) ? "editor" : p.view;
      addPane(
        view,
        p.subject,
        p.id,
        name === "split-right" ? "columns" : "rows",
        p,
      );
    }
  }
  if (name === "close-pane" && p) {
    layout = closePanel(layout, p.id);
    renderWorkspace();
  }
  if (name === "focus-pane" && p) {
    focusedId = focusedId === p.id ? undefined : p.id;
    renderWorkspace();
  }
  if (name === "open-beside" && p)
    addPane(el.dataset.view as PanelView, subject, p.id);
  if (name === "read-here" && p) {
    changePanel(p, p.view === "functions" ? { subject, query: "", category: undefined, favoritesOnly: false } : { subject });
    if (subject) scrollReader(p, subject, true);
  }
  if (name === "load-function") {
    const value = functionCode(subject);
    if (value) loadCode(value);
  }
  if (name === "preview-function") {
    const source = functionCode(subject);
    if (source) previewExample(el, source);
  }
  if (name === "try-lesson" && p && subject) practice.toggle(p.id, subject, el, lessonState({ ...p, subject }).step.code);
  if (name === "preview-lesson" && p && subject) previewExample(el, practice.source(p.id, subject) ?? lessonState({ ...p, subject }).step.code);
  if (name === "locate-token" && event.detail === 0) locateToken(el);
  if (name === "toggle-play") togglePlayback();
  if (name === "apply-edits") {
    audio.apply(code, bpm);
    (editors.get(activeId) || editors.values().next().value)?.focus();
  }
  if (name === "inspect") inspectDraft();
  if (name === "inspect-hit" && p?.view === "events") {
    const hit = events[Number(el.dataset.hit)];
    if (hit) showEvent(paneElements.get(p.id)!, el, hit, eventsStale ? null : code);
  }
  if (name === "event-location" && !eventsStale)
    targetEditor()?.reveal({ from: Number(el.dataset.from), to: Number(el.dataset.to) });
  if (name === "practice" && (fullEditions.has(code) || drumEditions.has(code))) {
    loadCode(drumEditions.has(code) ? starter.code : drumLoop, starter.bpm);
    audio.evaluate(code, bpm, true);
  }
  if (name === "hold-targets") {
    el.setAttribute("aria-pressed", String(el.getAttribute("aria-pressed") !== "true"));
    paintPlayback();
  }
  if (name === "snapshot") {
    if (snapshots.length >= 8) projectFiles.checkpoint("Before snapshot replacement");
    snapshots.unshift({
      name: `Snapshot · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`,
      code, bpm,
    });
    snapshots = snapshots.slice(0, 8);
    const persisted = save();
    refreshSnapshots();
    toast(persisted ? "Snapshot saved with its tempo." : "Snapshot kept in memory. Export your project.");
  }
  if (name === "restore-snapshot") {
    const snapshot = snapshots[Number(el.dataset.index)];
    if (snapshot) loadCode(snapshot.code, snapshot.bpm);
  }
  if (name === "export-code") {
    try { download("strudelgedudel-pattern.strudel", portableSource(code)); }
    catch (error) { toast((error as Error).message); }
  }
  if (name === "recover-registry" && registry.backup !== null) download("registry-recovery.json", registry.backup, "application/json");
  if (name === "load-lesson" && p && subject) {
    loadCode(practice.source(p.id, subject) ?? lessonState({ ...p, subject }).step.code);
    if (el.dataset.play === "true") audio.evaluate(code, bpm, true);
  }
  if (name === "lesson-complete" && p && subject) {
    completed = completed.includes(subject) ? completed.filter(id => id !== subject) : [...completed, subject];
    save();
    refreshReaders();
    paneElements.get(p.id)?.querySelector<HTMLElement>(`[data-action="lesson-complete"][data-subject="${CSS.escape(subject)}"]`)?.focus({ preventScroll: true });
  }
  if (name === "all-docs" && p) changePanel(p, { subject: undefined });
  if (name === "load-repl" && p) {
    audio.stop();
    reference.pause();
    let text: string;
    try { text = portableSource(code); }
    catch (error) { return toast((error as Error).message); }
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    bytes.forEach((b) => (binary += String.fromCharCode(b)));
    const url = `https://strudel.cc/#${encodeURIComponent(btoa(binary))}`,
      frame = document.createElement("iframe");
    frame.src = url;
    frame.title = "Official Strudel REPL";
    frame.allow = "autoplay; midi";
    paneElements
      .get(p.id)!
      .querySelector(".repl-mount")!
      .replaceChildren(frame);
  }
  if (name === "unload-repl" && p)
    paneElements.get(p.id)!.querySelector(".repl-mount")!.replaceChildren();
  if (name === "show-registry") openTool("registry");
  if (name === "read-song" && p?.view === "registry" && !panels(layout).some(p => p.view === "recording"))
    switchTool(p, "recording", el.dataset.songId!);
  else if (name === "read-song" || name === "song-beside") showRecord(el.dataset.songId!, name === "song-beside");
  if (name === "all-song-sections" && p) changePanel(p, { query: undefined });
  if (name === "export-registry") download("strudelgedudel-song-registry.json", JSON.stringify(registryDocument(savedSongs), null, 2), "application/json");
  if (name === "import-registry") $<HTMLInputElement>("#registry-file").click();
  if (name === "undo-delete-song" && removedSong) {
    const restore = removedSong;
    if (savedSongs.length >= REGISTRY_LIMITS.songs) { toast("Remove a song to make room for restoring this one."); return; }
    const restored = mergeRegistry(savedSongs, [restore], bundledSongs.map(s => s.id));
    if (saveRegistry(restored)) { removedSong = undefined; refreshRegistry(); showRecord(restored.at(-1)!.id); toast("Song restored."); }
  }
  const entry = recordFor(el.dataset.songId);
  if (entry) {
    if (name === "default-record") {
      const next = entry.id === defaultSongId ? "" : entry.id;
      try {
        localStorage.setItem(DEFAULT_SONG_STORAGE, JSON.stringify(next));
        defaultSongId = next;
        refreshRegistry();
        if (p) paneElements.get(p.id)?.querySelector<HTMLElement>('[data-action="default-record"]')?.focus({ preventScroll: true });
        toast(next ? "Default song set to " + entry.title + "." : "Default song cleared.");
      } catch {
        toast("Could not save the default song.");
      }
    }
    if (name === "section-beside" && p) {
      const ids = new Set(panels(layout).map(p => p.id));
      addPane("recording", entry.id, p.id);
      const created = findNode(layout, activeId);
      if (created?.type === "panel" && !ids.has(created.id))
        changePanel(created, { query: `section:${el.dataset.sectionIndex}`, category: p.category });
    }
    if (name === "load-record" || (name === "edit-saved-loop" && entry.loop)) {
      loadCode(entry.code, entry.bpm, entry.loop);
      if (name === "edit-saved-loop") openTool("builder");
    }
    if (name === "load-study") {
      try { loadCode(studySource(entry, Number(el.dataset.sectionIndex), p?.category || "all"), entry.bpm); }
      catch (error) { toast((error as Error).message); }
    }
    if (name === "download-song") download(`${entry.id}.strudel`, recordSource(entry));
    if (name === "export-song") download(`${entry.id}.json`, JSON.stringify(registryDocument([entry]), null, 2), "application/json");
    if (name === "duplicate-song") {
      const now = new Date().toISOString();
      appendSong({ ...entry, id: newSongId(), title: `${entry.title} — copy`, createdAt: now, updatedAt: now });
    }
    if (name === "save-record-code" && savedSongs.some(s => s.id === entry.id)) {
      try {
        const next = normalizeRecord({ ...entry, code, bpm, loop: isLoopDraft() ? loop : undefined, updatedAt: new Date().toISOString() });
        if (saveRegistry(savedSongs.map(s => s.id === entry.id ? next : s))) {
          previousRecord = entry;
          refreshRegistry();
          toast("Current draft saved to this song. Undo saved code restores the previous version.");
        }
      } catch (error) { toast((error as Error).message); }
    }
    if (name === "undo-record-code") {
      if (previousRecord?.id === entry.id) {
        const restore = normalizeRecord({ ...entry, code: previousRecord.code, bpm: previousRecord.bpm, loop: previousRecord.loop });
        if (saveRegistry(savedSongs.map(s => s.id === entry.id ? restore : s))) {
          previousRecord = entry; refreshRegistry(); toast("Previous saved code restored.");
        }
      } else toast("No saved code change to undo for this song in this session.");
    }
    if (name === "remove-song" && savedSongs.some(s => s.id === entry.id)) {
      if (saveRegistry(savedSongs.filter(s => s.id !== entry.id))) {
        removedSong = entry; refreshRegistry(); ensureView("registry"); toast("Song removed. Undo removal is available in the registry.");
      }
    }
    if (name === "copy-song-link") {
      const url = new URL(nativeStudio ? officialSongUrl(recordSource(entry)) : location.href);
      if (!nativeStudio) url.hash = songFragment(entry.id);
      const input = p ? paneElements.get(p.id)?.querySelector<HTMLInputElement>(".entry-link") : undefined;
      if (input) { input.value = url.href; input.hidden = false; input.select(); }
      navigator.clipboard?.writeText(url.href).then(() => toast(nativeStudio ? "Playable Strudel link copied." : "Entry link copied. Local songs need their JSON export on other devices."))
        .catch(() => toast("Select and copy the entry link shown in the song pane."));
    }
  }
});
$("#registry-file").addEventListener("change", async (event) => {
  const input = event.target as HTMLInputElement, file = input.files?.[0];
  if (!file) return;
  try {
    if (file.size > REGISTRY_LIMITS.file) throw new Error("Choose a registry up to 32 MiB.");
    const incoming = parseRegistry(JSON.parse(await file.text()));
    const next = mergeRegistry(savedSongs, incoming, bundledSongs.map(s => s.id));
    if (saveRegistry(next)) { refreshRegistry(); toast(`Imported ${incoming.length} songs. Existing songs and the code draft were preserved.`); }
  } catch (error) { toast(error instanceof Error ? error.message : "Could not import songs."); }
  input.value = "";
});
$("#save-version-form").addEventListener("submit", event => {
  event.preventDefault();
  const title = $<HTMLInputElement>('#save-version-form input[name="title"]').value.trim();
  try {
    if (!title) throw new Error("Enter a name.");
    if (savedSongs.length >= REGISTRY_LIMITS.songs) throw new Error("Songs is full. Export or remove a saved song first.");
    const now = new Date().toISOString();
    const entry = normalizeRecord({ id: newSongId(), title, code, bpm, loop: isLoopDraft() ? loop : undefined, createdAt: now, updatedAt: now });
    if (!saveRegistry([...savedSongs, entry])) throw new Error("Could not save. Export your project to keep a copy.");
    if (isLoopDraft()) { loop.title = title; save(); }
    refreshRegistry();
    $<HTMLDialogElement>("#save-version-dialog").close();
    toast("Saved " + title + ".");
  } catch (error) {
    $("#save-error").textContent = (error as Error).message;
    $("#save-error").hidden = false;
  }
});
window.addEventListener("pagehide", () => {
  audio.stop();
  reference.dispose();
});

declare global { interface Window { atlasDesktop?: { onCommand(callback: (command: string) => void): void } } }
window.atlasDesktop?.onCommand(command => {
  if (command === "new-song") startNewSong();
  else if (command === "play") audio.evaluate(code, bpm, true);
  else if (command === "inspect") inspectDraft();
  else if (command === "stop") stopPlayback();
  else if (command === "build-loop") openTool("builder");
  else if (command === "rework-song") openTool("rework");
  else if (command === "studio-layout") {
    replaceLayout("studio");
    $<HTMLSelectElement>("#layout-preset").value = "";
  } else if (["import-project", "export-project", "show-registry"].includes(command)) {
    document.querySelector<HTMLButtonElement>('[data-action="' + command + '"]')?.click();
  }
});
