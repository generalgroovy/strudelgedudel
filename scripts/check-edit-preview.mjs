import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

export async function exerciseEditPreview(page) {
  await openStudioTool(page, "Code");
  const pane = page.locator('.pane[data-view="editor"]:visible').first();
  const box = pane.getByRole("textbox", { name: "Strudel code" });
  const button = name => pane.getByRole("button", { name, exact: true });
  const review = pane.locator("[data-review-edits]");
  const dialog = page.getByRole("dialog", { name: "Review edits" });
  const dismiss = async name => {
    await dialog.getByRole("button", { name, exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
  };
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const write = async source => {
    await box.press("Control+a");
    if (source) await page.keyboard.insertText(source);
    else await box.press("Backspace");
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, source);
  };
  const closeRail = async () => {
    const active = pane.locator('.editor-heading :is([data-action="parts"],[data-action="sections"])[aria-expanded="true"]');
    if (await active.count()) await active.click();
  };
  const saved = await draft();
  const source = [
    "const kick = note(36 /* <i>keep</i> */)",
    "const bass = note(48)",
    "arrange(",
    "  [2, kick], // In",
    "  [2, stack(kick, bass)] // Out",
    ")",
  ].join("\n");
  try {
    await closeRail();
    await write(source);
    await button("Parts").click();
    const edit = button("Edit kick");
    await edit.waitFor();
    assert.equal(await review.isChecked(), false);
    await review.check();
    if (await edit.getAttribute("aria-expanded") !== "true") await edit.click();
    const duplicate = pane.locator('[data-action="duplicate-part"]');
    await duplicate.click();
    await dialog.waitFor();
    assert.equal(await draft(), source);
    assert.match(await dialog.locator(".edit-diff").textContent(), /const kick2 = note\(36 .*<i>keep<\/i>/);
    assert.equal(await dialog.locator(".edit-diff i").count(), 0);
    assert.equal(await dialog.locator(".edit-diff .diff-after").count(), 3);
    await dismiss("Cancel");
    assert.equal(await draft(), source);
    await duplicate.click();
    await dismiss("Apply");
    assert.match(await draft(), /stack\(kick, kick2, bass\)/);
    await box.press("Control+z");
    await button("Mute kick2").waitFor({ state: "hidden" });
    assert.equal(await draft(), source);

    await box.press("Control+Home");
    await box.press("Control+Shift+/");
    await dialog.waitFor();
    assert.match(await dialog.locator(".edit-diff").textContent(), /@off kick/);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await draft(), source);

    await button("Sections").click();
    await pane.locator('[data-action="form-select"][data-index="0"]').click();
    assert.ok(await review.isChecked());
    const bars = pane.locator("[data-form-bars]");
    await bars.fill("8");
    await bars.press("Enter");
    await dismiss("Cancel");
    assert.equal(await bars.inputValue(), "2");
    assert.equal(await draft(), source);
    await pane.locator('[data-action="form-split"]').click();
    await dialog.waitFor();
    assert.equal(await draft(), source);
    await dismiss("Apply");
    assert.equal(await pane.locator(".form-row").count(), 3);
    await box.press("Control+z");
    await pane.locator(".form-row").nth(2).waitFor({ state: "hidden" });
    assert.equal(await draft(), source);
    await review.uncheck();
    await pane.locator('[data-action="form-split"]').click();
    assert.equal(await dialog.count(), 0);
    assert.equal(await pane.locator(".form-row").count(), 3);
    await box.press("Control+z");
    assert.equal(await draft(), source);
  } finally {
    if (await dialog.isVisible()) await dismiss("Cancel");
    if (await review.isVisible()) await review.uncheck();
    await closeRail();
    if (await draft() !== saved) await write(saved);
  }
  console.log("Review edits passed multi-site routing, literal text, Apply, Cancel, Escape, section inputs, cursor shortcuts and one-step undo.");
}
