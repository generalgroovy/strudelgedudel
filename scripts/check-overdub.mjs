import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";
import { testWav } from "./check-reference.mjs";

export async function exerciseOverdub(page) {
  await openStudioTool(page, "Transcribe");
  const box = page.getByRole("textbox", { name: "Strudel code" }).first();
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code);
  const old = await draft();
  const write = async source => {
    await box.press("Control+a");
    if (source) await page.keyboard.insertText(source);
    else await box.press("Backspace");
    await page.waitForFunction(value => JSON.parse(localStorage.getItem("strudel-atlas-v1")).code === value, source);
  };
  const doc = page.locator(".transcribe");
  const dock = page.locator("#take-dock");
  const edit = page.locator("#take-editor[open]");
  const record = page.locator("#record-take");
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("strudelgedudel-takes-v1"))[0]);
  const tick = async () => {
    const beat = await dock.locator("[data-take-time]").innerText();
    await page.waitForFunction(before => document.querySelector("[data-take-time]")?.textContent !== before, beat);
  };
  const music = [
    "setcps(0.5)",
    'const pulse = s("sine*8").gain(.02)',
    'const second = s("triangle*4").gain(.01)',
    "arrange([8, stack(pulse, second)], [8, stack(second, pulse)])",
  ].join("\n");
  const rows = [
    [1,"section",1,"A"], [1,"pan","name/pulse",.24], [1,"mix",["name/second"],[]],
    [3,"lpf","name/second",750], [11,"lpf","name/second",1600],
    [33,"section",33,"B"], [48,"pan","name/pulse",.88],
  ];
  const attached = music + "\n\n// @take 64 beats\n" + rows.map(row => "// " + JSON.stringify(row)).join("\n") + "\n// @end-take";
  await write(attached);
  assert.equal(await record.getAttribute("aria-label"), "Overdub take");
  await record.click();
  await dock.locator('[data-take-mute="name/second"][aria-pressed=true]').waitFor();
  await dock.locator("[data-take-control]").selectOption("pan");
  assert.equal(await dock.locator("[data-take-readout]").textContent(), "0.24");
  await dock.locator('[data-take-mute="name/second"]').click();
  await dock.locator("[data-take-value]").press("End");
  await tick();
  await dock.locator("[data-grid-time]").selectOption("beat");
  await dock.locator("[data-jump]").nth(1).click();
  await dock.locator("[data-jump]").nth(1).and(dock.locator('[aria-current=true]')).waitFor();
  await dock.locator("[data-take-release]").click();
  assert.equal(await dock.locator("[data-take-readout]").textContent(), "0.24");
  await dock.locator("[data-take-reset]").click();
  await dock.locator('[data-take-mute="name/second"][aria-pressed=true]').waitFor();
  await tick();
  await tick();
  await dock.locator("[data-take-finish]").click();
  await edit.waitFor();
  const next = (await saved()).code;
  const data = next.split("// @take 64 beats\n")[1].split("\n").slice(0,-1).map(s => JSON.parse(s.slice(3)));
  assert.equal(await draft(), attached);
  assert.deepEqual(data.filter(r => r[1] === "lpf"), rows.filter(r => r[1] === "lpf"));
  assert.ok(data.some(r => r[1] === "mix" && r[2].length === 0));
  assert.ok(data.some(r => r[1] === "mix" && r[0] > 1 && r[2].includes("name/second")));
  assert.ok(data.some(r => r[1] === "section" && r[2] === 33 && r[0] < 33));
  const held = data.findIndex(r => r[1] === "pan" && r[3] === 1);
  assert.ok(held > 0 && data.some(r => r[1] === "pan" && r[0] > data[held][0] && r[3] === .24));
  assert.deepEqual(data.filter(r => r[1] === "pan").at(-1),rows.at(-1));
  await edit.locator("[data-take-index]").selectOption(String(held));
  await edit.locator("[data-take-range]").click();
  await edit.locator("[data-take-grid]").selectOption(".0625");
  const dots = edit.locator(".take-dot");
  const before = await dots.count();
  const shape = name => edit.locator('[data-take-curve="' + name + '"]').click();
  await shape("linear");
  assert.ok(await dots.count() > before);
  await edit.locator("[data-take-undo]").click();
  assert.equal(await dots.count(), before);
  await shape("ease");
  const eased = await dots.count();
  assert.ok(eased > before);
  await shape("smooth");
  await shape("thin");
  assert.ok(await dots.count() < eased);
  await edit.locator("[data-take-apply]").click();
  assert.ok((await draft()).includes("// @take 64 beats"));
  await page.locator("#undo-load").click();
  assert.equal(await draft(), attached);

  // The main window observes scheduled audio without exposing the reference buffer to Code.
  const practice = music.replace("setcps(0.5)", "setcps(0.75)");
  await write(practice);
  await doc.locator('[data-field="reference-file"]').setInputFiles({
    name: "sync-fixture.wav", mimeType: "audio/wav", buffer: testWav(3),
  });
  await doc.locator("canvas[data-waveform]").waitFor();
  await doc.locator('[data-field="loop-start"]').fill(".25");
  await doc.locator('[data-field="loop-end"]').fill("2.25");
  await doc.locator("[data-loop]").click();
  await doc.locator("[data-beats]").fill("4");
  await doc.locator("[data-rate]").selectOption("0.5");
  await doc.locator("[data-sync-code]").check();
  await doc.locator("[data-sync-offset]").fill("75");
  const state = name => doc.locator('[data-sync-status][data-state="' + name + '"]');
  await state("ready").waitFor();
  await page.evaluate(() => {
    const trace = window.linkTest = { sources: [] };
    const proto = AudioBufferSourceNode.prototype, start = proto.start;
    proto.start = function (...args) {
      if (this.loop) trace.sources.push({ duration: this.buffer.duration, rate: this.playbackRate.value, at: args[0], offset: args[1] });
      return start.apply(this,args);
    };
    const handler = event => {
      if (event.source !== document.querySelector("#engine-mount iframe")?.contentWindow) return;
      if (event.data.type === "result") trace.result = { cps: event.data.cps, anchor: event.data.anchorMs };
      if (event.data.type === "live" && event.data.frame) trace.tempo = event.data.frame.bpm;
    };
    window.addEventListener("message",handler);
    trace.close = () => { proto.start = start; window.removeEventListener("message",handler); delete window.linkTest; };
  });
  try {
    await record.click();
    await dock.locator("[data-take-once]").check();
    await state("playing").waitFor({ timeout: 15000 });
    await page.waitForFunction(() => window.linkTest.tempo === 60);
    assert.equal(await page.locator(".global-tempo input").inputValue(), "60");
    const check = await page.evaluate(() => [window.linkTest.result, window.linkTest.sources]);
    assert.equal(check[0].cps, .25, "linked speed overrides the source tempo during practice");
    assert.ok(Number.isFinite(check[0].anchor));
    assert.equal(check[1].length, 1);
    assert.ok(Math.abs(check[1][0].duration / check[1][0].rate - 4) < .0001);
    await edit.waitFor({ timeout: 15000 });
    const pass = await saved();
    assert.equal(pass.bpm,120);
    assert.ok(pass.code.includes("// @take 4 beats"));
    assert.doesNotMatch(JSON.stringify(pass), /sync-fixture/);
    await state("ready").waitFor();
    await edit.locator("[data-take-preview]").click();
    await state("playing").waitFor();
    await edit.locator("[data-take-cancel]").click();
    await state("ready").waitFor();
    await box.press("Control+Enter");
    await state("playing").waitFor();
    await doc.locator("[data-rate]").selectOption("1");
    await page.waitForFunction(() => document.querySelector("[data-transport-label]").textContent === "Play");
    await state("ready").waitFor();
    assert.equal(await draft(), practice);
    await doc.locator("[data-sync-code]").uncheck();
    await openStudioTool(page,"Takes");
    await page.locator(".takes [data-open]").first().click();
    await edit.locator("[data-take-apply]").click();
    assert.equal(await draft(), pass.code);
    await box.press("Control+Enter");
    await page.waitForFunction(() => window.linkTest.result?.cps === .5 && !window.linkTest.result.anchor);
    await page.locator("#main-transport").click();
    await page.locator("#undo-load").click();
    assert.equal(await draft(), practice);
  } finally {
    await page.evaluate(() => window.linkTest.close());
  }
  await doc.locator("[data-release]").click();
  await write(old);
  console.log("Overdub passed live unmute, resume, launch, untouched lanes, automation shaping and undo. Linked A–B recorded at half speed, restored original BPM, synced preview and stopped on changes.");
}
