import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

// Run last in the disposable desktop profile. The final reload exercises corrupt storage.
export async function exerciseProject(page) {
  const keys = ["strudel-atlas-v1", "strudel-atlas-registry-v1"];
  const project = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), keys[0]);
  const editor = page.locator('.pane[data-view="editor"]').first();
  const box = editor.getByRole("textbox", { name: "Strudel code" });
  const tempo = page.locator(".global-tempo input");
  const write = async source => {
    await box.press("Control+a");
    await page.keyboard.insertText(source);
  };
  const setBpm = async bpm => {
    await tempo.fill(String(bpm));
    await tempo.press("Tab");
  };
  const reload = async () => {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 40000 });
    await page.waitForFunction(() => document.querySelector("#engine-status")?.textContent === "Ready to play.",
      undefined, { timeout: 40000 });
    await box.waitFor();
  };
  const tools = editor.locator(".editor-tools");
  const showSnapshots = async () => {
    if (!(await tools.evaluate(el => el.open))) await tools.locator(":scope > summary").click();
  };

  await openStudioTool(page, "Code");
  const large = "// oversized draft\n" + ("// " + "x".repeat(77) + "\n").repeat(750) + "silence";
  await write(large);
  await page.locator("#size-warning").waitFor();
  await setBpm(137);
  await showSnapshots();
  await tools.locator('[data-action="snapshot"]').click();
  await reload();
  await page.locator("#size-warning").waitFor();
  assert.ok((await project()).code === large, "large draft survives a reload");
  await write("silence");
  await page.locator("#size-warning").waitFor({ state: "hidden" });
  await setBpm(111);
  await showSnapshots();
  await tools.locator('[data-action="restore-snapshot"]').first().click();
  assert.equal(await tempo.inputValue(), "137");
  const before = await project();
  assert.ok(before.code === large && before.snapshots[0].code === large, "snapshot restores exact source");
  assert.equal(before.snapshots[0].bpm, 137);

  const incoming = {
    version: 1, code: "// imported\nsilence", bpm: 105,
    song: { ...before.song, title: "Imported arrangement", reference: { notes: "Separate notes" } },
    snapshots: [], completed: ["first-loop"], favorites: ["lesson:first-loop:1"],
  };
  await page.locator("#project-file").setInputFiles({
    name: "project.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(incoming)),
  });
  await page.waitForFunction(([key, code]) => JSON.parse(localStorage.getItem(key)).code === code, [keys[0], incoming.code]);
  const imported = await project();
  assert.equal(imported.song.reference.notes, "Separate notes");
  assert.equal(imported.song.title, "Imported arrangement");
  assert.equal(imported.snapshots.length, 0);
  assert.equal(await page.locator("[data-transport-label]").textContent(), "Play");
  await page.locator("#undo-load").click();
  assert.deepEqual(await project(), before, "Undo restores code, tempo, notes, arrangement, history and learning");

  const corrupt = ['{"unfinished":', '{"format":"unknown","songs":[]}'];
  await page.evaluate(([keys, raw]) => keys.forEach((key, i) => localStorage.setItem(key, raw[i])), [keys, corrupt]);
  await reload();
  for (const id of ["save-warning", "recover-project", "recover-registry"]) await page.locator("#" + id).waitFor();
  await write("silence");
  await page.locator('[data-action="save-version"]').click();
  await page.locator('#save-version-form input[name="title"]').fill("Protected registry");
  await page.locator('#save-version-form [type="submit"]').click();
  await page.locator("#save-error").waitFor();
  await page.keyboard.press("Escape");
  assert.deepEqual(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), keys), corrupt);
  console.log("Projects passed oversize reload, snapshot source and BPM, full import undo and corrupt data protection.");
}
