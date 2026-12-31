import assert from "node:assert/strict";

export async function exerciseParts(page) {
  const editors = page.locator('.pane[data-view="editor"]');
  const panel = editors.first();
  const box = panel.getByRole("textbox", { name: "Strudel code" });
  const button = name => panel.getByRole("button", { name, exact: true });
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const write = async code => {
    await box.press("Control+a");
    await page.keyboard.insertText(code);
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, code);
  };
  const old = await draft();
  const original = [
    "// Keep this selection, including its comments.",
    "if (globalThis.__mixTest) throw Error('evaluated twice')",
    "globalThis.__mixTest = 1",
    'const kick = s("sine").fast(4).gain(.05)',
    'const hat = s("triangle").fast(4).gain(.015)',
    "stack(kick, hat); // end",
  ].join("\n");
  await write(original);
  await box.press("Control+a");
  await page.keyboard.press("Control+k");
  await page.locator("#navigator input").fill(">Parts");
  await page.locator("#navigator input").press("Enter");
  await button("Mute kick").waitFor();
  await button("Add parts").click();
  const picker = page.getByRole("dialog", { name: "Add parts" });
  assert.equal(await picker.locator("input:checked").count(), 0);
  await picker.getByLabel("Kick", { exact: true }).check();
  await picker.getByLabel("Melody", { exact: true }).check();
  await picker.getByLabel("Drum pattern").selectOption("steps");
  await picker.getByRole("button", { name: "Add to song" }).click();
  await button("Mute kick2").waitFor();
  const next = await draft();
  assert.ok(next.startsWith(original.slice(0, original.indexOf("stack("))));
  assert.match(next, /const kick2 = s\("sbd"\)\s+\.beat\(/);
  assert.ok(next.endsWith("stack(kick, hat, kick2, melody); // end"));
  await box.press("Control+z");
  assert.equal(await draft(), original);
  await box.press("Control+End");
  await button("Mute kick2").waitFor({ state: "hidden" });
  await button("Split right").click();
  const peer = editors.nth(1);
  await peer.getByRole("button", { name: "Parts", exact: true }).click();
  await button("Mute kick").click();
  assert.equal(await peer.getByLabel("Mute kick", { exact: true }).getAttribute("aria-pressed"), "true");
  await box.press("Control+Enter");
  const sound = expected => page.waitForFunction(wanted => {
    const targets = document.querySelector('.pane[data-view="editor"] .cm-content')?.querySelectorAll(".sounding-token");
    return targets && JSON.stringify([...targets].map(t => t.textContent).sort()) === JSON.stringify(wanted);
  }, expected, { timeout: 12000 });
  await sound(["triangle"]);
  await button("Solo kick").click();
  await sound(["sine"]);
  await button("Solo hat").click();
  await sound(["sine", "triangle"]);
  await button("Mute hat").click();
  await sound(["sine"]);
  await button("Reset mix").click();
  await sound(["sine", "triangle"]);
  assert.equal(await draft(), original);
  await button("Mute kick").click();
  await sound(["triangle"]);
  await write("silence");
  await button("Mute kick").waitFor({ state: "hidden" });
  assert.ok(await button("Reset mix").isEnabled());
  await button("Reset mix").click();
  await write(original);
  await sound(["sine", "triangle"]);
  await page.locator("#main-transport").click();
  await write("stack(" + "s('sine'),".repeat(130) + ")");
  await button("Next parts").waitFor();
  assert.equal(await panel.locator(".mix-row").count(), 64);
  await button("Next parts").press("Enter");
  await button("Next parts").press("Enter");
  assert.equal(await panel.locator(".mix-row").count(), 2);
  assert.equal(await peer.locator(".mix-row").count(), 64);
  await button("Previous parts").click();
  assert.equal(await panel.locator(".mix-row").count(), 64);
  await write('s("unfinished');
  await panel.getByText("Finish the current code to edit parts.").waitFor();
  assert.equal(await button("Add parts").isDisabled(), true);
  await write(old);
  await button("Parts").click();
  await peer.locator(".pane-menu summary").click();
  await peer.locator('[data-action="close-pane"]').click();
  console.log("Parts passed selection protection, multi-insert, undo, split sync, live mute and multi-solo without re-evaluation.");
}
