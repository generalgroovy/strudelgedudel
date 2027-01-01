import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

export async function exerciseProduction(page) {
  await openStudioTool(page, "Code");
  const pane = page.locator('.pane[data-view="editor"]').first();
  const box = pane.getByRole("textbox", { name: "Strudel code" });
  const button = name => pane.getByRole("button", { name, exact: true });
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const write = async source => {
    await box.press("Control+a");
    await page.keyboard.insertText(source);
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, source);
  };
  const old = await draft();
  const code = [
    'const kick = s("sine").gain(.04)',
    'const hat = s("triangle").gain(sine.range(.01,.02))',
    'stack(kick, hat)',
  ].join("\n");
  await write(code);
  await box.press("Control+Home");
  await box.press("Control+.");
  await button("Remove kick Gain").waitFor();
  await button("Comment out kick").click();
  assert.match(await draft(), /silence .*@off kick/);
  await button("Restore kick").click();
  assert.equal(await draft(), code);
  await box.press("Control+Home");
  await box.press("Control+Shift+/");
  await button("Restore kick").waitFor();
  await box.press("Control+Shift+/");
  assert.equal(await draft(), code);
  await button("Duplicate").click();
  assert.match(await draft(), /stack\(kick, kick2, hat\)/);
  await box.press("Control+z");
  await button("Mute kick2").waitFor({ state: "hidden" });
  assert.equal(await draft(), code);
  await button("Remove").click();
  assert.doesNotMatch(await draft(), /kick/);
  await box.press("Control+z");
  await button("Edit kick").click();
  const choose = pane.getByLabel("Add control or effect");
  await choose.selectOption("pan");
  assert.match(await draft(), /\.pan\(0.5\)/);
  const pan = pane.getByLabel("kick Pan", { exact: true });
  await pan.fill("0.7");
  await pan.press("Enter");
  assert.match(await draft(), /\.pan\(0.7\)/);
  await button("Remove kick Pan").click();
  assert.equal(await draft(), code);
  await button("Edit hat").click();
  await button("Gain · Code").click();
  assert.equal(await draft(), code);

  await button("Sections").click();
  await button("Create sections").click();
  const list = pane.locator(".form-rows");
  await button("Duplicate").click();
  const name = pane.locator("[data-form-name]");
  await name.fill("Bridge");
  await name.press("Enter");
  const bars = pane.locator("[data-form-bars]");
  await bars.fill("2");
  await bars.press("Enter");
  await button("hat").click();
  await button("Move section earlier").click();
  assert.match(await draft(), /\[2, kick\].*Bridge/);
  assert.match(await list.locator(".form-row").first().textContent(), /Bridge1–2/);
  const arranged = await draft();
  await button("Preview Bridge").click();
  await page.waitForFunction(() => document.querySelector("[data-transport-label]")?.textContent === "Stop");
  assert.equal(await draft(), arranged);
  await button("Preview Bridge").click();
  await page.waitForFunction(() => document.querySelector("[data-transport-label]")?.textContent === "Play");
  await box.press("Control+Enter");
  await list.locator(".now").first().waitFor();
  await page.waitForFunction(() => parseInt(document.querySelector("#transport-position span").textContent, 10) >= 2);
  await pane.locator('[data-action="form-split"]').click();
  assert.equal(await list.locator(".form-row").count(), 3);
  await button("Preview Bridge B").waitFor();
  await box.press("Control+Shift+Enter");
  await list.locator(".now").first().waitFor();
  assert.ok(parseInt(await page.locator("#transport-position span").textContent(), 10) >= 2, "Apply keeps the playhead");
  await page.locator("#main-transport").click();
  await box.press("Control+z");
  await button("Preview Bridge B").waitFor({ state: "hidden" });
  assert.equal(await name.inputValue(), "Bridge", "Undo split returns selection to the restored section");
  await button("Remove").click();
  assert.doesNotMatch(await draft(), /Bridge/);
  await box.press("Control+z");
  await button("Preview Bridge").waitFor();
  assert.equal(await draft(), arranged);
  await button("Sections").click();
  await write(old);
  console.log("Code passed cursor actions, reversible part edits, numeric and patterned controls, section routing, preview, playhead and undo.");
}
