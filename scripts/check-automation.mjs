import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

export async function exerciseAutomation(page) {
  await openStudioTool(page, "Code");
  const pane = page.locator('.pane[data-view="editor"]').first();
  const box = pane.getByRole("textbox", { name: "Strudel code" });
  const button = name => pane.getByRole("button", { name, exact: true });
  const modal = page.getByRole("dialog", { name: "Automation for kick" });
  const click = name => modal.getByRole("button", { name, exact: true }).click();
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const waitDraft = value => page.waitForFunction(expected =>
    JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === expected, value);
  const write = async source => {
    await box.press("Control+a");
    if (source) await page.keyboard.insertText(source);
    else await box.press("Backspace");
    await waitDraft(source);
  };
  const old = await draft();
  const code = [
    'const kick = s("sine*8").gain(.2).pan(sine.range(.25,.75)).room(sine.range(.1, /* keep */ .25))',
    'const hat = s("triangle").gain(.02)',
    'stack(kick, hat)',
  ].join("\n");
  try {
    await write(code);
    await button("Parts").click();
    await button("Edit kick").click();
    await button("Automation").click();
    const target = modal.getByLabel("Automate control");
    assert.equal(await target.locator('[value="room"]').count(), 0, "Commented pattern remains in Code");
    await target.selectOption("gain");
    await modal.getByLabel("Wave shape").selectOption("tri");
    await modal.getByLabel("Low", { exact: true }).fill("0.3");
    assert.ok(await modal.getByRole("button", { name: "Apply" }).isDisabled(), "Reject inverted bounds");
    await modal.getByLabel("Low", { exact: true }).fill("0.1");
    await click("Double period");
    await click("Preview draft");
    await modal.locator(".auto-graph i:not([hidden])").waitFor();
    assert.equal(await draft(), code, "Auditioning leaves the shared draft alone");
    await click("Halve period");
    await modal.getByRole("button", { name: "Preview draft" }).waitFor();
    assert.ok(await modal.locator(".auto-graph i").isHidden());
    await click("Double period");
    assert.equal(await draft(), code, "Gestures leave the shared draft alone");
    await click("Apply");
    const sweep = code.replace(".gain(.2)", ".gain(tri.range(0.1, 0.2).slow(4))");
    await waitDraft(sweep);

    await button("Edit kick Gain automation").click();
    assert.equal(await modal.getByLabel("Wave shape").inputValue(), "tri");
    await click("Steps");
    await modal.getByLabel("Step count").selectOption("4");
    await modal.getByLabel("Step preset").selectOption("rise");
    const plot = modal.getByRole("slider");
    const r = await plot.boundingBox();
    await page.mouse.move(r.x + r.width * .1, r.y + r.height * .1);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * .9, r.y + r.height * .9, { steps: 4 });
    await page.mouse.up();
    assert.ok(Number(await plot.getAttribute("aria-valuenow")) < 20);
    await plot.press("ArrowLeft");
    await plot.press("Home");
    await plot.press("Shift+ArrowUp");
    assert.equal(await plot.getAttribute("aria-label"), "Step 3 level");
    assert.equal(await plot.getAttribute("aria-valuenow"), "10");
    const curve = await modal.locator("code").textContent();
    assert.match(curve, /^\.gain\(sequence\(.+\)\.range\(0\.1, 0\.2\)\.slow\(4\)\)$/);
    await click("Apply");
    const steps = code.replace(".gain(.2)", curve);
    await waitDraft(steps);
    // The accessible name stays constant, but the rail redraws after the editor transaction.
    await button("Edit kick Gain automation").filter({ hasText: "4 steps" }).click();
    assert.equal(await modal.getByLabel("Step count").inputValue(), "4");
    await click("Remove effect");
    await waitDraft(code.replace(".gain(.2)", ""));
    for (const before of [steps, sweep, code]) {
      await box.press("Control+z");
      await waitDraft(before);
    }
    await pane.locator('.mix-edit [data-control="gain"] input[type="number"]').waitFor();
    await button("Edit kick Pan automation").click();
    await click("Steps");
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
    assert.equal(await draft(), code, "Cancel leaves original spelling and comments intact");
    console.log("Automation passed wave, steps, pointer, keyboard, range checks, remove, undo and cancel.");
  } finally {
    if (await modal.isVisible()) await page.keyboard.press("Escape");
    if (await button("Parts").getAttribute("aria-expanded") === "true") await button("Parts").click();
    await write(old);
  }
}
