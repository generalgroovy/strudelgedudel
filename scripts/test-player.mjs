import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";
import { exerciseEditor } from "./check-editor.mjs";
import { openStudioTool } from "./studio-navigation.mjs";
import { exerciseRework } from "./check-rework.mjs";
import { exerciseLengths } from "./check-loop-length.mjs";
import { exerciseControllers } from "./check-controllers.mjs";
import { exerciseWorkbench } from "./check-workbench.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const testRoot = await mkdtemp(join(tmpdir(), "atlas-player-test-"));
const profile = join(testRoot, "Strudel Atlas");
const platform = process.platform;
const executablePath = process.argv[2] || join(root, ".local", "packages", "strudelgedudel-" + platform + "-" + process.arch,
  platform === "win32" ? "strudelgedudel.exe" : "strudelgedudel");
let app, page;
const errors = [];
async function launch(usePreviousProfile = false) {
  const args = usePreviousProfile ? [] : ["--user-data-dir=" + profile];
  app = await electron.launch({ executablePath, args, env: { ...process.env, XDG_CONFIG_HOME: testRoot }, chromiumSandbox: true, timeout: 40000 });
  assert.equal(await realpath(await app.evaluate(({ app }) => app.getPath("userData"))), await realpath(profile));
  assert.equal(await realpath(await app.evaluate(({ app }) => app.getPath("sessionData"))), await realpath(profile));
  assert.equal(await app.evaluate(({ app }) => app.getName()), "strudelgedudel");
  page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", msg => { if (msg.type() === "error") console.error("Renderer:", msg.text().slice(0, 320)); });
  await page.context().route(/^https?:/, route => route.abort());
  await page.waitForFunction(() => document.querySelector("#engine-status")?.textContent === "Ready to play.", undefined, { timeout: 40000 });
  assert.equal(page.url(), "atlas://studio/index.html");
  assert.equal(await page.title(), "strudelgedudel");
  assert.equal(await page.locator(".brand").innerText(), "strudelgedudel");
}
const codeBox = () => page.getByRole("textbox", { name: "Strudel code" }).first();
const waitFor = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 12000 });
const project = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")));
async function exerciseNewSong() {
  const before = await project();
  await openStudioTool(page, "Songs");
  const registry = page.getByRole("region", { name: "Song registry pane", exact: true });
  await registry.getByRole("button", { name: "Breakbeat 199", exact: true }).click();
  const preference = page.getByRole("region", { name: "Saved song pane" }).getByRole("button", { name: "Default song", exact: true });
  await preference.click();
  assert.equal(await preference.getAttribute("aria-pressed"), "true");
  assert.equal((await project()).code, before.code);
  await openStudioTool(page, "Songs");
  await registry.getByRole("button", { name: "New song", exact: true }).click();
  const starter = await project();
  assert.match(starter.code, /^\/\/ New song in D minor/);
  assert.equal(starter.bpm, 120);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await waitFor(() => document.querySelectorAll(".sounding-token").length > 0);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal((await project()).code, before.code);
  assert.equal((await project()).bpm, before.bpm);
  await registry.getByRole("button", { name: "Open default", exact: true }).click();
  assert.match((await project()).code, /^\/\/ Breakbeat 199/);
  assert.equal((await project()).bpm, 199);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("strudelgedudel-default-song"))), "breakbeat-199");
  console.log("Packaged New song plays the template, supports Undo, and keeps the selected default song.");
}
async function importProject(data) {
  await page.locator("#project-file").setInputFiles({
    name: "project.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)),
  });
  await waitFor(code => JSON.parse(localStorage.getItem("strudel-atlas-v1"))?.code === code &&
    document.querySelector("#toast")?.textContent.startsWith("Project imported"), data.code);
}
async function exerciseBuilder(top, play) {
  assert.equal(await page.locator(".pane").count(), 1);
  assert.equal(await page.getByRole("region", {name: "Learning pane"}).isVisible(), true);
  const original = await project();
  const chapterList = page.getByRole("navigation", { name: "Chapter list", exact: true });
  await chapterList.getByRole("button", { name: "Mini-notation", exact: true }).click();
  assert.equal(await chapterList.getByRole("button", { name: "Mini-notation", exact: true }).getAttribute("aria-current"), "location");
  assert.ok(await page.getByRole("region", { name: "Lesson content" }).evaluate(el => el.scrollTop > 0));
  assert.equal((await project()).code, original.code);
  for (const name of ["Rework", "Learn", "Songs", "Experiment"]) {
    await openStudioTool(page, name);
    assert.equal(await page.locator(".pane").count(), 1, "main navigation reuses a single pane");
    assert.equal((await project()).code, original.code, "browsing never replaces the draft");
  }
  const make = page.getByRole("region", { name: "Make pane" });
  assert.equal(await make.getByRole("combobox", { name: "Steps per beat" }).isVisible(), false);
  assert.equal(await make.getByLabel("Melody sound").isVisible(), true);
  await make.locator(".pane-menu summary").click();
  await page.keyboard.press("Escape");
  assert.equal(await make.locator(".pane-menu").evaluate(el => el.open), false);
  assert.equal(await make.locator(".pane-menu summary").evaluate(el => document.activeElement === el), true);
  if (process.env.STRUDELGEDUDEL_SIMPLE_SCREENSHOT) await page.screenshot({path: process.env.STRUDELGEDUDEL_SIMPLE_SCREENSHOT});
  await openStudioTool(page, "Transcribe");
  assert.equal(await page.getByRole("region", {name: "Reference audio pane"}).isVisible(), true);
  assert.equal(await codeBox().isVisible(), true);
  assert.equal((await project()).code, original.code);
  await openStudioTool(page, "Experiment");
  const builder = page.getByRole("region", { name: "Make pane" });
  await builder.locator(".pane-menu summary").click();
  await builder.getByRole("button", {name: "Focus", exact: true}).click();
  assert.equal(await page.locator('[data-view="editor"]').isVisible(), false);
  await builder.locator(".pane-menu summary").click();
  await builder.getByRole("button", {name: "Restore", exact: true}).click();
  assert.equal(await page.locator('[data-view="editor"]').isVisible(), true);
  const stop = top.getByRole("button", { name: "Stop", exact: true });
  assert.equal(await builder.isVisible(), true);
  assert.equal(await builder.locator(".drum-pad").count(), 24);
  assert.equal(await builder.locator('.drum-pad[aria-pressed="true"]').count(), 2);
  assert.equal((await project()).bpm, 120);
  const snare = builder.getByRole("button", { name: "Snare, beat 2", exact: true });
  assert.equal(await snare.getAttribute("data-suggested"), "");
  await builder.getByRole("button", { name: "Kick, beat 1", exact: true }).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  assert.equal(await snare.evaluate(el => document.activeElement === el && el.tabIndex === 0), true);
  await play.click();
  await waitFor(() => document.querySelector(".sounding-pad[data-drum=kick]") && document.querySelector(".sounding-token")?.textContent === "c2");
  await waitFor(() => /Bar [2-9]/.test(document.querySelector("[data-loop-clock]").textContent));
  await snare.focus();
  await page.keyboard.press("Space");
  await waitFor(() => document.querySelector(".sounding-pad[data-drum=snare]") &&
    [...document.querySelectorAll(".sounding-token")].some(el => el.textContent === "white"));
  assert.doesNotMatch(await builder.locator("[data-loop-clock]").innerText(), /Bar 1\b/);
  assert.equal(await snare.getAttribute("aria-pressed"), "true");
  assert.equal(await snare.evaluate(el => document.activeElement === el), true);
  await builder.getByRole("button", { name: "Snare, beat 4", exact: true }).click();
  await builder.getByRole("button", { name: "Hi-hat, after beat 2", exact: true }).click();
  await waitFor(() => document.querySelector(".sounding-pad[data-drum=hat]") &&
    [...document.querySelectorAll(".sounding-token")].some(el => el.textContent === "pink"));
  if (process.env.ATLAS_BUILDER_SCREENSHOT) await page.screenshot({ path: process.env.ATLAS_BUILDER_SCREENSHOT });
  await builder.getByLabel("Note on beat 1").selectOption("c4");
  await builder.getByLabel("Note on beat 3").selectOption("g4");
  await waitFor(() => document.querySelector('[data-note-beat="2"].at-tick') &&
    [...document.querySelectorAll(".sounding-token")].some(el => el.textContent === "g4"));
  const number = top.getByLabel("Tempo (BPM)");
  await number.fill("150");
  await number.press("Enter");
  await builder.getByLabel("Melody sound").selectOption("sawtooth");
  await builder.getByRole("checkbox", { name: /Reverb/ }).check();
  // Check the actual scheduler's tempo and instrument after live edits.
  await openStudioTool(page, "Player");
  await waitFor(() => document.querySelector("[data-playing-bpm]")?.textContent === "150" &&
    [...document.querySelectorAll(".voice-row")].some(row => row.textContent.includes("sawtooth")));
  await top.getByRole("button", { name: "Experiment", exact: true }).click();
  const composed = await project();
  assert.equal(composed.bpm, 150);
  assert.match(composed.code, /room\(0\.35\)/);
  assert.match(composed.code, /'sawtooth'/);
  await builder.getByRole("button", { name: "Arrange track", exact: true }).click();
  await waitFor(() => document.querySelector(".sounding-token")?.textContent === "c2");
  assert.match((await project()).code, /arrange\([\s\S]*\/\/ Breakdown/);
  assert.deepEqual((await project()).loop, composed.loop);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.deepEqual(await project(), composed);
  await play.click();
  await top.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Kitchen break");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  assert.equal(await page.locator(".pane").count(), 2);
  assert.equal(await builder.isVisible(), true);
  composed.loop.title = "Kitchen break";
  await stop.click();
  await openStudioTool(page, "Songs");
  await page.getByRole("button", { name: "Kitchen break", exact: true }).click();
  await page.getByRole("button", { name: "Load full song" }).click();
  assert.equal((await project()).code, composed.code);
  assert.equal((await project()).bpm, 150);
  const handwritten = `note("a3").s('sine') // handwritten`;
  await codeBox().fill(handwritten);
  const tempoInput = page.locator('.global-tempo input');
  await tempoInput.fill("137");
  await tempoInput.press("Tab");
  await top.getByRole("button", { name: "Experiment", exact: true }).click();
  await builder.getByRole("button", { name: "Hi-hat, beat 4", exact: true }).click();
  assert.equal((await project()).code, handwritten);
  assert.equal((await project()).bpm, 137);
  assert.equal(await play.isVisible(), true);
  await builder.getByRole("button", { name: "Load & play loop" }).click();
  await waitFor(() => document.querySelector(".sounding-pad") && document.querySelector(".sounding-token"));
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal((await project()).code, handwritten);
  assert.equal((await project()).bpm, 137);
  assert.equal(await play.isVisible(), true);
  const exportedModel = (await project()).loop;
  await openStudioTool(page, "Songs");
  await page.getByRole("button", { name: "Kitchen break", exact: true }).click();
  await page.getByRole("button", { name: "Edit saved loop" }).click();
  assert.deepEqual((await project()).loop, composed.loop);
  assert.equal(await builder.getByRole("button", { name: "Hi-hat, beat 4", exact: true }).getAttribute("aria-pressed"), "false");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.deepEqual((await project()).loop, exportedModel);
  assert.equal((await project()).code, handwritten);
  await app.close(); app = undefined;
  // Linux can redirect its entire configuration home into the fixture. Restart
  // without a profile override and recover the old project, registry and layout.
  await launch(platform === "linux");
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-registry-v1")).songs.length > 0));
  assert.deepEqual((await project()).loop, exportedModel);
  assert.equal((await project()).code, handwritten);
  assert.equal(await page.getByRole("button", { name: "Load & play loop" }).isVisible(), true);
  const beforeImport = await project();
  await importProject({ version: 1, song: beforeImport.song, code: 'note("d3")', bpm: 94 });
  assert.deepEqual((await project()).loop.notes, ["~", "~", "~", "~"]);
  assert.equal((await project()).bpm, 94);
  await importProject({ version: 1, ...beforeImport });
  assert.deepEqual((await project()).loop, exportedModel);
  assert.equal(await page.getByRole("button", { name: "Play", exact: true }).isVisible(), true);
  console.log("Packaged loop builder passed real pad/source timing, continuous live edits, melody, tempo, sound, saving, draft protection, undo and restart.");
}
try {
  await launch();
  await exerciseBuilder(page.locator(".app-header"), page.getByRole("button", { name: "Play", exact: true }));
  await exerciseLengths(page, app, project, importProject);
  await exerciseRework(page, project, importProject);
  await exerciseEditor(page);
  const song = page.locator("[data-player-title]");
  const top = page.locator(".app-header");
  const play = top.getByRole("button", { name: "Play", exact: true });
  assert.equal(await page.getByRole("button", { name: "Play", exact: true }).count(), 1);
  assert.equal(await page.getByRole("button", { name: "Apply edits" }).isVisible(), false);
  const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentSize());
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(750, 590));
  await waitFor(() => document.querySelector("#workspace").classList.contains("stacked"));
  await openStudioTool(page, "Workspace");
  await page.getByLabel("Workspace view").selectOption("split");
  await waitFor(() => !document.querySelector("#workspace").classList.contains("stacked"));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.ok(await top.evaluate(el => {
    const groups = [...el.querySelectorAll(".tool-nav, .transport-controls, .utility-nav")];
    const centers = groups.map(group => {
      const { top, height } = group.getBoundingClientRect();
      return top + height / 2;
    });
    return Math.max(...centers) - Math.min(...centers) < 2;
  }), "transport and navigation fit on one row at a narrow desktop width");
  await page.getByLabel("Workspace view").selectOption("auto");
  await page.keyboard.press("Escape");
  await app.evaluate(({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setContentSize(width, height), size);
  await openStudioTool(page, "Songs");
  await page.getByRole("searchbox", { name: "Search songs" }).fill("199");
  await page.getByRole("button", { name: "Breakbeat 199", exact: true }).click();
  await page.getByRole("button", { name: "Load full song" }).click();
  const arrangement = await project();
  assert.equal(await page.locator(".pane").count(), 2);
  await page.getByRole("button", { name: "Back to songs" }).click();
  assert.equal(await page.getByRole("searchbox", { name: "Search songs" }).inputValue(), "199");
  await openStudioTool(page, "Learn");
  assert.equal(await page.getByRole("navigation", { name: "Chapters" }).isVisible(), true);
  await openStudioTool(page, "Functions");
  const search = page.getByRole("searchbox", { name: "Search functions" });
  await search.fill("slow");
  const slow = page.locator('[data-reader-anchor="slow"]');
  assert.ok((await slow.locator("pre").innerText()).includes("slow"));
  const side = slow.getByRole("group", { name: "Actions for slow", exact: true });
  assert.ok(await side.evaluate(el => el.getBoundingClientRect().left >= el.previousElementSibling.getBoundingClientRect().right));
  await slow.getByRole("button", { name: "Favorite slow", exact: true }).click();
  const reference = page.getByRole("region", { name: "Functions pane" });
  await reference.getByRole("button", { name: "Favorites", exact: true }).click();
  assert.equal(await reference.locator(".function-row").count(), 1);
  await reference.getByRole("button", { name: "All", exact: true }).click();
  assert.equal(await search.inputValue(), "slow");
  const notes = slow.getByRole("button", { name: /^Notes for / });
  assert.equal(await notes.getAttribute("aria-expanded"), "false");
  assert.equal(await slow.locator(".reference-notes").isVisible(), false);
  assert.ok(await notes.evaluate(el => el.nextElementSibling?.matches("h3")));
  await notes.click();
  assert.equal(await slow.locator(".reference-notes").isVisible(), true);
  await notes.click();
  assert.equal(await slow.locator(".reference-notes").isVisible(), false);
  await notes.click();
  await slow.locator('[data-action="read-here"]').first().click();
  assert.equal(await search.inputValue(), "");
  assert.equal(await reference.locator(".function-row:focus").count(), 1);
  assert.equal((await project()).code, arrangement.code);
  await openStudioTool(page, "Player");
  assert.equal(await song.textContent(), "Breakbeat 199");
  assert.equal(await page.locator(".pane").count(), 2);
  await play.click();
  await waitFor(() => document.querySelectorAll(".sounding-token").length > 0 &&
    document.querySelector("[data-playing-bpm]")?.textContent === "199");
  await waitFor(() => Number(document.querySelector("[data-bar]")?.textContent) >= 2);
  console.log("Electron audio output active:", await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.isCurrentlyAudible()));
  console.log("199 BPM arrangement advances, with live source marks inside the installed editor.");
  if (process.env.ATLAS_PLAYER_SCREENSHOT) {
    await waitFor(() => Number(document.querySelector("[data-bar]")?.textContent) >= 9 && document.querySelectorAll(".voice-row").length >= 3);
    await page.screenshot({ path: process.env.ATLAS_PLAYER_SCREENSHOT });
  }
  await page.getByRole("button", { name: "Hold list" }).click();
  await page.getByRole("button", { name: "Resume list" }).waitFor();
  const held = await page.locator(".source-list").innerText();
  const heldBar = await page.locator("[data-bar]").innerText();
  await waitFor(previous => document.querySelector("[data-bar]").textContent !== previous, heldBar);
  assert.equal(await page.locator(".source-list").innerText(), held);
  await page.getByRole("button", { name: "Resume list" }).click();
  await page.getByRole("button", { name: "Play drum loop" }).click();
  await waitFor(() => document.querySelector("[data-song-section]")?.textContent.includes("Drums only") &&
    document.querySelector(".sounding-token") && document.querySelector(".play-state")?.textContent === "Playing");
  assert.match(await page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code), /const PART = 'drums'/);
  await page.getByRole("button", { name: "Play full song" }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).waitFor();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.match(await page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code), /const PART = 'drums'/);
  assert.equal(await play.isVisible(), true);
  await page.getByRole("region", { name: "Live player pane" }).focus();
  await page.keyboard.press("Space");
  await top.getByRole("button", { name: "Stop", exact: true }).waitFor();
  await openStudioTool(page, "Workspace");
  assert.equal(await page.getByLabel("Workspace view").isVisible(), true);
  await page.keyboard.press("Escape");
  assert.equal(await top.getByRole("button", { name: "Stop", exact: true }).isVisible(), true);
  await page.keyboard.press("Escape");
  await waitFor(() => !document.querySelector(".sounding-token, .beat-cell.current"));
  const pattern = '// 🎵 offsets include Unicode\nsetcps(1)\nstack(note("c4 ~ g4 ~").s(\'sine\'), note("e4 ~ ~ a4").s(\'triangle\'))';
  await codeBox().fill(pattern);
  await page.keyboard.press("Control+Enter");
  await waitFor(() => {
    const labels = [...document.querySelectorAll(".sounding-token")].map(n => n.textContent);
    return labels.includes("c4") && labels.includes("e4") && document.querySelector("[data-beat]")?.textContent === "1";
  });
  await waitFor(() => document.querySelector("[data-beat]")?.textContent === "2" && !document.querySelector(".sounding-token"));
  await waitFor(() => document.querySelector("[data-beat]")?.textContent === "3" && document.querySelector(".sounding-token")?.textContent === "g4");
  const target = page.getByRole("button", { name: /L3\s*g4/ });
  await target.click();
  assert.equal(await page.evaluate(() => window.getSelection()?.toString()), "g4");
  await codeBox().fill('note("b3").s(\'triangle\')');
  await waitFor(() => document.querySelector(".draft-state")?.textContent?.includes("Edited") && !document.querySelector(".sounding-token"));
  await top.getByRole("button", { name: "Apply edits" }).click();
  await waitFor(() => document.querySelector(".sounding-token")?.textContent === "b3");
  assert.equal(await top.getByRole("button", { name: "Apply edits" }).isVisible(), false);
  await page.locator('[data-view="editor"] .pane-menu summary').click();
  await page.locator('[data-view="editor"] [data-action="split-below"]').click();
  await waitFor(() => document.querySelectorAll(".cm-editor").length === 2 && document.querySelectorAll(".sounding-token").length === 2);
  await page.keyboard.press("Escape");
  await waitFor(() => !document.querySelector(".sounding-token, .beat-cell.current"));
  await page.locator('[data-action="inspect"]').first().click();
  await waitFor(() => document.querySelector("#engine-status")?.textContent?.includes("Inspected"));
  assert.equal(await page.locator(".sounding-token").count(), 0);
  assert.equal(await page.getByRole("region", { name: "Events pane" }).isVisible(), true);
  await codeBox().focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Space");
  assert.equal(await play.isVisible(), true);
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code.endsWith(" ")));
  await app.close(); app = undefined;
  await launch();
  assert.match(await codeBox().innerText(), /b3/);
  assert.equal(await page.locator(".cm-editor").count(), 2);
  assert.equal(await page.locator(".sounding-token").count(), 0);
  const favorites = ["lesson:first-loop:1", "sheet:effects:delay", "function:slow"];
  assert.deepEqual(new Set((await project()).favorites), new Set(favorites));
  const exported = { version: 1, ...await project() };
  await importProject({ ...exported, favorites: [] });
  assert.deepEqual((await project()).favorites, []);
  await importProject(exported);
  assert.deepEqual(new Set((await project()).favorites), new Set(favorites));
  // An older sheet pane opens at its corresponding chapter in Learning.
  await page.evaluate(() => localStorage.setItem("strudel-atlas-layout-v1", JSON.stringify({
    type: "split", id: "old-sheets", axis: "columns", ratio: .48,
    a: { type: "panel", id: "sheet", view: "sheets", subject: "effects", query: "delaytime" },
    b: { type: "panel", id: "code", view: "editor" },
  })));
  await app.close(); app = undefined;
  await launch();
  const learning = page.getByRole("region", { name: "Learning pane" });
  assert.equal(await learning.getByRole("searchbox", { name: "Search learning" }).inputValue(), "delaytime");
  assert.equal(await learning.locator(".sheet-entry").count(), 1);
  assert.deepEqual(new Set((await project()).favorites), new Set(favorites));
  assert.equal((await project()).code, exported.code);
  const readingSize = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentSize());
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(760, 590));
  await openStudioTool(page, "Workspace");
  await page.getByLabel("Workspace view").selectOption("split");
  await page.keyboard.press("Escape");
  await learning.getByRole("searchbox", { name: "Search learning" }).fill("");
  const chapter = learning.getByRole("combobox", { name: "Chapter", exact: true });
  const section = learning.getByRole("combobox", { name: "Section", exact: true });
  const offset = (await chapter.boundingBox()).y;
  await chapter.selectOption("sheet:effects");
  const secondGroup = await section.locator("option").nth(1).getAttribute("value");
  await section.selectOption(secondGroup);
  assert.equal(await section.inputValue(), secondGroup);
  assert.equal(await learning.locator(".pane-body").evaluate(el => el.scrollWidth <= el.clientWidth), true);
  const chapterBelowControls = await learning.evaluate(el => {
    const section = el.querySelector('[data-reader-anchor="' + el.querySelector('[data-field="learning-section"]').value + '"]');
    const controls = el.querySelector(".reader-controls");
    return section.getBoundingClientRect().top >= controls.getBoundingClientRect().bottom - 1;
  });
  assert.ok(chapterBelowControls);
  await learning.getByRole("region", { name: "Lesson content" }).evaluate(el => { el.scrollTop = 0; });
  await waitFor(() => document.querySelector('[data-field="learning-chapter"]').value === "first-loop");
  assert.equal(await section.inputValue(), "first-loop:0");
  assert.equal((await chapter.boundingBox()).y, offset, "chapter picker stays still during lesson scrolling");
  if (process.env.STRUDELGEDUDEL_LEARNING_SCREENSHOT)
    await page.screenshot({ path: process.env.STRUDELGEDUDEL_LEARNING_SCREENSHOT.replace(".png", "-narrow.png") });
  await openStudioTool(page, "Workspace");
  await page.getByLabel("Workspace view").selectOption("auto");
  await page.keyboard.press("Escape");
  await app.evaluate(({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setContentSize(width, height), readingSize);
  console.log("Reading passed restart, favorite imports, old sheet recovery and narrow-pane navigation.");
  // An earlier installation could have a persisted layout before its first draft save.
  await page.evaluate(() => {
    localStorage.removeItem("strudel-atlas-v1");
    localStorage.setItem("strudel-atlas-layout-v1", JSON.stringify({ type: "split", id: "old-layout", axis: "columns", ratio: .36,
      a: { type: "panel", id: "old-player", view: "player" }, b: { type: "panel", id: "old-code", view: "editor" } }));
  });
  await app.close(); app = undefined;
  await launch();
  assert.equal(await page.locator("[data-player-title]").textContent(), "Breakbeat 199");
  assert.equal(await page.locator('.global-tempo input').inputValue(), "199");
  assert.equal(await page.getByRole("region", { name: "Make pane" }).count(), 0);
  const previousEdition = arrangement.code.replace("// Breakbeat 199 | strudelgedudel", "// Breakbeat 199 | Strudel Atlas");
  assert.notEqual(previousEdition, arrangement.code);
  await importProject({ ...arrangement, version: 1, code: previousEdition });
  await page.getByRole("button", { name: "Play drum loop" }).click();
  await waitFor(() => document.querySelector("[data-playing-bpm]")?.textContent === "199");
  assert.match((await project()).code, /const PART = 'drums'/);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await exerciseNewSong();
  await exerciseControllers(page);
  await exerciseWorkbench(page);
  await app.close(); app = undefined;
  await launch();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "pine");
  assert.equal(await page.locator("html.compact").count(), 1);
  assert.equal(await page.locator(".cm-editor").first().evaluate(el => getComputedStyle(el).fontSize), "16px");
  assert.deepEqual(errors, []);
  console.log("Packaged desktop passed navigation and back, one transport, drum loop and return, undo, holding a live target list, safe shortcuts, edit/apply, split panes, event inspection and restart persistence.");
} catch (error) {
  if (page && !page.isClosed()) {
    console.error("Status:", await page.locator("#engine-status").textContent({ timeout: 1000 }).catch(() => ""));
    console.error("Markers:", await page.locator(".sounding-token").allTextContents().catch(() => []));
  }
  throw error;
} finally {
  if (app) await app.close();
  if (dirname(resolve(testRoot)) === resolve(tmpdir()) && basename(testRoot).startsWith("atlas-player-test-")) {
    await rm(testRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
