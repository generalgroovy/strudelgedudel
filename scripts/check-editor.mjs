import assert from "node:assert/strict";

// Drive the actual packaged CodeMirror surface using the same actions as a desktop user.
export async function exerciseEditor(page) {
  const editor = page.locator('[data-view="editor"]').first();
  const box = editor.getByRole("textbox", { name: "Strudel code" });
  const current = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const selection = () => page.evaluate(() => window.getSelection()?.toString());
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 12000 });
  const draft = await current();
  const fragment = "c4 e4\ng4";
  await box.fill("note"); await box.press("End");
  await page.keyboard.type("(");
  assert.equal(await current(), "note()");
  await page.keyboard.type(")");
  assert.equal(await current(), "note()");
  await page.keyboard.press("ArrowLeft"); await page.keyboard.press("Backspace");
  assert.equal(await current(), "note");
  await box.fill(fragment);
  for (const [open, close] of [["[", "]"], ["(", ")"], ["{", "}"], ["<", ">"], ['"', '"'], ["'", "'"], ["`", "`"]]) {
    await box.focus();
    await page.keyboard.press("Control+a");
    await page.keyboard.type(open);
    await until(wanted => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === wanted, open + fragment + close);
    assert.equal(await selection(), fragment);
    await page.keyboard.press("Control+z");
    assert.equal(await current(), fragment);
  }

  const phrase = `note("c4 e4 g4").s('triangle')`;
  await box.fill(phrase);
  async function doubleClickWord(word) {
    const point = await box.evaluate((el, word) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node; node = walker.nextNode();) {
        const index = node.textContent.indexOf(word);
        if (index < 0) continue;
        const range = document.createRange();
        range.setStart(node, index); range.setEnd(node, index + word.length);
        const rect = range.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }
    }, word);
    assert.ok(point, word);
    await page.mouse.dblclick(point.x, point.y);
  }
  await doubleClickWord("e4");
  assert.equal(await selection(), "c4 e4 g4");
  await page.keyboard.type("[");
  assert.equal(await current(), `note("[c4 e4 g4]").s('triangle')`);
  await doubleClickWord("triangle");
  assert.equal(await selection(), "triangle");
  await doubleClickWord("note");
  assert.equal(await selection(), "note");

  await page.keyboard.press("Control+Enter");
  await page.getByRole("button", { name: "Stop", exact: true }).waitFor();
  await editor.getByRole("button", { name: "Find / replace" }).click();
  const find = editor.locator('input[name="search"]'), replace = editor.locator('input[name="replace"]');
  await find.fill("e4"); await replace.fill("a4"); await replace.press("Tab");
  await editor.locator('button[name="replaceAll"]').click();
  assert.match(await current(), /c4 a4 g4/);
  await find.focus();
  await page.keyboard.press("Escape");
  assert.equal(await find.count(), 0);
  assert.equal(await page.getByRole("button", { name: "Stop", exact: true }).isVisible(), true);
  await page.keyboard.press("Escape");
  await box.fill("// intro\n" + await current());
  await editor.getByText("Draft tools & snapshots").click();
  await editor.getByRole("button", { name: "Go to line…" }).click();
  await editor.locator('.cm-goto-line input[name="line"]').fill("2");
  await editor.locator('.cm-goto-line input[name="line"]').press("Enter");
  await until(() => !document.querySelector(".cm-goto-line"));
  assert.match(await page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest(".cm-line")?.textContent), /note\(/);

  await editor.getByRole("button", { name: "Split below" }).click();
  const wrong = '// 🎵 source offsets\nnote("c4")\n  .mistyped(2)';
  await box.fill(wrong);
  await page.keyboard.press("Control+Enter");
  await until(() => document.querySelectorAll(".cm-lintRange-error").length === 2);
  assert.deepEqual(await page.locator(".cm-lintRange-error").allTextContents(), ["mistyped","mistyped"]);
  assert.equal(await editor.locator("[data-error-location]").innerText(), "Line 3, column 4");
  await editor.getByRole("button", { name: "Go to error" }).click();
  assert.equal(await selection(), "mistyped");
  const badMini = '// separate voices\nstack(note("c3"), note("g4 [a4 c5"))';
  await box.fill(badMini);
  await until(() => !document.querySelector(".cm-lintRange-error, .compile-problem:not([hidden])"));
  await editor.getByRole("button", { name: "Inspect events" }).click();
  await until(() => document.querySelectorAll(".cm-lintRange-error").length === 2);
  assert.match(await editor.locator("[data-error-message]").innerText(), /Add \]/);
  assert.deepEqual(await page.locator(".cm-lintRange-error").allTextContents(), ["[", "["]);
  const invalid = '// 🎵\nnote("c4")..gain(0.2)';
  await box.fill(invalid); await page.keyboard.press("Control+Enter");
  await until(() => document.querySelector(".cm-lintRange-error")?.textContent === ".");
  // Let an older request fail after the editor has moved on.
  await box.fill("await new Promise(r => setTimeout(r, 1000))\nunknownLater");
  await page.keyboard.press("Control+Enter");
  await box.fill(phrase);
  await until(() => document.querySelector("#engine-status")?.textContent.includes("earlier draft"));
  assert.equal(await page.locator(".compile-problem:visible").count(), 0);
  await page.keyboard.press("Control+Enter");
  await until(() => document.querySelector(".sounding-token"));
  assert.equal(await page.locator(".cm-lintRange-error").count(), 0);
  await page.keyboard.press("Escape");
  await page.locator('[data-view="events"] [data-action="close-pane"]').click();
  await page.locator('[data-view="editor"] [data-action="close-pane"]').last().click();

  const nav = page.getByRole("navigation", { name: "Studio tools" });
  await nav.getByRole("button", { name: "Cheat sheets" }).click();
  const sheet = page.getByRole("region", { name: "Cheat sheets pane" }).first();
  assert.equal(await current(), phrase);
  await sheet.getByRole("button", { name: "Load example track" }).click();
  assert.match(await current(), /stack\(kick, snare, bass\)/);
  await page.getByRole("button", { name: "Undo load" }).click();
  assert.equal(await current(), phrase);
  await sheet.getByRole("button", { name: "Split right" }).click();
  const other = page.getByRole("region", { name: "Cheat sheets pane" }).last();
  await other.getByRole("button", { name: "Effects", exact: true }).click();
  assert.equal(await sheet.getByRole("heading", { name: "Build a basic track" }).isVisible(), true);
  await other.getByRole("searchbox", { name: "Find on this sheet" }).fill("delaytime");
  assert.equal(await other.locator(".sheet-entry").count(), 1);
  await other.getByRole("button", { name: /Load comparison/ }).click();
  assert.match(await current(), /cat\(plain, changed\)/);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await until(() => document.querySelector(".sounding-token"));
  await page.keyboard.press("Escape");
  await other.getByRole("button", { name: "Close pane" }).click();
  await box.fill(draft);
  await nav.getByRole("button", { name: "Build a loop", exact: true }).click();
  console.log("Packaged editor passed scope wrapping and undo, quote selection, find and replace, go to line, precise split-editor errors, stale revision suppression, playable cheat sheets and independent sheet panes.");
}
