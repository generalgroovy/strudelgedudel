import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

export async function exerciseTakes(page) {
  await openStudioTool(page, "Code");
  const pane = page.locator('.pane[data-view="editor"]').first();
  const box = pane.getByRole("textbox", { name: "Strudel code" });
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const old = await draft();
  const write = async source => {
    await box.press("Control+a");
    if (source) await page.keyboard.insertText(source);
    else await box.press("Backspace");
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, source);
  };
  const desk = page.locator("#take-dock");
  const editor = page.locator("#take-editor[open]");
  const record = page.locator("#record-take");
  const song = [
    "setcps(0.5)",
    'const pulse = s("sine*8").gain(.02)',
    'const second = s("triangle*4").gain(.01)',
    "arrange(",
    "  [32, stack(pulse, second)], // Start",
    "  [2, stack(second, pulse)] // End",
    ")",
  ].join("\n");
  const rows = code => code.split("// @take ")[1].split("\n").slice(1, -1).map(s => JSON.parse(s.slice(3)));
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudelgedudel-takes-v1"))[0].code);
  const tick = async () => {
    const time = await desk.locator("[data-take-time]").innerText();
    await page.waitForFunction(old => document.querySelector("[data-take-time]")?.textContent !== old, time);
  };
  await write(song);
  const parts = pane.locator('[data-action="parts"]');
  const gain = pane.locator('.mix-edit[data-subject="name/pulse"] [data-control="gain"] input[type="range"]');
  if (!await pane.locator('.part-mixer[data-mode="parts"]').isVisible()) await parts.click();
  if (!await gain.isVisible()) await pane.locator('[data-action="edit-part"][data-subject="name/pulse"]').click();
  await record.click();
  await desk.waitFor();
  await gain.press("ArrowRight");
  await tick();
  assert.equal(await desk.locator("[data-take-readout]").textContent(), "0.03");
  assert.equal(await draft(), song);
  await desk.locator("[data-take-release]").click();
  assert.equal(await gain.inputValue(), "0.02");
  await parts.click();
  await tick();
  await desk.getByLabel("Jump timing").selectOption("beat");
  await desk.getByLabel("Loop").check();
  await desk.getByRole("button", { name: "Jump to End" }).click();
  await desk.getByText("Looping · End", { exact: true }).waitFor();
  await desk.locator('[data-take-mute="name/second"]').click();
  await tick();
  await desk.locator('[data-take-solo="name/pulse"]').click();
  await tick();
  await desk.locator("[data-take-control]").selectOption("pan");
  const slider = desk.locator("[data-take-value]");
  await slider.press("End");
  await tick();
  await slider.press("Home");
  await tick();
  await desk.locator("[data-take-reset]").click();
  await desk.locator("[data-take-release]").click();
  await tick();
  await tick();
  await desk.locator("[data-take-finish]").click();
  await editor.waitFor();
  assert.equal(await draft(), song);
  const recorded = rows(await saved());
  assert.ok(recorded.some(r => r[1] === "section" && r[2] === 129 && r[3] === "End" && Number.isInteger(r[0])));
  assert.ok(recorded.some(r => r[1] === "mix" && r[2].includes("name/second") && r[3].includes("name/pulse")));
  assert.ok(recorded.some(r => r[1] === "gain" && r[2] === "name/pulse" && r[3] === .03));
  const first = recorded.findIndex(r => r[1] === "pan" && r[3] === 1);
  assert.ok(first > 0);
  assert.ok(recorded.some(r => r[1] === "pan" && r[3] === 0));
  assert.ok(recorded.some(r => r[1] === "pan" && r[3] === null));
  await editor.locator("[data-take-index]").selectOption(String(first));
  const value = editor.locator("[data-take-value]");
  await value.fill("0.38");
  await value.press("Enter");
  await editor.locator("[data-take-undo]").click();
  assert.equal(Number(await value.inputValue()), 1);
  await editor.locator("[data-take-redo]").click();
  assert.equal(Number(await value.inputValue()), .38);
  const dot = editor.locator('.take-dot[aria-pressed="true"]');
  await dot.press("ArrowUp");
  assert.equal(Number(await value.inputValue()), .39);
  const rect = await dot.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2, rect.y - 5, { steps: 4 });
  await page.mouse.up();
  assert.ok(Number(await value.inputValue()) > .39, "Drag up to raise the control");
  await editor.locator("[data-take-undo]").click();
  assert.equal(Number(await value.inputValue()), .39, "One undo per drag");
  await editor.locator("[data-take-undo]").click();
  assert.equal(Number(await value.inputValue()), .38);
  const position = editor.locator("[data-take-at]");
  await position.fill("1");
  await position.press("Enter");
  await editor.locator("[data-take-preview]").click();
  await editor.locator(".take-grid.playing").waitFor();
  assert.equal(await draft(), song);
  await editor.locator("[data-take-save]").click();
  await editor.waitFor({ state: "hidden" });
  assert.equal(await draft(), song);
  await openStudioTool(page, "Takes");
  await page.locator(".takes [data-open]").first().click();
  await editor.locator("[data-take-apply]").click();
  const applied = await draft();
  assert.equal(applied, await saved());
  assert.ok(applied.startsWith(song));
  assert.deepEqual(rows(applied).find(r => r[1] === "pan"), [1, "pan", "name/pulse", .38]);

  // Compare playback through the actual packaged interpreter with exported JS.
  // Read the download in memory and leave the user's Downloads folder alone.
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click;
    const create = URL.createObjectURL;
    URL.createObjectURL = function(file) {
      if (file.type === "text/plain") file.text().then(value => window.takeExport = value);
      return create.call(URL, file);
    };
    HTMLAnchorElement.prototype.click = function() {
      if (!this.download.endsWith(".strudel")) return click.call(this);
      URL.createObjectURL = create;
      HTMLAnchorElement.prototype.click = click;
    };
    window.captureResult = event => {
      if (event.source === document.querySelector("#engine-mount iframe")?.contentWindow && event.data.type === "result")
        window.takeNotes = event.data.events;
    };
    window.addEventListener("message", window.captureResult);
  });
  const run = async () => {
    await page.evaluate(() => delete window.takeNotes);
    await box.press("Control+Enter");
    await page.waitForFunction(() => window.takeNotes?.length);
    const notes = await page.evaluate(() => window.takeNotes.map(n => [n.begin, n.value.s, n.value.pan]));
    await page.locator("#main-transport").click();
    return notes;
  };
  const live = await run();
  assert.ok(live.some(([at, s, pan]) => at === 0 && s === "sine" && pan === .38));
  const tools = pane.locator("details.editor-tools");
  if (!(await tools.evaluate(el => el.open))) await tools.locator(":scope > summary").click();
  await tools.locator('[data-action="export-code"]').click();
  await page.waitForFunction(() => !!window.takeExport);
  const portable = await page.evaluate(() => window.takeExport);
  assert.ok(portable.includes("all(p =>") && !portable.includes("// @take "));
  await tools.locator(":scope > summary").click();
  await write(portable);
  assert.deepEqual(await run(), live, "Standalone export keeps launch and gesture values");
  await page.evaluate(() => {
    window.removeEventListener("message", window.captureResult);
    delete window.captureResult;
    delete window.takeNotes;
    delete window.takeExport;
  });
  await write(applied);
  await pane.getByRole("button", { name: "Sections", exact: true }).click();
  await pane.locator(".form-head [data-action=edit-take]").click();
  await editor.locator("[data-take-remove]").click();
  assert.equal(await draft(), song);
  await page.locator("#undo-load").click();
  assert.equal(await draft(), applied);
  await pane.getByRole("button", { name: "Sections", exact: true }).click();
  await write(old);
  console.log("Takes passed real switches, mix and gesture recording, preview, timeline editing, undo, local storage, detachable source and standalone playback.");
}
