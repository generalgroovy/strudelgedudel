import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

export async function exerciseRecovery(page) {
  const editor = page.locator('.pane[data-view="editor"]').first();
  if (!await editor.isVisible()) await openStudioTool(page, "Code");
  const box = editor.getByRole("textbox", { name: "Strudel code" });
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const write = async source => {
    await box.press("Control+a");
    await page.keyboard.insertText(source);
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, source);
  };
  const old = await draft();
  // Finite even when testing a build without the guard.
  const excessive = "let i = 0;\nwhile (i < 2000001) i++\nsilence";
  try {
    await write(excessive);
    await box.press("Control+Enter");
    await editor.locator(".cm-lintRange-error").filter({ hasText: /^while$/ }).first().waitFor();
    assert.match(await editor.locator("[data-error-message]").innerText(), /Loop stopped/);
    assert.equal(await page.locator("[data-transport-label]").textContent(), "Play");
    assert.equal(await draft(), excessive);

    await write('let i = 0; while (i < 4) i++;\nnote("f3").s(\'sine\').fast(i).gain(.01)');
    await box.press("Control+Enter");
    await editor.locator(".sounding-token").filter({ hasText: /^f3$/ }).first().waitFor();
    assert.equal(await editor.locator(".cm-lintRange-error").count(), 0);
    assert.equal(await page.locator("[data-transport-label]").textContent(), "Stop");
  } finally {
    if (await page.locator("[data-transport-label]").textContent() !== "Play")
      await page.locator("#main-transport").click();
    await write(old);
  }
  console.log("Engine stopped an over-budget loop, marked the loop keyword and played the corrected draft.");
}
