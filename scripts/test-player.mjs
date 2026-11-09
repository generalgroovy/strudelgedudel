import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const profile = await mkdtemp(join(tmpdir(), "atlas-player-test-"));
const platform = process.platform;
const executablePath = process.argv[2] || join(root, ".local", "packages", "Strudel Atlas-" + platform + "-" + process.arch,
  platform === "win32" ? "Strudel Atlas.exe" : "strudel-atlas");
const args = ["--user-data-dir=" + profile];
let app, page;
const errors = [];
async function launch() {
  app = await electron.launch({ executablePath, args, chromiumSandbox: true, timeout: 40000 });
  assert.equal(await realpath(await app.evaluate(({ app }) => app.getPath("userData"))), await realpath(profile));
  page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", msg => { if (msg.type() === "error") console.error("Renderer:", msg.text().slice(0, 320)); });
  await page.context().route(/^https?:/, route => route.abort());
  await page.waitForFunction(() => document.querySelector("#engine-status")?.textContent === "Ready to play.");
  assert.equal(page.url(), "atlas://studio/index.html");
}
const codeBox = () => page.getByRole("textbox", { name: "Strudel code" }).first();
const waitFor = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 12000 });
try {
  await launch();
  const song = page.locator("[data-player-title]");
  assert.equal(await song.textContent(), "Breakbeat 199");
  const top = page.locator(".app-header");
  const play = top.getByRole("button", { name: "Play", exact: true });
  assert.equal(await page.getByRole("button", { name: "Play", exact: true }).count(), 1);
  assert.equal(await page.getByRole("button", { name: "Apply edits" }).isVisible(), false);
  const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentSize());
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(750, 590));
  await waitFor(() => document.querySelector("#workspace").classList.contains("stacked"));
  await top.getByRole("button", { name: "Workspace" }).click();
  await page.getByLabel("Workspace view").selectOption("split");
  await waitFor(() => !document.querySelector("#workspace").classList.contains("stacked"));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.getByLabel("Workspace view").selectOption("auto");
  await page.keyboard.press("Escape");
  await app.evaluate(({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setContentSize(width, height), size);
  await top.getByRole("button", { name: "Songs", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search songs" }).fill("199");
  await page.getByRole("button", { name: "Breakbeat 199", exact: true }).click();
  assert.equal(await page.locator(".pane").count(), 2);
  await page.getByRole("button", { name: "Back to songs" }).click();
  assert.equal(await page.getByRole("searchbox", { name: "Search songs" }).inputValue(), "199");
  await top.getByRole("button", { name: "Lessons", exact: true }).click();
  assert.equal(await page.locator('[data-field="lesson"]').isVisible(), true);
  await top.getByRole("button", { name: "Functions" }).click();
  const search = page.getByRole("searchbox", { name: "Search functions" });
  await search.fill("slow");
  await page.locator('[data-action="read-function"]').first().click();
  await page.getByRole("button", { name: "Back to functions" }).click();
  assert.equal(await search.inputValue(), "slow");
  await top.getByRole("button", { name: "Player", exact: true }).click();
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
  await page.getByRole("button", { name: "Undo load" }).click();
  assert.match(await page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code), /const PART = 'drums'/);
  assert.equal(await play.isVisible(), true);
  await page.getByRole("region", { name: "Live player pane" }).focus();
  await page.keyboard.press("Space");
  await top.getByRole("button", { name: "Stop", exact: true }).waitFor();
  await top.getByRole("button", { name: "Workspace" }).click();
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
  if (dirname(resolve(profile)) === resolve(tmpdir()) && basename(profile).startsWith("atlas-player-test-")) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
