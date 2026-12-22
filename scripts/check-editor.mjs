import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

// CodeMirror tracks each cursor in its own editor state. Select All through the
// editor before inserting text, including after a multiple-selection command.
async function replaceDraft(box, source) {
  await box.press("Control+a");
  await box.page().keyboard.insertText(source);
  await box.page().waitForFunction(expected => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === expected, source);
}

async function exerciseSuggestions(page, editor, box, current, selection) {
  const menu = page.locator(".atlas-completions [role=listbox]");
  const selected = menu.locator('[aria-selected="true"] .cm-completionLabel');
  const order = editor.getByRole("combobox", { name: "Suggestion order" });
  assert.equal(await order.inputValue(), "use-case");
  async function write(source) {
    await replaceDraft(box, source);
    await box.press("Control+End");
  }

  await write(`note("c3").s('triangle')`);
  await box.press("Control+Enter");
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  await stop.waitFor();
  await page.keyboard.type(".lp");
  await menu.waitFor();
  assert.equal(await selected.innerText(), "lpf");
  await box.press("Escape");
  await menu.waitFor({ state: "hidden" });
  assert.equal(await stop.isVisible(), true);
  await editor.getByRole("button", { name: "Suggest code" }).click();
  await menu.waitFor();
  await box.press("Enter");
  assert.equal(await current(), `note("c3").s('triangle').lpf()`);
  await editor.locator(".cm-call-help strong").getByText("cutoffHz").waitFor();
  await page.keyboard.type("650");
  assert.match(await current(), /\.lpf\(650\)$/);
  await box.press("Escape");
  await stop.waitFor({ state: "hidden" });

  // Repair a name with the cursor in the middle; keep its original argument.
  await write('note("c3").lpzzz(900)');
  await page.keyboard.press("Home");
  for (let i = 0; i < 'note("c3").lp'.length; i++) await page.keyboard.press("ArrowRight");
  await box.press("Control+Space");
  await menu.waitFor();
  await box.press("Tab");
  assert.equal(await current(), 'note("c3").lpf(900)');
  await page.mouse.move(0, 0);
  await box.getByText("lpf", { exact: true }).hover();
  await page.locator(".atlas-symbol-help").getByText("lpf(cutoffHz)", { exact: true }).waitFor();

  // A snippet is one edit. Its fields can be replaced before compiling.
  await write("bassl");
  await box.press("Control+Space");
  await menu.waitFor();
  await box.press("Enter");
  assert.equal(await selection(), "c2 ~ g2 ~");
  await page.keyboard.type("d2 ~ a2 ~");
  await box.press("Tab");
  assert.equal(await selection(), "triangle");
  await box.press("Tab");
  assert.equal(await selection(), "0.25");
  await page.keyboard.type("0.19");
  await box.press("Tab");
  assert.equal(await current(), `note("d2 ~ a2 ~").s('triangle').gain(0.19)`);
  await box.press("Control+Enter");
  await page.locator(".sounding-token").first().waitFor();
  await box.press("Escape");
  await stop.waitFor({ state: "hidden" });

  await write("s('tr')");
  await box.press("ArrowLeft"); await box.press("ArrowLeft");
  await box.press("Control+Space");
  await menu.waitFor();
  assert.equal(await selected.innerText(), "triangle");
  await selected.click();
  assert.equal(await current(), "s('triangle')");

  await write("s()");
  await box.press("ArrowLeft");
  await box.press("Control+Space");
  await menu.getByText("Synths", { exact: true }).waitFor();
  await menu.getByText("Percussion & noise", { exact: true }).waitFor();
  await menu.getByRole("option", { name: /sbd/ }).click();
  assert.equal(await current(), 's("sbd")');

  await write('note("a3").sound()');
  await box.press("ArrowLeft");
  await box.press("Control+Space");
  await menu.getByRole("option", { name: /bytebeat/ }).waitFor();
  await menu.getByRole("option", { name: /bytebeat/ }).click();
  assert.equal(await current(), 'note("a3").sound("bytebeat")');

  await write('note("c4").lpf(900)');
  await box.press("Control+End");
  await box.press("ArrowLeft");
  await box.press("F12");
  const functionPane = page.getByRole("region", { name: "Function reference pane" });
  assert.match(await functionPane.locator(".function-signature").innerText(), /lpf/);
  assert.equal(await current(), 'note("c4").lpf(900)');
  await functionPane.locator(".pane-menu summary").click();
  await functionPane.getByRole("button", { name: "Close pane" }).click();

  await order.selectOption("alphabetic");
  await write('s("s")');
  await box.press("ArrowLeft"); await box.press("ArrowLeft");
  await box.press("Control+Space");
  await menu.waitFor();
  const alphabetic = await menu.locator(".cm-completionLabel").allTextContents();
  assert.deepEqual(alphabetic, ["pulse", "sawtooth", "sbd", "sine", "square", "supersaw", "user"]);
  assert.equal(await menu.locator("completion-section").count(), 0);
  await page.keyboard.type("q");
  await page.waitForFunction(() => {
    const choices = document.querySelectorAll(".atlas-completions .cm-completionLabel");
    return choices.length === 1 && choices[0].textContent === "square";
  });
  await box.press("Enter");
  assert.equal(await current(), 's("square")');
  await order.selectOption("use-case");

  await write("const kit = { hit(level) { return level; }, name: 'kick' }; kit.hi");
  await box.press("Control+Space");
  await menu.getByText("Methods", { exact: true }).waitFor();
  await box.press("Enter");
  assert.match(await current(), /kit\.hit\(\)$/);
  await page.keyboard.type("0.3");
  assert.match(await current(), /kit\.hit\(0\.3\)$/);

  await write('const lead = note("c4")\nstack(\n  lead,\n  lead\n)');
  const fold = editor.locator('.cm-foldGutter [title="Fold line"]').first();
  await fold.click();
  await editor.locator(".cm-foldPlaceholder").waitFor();
  await editor.locator('.cm-foldGutter [title="Unfold line"]:visible').first().click();
  await box.press("Control+End"); await box.press("ArrowUp"); await box.press("End");
  await box.press("F12");
  assert.equal(await selection(), "lead");
  assert.match(await page.evaluate(() => getSelection().anchorNode.parentElement.closest(".cm-line").textContent), /^const lead/);
  await box.press("Alt+ArrowLeft");
  assert.match(await page.evaluate(() => getSelection().anchorNode.parentElement.closest(".cm-line").textContent), /^\s*lead$/);
  await write("bass bass bass");
  await box.press("Home"); await box.press("Control+d"); await box.press("Control+d");
  await page.keyboard.type("lead");
  assert.equal(await current(), "lead lead bass");
  console.log("Packaged IDE passed automatic and manual proposals, existing-call repair, hover and argument help, snippet fields and playback, sound names, fold, local definitions, jump back and multiple selections.");
}

async function exercisePerformance(page, editor, box, current) {
  const source = `const wobble = sine.range(500, 1400);
const bass = note("c3 g3 c4 g3").s('triangle').lpf(wobble).gain(0.25);
const tick = s("~ pink ~ pink").decay(0.045).sustain(0).gain(0.12);
stack(bass, tick)`;
  await replaceDraft(box, source);
  await editor.locator(".code-track").filter({hasText: /^bass$/}).first().waitFor();
  await editor.locator(".code-signal").filter({hasText: /^wobble$/}).first().waitFor();
  const performance = editor.getByRole("button", { name: "Performance", exact: true });
  const development = editor.getByRole("button", { name: "Development", exact: true });
  const stage = editor.locator(".performance-stage");
  await performance.click();
  assert.equal(await performance.getAttribute("aria-pressed"), "true");
  assert.equal(await stage.isVisible(), true);
  await box.press("Control+Enter");
  await page.waitForFunction(() => {
    const caption = document.querySelector("[data-stage-caption]");
    return caption?.textContent?.startsWith("Bar ") && document.querySelector(".sounding-token");
  });
  const rendered = await stage.locator("canvas").evaluate(canvas => {
    const ctx = canvas.getContext("2d");
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    // At least some colored marks beyond the muted beat guides.
    for (let i = 0; i < data.length; i += 4) if (data[i] > 100 && data[i + 3] > 40) return true;
    return false;
  });
  assert.ok(rendered, "playing events draw colored marks on the stage");
  assert.equal(await current(), source);
  if (process.env.STRUDELGUDEL_PERFORMANCE_SCREENSHOT) await page.screenshot({path: process.env.STRUDELGUDEL_PERFORMANCE_SCREENSHOT});
  await development.click();
  assert.equal(await development.getAttribute("aria-pressed"), "true");
  assert.equal(await stage.isVisible(), false);
  assert.equal(await current(), source);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  console.log("Packaged coding modes preserved the draft and painted actual live events.");
}

async function exerciseEditorSplits(page, editor, box, current) {
  const draft = await current();
  const longDraft = Array.from({ length: 180 }, (_, i) => "// bar " + (i + 1)).join("\n") + '\nnote("c4")';
  await replaceDraft(box, longDraft);
  const codePanes = page.getByRole("region", { name: "Code pane", exact: true });
  const before = await codePanes.count();
  await editor.getByRole("button", { name: "Split right", exact: true }).click();
  assert.equal(await codePanes.count(), before + 1);
  const right = codePanes.nth(1);
  assert.ok((await right.boundingBox()).x > (await editor.boundingBox()).x);
  await right.getByRole("button", { name: "Split below", exact: true }).click();
  assert.equal(await codePanes.count(), before + 2);
  const below = codePanes.nth(2);
  assert.ok((await below.boundingBox()).y > (await right.boundingBox()).y);
  const follow = pane => pane.getByRole("checkbox", { name: "Follow playback", exact: true });
  assert.equal(await follow(right).isChecked(), false);
  assert.equal(await follow(below).isChecked(), false);
  await follow(right).check();
  assert.equal(await follow(below).isChecked(), false);
  const scrollers = [editor, right, below].map(p => p.locator(".cm-scroller"));
  const offsets = [400, 900, 1400];
  for (let i = 0; i < scrollers.length; i++) await scrollers[i].evaluate((el, top) => { el.scrollTop = top; }, offsets[i]);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const measured = await Promise.all(scrollers.map(s => s.evaluate(el => el.scrollTop)));
  measured.forEach((top, i) => assert.ok(Math.abs(top - offsets[i]) < 100, "each editor can scroll to a different region"));
  const peer = below.getByRole("textbox", { name: "Strudel code" });
  // A pre-move cursor can still be visible while CodeMirror measures the next viewport.
  const atEdge = async end => {
    await page.waitForFunction(bottom => {
      const scroller = document.querySelector(".cm-focused .cm-scroller");
      return scroller && (bottom ? scroller.scrollTop > 500 : scroller.scrollTop < 32);
    }, end);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const cursorVisible = () => page.waitForFunction(() => {
    const scroll = document.querySelector(".cm-focused .cm-scroller");
    const cursor = scroll?.querySelector(".cm-cursor-primary")?.getBoundingClientRect();
    if (!cursor?.height) return false;
    return [scroll, scroll.closest(".pane-body")].every(el => {
      const bounds = el.getBoundingClientRect();
      return cursor.top >= bounds.top - 1 && cursor.bottom <= bounds.bottom + 1;
    });
  }, undefined, { timeout: 5000 });
  await peer.press("Control+End");
  await atEdge(true);
  await cursorVisible();
  await scrollers[2].evaluate(el => { el.scrollTop = 0; });
  await page.waitForFunction(() => document.querySelector(".cm-focused .cm-scroller").scrollTop < 5);
  await page.keyboard.type(" ");
  await cursorVisible();
  await page.keyboard.type("// from the lower pane");
  assert.equal(await current(), longDraft + " // from the lower pane");
  const after = await Promise.all(scrollers.slice(0, 2).map(s => s.evaluate(el => el.scrollTop)));
  after.forEach((top, i) => assert.ok(Math.abs(top - measured[i]) < 25, "editing below keeps the other viewports in place"));
  await peer.press("Control+Home");
  await atEdge(false);
  await cursorVisible();
  await scrollers[2].evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.waitForFunction(() => document.querySelector(".cm-focused .cm-scroller").scrollTop > 500);
  await page.keyboard.insertText("// pickup");
  await cursorVisible();
  await page.keyboard.press("Enter");
  await cursorVisible();
  assert.ok((await current()).startsWith("// pickup\n// bar 1"));
  await peer.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("note(");
  await below.locator(".cm-call-help:not([hidden])").waitFor();
  await cursorVisible();
  for (const pane of [below, right]) {
    await pane.locator(".pane-menu summary").click();
    await page.locator(".atlas-completions [role=listbox]").waitFor({ state: "hidden" });
    await pane.getByRole("button", { name: "Close pane" }).click();
  }
  await replaceDraft(box, draft);
  console.log("Mixed Code splits scroll independently, retain separate follow settings and edit the same draft.");
}

async function exerciseFormatting(editor, box, current) {
  const previous = await current();
  const input = 'note("d4 [f4 a4]").s("triangle").attack(.01).release(.2).lpf(900)';
  await replaceDraft(box, input);
  await box.press("Control+a");
  await box.press("Control+f");
  assert.equal(await current(), 'note("d4 [f4 a4]")\n  .s("triangle")\n  .attack(.01).release(.2)\n  .lpf(900)');
  await box.press("Control+z");
  assert.equal(await current(), input);
  await box.press("Control+End");
  await box.press("Control+f");
  const find = editor.locator('input[name="search"]');
  await find.waitFor();
  await find.press("Escape");

  await editor.getByText("Draft tools & snapshots", { exact: true }).click();
  await editor.getByText("Formatting", { exact: true }).click();
  await editor.getByLabel("Chains", { exact: true }).selectOption("one-per-line");
  await editor.getByLabel("Indent spaces", { exact: true }).selectOption("4");
  await editor.getByLabel("Chain indent levels", { exact: true }).selectOption("2");
  await editor.getByText("Indent by function type", { exact: true }).click();
  await editor.getByLabel("Function type", { exact: true }).selectOption("Filters");
  await editor.getByLabel("Type indent levels", { exact: true }).selectOption("1");
  await box.press("Control+End");
  await box.press("Control+Shift+KeyF");
  assert.equal(await current(), 'note("d4 [f4 a4]")\n        .s("triangle")\n        .attack(.01)\n        .release(.2)\n    .lpf(900)');
  await editor.getByLabel("Type indent levels", { exact: true }).selectOption("0");
  await editor.getByLabel("Chains", { exact: true }).selectOption("grouped");
  await editor.getByLabel("Indent spaces", { exact: true }).selectOption("2");
  await editor.getByLabel("Chain indent levels", { exact: true }).selectOption("1");
  await editor.getByText("Draft tools & snapshots", { exact: true }).click();
  await replaceDraft(box, previous);
  console.log("Packaged formatting groups chains, respects preferences, supports Undo, and keeps Ctrl+F search on an empty selection.");
}

// Drive the actual packaged CodeMirror surface using the same actions as a desktop user.
export async function exerciseEditor(page) {
  const editor = page.locator('[data-view="editor"]').first();
  const box = editor.getByRole("textbox", { name: "Strudel code" });
  const current = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const selection = () => page.evaluate(() => window.getSelection()?.toString());
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 12000 });
  const draft = await current();
  await exerciseFormatting(editor, box, current);
  await exerciseSuggestions(page, editor, box, current, selection);
  await exercisePerformance(page, editor, box, current);
  await exerciseEditorSplits(page, editor, box, current);
  const fragment = "c4 e4\ng4";
  await replaceDraft(box, "note"); await box.press("End");
  await page.keyboard.type("(");
  assert.equal(await current(), "note()");
  await page.keyboard.type(")");
  assert.equal(await current(), "note()");
  await page.keyboard.press("ArrowLeft"); await page.keyboard.press("Backspace");
  assert.equal(await current(), "note");
  await replaceDraft(box, fragment);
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
  await replaceDraft(box, phrase);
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
  await replaceDraft(box, "// intro\n" + await current());
  await editor.getByText("Draft tools & snapshots").click();
  await editor.getByRole("button", { name: "Go to line…" }).click();
  await editor.locator('.cm-goto-line input[name="line"]').fill("2");
  await editor.locator('.cm-goto-line input[name="line"]').press("Enter");
  await until(() => !document.querySelector(".cm-goto-line"));
  assert.match(await page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest(".cm-line")?.textContent), /note\(/);

  await editor.getByRole("button", { name: "Split below", exact: true }).click();
  await replaceDraft(box, 'const lead = note("g3")\nstack(\n  lead,\n  lead\n)');
  await editor.locator('.cm-foldGutter [title="Fold line"]:visible').first().click();
  const peer = page.locator('[data-view="editor"]').last().getByRole("textbox", { name: "Strudel code" });
  await peer.press("Control+End"); await page.keyboard.type(".gai");
  await page.locator(".atlas-completions [aria-selected=true]").waitFor();
  const menuId = await page.locator(".atlas-completions [role=listbox]").getAttribute("id");
  assert.equal(await peer.getAttribute("aria-controls"), menuId);
  assert.notEqual(await box.getAttribute("aria-controls"), menuId);
  await peer.press("Enter"); await page.keyboard.type("0.2");
  assert.match(await current(), /\.gain\(0\.2\)$/);
  assert.equal(await editor.locator(".cm-foldPlaceholder").count(), 1);
  await editor.locator(".cm-foldPlaceholder").click();
  const wrong = '// 🎵 source offsets\nnote("c4")\n  .mistyped(2)';
  await replaceDraft(box, wrong);
  await page.keyboard.press("Control+Enter");
  await until(() => document.querySelectorAll(".cm-lintRange-error").length === 2);
  assert.deepEqual(await page.locator(".cm-lintRange-error").allTextContents(), ["mistyped","mistyped"]);
  assert.equal(await editor.locator("[data-error-location]").innerText(), "Line 3, column 4");
  await editor.getByRole("button", { name: "Go to error" }).click();
  assert.equal(await selection(), "mistyped");
  const badMini = '// separate voices\nstack(note("c3"), note("g4 [a4 c5"))';
  await replaceDraft(box, badMini);
  await until(() => !document.querySelector(".cm-lintRange-error, .compile-problem:not([hidden])"));
  await editor.getByRole("button", { name: "Inspect events" }).click();
  await until(() => document.querySelectorAll(".cm-lintRange-error").length === 2);
  assert.match(await editor.locator("[data-error-message]").innerText(), /Add \]/);
  assert.deepEqual(await page.locator(".cm-lintRange-error").allTextContents(), ["[", "["]);
  const invalid = '// 🎵\nnote("c4")..gain(0.2)';
  await replaceDraft(box, invalid); await page.keyboard.press("Control+Enter");
  await until(() => document.querySelector(".cm-lintRange-error")?.textContent === ".");
  // Let an older request fail after the editor has moved on.
  await replaceDraft(box, "await new Promise(r => setTimeout(r, 1000))\nunknownLater");
  await page.keyboard.press("Control+Enter");
  await replaceDraft(box, phrase);
  await until(() => document.querySelector("#engine-status")?.textContent.includes("earlier draft"));
  assert.equal(await page.locator(".compile-problem:visible").count(), 0);
  await page.keyboard.press("Control+Enter");
  await until(() => document.querySelector(".sounding-token"));
  assert.equal(await page.locator(".cm-lintRange-error").count(), 0);
  await page.keyboard.press("Escape");
  await page.locator('[data-view="events"] .pane-menu summary').click();
  await page.locator('[data-view="events"] [data-action="close-pane"]').click();
  await page.locator('[data-view="editor"] .pane-menu summary').last().click();
  await page.locator('[data-view="editor"] [data-action="close-pane"]').last().click();

  const nav = page.getByRole("navigation", { name: "Studio tools" });
  await openStudioTool(page, "Learn");
  const sheet = page.getByRole("region", { name: "Learning pane" }).first();
  assert.equal(await current(), phrase);
  const chapter = sheet.getByRole("combobox", { name: "Chapter", exact: true });
  const section = sheet.getByRole("combobox", { name: "Section", exact: true });
  assert.deepEqual(await chapter.locator("optgroup").evaluateAll(groups => groups.map(group => group.label)),
    ["Start", "Build", "Master", "Reference"]);
  await chapter.selectOption("samples-and-outputs");
  assert.equal(await section.locator("option").count(), 3);
  assert.equal(await sheet.locator(".reading-step [data-action='load-lesson']").count(), 0);
  assert.equal(await sheet.locator(".sheet-entry").count(), 24);
  await chapter.selectOption("first-loop");
  await section.selectOption("first-loop:1");
  const rest = sheet.locator('[data-reader-anchor="first-loop:1"]');
  await rest.getByRole("button", { name: "Load code", exact: true }).click();
  assert.match(await current(), /d4 ~ a4 f4/);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await current(), phrase);
  await rest.getByRole("button", { name: "Load & play", exact: true }).click();
  await until(() => document.querySelector(".sounding-token"));
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await current(), phrase);
  await rest.getByRole("button", { name: "Favorite Insert rests", exact: true }).click();
  assert.equal(await rest.getByRole("button", { name: "Favorite Insert rests" }).getAttribute("aria-pressed"), "true");
  await chapter.selectOption("sheet:track");
  assert.equal(await chapter.inputValue(), "sheet:track");
  await sheet.getByRole("button", { name: "Load example track" }).click();
  assert.match(await current(), /stack\(kick, snare, bass\)/);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await current(), phrase);
  await sheet.getByRole("button", { name: "Split" }).click();
  const other = page.getByRole("region", { name: "Learning pane" }).last();
  await other.getByRole("searchbox", { name: "Search learning" }).fill("delaytime");
  assert.equal(await other.locator(".sheet-entry").count(), 1);
  assert.equal(await sheet.getByRole("searchbox", { name: "Search learning" }).inputValue(), "");
  assert.equal(await sheet.locator(".sheet-entry").count(), 24);
  const echo = other.locator('[data-reader-anchor="sheet:effects:delay"]');
  await echo.getByRole("button", { name: "Favorite Hear distinct echoes" }).click();
  await sheet.getByRole("button", { name: "Favorites", exact: true }).click();
  assert.equal(await sheet.locator(".lesson-step").count(), 1);
  assert.equal(await sheet.locator(".sheet-entry").count(), 1);
  await rest.getByRole("button", { name: "Favorite Insert rests" }).click();
  assert.equal(await sheet.locator(".lesson-step").count(), 0);
  await sheet.getByRole("button", { name: "All", exact: true }).click();
  await rest.getByRole("button", { name: "Favorite Insert rests" }).click();
  await echo.getByRole("button", { name: "Load example for Hear distinct echoes" }).click();
  assert.match(await current(), /cat\(plain, changed\)/);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await until(() => document.querySelector(".sounding-token"));
  await page.keyboard.press("Escape");
  await other.locator(".pane-menu summary").click();
  await other.getByRole("button", { name: "Close pane" }).click();
  await chapter.selectOption("first-loop");
  if (process.env.STRUDELGEDUDEL_LEARNING_SCREENSHOT)
    await page.screenshot({ path: process.env.STRUDELGEDUDEL_LEARNING_SCREENSHOT });
  await replaceDraft(box, draft);
  await nav.getByRole("button", { name: "Experiment", exact: true }).click();
  console.log("Packaged editor and Learning passed editing, diagnostics, continuous chapters, favorites, independent searches, explicit loading and undo, and playable effects.");
}
