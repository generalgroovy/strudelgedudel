import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

export async function exerciseSectionLaunch(page) {
  await openStudioTool(page, "Code");
  const pane = page.locator('.pane[data-view="editor"]').first();
  const box = pane.getByRole("textbox", { name: "Strudel code" });
  const button = name => pane.getByRole("button", { name, exact: true });
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const old = await draft();
  const write = async source => {
    await box.press("Control+a");
    if (source) await page.keyboard.insertText(source);
    else await box.press("Backspace");
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, source);
  };
  // A second evaluation would throw. Listen to the running scheduler's own hit times.
  const source = [
    "if (globalThis.didSectionProbe) throw Error('repeated evaluation')",
    "globalThis.didSectionProbe = true",
    "setcps(0.5)",
    'const first = s("sine").gain(.01).fast(4)',
    'const second = s("triangle").gain(.01).fast(4)',
    'const third = s("square").gain(.01).fast(4)',
    "arrange(",
    "  [8, first], // One",
    "  [1, second], // Two",
    "  [8, third] // Three",
    ")",
  ].join("\n");
  await write(source);
  await button("Sections").click();
  const control = pane.locator(".form-launch");
  await button("Jump to Two").waitFor();
  assert.equal(await control.getByLabel("Jump timing").inputValue(), "bar");
  await page.evaluate(() => {
    const seen = new Set();
    window.sectionProbe = { hits: [], queued: [], receive(event) {
      if (event.source !== document.querySelector("#engine-mount iframe")?.contentWindow || event.data.type !== "live") return;
      const frame = event.data.frame;
      if (frame?.jump?.pending) window.sectionProbe.queued.push(frame.jump.pending.start);
      for (const { at, cycle, voice } of frame?.history ?? []) {
        if (seen.has(at)) continue;
        seen.add(at);
        window.sectionProbe.hits.push({ at, cycle, voice });
      }
    }};
    window.addEventListener("message", window.sectionProbe.receive);
  });
  const waitVoice = voice => page.waitForFunction(v => {
    const marks = document.querySelectorAll('.pane[data-view="editor"] .sounding-token');
    // CodeMirror splits a mark when syntax or a selection changes inside it.
    return Array.from(marks, el => el.textContent).join("").includes(v);
  }, voice, { timeout: 30000 });
  await box.press("Control+Enter");
  await waitVoice("sine");
  await control.getByLabel("Jump timing").selectOption("beat");
  await control.getByLabel("Loop").check();
  await button("Jump to Two").click();
  await waitVoice("triangle");
  await control.getByText(/Looping · Two/).waitFor();
  await page.waitForFunction(() => window.sectionProbe.hits.filter(h => h.voice === "triangle" && h.cycle === 8).length >= 2,
    undefined, { timeout: 16000 });
  assert.equal(await button("Jump to Two").getAttribute("aria-current"), "true");
  await control.getByLabel("Jump timing").selectOption("bar");
  await control.getByLabel("Loop").uncheck();
  await box.press("Alt+]");
  await waitVoice("square");
  assert.equal(await button("Jump to Three").getAttribute("aria-current"), "true");
  await button("Return").click();
  await waitVoice("sine");
  const { hits, queued } = await page.evaluate(() => {
    const { hits, queued, receive } = window.sectionProbe;
    window.removeEventListener("message", receive);
    delete window.sectionProbe;
    return { hits, queued };
  });
  const first = hits.find(h => h.voice === "sine");
  const second = hits.find(h => h.voice === "triangle");
  const third = hits.find(h => h.voice === "square");
  const nearInteger = n => Math.abs(n - Math.round(n)) < 1e-5;
  assert.ok(nearInteger((second.at - first.at) * 2), "switch is on a beat");
  assert.ok(nearInteger((third.at - second.at) / 2), "bar switch follows the new downbeat");
  assert.ok(queued.includes(8) && queued.includes(9) && queued.includes(null));
  assert.equal(await draft(), source);
  await box.press("Control+End");
  await page.keyboard.insertText(" // editing");
  await page.waitForFunction(() => document.querySelector(".form-row [data-jump]")?.disabled);
  await page.locator("#main-transport").click();
  // Replacing the whole song rebuilds the rail after a short debounce.
  // Wait for the new destination rather than clicking a stale pad during replacement.
  await write(source.split("\n").slice(2).join("\n").replace("// Three", "// Start here"));
  await button("Jump to Start here").click();
  await waitVoice("square");
  await page.locator("#main-transport").click();
  await button("Sections").click();
  await write(old);
  console.log("Section launches passed beat and bar scheduling, looping, queued state, original clock, dirty draft and single evaluation.");
}
