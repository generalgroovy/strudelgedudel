import assert from "node:assert/strict";
import { openStudioTool } from "./studio-navigation.mjs";

// The packaged test runs in a disposable profile. Restore its project for the following checks.
export async function exerciseArrangement(page) {
  const key = "strudel-atlas-v1";
  const project = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const original = await project();
  const panel = page.locator('.pane[data-view="song"] .arrangement').first();
  const button = name => panel.getByRole("button", { name, exact: true });
  const preview = async kind => {
    const play = panel.locator('[data-action="preview-arr-' + kind + '"]');
    await play.click();
    await page.waitForFunction(() => document.querySelector("[data-transport-label]")?.textContent === "Stop");
    assert.equal(await play.getAttribute("aria-pressed"), "true");
    assert.equal((await project()).code, original.code);
    await play.click();
    await page.waitForFunction(() => document.querySelector("[data-transport-label]")?.textContent === "Play");
  };

  await openStudioTool(page, "Arrangement");
  await panel.locator('[data-field="song-preset"]').selectOption("after-rain");
  const matrix = panel.getByRole("table", { name: "Voices per section" });
  assert.equal(await matrix.getByRole("checkbox").count(), 20);
  assert.match(await panel.locator(".arr-time").textContent(), /24 bars/);
  const first = matrix.getByLabel("Soft pulse in Open the window", { exact: true });
  assert.equal(await first.isChecked(), false);
  await first.press("Space");
  await first.press("ArrowRight");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.routeSection), "groove");
  assert.ok((await project()).song.sections[0].tracks.includes("kick"));
  await button("Solo Soft pulse").click();
  await button("Solo Paper hats").click();
  assert.equal((await project()).song.tracks.filter(t => t.solo).length, 2);
  await button("Mute Soft pulse").click();
  assert.equal((await project()).song.tracks[0].solo, false);
  await button("Reset mix").click();
  assert.ok((await project()).song.tracks.every(t => !t.solo && !t.muted));

  await button("Edit Open the window").click();
  await button("Duplicate section").click();
  await panel.getByLabel("Section name").fill("Break");
  await panel.getByLabel("Bars", { exact: true }).fill("2");
  await button("Move later").click();
  assert.equal((await project()).song.sections[2].name, "Break");
  assert.match(await panel.locator(".arr-time").textContent(), /26 bars/);
  await preview("section");
  await panel.getByLabel("Add voice", { exact: true }).selectOption("snare");
  await panel.getByLabel("Voice name").fill("Backbeat");
  await panel.getByLabel("Pan", { exact: true }).fill(".7");
  const withVoice = await project();
  const backbeat = withVoice.song.tracks.at(-1);
  assert.equal(backbeat.pan, .7);
  assert.deepEqual(withVoice.song.sections.filter(s => s.tracks.includes(backbeat.id)).map(s => s.name), ["Break"]);
  await preview("track");
  await button("Duplicate voice").click();
  await button("Remove voice").click();
  assert.deepEqual((await project()).song, withVoice.song);
  await preview("song");
  assert.equal((await project()).bpm, original.bpm);
  await button("Send to Code").click();
  const sent = await project();
  assert.match(sent.code, /const voiceBackbeat = .*\n\s+note\(.*\.pan\(0\.7\)/);
  assert.match(sent.code, /\[2, stack\(.*voiceBackbeat\)\], \/\/ Break/);
  assert.equal(sent.bpm, withVoice.song.bpm);
  await page.locator("#undo-load").click();
  assert.deepEqual(await project(), withVoice);

  await page.locator("#project-file").setInputFiles({
    name: "arrangement.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, ...original })),
  });
  await page.waitForFunction(k => !JSON.parse(localStorage.getItem(k)).song.tracks.some(t => t.name === "Backbeat"), key);
  assert.deepEqual(await project(), original);
  await openStudioTool(page, "Code");
  console.log("Arrangement passed keyboard routing, multi-solo, section editing, voice routing, three previews, send and Undo.");
}
